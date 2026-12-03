import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ids } from "./helpers/go-print-fixture.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = await mkdtemp(path.join(tmpdir(), "go-print-pricing-"));
after(() => rm(directory, { recursive: true, force: true }));
await build({
  entryPoints: [path.join(root, "lib/api-zod/src/go-print/pricing.ts")],
  outfile: path.join(directory, "pricing.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
});
const p = await import(pathToFileURL(path.join(directory, "pricing.mjs")));

// Completely fictional tariffs used only for arithmetic tests. These are neither
// Gregorio's prices nor a default catalogue for any live business.
const id = (number) =>
  `${number.toString(16).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
const options = (extra = {}) => ({
  paper_size: "A4",
  paper_type: "Synthetic paper",
  color_mode: "black_white",
  sides: "single",
  ...extra,
});
const tariff = (extra = {}) => ({
  id: id(1),
  ...options(),
  billing_unit: "printed_side",
  unit_price_minor: 7,
  active: true,
  ...extra,
});
const book = (items = [tariff()], extra = {}) => ({
  business_id: ids.business,
  version: 1,
  currency: "EUR",
  items,
  ...extra,
});
const line = (extra = {}) => ({
  document_id: ids.document,
  print_option_id: ids.option,
  options: options(),
  page_count: 1,
  copies: 1,
  ...extra,
});
const calculate = (
  lines = [line()],
  tariffs = book(),
  business_id = ids.business,
) => p.calculatePrintPrice({ business_id, tariff_book: tariffs, lines });
const fails = (callback, code) =>
  assert.throws(callback, (error) => error.code === code);

test("tariffs are strict business-owned configuration with complete commercial dimensions", () => {
  assert.deepEqual(p.printTariffBookSchema.parse(book()), book());
  for (const extra of [
    { paper_size: "A2" },
    { color_mode: "sepia" },
    { sides: "triple" },
    { billing_unit: "document" },
    { unit_price_minor: 0.5 },
    { unit_price_minor: -1 },
    { unit_price_minor: Number.MAX_SAFE_INTEGER + 1 },
    { service: "unconfigured finishing" },
  ])
    assert.equal(
      p.printTariffItemSchema.safeParse(tariff(extra)).success,
      false,
    );
  assert.equal(
    p.printTariffBookSchema.safeParse(book([], { currency: "JPY" })).success,
    false,
  );
  assert.equal(
    p.printTariffBookSchema.safeParse(book([], { version: 0 })).success,
    true,
  );
  assert.equal(
    p.printTariffBookSchema.safeParse(book([tariff()], { version: 0 })).success,
    false,
  );
});

test("configuration supports all A4/A3, colour and side combinations without default prices", () => {
  const items = [];
  for (const paper_size of ["A4", "A3"])
    for (const color_mode of ["black_white", "color"])
      for (const sides of ["single", "double"])
        items.push(
          tariff({
            id: id(items.length + 1),
            paper_size,
            color_mode,
            sides,
            unit_price_minor: items.length + 1,
          }),
        );
  assert.equal(p.printTariffBookSchema.parse(book(items)).items.length, 8);
  const unconfigured = book([], { version: 0 });
  fails(() => calculate([line()], unconfigured), "PRINT_TARIFF_MISSING");
});

test("configuration rejects duplicate tariff identities and ambiguous combinations", () => {
  assert.equal(
    p.printTariffBookSchema.safeParse(
      book([tariff(), tariff({ paper_size: "A3" })]),
    ).success,
    false,
  );
  assert.equal(
    p.printTariffBookSchema.safeParse(
      book([tariff(), tariff({ id: id(2), active: false })]),
    ).success,
    false,
  );
  assert.equal(
    p.printTariffBookSchema.safeParse(
      book([
        tariff(),
        tariff({ id: id(2), paper_type: "Other synthetic paper" }),
      ]),
    ).success,
    true,
  );
});

test("editing contracts require an explicit version and reject server-owned monetary fields", () => {
  const command = {
    business_id: ids.business,
    expected_version: 0,
    currency: "EUR",
    items: [tariff()],
  };
  assert.equal(p.setPrintTariffsSchema.safeParse(command).success, true);
  for (const extra of [
    { expected_version: -1 },
    { expected_version: 1.1 },
    { version: 1 },
    { total_minor: 7 },
    { business_id: "bad" },
  ])
    assert.equal(
      p.setPrintTariffsSchema.safeParse({ ...command, ...extra }).success,
      false,
    );
});

test("one, seventeen and one hundred A4 black-and-white copies use only the configured rate", () => {
  for (const copies of [1, 17, 100]) {
    const result = calculate([line({ copies })]);
    assert.equal(result.total_minor, 7 * copies);
    assert.equal(result.total_printed_sides, copies);
    assert.equal(result.total_physical_sheets, copies);
    assert.equal(result.lines[0].billable_units, copies);
  }
});

test("A3 colour resolves its distinct business tariff instead of an A4 monochrome rate", () => {
  const chosen = options({ paper_size: "A3", color_mode: "color" });
  const tariffs = book([
    tariff(),
    tariff({ id: id(2), ...chosen, unit_price_minor: 137 }),
  ]);
  const result = calculate([line({ options: chosen, page_count: 2 })], tariffs);
  assert.equal(result.total_minor, 274);
  assert.equal(result.lines[0].tariff_snapshot.id, id(2));
  assert.equal(result.lines[0].options_snapshot.paper_size, "A3");
});

test("double-sided ten-copy jobs billed per printed side never multiply the pages by two", () => {
  const chosen = options({ sides: "double" });
  const result = calculate(
    [line({ options: chosen, page_count: 5, copies: 10 })],
    book([tariff({ ...chosen, unit_price_minor: 23 })]),
  );
  assert.equal(result.total_printed_sides, 50);
  assert.equal(result.total_physical_sheets, 30);
  assert.equal(result.lines[0].billable_units, 50);
  assert.equal(result.total_minor, 1150);
});

test("double-sided odd pages billed per physical sheet round sheets up per copy", () => {
  const chosen = options({ sides: "double" });
  const result = calculate(
    [line({ options: chosen, page_count: 5, copies: 10 })],
    book([
      tariff({
        ...chosen,
        billing_unit: "physical_sheet",
        unit_price_minor: 65,
      }),
    ]),
  );
  assert.equal(result.total_printed_sides, 50);
  assert.equal(result.total_physical_sheets, 30);
  assert.equal(result.lines[0].billable_units, 30);
  assert.equal(result.total_minor, 1950);
});

test("one-page duplex copies cannot share their blank reverse with another copy or document", () => {
  const chosen = options({ sides: "double" });
  const result = calculate(
    [
      line({ options: chosen, copies: 17 }),
      line({ document_id: id(20), options: chosen, copies: 1 }),
    ],
    book([
      tariff({
        ...chosen,
        billing_unit: "physical_sheet",
        unit_price_minor: 65,
      }),
    ]),
  );
  assert.equal(result.total_printed_sides, 18);
  assert.equal(result.total_physical_sheets, 18);
  assert.equal(result.total_minor, 1170);
});

test("even duplex jobs and simplex jobs distinguish document pages, printed sides and sheets", () => {
  const double = options({ sides: "double" });
  const tariffs = book([
    tariff(),
    tariff({
      id: id(2),
      ...double,
      billing_unit: "physical_sheet",
      unit_price_minor: 65,
    }),
  ]);
  const result = calculate(
    [
      line({ page_count: 4, copies: 2 }),
      line({ document_id: id(20), options: double, page_count: 4, copies: 2 }),
    ],
    tariffs,
  );
  assert.equal(result.lines[0].physical_sheets, 8);
  assert.equal(result.lines[1].physical_sheets, 4);
  assert.equal(result.total_printed_sides, 16);
  assert.equal(result.total_physical_sheets, 12);
  assert.equal(result.total_minor, 8 * 7 + 4 * 65);
});

test("multi-document orders keep each option, page count and copy quantity separate", () => {
  const colour = options({ paper_size: "A3", color_mode: "color" });
  const result = calculate(
    [
      line({ page_count: 3, copies: 17 }),
      line({
        document_id: id(20),
        print_option_id: id(21),
        options: colour,
        page_count: 7,
        copies: 2,
      }),
    ],
    book([tariff(), tariff({ id: id(2), ...colour, unit_price_minor: 137 })]),
  );
  assert.equal(result.lines[0].line_total_minor, 357);
  assert.equal(result.lines[1].line_total_minor, 1918);
  assert.equal(result.total_minor, 2275);
  assert.equal(result.total_printed_sides, 65);
});

test("tariffs never leak across businesses, even when their combinations and ids match", () => {
  fails(
    () =>
      calculate([line()], book([tariff()], { business_id: ids.otherBusiness })),
    "PRINT_ACCESS_DENIED",
  );
  const other = calculate(
    [line()],
    book([tariff({ unit_price_minor: 91 })], {
      business_id: ids.otherBusiness,
    }),
    ids.otherBusiness,
  );
  assert.equal(other.total_minor, 91);
  assert.equal(calculate().total_minor, 7);
});

test("missing, inactive and unconfigured paper-type tariffs prevent a closed-price calculation", () => {
  fails(() => calculate([line()], book([])), "PRINT_TARIFF_MISSING");
  fails(
    () => calculate([line()], book([tariff({ active: false })])),
    "PRINT_TARIFF_UNAVAILABLE",
  );
  fails(
    () =>
      calculate([
        line({ options: options({ paper_type: "Unconfigured stock" }) }),
      ]),
    "PRINT_TARIFF_MISSING",
  );
  fails(
    () => calculate([line({ options: options({ paper_size: "A3" }) })]),
    "PRINT_TARIFF_MISSING",
  );
});

test("page and copy inputs must be actual bounded integers, never invented fallbacks", () => {
  for (const page_count of [undefined, null, 0, -1, 1.5, 10001, "3", Infinity])
    assert.equal(
      p.printPriceLineInputSchema.safeParse(line({ page_count })).success,
      false,
    );
  for (const copies of [undefined, 0, 1.5, 1001, "2"])
    assert.equal(
      p.printPriceLineInputSchema.safeParse(line({ copies })).success,
      false,
    );
  fails(() => calculate([line(), line()]), "DUPLICATE_DOCUMENT");
  assert.throws(() => calculate([]));
  assert.throws(() =>
    calculate(
      Array.from({ length: 6 }, (_, index) =>
        line({ document_id: id(index + 30) }),
      ),
    ),
  );
});

test("calculation rejects browser prices, unknown services and additional snapshot fields", () => {
  assert.equal(
    p.calculatePrintPriceSchema.safeParse({
      business_id: ids.business,
      tariff_book: book(),
      lines: [line()],
      total_minor: 0,
    }).success,
    false,
  );
  assert.equal(
    p.printPriceLineInputSchema.safeParse(line({ price_minor: 0 })).success,
    false,
  );
  assert.equal(
    p.printPriceLineInputSchema.safeParse(
      line({ options: { ...options(), finishing: "unconfigured" } }),
    ).success,
    false,
  );
});

test("decimal input converts exactly to integer cents without binary floating-point rounding", () => {
  for (const [decimal, cents] of [
    ["0", 0],
    ["0.01", 1],
    ["0.1", 10],
    ["0.29", 29],
    ["1,25", 125],
    ["17.99", 1799],
    [" 100.10 ", 10010],
  ])
    assert.equal(p.decimalToPrintMinor(decimal), cents);
  const result = calculate(
    [line({ page_count: 3, copies: 17 })],
    book([tariff({ unit_price_minor: p.decimalToPrintMinor("0.29") })]),
  );
  assert.equal(result.total_minor, 1479);
});

test("extra monetary precision, scientific notation and thousands separators are rejected explicitly", () => {
  for (const decimal of [
    "0.005",
    "1,999",
    "1e2",
    "1.000,00",
    "1,000.00",
    "-1",
    "+1",
    "NaN",
    "Infinity",
    "",
    ".2",
    "01.00",
    0.29,
  ])
    fails(() => p.decimalToPrintMinor(decimal), "PRINT_INVALID_MONEY");
});

test("all money uses safe integer bounds and BigInt intermediates for line and order overflow", () => {
  assert.equal(
    p.decimalToPrintMinor("90071992547409.91"),
    Number.MAX_SAFE_INTEGER,
  );
  fails(
    () => p.decimalToPrintMinor("90071992547409.92"),
    "PRINT_PRICE_OVERFLOW",
  );
  const maximum = book([tariff({ unit_price_minor: Number.MAX_SAFE_INTEGER })]);
  assert.equal(
    calculate([line()], maximum).total_minor,
    Number.MAX_SAFE_INTEGER,
  );
  fails(
    () => calculate([line({ copies: 2 })], maximum),
    "PRINT_PRICE_OVERFLOW",
  );
  fails(
    () => calculate([line(), line({ document_id: id(20) })], maximum),
    "PRINT_PRICE_OVERFLOW",
  );
});

test("an explicitly configured zero-price tariff remains distinct from a missing rate", () => {
  const free = calculate(
    [line({ page_count: 3 })],
    book([tariff({ unit_price_minor: 0 })]),
  );
  assert.equal(free.total_minor, 0);
  assert.equal(free.lines[0].billable_units, 3);
  fails(() => calculate([line()], book([])), "PRINT_TARIFF_MISSING");
});

test("applied tariff and calculation snapshots are independent immutable copies", () => {
  const inputBook = book(),
    inputLine = line({ page_count: 3 });
  const result = calculate([inputLine], inputBook);
  inputBook.items[0].unit_price_minor = 999;
  inputLine.options.paper_type = "Edited afterwards";
  assert.equal(result.total_minor, 21);
  assert.equal(result.lines[0].tariff_snapshot.unit_price_minor, 7);
  assert.equal(result.lines[0].options_snapshot.paper_type, "Synthetic paper");
  for (const mutate of [
    () => {
      result.total_minor = 0;
    },
    () => {
      result.lines[0].line_total_minor = 0;
    },
    () => {
      result.lines[0].tariff_snapshot.unit_price_minor = 0;
    },
    () => {
      result.lines[0].options_snapshot.sides = "double";
    },
    () => {
      result.lines.push(result.lines[0]);
    },
  ])
    assert.throws(mutate, TypeError);
});

test("a new tariff revision produces a new price without mutating an earlier accepted snapshot", () => {
  const accepted = calculate([line({ copies: 17 })]);
  const revised = calculate(
    [line({ copies: 17 })],
    book([tariff({ unit_price_minor: 13 })], { version: 2 }),
  );
  assert.equal(accepted.tariff_version, 1);
  assert.equal(accepted.total_minor, 119);
  assert.equal(revised.tariff_version, 2);
  assert.equal(revised.total_minor, 221);
  assert.equal(JSON.parse(JSON.stringify(accepted)).total_minor, 119);
});

test("persisted snapshot contracts reject manipulated totals, counts and tariff combinations", () => {
  const good = calculate([line({ page_count: 3, copies: 2 })]);
  const clone = () => JSON.parse(JSON.stringify(good));
  assert.equal(p.printPriceSnapshotSchema.safeParse(clone()).success, true);
  for (const modify of [
    (snapshot) => {
      snapshot.total_minor = 0;
    },
    (snapshot) => {
      snapshot.lines[0].line_total_minor = 0;
    },
    (snapshot) => {
      snapshot.lines[0].printed_sides = 1;
    },
    (snapshot) => {
      snapshot.lines[0].physical_sheets = 1;
    },
    (snapshot) => {
      snapshot.lines[0].billable_units = 1;
    },
    (snapshot) => {
      snapshot.lines[0].tariff_snapshot.sides = "double";
    },
    (snapshot) => {
      snapshot.lines[0].tariff_snapshot.active = false;
    },
  ]) {
    const snapshot = clone();
    modify(snapshot);
    assert.equal(p.printPriceSnapshotSchema.safeParse(snapshot).success, false);
  }
});

test("calculation is deterministic and does not invent pickup, payment or safety decisions", () => {
  const first = calculate([line({ page_count: 3, copies: 17 })]);
  const second = calculate([line({ page_count: 3, copies: 17 })]);
  assert.deepEqual(second, first);
  for (const field of [
    "confirmed_deadline_at",
    "payment_status",
    "document_status",
    "validated_at",
    "customer_approved_at",
  ])
    assert.equal(field in first, false);
});
