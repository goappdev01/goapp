import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

const rendererRequire = createRequire(import.meta.resolve("react-dom/server"));
const React = rendererRequire("react");

const root = fileURLToPath(new URL("../../../", import.meta.url)),
  dir = await mkdtemp(path.join(root, ".cache/go-print-tariffs-test-"));
after(() => rm(dir, { recursive: true, force: true }));
await build({
  stdin: {
    contents:
      'export * from "./src/tariffs"; export { calculatePrintPrice } from "@workspace/api-zod/go-print";',
    resolveDir: path.join(root, "artifacts/go-print-web"),
    loader: "tsx",
  },
  outfile: path.join(dir, "tariffs.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  plugins: [
    {
      name: "single-react-for-ssr",
      setup(build) {
        build.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, (args) => ({
          path: pathToFileURL(rendererRequire.resolve(args.path)).href,
          external: true,
        }));
      },
    },
  ],
  alias: {
    "@workspace/api-zod/go-print": path.join(
      root,
      "lib/api-zod/src/go-print/index.ts",
    ),
  },
});
const web = await import(pathToFileURL(path.join(dir, "tariffs.mjs")));
const business = "11111111-1111-4111-8111-111111111111",
  first = "22222222-2222-4222-8222-222222222222",
  second = "33333333-3333-4333-8333-333333333333";
const combination = {
  paper_size: "A4",
  paper_type: "Plain test paper",
  color_mode: "black_white",
  sides: "single",
};
const item = {
  ...combination,
  id: first,
  billing_unit: "printed_side",
  unit_price_minor: 25,
  active: true,
};
const book = {
  business_id: business,
  version: 1,
  currency: "EUR",
  items: [item],
};
const emptyBook = { ...book, version: 0, items: [] };
const editor = (overrides = {}) => ({
  current: book,
  base: book,
  drafts: {},
  conflict: false,
  notice: "",
  load: async () => {},
  edit() {},
  rebase() {},
  discard() {},
  save: async () => {},
  clear() {},
  ...overrides,
});
const catalog = {
  shop: { business_id: business },
  options: [{ options: { ...combination } }],
};
const renderWorkspace = (props = {}) =>
  renderToStaticMarkup(
    React.createElement(web.TariffsWorkspace, {
      view: "tariffs_A4_black_white_single",
      lang: "en",
      enabled: true,
      catalog,
      editor: editor(),
      busy: false,
      perform: async () => {},
      ...props,
    }),
  );

test("an unconfigured tariff has no invented price or unit and does not create a free offered option", () => {
  const draft = web.tariffDraft(combination);
  assert.equal(draft.price, "");
  assert.equal(draft.billing_unit, "");
  assert.equal(draft.active, false);
  const unchanged = web.tariffCommand(
    emptyBook,
    { [web.tariffKey(draft)]: draft },
    () => first,
  );
  assert.deepEqual(unchanged.items, []);
  assert.equal(unchanged.expected_version, 0);
  assert.throws(() =>
    web.tariffCommand(
      emptyBook,
      {
        [web.tariffKey(draft)]: {
          ...draft,
          active: true,
          billing_unit: "printed_side",
        },
      },
      () => first,
    ),
  );
});

test("tariff commands use exact EUR cents, support explicit zero, and reject rounding or nondecimal input", () => {
  for (const [price, expected] of [
    ["0", 0],
    ["0,05", 5],
    ["0.29", 29],
    ["12.30", 1230],
    [" 1,2 ", 120],
  ]) {
    const draft = { ...web.tariffDraft(combination, item), price };
    assert.equal(
      web.tariffCommand(book, { [web.tariffKey(draft)]: draft }).items[0]
        .unit_price_minor,
      expected,
    );
  }
  for (const price of ["0.005", "1.999", "1e2", "-1", "NaN", "1,2,3", ""]) {
    const draft = { ...web.tariffDraft(combination, item), price };
    assert.throws(
      () => web.tariffCommand(book, { [web.tariffKey(draft)]: draft }),
      undefined,
      price,
    );
  }
});

test("combination and paper-type drafts survive A/B/A edits without mutating other drafts or server tariffs", () => {
  const a = web.tariffDraft(combination, item),
    b = web.tariffDraft({
      ...combination,
      paper_type: "Other configured paper",
    });
  const original = Object.freeze({});
  let drafts = web.patchTariffDraft(original, a, { price: "0.40" });
  const aVersion = drafts[web.tariffKey(a)];
  drafts = web.patchTariffDraft(drafts, b, {
    price: "0.80",
    billing_unit: "physical_sheet",
    active: true,
  });
  assert.equal(drafts[web.tariffKey(a)], aVersion);
  drafts = web.patchTariffDraft(drafts, a, { active: false });
  assert.equal(drafts[web.tariffKey(a)].price, "0.40");
  assert.equal(drafts[web.tariffKey(a)].active, false);
  assert.equal(drafts[web.tariffKey(b)].price, "0.80");
  assert.deepEqual(original, {});
  assert.equal(item.unit_price_minor, 25);
});

test("explicit rebase preserves untouched remote changes and uses the current CAS version and row identity", () => {
  const draft = { ...web.tariffDraft(combination, item), price: "0.45" };
  const remote = {
    ...book,
    version: 2,
    items: [
      { ...item, unit_price_minor: 35 },
      { ...item, id: second, color_mode: "color", unit_price_minor: 90 },
    ],
  };
  const before = JSON.stringify(remote),
    drafts = { [web.tariffKey(draft)]: draft };
  const oldCommand = web.tariffCommand(book, drafts),
    rebased = web.tariffCommand(remote, drafts);
  assert.equal(oldCommand.expected_version, 1);
  assert.equal(rebased.expected_version, 2);
  assert.equal(rebased.business_id, business);
  assert.equal(rebased.currency, "EUR");
  assert.equal(
    rebased.items.find((value) => value.id === first).unit_price_minor,
    45,
  );
  assert.equal(
    rebased.items.find((value) => value.id === second).unit_price_minor,
    90,
  );
  assert.equal(JSON.stringify(remote), before);
  assert.equal(draft.price, "0.45");
});

test("a new editor shows empty precise-price input and configured paper types without dropdown navigation", () => {
  const html = renderWorkspace({
    editor: editor({ current: emptyBook, base: emptyBook }),
  });
  assert.match(html, /value=""/);
  assert.match(html, /Not configured; no default price/);
  assert.match(html, /Plain test paper/);
  assert.match(html, /Printed side/);
  assert.match(html, /Physical sheet/);
  assert.doesNotMatch(html, /<select/);
  const noTypes = renderWorkspace({
    catalog: { ...catalog, options: [] },
    editor: editor({ current: emptyBook, base: emptyBook }),
  });
  assert.match(noTypes, /no configured paper type/);
  assert.doesNotMatch(noTypes, /inputMode="decimal"/);
});

test("current tariff views show actual prices, units and unavailable combinations in both languages", () => {
  const current = {
    ...book,
    items: [
      item,
      {
        ...item,
        id: second,
        color_mode: "color",
        billing_unit: "physical_sheet",
        unit_price_minor: 90,
        active: false,
      },
    ],
  };
  for (const lang of ["es", "en"]) {
    const html = renderWorkspace({
      view: "tariffs_current",
      lang,
      editor: editor({ current, base: current }),
    });
    assert.match(html, lang === "es" ? /por cara impresa/ : /per printed side/);
    assert.match(
      html,
      lang === "es" ? /por hoja física/ : /per physical sheet/,
    );
    assert.match(html, lang === "es" ? /No ofertada/ : /Not offered/);
  }
});

test("a tariff conflict preserves even invalid typed decimals, blocks save and offers conscious rebase after reload", () => {
  const draft = { ...web.tariffDraft(combination, item), price: "4.255" },
    drafts = { [web.tariffKey(combination)]: draft };
  const html = renderWorkspace({
    editor: editor({
      current: { ...book, version: 2 },
      drafts,
      conflict: true,
    }),
  });
  assert.match(html, /value="4.255"/);
  assert.match(html, /Your edits are preserved/);
  assert.match(html, /Review and reapply my edits to v2/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save all tariffs/);
  assert.equal(drafts[web.tariffKey(combination)].price, "4.255");
});

test("price summary renders the server snapshot with printed sides and sheets without recalculating or authorising documents", () => {
  const double = { ...item, sides: "double" },
    options = { ...combination, sides: "double" };
  const snapshot = web.calculatePrintPrice({
    business_id: business,
    tariff_book: { ...book, items: [double] },
    lines: [
      {
        document_id: first,
        print_option_id: second,
        options,
        page_count: 3,
        copies: 2,
      },
    ],
  });
  const pricing = {
    mode: "automatic",
    state: "confirmed",
    revision: 2,
    lines: [],
    snapshot,
  };
  const before = JSON.stringify(snapshot),
    html = renderToStaticMarkup(
      React.createElement(web.OrderPricingSummary, { pricing, lang: "en" }),
    );
  assert.match(html, /6 printed sides/);
  assert.match(html, /4 physical sheets/);
  assert.match(html, /Confirmed price preserved/);
  assert.match(html, /Tariff version/);
  assert.doesNotMatch(html, /<button|<a |<iframe|<object/);
  assert.equal(JSON.stringify(snapshot), before);
});

test("pending security displays no fabricated quote and inactive professional views reveal no tariff data", () => {
  for (const lang of ["es", "en"]) {
    const html = renderToStaticMarkup(
      React.createElement(web.OrderPricingSummary, {
        pricing: {
          mode: "automatic",
          state: "pending_security",
          revision: 1,
          lines: [],
          snapshot: null,
        },
        lang,
      }),
    );
    assert.match(
      html,
      lang === "es" ? /Pendiente de análisis real/ : /Awaiting real analysis/,
    );
    assert.doesNotMatch(html, /<button|<a |class="price"/);
  }
  assert.equal(renderWorkspace({ enabled: false }), "");
  assert.equal(renderWorkspace({ view: "orders" }), "");
});

test("the entry tariff workspace immediately contains eight editable engine-supported combinations, with no assumed prices", () => {
  const html = renderWorkspace({
    view: "tariffs",
    editor: editor({ current: emptyBook, base: emptyBook }),
  });
  assert.match(html, /<table class="tariff-table"/);
  assert.match(
    html,
    /<th scope="col">Offered<\/th><th scope="col">Service<\/th><th scope="col">Price \(EUR\)<\/th>/,
  );
  assert.equal((html.match(/class="tariff-row-settings"/g) ?? []).length, 8);
  assert.doesNotMatch(html, /class="tariff-row-settings"[^>]*open/);
  assert.match(html, /Photo \/ PDF · automatic import pending/);
  assert.equal((html.match(/inputMode="decimal"/g) ?? []).length, 8);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 8);
  assert.equal((html.match(/value=""/g) ?? []).length, 8);
  assert.doesNotMatch(html, /checked=""|Follow the surrounding orbits/);
  const combinations = web.tariffTableCombinations(catalog, emptyBook);
  assert.equal(new Set(combinations.map(web.tariffKey)).size, 8);
  for (const size of ["A4", "A3"])
    for (const color of ["black_white", "color"])
      for (const sides of ["single", "double"])
        assert.ok(
          combinations.some(
            (row) =>
              row.paper_size === size &&
              row.color_mode === color &&
              row.sides === sides,
          ),
        );
});

test("the complete table derives paper types from configured data, deduplicates them and never invents a type", () => {
  assert.deepEqual(web.tariffTableCombinations(null, emptyBook), []);
  const other = { ...item, id: second, paper_type: "Existing premium paper" };
  const rows = web.tariffTableCombinations(catalog, {
    ...book,
    items: [item, other],
  });
  assert.equal(rows.length, 16);
  assert.deepEqual(
    [...new Set(rows.map((row) => row.paper_type))],
    [combination.paper_type, other.paper_type],
  );
});

test("table batch edits preserve disabled rows, explicit zero, exact amounts and server version on save and recovery", () => {
  const a = web.tariffDraft(combination, item);
  const b = web.tariffDraft({
    ...combination,
    paper_size: "A3",
    color_mode: "color",
    sides: "double",
  });
  let drafts = web.patchTariffDraft({}, a, { active: false });
  drafts = web.patchTariffDraft(drafts, b, {
    price: "0",
    billing_unit: "physical_sheet",
    active: true,
  });
  const command = web.tariffCommand(book, drafts, () => second);
  assert.equal(command.expected_version, 1);
  assert.equal(command.items.length, 2);
  assert.equal(command.items.find((row) => row.id === first).active, false);
  assert.equal(
    command.items.find((row) => row.id === first).unit_price_minor,
    25,
  );
  assert.equal(
    command.items.find((row) => row.id === second).unit_price_minor,
    0,
  );
  const recovered = { ...book, version: 2, items: command.items };
  assert.equal(
    web.tariffDraft(
      b,
      recovered.items.find((row) => row.id === second),
    ).price,
    "0.00",
  );
  const html = renderWorkspace({
    view: "tariffs",
    editor: editor({ current: recovered, base: recovered }),
  });
  assert.match(html, /value="0.00"/);
  assert.match(html, /value="0.25"/);
  assert.equal((html.match(/checked=""/g) ?? []).length, 1);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save all tariffs/);
});

test("table drafts keep every row and billing unit through refresh and conflicts without hiding unsaved input", () => {
  const a = { ...web.tariffDraft(combination, item), price: "0,45" };
  const b = {
    ...web.tariffDraft({ ...combination, paper_size: "A3", sides: "double" }),
    price: "1.25",
    billing_unit: "physical_sheet",
    active: true,
  };
  const drafts = { [web.tariffKey(a)]: a, [web.tariffKey(b)]: b };
  const html = renderWorkspace({
    view: "tariffs",
    editor: editor({
      current: { ...book, version: 2 },
      base: book,
      drafts,
      conflict: true,
    }),
  });
  assert.match(html, /value="0,45"/);
  assert.match(html, /value="1.25"/);
  assert.match(html, /Review and reapply my edits to v2/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save all tariffs/);
  assert.equal(drafts[web.tariffKey(b)].billing_unit, "physical_sheet");
});

test("price-list import is explicitly pending in both languages, with no extraction, preview or upload action", () => {
  for (const lang of ["es", "en"]) {
    const html = renderWorkspace({ view: "tariffs", lang });
    assert.match(html, /type="file"/);
    assert.match(
      html,
      /accept="[^"]*application\/pdf[^"]*image\/jpeg[^"]*image\/png/,
    );
    assert.match(
      html,
      lang === "es" ? /Importación pendiente/ : /Import pending/,
    );
    assert.match(
      html,
      lang === "es"
        ? /no se subirá, abrirá, leerá/
        : /will not be uploaded, opened, read/,
    );
    assert.doesNotMatch(html, /<iframe|<object|<img|type="submit"|action=/);
  }
});
