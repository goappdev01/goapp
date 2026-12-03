import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = await mkdtemp(
  path.join(root, ".cache/go-print-client-pricing-test-"),
);
after(() => rm(dir, { recursive: true, force: true }));
const rendererRequire = createRequire(import.meta.resolve("react-dom/server"));
const React = rendererRequire("react");
await build({
  stdin: {
    contents:
      'export * from "./src/client-pricing"; export * from "./src/orbit-model"; export { TariffsWorkspace } from "./src/tariffs"; export { calculatePrintPrice } from "@workspace/api-zod/go-print";',
    resolveDir: path.join(root, "artifacts/go-print-web"),
    loader: "tsx",
  },
  outfile: path.join(dir, "web.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  plugins: [
    {
      name: "one-react",
      setup(builder) {
        builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, (args) => ({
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
const web = await import(pathToFileURL(path.join(dir, "web.mjs")));
const ids = {
  business: "11111111-1111-4111-8111-111111111111",
  order: "22222222-2222-4222-8222-222222222222",
  option: "33333333-3333-4333-8333-333333333333",
  doc: "44444444-4444-4444-8444-444444444444",
  rate: "55555555-5555-4555-8555-555555555555",
  other: "66666666-6666-4666-8666-666666666666",
};
const options = {
  paper_size: "A4",
  paper_type: "Fictional test paper",
  color_mode: "black_white",
  sides: "double",
};
const option = {
  id: ids.option,
  business_id: ids.business,
  label: "TEST A4 BW duplex",
  options,
  active: true,
  unit_price_minor: null,
  currency: "EUR",
};
const item = {
  id: ids.rate,
  ...options,
  billing_unit: "physical_sheet",
  unit_price_minor: 13,
  active: true,
};
const book = {
  business_id: ids.business,
  version: 4,
  currency: "EUR",
  items: [item],
};
const line = {
  document_id: ids.doc,
  print_option_id: ids.option,
  copies: 17,
  options_snapshot: options,
};
const snapshot = web.calculatePrintPrice({
  business_id: ids.business,
  tariff_book: book,
  lines: [
    {
      document_id: ids.doc,
      print_option_id: ids.option,
      copies: 17,
      options,
      page_count: 3,
    },
  ],
});
const pricing = {
  mode: "automatic",
  state: "ready",
  can_confirm: true,
  revision: 2,
  lines: [line],
  snapshot,
  calculation_hash: "a".repeat(64),
  accepted_at: null,
};
const order = {
  id: ids.order,
  status: "recibido",
  version: 6,
  requested_deadline_at: "2026-10-19T15:00:00Z",
  confirmed_deadline_at: null,
  proposed_deadline_at: null,
  quote_status: "requires_confirmation",
  price_minor: null,
  currency: "EUR",
  payment_method: "in_store",
};
const access = {
  business: ids.business,
  order: ids.order,
  token: "b".repeat(43),
  control: "c".repeat(43),
  lang: "en",
};
const doc = {
  id: ids.doc,
  original_name: "<script>fictional</script>.pdf",
  mime_type: "application/pdf",
  size_bytes: 500,
  status: "quarantined",
  uploaded: true,
};
function state(value = pricing, overrides = {}) {
  return {
    pricing: value,
    drafts: {},
    dirty: false,
    outdated: false,
    received() {},
    clear() {},
    edit() {},
    save: async () => {},
    confirm: async () => {},
    ...overrides,
  };
}
function render(overrides = {}) {
  return renderToStaticMarkup(
    React.createElement(web.ClientPriceWorkspace, {
      view: "price_confirm",
      state: state(),
      access,
      order,
      timezone: "Europe/Madrid",
      documents: [doc],
      choices: [option],
      maxCopies: 100,
      lang: "en",
      busy: false,
      perform: async () => {},
      refresh: async () => {},
      ...overrides,
    }),
  );
}
const rejects = (fn, code) => assert.throws(fn, (error) => error.code === code);

test("only matching active tariffs from this business and currency enable standard modalities", () => {
  const other = { ...option, id: ids.other, business_id: ids.other };
  for (const variants of [
    [other],
    [{ ...option, active: false }],
    [{ ...option, currency: "USD" }],
    [{ ...option, options: { ...options, sides: "single" } }],
  ])
    assert.deepEqual(web.offeredTariffOptions(variants, book), []);
  assert.deepEqual(web.offeredTariffOptions([option], null), []);
  assert.deepEqual(
    web.offeredTariffOptions([option], { ...book, version: 0, items: [] }),
    [],
  );
  assert.deepEqual(
    web.offeredTariffOptions([option], {
      ...book,
      items: [{ ...item, active: false }],
    }),
    [],
  );
  assert.deepEqual(web.offeredTariffOptions([option, other], book), [option]);
});

test("per-file drafts retain identities through removal, reorder and switching special/standard", () => {
  const a = { name: "same-name.pdf" },
    b = { name: "same-name.pdf" },
    drafts = new Map([
      [a, { print_option_id: ids.option, copies: "17" }],
      [b, { print_option_id: ids.other, copies: "100" }],
    ]),
    defaults = { print_option_id: ids.option, copies: "1" };
  assert.deepEqual(
    web
      .documentSettingsForFiles([b, a], drafts, defaults, "automatic")
      .map((line) => line.copies),
    [100, 17],
  );
  assert.deepEqual(
    web
      .documentSettingsForFiles([b], drafts, defaults, "automatic")
      .map((line) => line.copies),
    [100],
  );
  assert.deepEqual(
    web
      .documentSettingsForFiles([a, b], drafts, defaults, "special")
      .map((line) => line.copies),
    [1, 1],
  );
  assert.deepEqual(
    web
      .documentSettingsForFiles([a, b], drafts, defaults, "automatic")
      .map((line) => line.copies),
    [17, 100],
  );
  assert.equal(drafts.get(a).copies, "17");
});

test("selection command retains server versions and sends choices only, never browser prices or pages", () => {
  const drafts = {
    [ids.doc]: {
      print_option_id: ids.option,
      copies: "100",
      page_count: 999,
      price_minor: 1,
    },
  };
  const command = web.selectionCommand(access, order, pricing, drafts);
  assert.equal(command.expected_version, 6);
  assert.equal(command.expected_revision, 2);
  assert.deepEqual(command.lines, [
    { document_id: ids.doc, print_option_id: ids.option, copies: 100 },
  ]);
  assert.equal(pricing.lines[0].copies, 17);
  assert.equal(drafts[ids.doc].copies, "100");
  assert.equal(web.selectionIsDirty(pricing, drafts), true);
  assert.throws(() =>
    web.selectionCommand(access, order, pricing, {
      [ids.doc]: { print_option_id: ids.option, copies: "1.5" },
    }),
  );
});

test("price confirmation uses the exact server snapshot, hash and tariff version", () => {
  assert.deepEqual(
    web.priceConfirmationCommand(access, order, pricing, false, false),
    {
      business_id: ids.business,
      order_id: ids.order,
      expected_version: 6,
      expected_revision: 2,
      expected_tariff_version: 4,
      expected_total_minor: 442,
      calculation_hash: "a".repeat(64),
    },
  );
  assert.equal(snapshot.total_printed_sides, 51);
  assert.equal(snapshot.total_physical_sheets, 34);
});

test("pending, edited, stale or server-disabled calculations cannot be confirmed", () => {
  for (const value of [
    { ...pricing, state: "pending_security", snapshot: null },
    { ...pricing, state: "pending_tariff", snapshot: null },
    { ...pricing, can_confirm: false },
    { ...pricing, can_confirm: undefined },
    { ...pricing, mode: "special" },
  ])
    rejects(
      () => web.priceConfirmationCommand(access, order, value, false, false),
      "PRINT_PRICE_NOT_READY",
    );
  rejects(
    () => web.priceConfirmationCommand(access, order, pricing, true, false),
    "PRINT_PRICE_NOT_READY",
  );
  rejects(
    () => web.priceConfirmationCommand(access, order, pricing, false, true),
    "PRINT_PRICE_NOT_READY",
  );
});

test("tracking-only access cannot mutate selections or confirm an amount", () => {
  const read = { ...access, control: undefined };
  rejects(
    () => web.selectionCommand(read, order, pricing, {}),
    "PRINT_ACCESS_DENIED",
  );
  rejects(
    () => web.priceConfirmationCommand(read, order, pricing, false, false),
    "PRINT_ACCESS_DENIED",
  );
  const html = render({ access: read });
  assert.match(html, /This link allows viewing only/);
  assert.doesNotMatch(html, />Confirm amount/);
  const editor = render({ view: "price_options", access: read });
  assert.match(editor, /<input[^>]*disabled=""/);
  assert.doesNotMatch(editor, />Save selections/);
});

test("quarantine has no final total, enabled confirmation or document controls in either language", () => {
  for (const lang of ["es", "en"]) {
    const html = render({
      lang,
      state: state({
        ...pricing,
        state: "pending_security",
        can_confirm: false,
        snapshot: null,
        reason: "DOCUMENT_NOT_VALIDATED",
      }),
    });
    assert.match(
      html,
      lang === "es" ? /Pendiente de análisis real/ : /Awaiting real analysis/,
    );
    assert.match(html, /<button[^>]*disabled=""[^>]*>Confirm/);
    assert.doesNotMatch(
      html,
      /class="price"|href=|download=|<iframe|<embed|<object/,
    );
  }
});

test("pending analysis displays current saved per-document quantities without inventing pages or a price", () => {
  const pending = {
    ...pricing,
    state: "pending_security",
    can_confirm: false,
    snapshot: null,
    lines: [{ ...line, copies: 100 }],
  };
  const html = render({ state: state(pending) });
  assert.match(html, /100 copies/);
  assert.doesNotMatch(html, /17 copies|3 pages|class="price"/);
  assert.match(html, /&lt;script&gt;fictional&lt;\/script&gt;/);
});

test("dirty or stale candidates hide the old total and preserve draft warning", () => {
  for (const overrides of [
    {
      dirty: true,
      drafts: { [ids.doc]: { print_option_id: ids.option, copies: "100" } },
    },
    { outdated: true },
  ]) {
    const html = render({ state: state(pricing, overrides) });
    assert.match(html, /Amount awaiting recalculation/);
    assert.doesNotMatch(html, /4[.,]42/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Confirm amount/);
  }
});

test("confirmed snapshots preserve historical choices and amount even when no longer offered", () => {
  const confirmed = {
    ...pricing,
    state: "confirmed",
    can_confirm: false,
    accepted_at: "2026-10-17T00:00:00Z",
  };
  rejects(
    () => web.selectionCommand(access, order, confirmed, {}),
    "PRINT_SELECTION_CLOSED",
  );
  assert.equal(
    web.selectionIsDirty(confirmed, {
      [ids.doc]: { print_option_id: ids.other, copies: "100" },
    }),
    false,
  );
  const html = render({ state: state(confirmed), choices: [] });
  assert.match(html, /Confirmed price preserved/);
  assert.match(html, /4[.,]42/);
  assert.doesNotMatch(html, />Confirm amount/);
  assert.match(html, /&lt;script&gt;fictional&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  const editor = render({
    view: "price_options",
    state: state(confirmed),
    choices: [],
  });
  assert.match(editor, /<input[^>]*disabled=""[^>]*value="17"/);
});

test("the review shows requested and confirmed dates separately, payment and no availability promise", () => {
  const html = render();
  assert.match(html, /Requested|requested/);
  assert.match(html, /Confirmed|confirmed/);
  assert.match(html, /2026/);
  assert.match(html, /Pay at the shop|Payment at the shop|Pay in store/i);
  assert.match(html, /does not confirm collection time or start production/);
  assert.match(html, />Confirm amount[^<]*4[.,]42/);
});

test("all professional tariff combinations and return depths remain manually reachable", () => {
  const tree = web.staffOrbitTree(true, true);
  let path = web.enterOrbit(tree, [], "shop");
  path = web.enterOrbit(tree, path, "tariffs");
  assert.equal(path.length, 2);
  assert.equal(web.orbitAt(tree, path).id, "tariffs");
  const html = renderToStaticMarkup(
    React.createElement(web.TariffsWorkspace, {
      view: web.orbitAt(tree, path).id,
      lang: "en",
      enabled: true,
      catalog: { options: [option] },
      editor: {
        current: {
          business_id: ids.business,
          version: 0,
          items: [],
          currency: "EUR",
        },
        drafts: {},
        conflict: false,
      },
      busy: false,
      perform: async () => {},
    }),
  );
  for (const size of ["A4", "A3"])
    for (const color of ["black_white", "color"])
      for (const sides of ["single", "double"]) {
        const label = `${size} · ${options.paper_type} · ${color === "color" ? "Colour" : "Black &amp; white"} · ${sides === "double" ? "Double sided" : "Single sided"} · EUR`;
        assert.ok(html.includes(`aria-label="${label}"`), label);
      }
  while (path.length) path = web.backOrbit(path);
  assert.deepEqual(path, []);
  assert.throws(() => web.enterOrbit(web.staffOrbitTree(false), [], "shop"));
});

test("automatic client prices and special quote actions remain separate manual routes", () => {
  const auto = web.clientOrbitTree(true, ["black_white"], true),
    special = web.clientOrbitTree(true, ["black_white"], false);
  const autoIds = web.reachableOrbitIds(auto),
    specialIds = web.reachableOrbitIds(special);
  for (const id of ["price_summary", "price_options", "price_confirm"])
    assert.ok(autoIds.includes(id));
  assert.ok(!autoIds.includes("quote_accept"));
  assert.ok(specialIds.includes("quote_accept"));
  assert.ok(!specialIds.includes("price_confirm"));
  const entry = web.clientOrbitTree(false, ["black_white"]);
  assert.ok(web.reachableOrbitIds(entry).includes("documents_settings"));
  assert.ok(web.reachableOrbitIds(entry).includes("review_kind"));
});
