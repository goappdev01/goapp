import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
const rendererRequire = createRequire(import.meta.resolve("react-dom/server")),
  React = rendererRequire("react");
const root = fileURLToPath(new URL("../../../", import.meta.url)),
  dir = await mkdtemp(path.join(root, ".cache/go-print-guided-test-"));
after(() => rm(dir, { recursive: true, force: true }));
await build({
  stdin: {
    contents:
      'export * from "./src/guided-order"; export * from "./src/orbit-model"; export { offeredTariffOptions } from "./src/client-pricing";',
    resolveDir: path.join(root, "artifacts/go-print-web"),
    loader: "tsx",
  },
  outfile: path.join(dir, "guided.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  alias: {
    "@workspace/api-zod/go-print": path.join(
      root,
      "lib/api-zod/src/go-print/index.ts",
    ),
  },
  plugins: [
    {
      name: "single-react",
      setup(builder) {
        builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, (args) => ({
          path: pathToFileURL(rendererRequire.resolve(args.path)).href,
          external: true,
        }));
      },
    },
  ],
});
const web = await import(pathToFileURL(path.join(dir, "guided.mjs")));
const a = { name: "one.pdf", type: "application/pdf", size: 100 },
  b = { name: "two.png", type: "image/png", size: 200 };
const business = "11111111-1111-4111-8111-111111111111";
const options = [
  {
    id: "22222222-2222-4222-8222-222222222222",
    business_id: business,
    active: true,
    currency: "EUR",
    label: "A4 BW single",
    options: {
      paper_size: "A4",
      color_mode: "black_white",
      sides: "single",
      paper_type: "TEST",
    },
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    business_id: business,
    active: true,
    currency: "EUR",
    label: "A3 colour duplex",
    options: {
      paper_size: "A3",
      color_mode: "color",
      sides: "double",
      paper_type: "TEST",
    },
  },
];
const shop = {
  max_files: 5,
  max_file_bytes: 20 * 1048576,
  max_order_bytes: 50 * 1048576,
  max_copies: 100,
  timezone: "Europe/Madrid",
  min_lead_minutes: 30,
  max_advance_days: 7,
};
const props = {
  lang: "en",
  files: [a, b],
  settings: [
    { print_option_id: options[0].id, copies: "1" },
    { print_option_id: options[1].id, copies: "17" },
  ],
  options,
  shop,
  mode: "automatic",
  deadline: "2026-10-19T17:00",
  busy: false,
  onFiles() {},
  onRemove() {},
  onSetting() {},
  onDeadline() {},
  onSubmit() {},
  onMode() {},
};
const render = (patch = {}) =>
  renderToStaticMarkup(
    React.createElement(web.GuidedOrder, { ...props, ...patch }),
  );

test("late refreshes cannot overwrite newer upload results, a different order, business or cleared session", () => {
  const requested = { business, order: "order-a" };
  assert.equal(web.canApplyOrderRefresh(2, 2, requested, requested), true);
  assert.equal(web.canApplyOrderRefresh(1, 2, requested, requested), false);
  assert.equal(
    web.canApplyOrderRefresh(2, 2, requested, {
      ...requested,
      order: "order-b",
    }),
    false,
  );
  assert.equal(
    web.canApplyOrderRefresh(2, 2, requested, {
      ...requested,
      business: "other",
    }),
    false,
  );
  assert.equal(web.canApplyOrderRefresh(2, 2, requested, null), false);
});

test("manual continuation opens the real guided route directly and an existing order opens tracking", () => {
  const empty = web.clientOrbitTree(false),
    existing = web.clientOrbitTree(true);
  assert.equal(web.orbitAt(empty, web.guidedManualPath(false)).id, "documents");
  assert.equal(web.orbitAt(existing, web.guidedManualPath(true)).id, "status");
  assert.equal(web.guidedManualPath(false).length, 1);
});
test("adding another document appends without losing identities or per-file settings", () => {
  const before = Object.freeze([a]),
    next = web.appendDraftFiles(before, [b], shop);
  assert.deepEqual(before, [a]);
  assert.deepEqual(next, [a, b]);
  assert.equal(next[0], a);
  assert.equal(web.appendDraftFiles(next, [], shop)[1], b);
});
test("metadata limits are atomic: five files, twenty MB each and fifty MB total, including lower shop limits", () => {
  assert.equal(web.appendDraftFiles([], Array(5).fill(a), shop).length, 5);
  assert.throws(
    () => web.appendDraftFiles([a], Array(5).fill(b), shop),
    /FILE_COUNT_EXCEEDED/,
  );
  assert.throws(
    () => web.appendDraftFiles([], [{ ...a, size: 20 * 1048576 + 1 }], shop),
    /FILE_SIZE_EXCEEDED/,
  );
  assert.throws(
    () =>
      web.appendDraftFiles(
        [],
        Array(3).fill({ ...a, size: 20 * 1048576 }),
        shop,
      ),
    /ORDER_SIZE_EXCEEDED/,
  );
  assert.throws(
    () => web.appendDraftFiles([a], [b], { ...shop, max_files: 1 }),
    /FILE_COUNT_EXCEEDED/,
  );
  assert.throws(
    () => web.appendDraftFiles([], [{ ...a, size: 0 }], shop),
    /FILE_SIZE_EXCEEDED/,
  );
});
test("pre-upload checks never read or preview files and do not claim MIME proves safety", () => {
  const file = {
    ...a,
    arrayBuffer() {
      throw Error("must not parse");
    },
    text() {
      throw Error("must not read");
    },
  };
  assert.equal(web.appendDraftFiles([], [file], shop)[0], file);
  assert.equal(web.fileMime({ name: "image.JPG", type: "" }), "image/jpeg");
  assert.throws(
    () => web.fileMime({ name: "bad.js", type: "text/javascript" }),
    /FILE_TYPE_NOT_SUPPORTED/,
  );
  const html = render();
  assert.match(html, /Security analysis is not available yet/);
  assert.match(html, /multiple=""/);
  assert.match(html, /Add another file/);
  assert.match(html, /temporary; no previews/);
  assert.doesNotMatch(html, /<img|<iframe|<object|blob:|data:/);
});
test("one sheet independently displays two modalities and 1 versus 17 copies with upload, date and GO together", () => {
  const html = render();
  assert.doesNotMatch(html, /<select|Next|Back|order-steps/);
  assert.match(html, /one.pdf/);
  assert.match(html, /two.png/);
  assert.match(html, /value="1"/);
  assert.match(html, /value="17"/);
  assert.match(html, /aria-pressed="true">A4/);
  assert.match(html, /aria-pressed="true">A3/);
  assert.equal((html.match(/Price awaiting confirmation/g) ?? []).length, 3);
  assert.match(html, /type="file"/);
  assert.match(html, /type="datetime-local"/);
  assert.equal((html.match(/type="submit"/g) ?? []).length, 1);
  assert.match(html, /type="submit">GO/);
  assert.doesNotMatch(html, /class="price"|Confirm amount|Download|<img/);
});
test("a single document and 100 copies use the same compact sheet", () => {
  const html = render({
    files: [a],
    settings: [{ print_option_id: options[0].id, copies: "100" }],
  });
  assert.equal((html.match(/class="sheet-document /g) ?? []).length, 1);
  assert.match(html, /value="100"/);
  assert.match(html, /type="submit">GO/);
});
test("only active, business-matched, valid-tariff modalities enter the normal sheet", () => {
  const book = {
    business_id: business,
    version: 1,
    items: [{ ...options[0].options, active: true }],
  };
  const filtered = web.offeredTariffOptions(options, book),
    html = render({ options: filtered });
  assert.equal(filtered.length, 1);
  assert.doesNotMatch(
    html,
    /<button[^>]*>A3<|<button[^>]*>Colour<|<button[^>]*>Double sided</,
  );
  const errors = web.orderSheetErrors(
    [b],
    [props.settings[1]],
    filtered,
    props.deadline,
    100,
    "en",
  );
  assert.equal(errors.valid, false);
});
test("the same sheet shows collection, in-store payment and no promise of a fixed price or availability", () => {
  const html = render();
  assert.match(html, /Black &amp; white/);
  assert.match(html, /Double sided/);
  assert.match(html, /value="2026-10-19T17:00"/);
  assert.match(html, /Pay at the shop/);
  assert.match(html, /Collection subject to acceptance/);
  assert.match(html, /does not start printing/);
  assert.doesNotMatch(html, /Confirm amount|class="price"/);
});
test("empty GO requests surface inline errors; busy drafts disable the only submission and all editing", () => {
  const html = render({
    files: [],
    settings: [],
    attempted: true,
    deadline: "",
  });
  assert.match(html, /class="sheet-error" role="alert">Upload a file to print/);
  assert.match(html, /Enter a collection date and time/);
  assert.equal(
    web.orderSheetErrors([], [], options, "", 100, "en").valid,
    false,
  );
  const busy = render({ busy: true });
  assert.match(busy, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.equal((busy.match(/type="submit"/g) ?? []).length, 1);
  assert.equal((busy.match(/<fieldset[^>]*disabled=""/g) ?? []).length, 6);
});
test("special requests remain an explicit secondary choice with existing shared-selection semantics", () => {
  const html = render({ mode: "special" });
  assert.match(html, /<details[^>]*><summary>Special work/);
  assert.match(html, /Shared options and copies apply to all files/);
  assert.match(html, /Request a special quote/);
  assert.match(html, /checked=""/);
  assert.match(html, /type="submit">GO/);
  assert.doesNotMatch(html, /Confirm amount/);
});
test("new files never inherit a format, colour or sides and GO shows the required red format message", () => {
  const blank = { print_option_id: "", copies: "1" };
  assert.deepEqual(web.printingChoices(blank, options), {
    paper_size: "",
    color_mode: "",
    sides: "",
    paper_type: "",
  });
  const html = render({
    lang: "es",
    settings: [blank, blank],
    attempted: true,
  });
  assert.doesNotMatch(html, /aria-pressed="true"/);
  assert.equal(
    (
      html.match(
        /class="sheet-error" role="alert">Selecciona el formato de impresión/g,
      ) ?? []
    ).length,
    2,
  );
  assert.equal(
    web.orderSheetErrors([a], [blank], options, props.deadline, 100, "es")
      .valid,
    false,
  );
});
test("touch choices resolve only an existing modality after all required dimensions are explicitly chosen", () => {
  let draft = { print_option_id: "", copies: "17" };
  draft = web.changePrintingChoice(draft, { paper_size: "A3" }, options);
  assert.equal(draft.print_option_id, "");
  assert.equal(draft.color_mode, undefined);
  draft = web.changePrintingChoice(draft, { color_mode: "color" }, options);
  assert.equal(draft.print_option_id, "");
  draft = web.changePrintingChoice(draft, { sides: "double" }, options);
  assert.equal(draft.print_option_id, options[1].id);
  assert.equal(draft.copies, "17");
  assert.equal(
    web.orderSheetErrors([a], [draft], options, props.deadline, 100, "en")
      .valid,
    true,
  );
  const changed = web.changePrintingChoice(
    draft,
    { paper_size: "A4" },
    options,
  );
  assert.equal(changed.print_option_id, "");
  assert.equal(changed.color_mode, undefined);
  assert.equal(draft.print_option_id, options[1].id);
});
test("copy quantities and missing collection remain invalid independently of format validation", () => {
  for (const copies of ["", "0", "-1", "1.2", "101", "Infinity", "NaN"])
    assert.equal(
      web.orderSheetErrors(
        [a],
        [{ ...props.settings[0], copies }],
        options,
        props.deadline,
        100,
        "en",
      ).valid,
      false,
    );
  for (const copies of ["1", "17", "100"])
    assert.equal(
      web.orderSheetErrors(
        [a],
        [{ ...props.settings[0], copies }],
        options,
        props.deadline,
        100,
        "en",
      ).valid,
      true,
    );
  assert.equal(
    web.orderSheetErrors([a], [props.settings[0]], options, "", 100, "en")
      .valid,
    false,
  );
});
function findElements(element, match) {
  if (!element || typeof element !== "object") return [];
  if (Array.isArray(element))
    return element.flatMap((child) => findElements(child, match));
  return [
    ...(match(element) ? [element] : []),
    ...findElements(element.props?.children, match),
  ];
}
test("one and multiple document touch handlers update independent drafts without submitting or losing other files", () => {
  let settings = [
      { print_option_id: "", copies: "1" },
      { print_option_id: "", copies: "1" },
    ],
    submissions = 0;
  const element = () =>
    web.GuidedOrder({
      ...props,
      settings,
      onSubmit() {
        submissions++;
      },
      onSetting(index, patch) {
        settings = settings.map((draft, i) =>
          i === index ? { ...draft, ...patch } : draft,
        );
      },
    });
  const click = (index, text) => {
    const row = findElements(element(), (node) => node.type === "article")[
      index
    ];
    const button = findElements(
      row,
      (node) => node.type === "button" && node.props.children === text,
    )[0];
    assert.ok(button, text);
    button.props.onClick();
  };
  click(0, "A4");
  click(0, "Black & white");
  click(0, "Single sided");
  click(1, "A3");
  click(1, "Colour");
  click(1, "Double sided");
  const rows = findElements(element(), (node) => node.type === "article");
  findElements(
    rows[0],
    (node) => node.type === "input" && node.props.type === "number",
  )[0].props.onChange({ target: { value: "3" } });
  findElements(
    rows[1],
    (node) => node.type === "input" && node.props.type === "number",
  )[0].props.onChange({ target: { value: "2" } });
  assert.deepEqual(
    settings.map((draft) => [draft.print_option_id, draft.copies]),
    [
      [options[0].id, "3"],
      [options[1].id, "2"],
    ],
  );
  assert.equal(submissions, 0);
  const form = element();
  form.props.onSubmit({ preventDefault() {} });
  assert.equal(submissions, 1);
});
test("retry references retain only unuploaded quarantined files and release uploaded, rejected and deleted bytes", () => {
  const map = { a, b, c: a, d: b, e: a };
  const docs = [
    { id: "a", uploaded: false, status: "quarantined" },
    { id: "b", uploaded: true, status: "quarantined" },
    { id: "c", uploaded: true, status: "validated" },
    { id: "d", uploaded: false, status: "rejected" },
    { id: "e", uploaded: false, status: "deleted" },
  ];
  assert.deepEqual(web.retainRetryFiles(map, docs), { a });
  assert.equal(Object.keys(map).length, 5);
});
test("library is honest about pending account reuse and stores no permanent guest documents or passwords", () => {
  const html = renderToStaticMarkup(
    React.createElement(web.DocumentLibrary, {
      files: [a],
      lang: "en",
      busy: false,
      onContinue() {},
      onRemove() {},
    }),
  );
  assert.match(html, /Personal library awaits a secure connection/);
  assert.match(html, /No account or permanent storage is simulated/);
  assert.match(html, /Temporary selection for the current order/);
  assert.match(html, /Create order with this selection/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Account sign-in · pending/);
  assert.doesNotMatch(html, /type="password"|<img|<iframe|Download/);
});
test("untrusted names are escaped and the complete single sheet remains available in Spanish and English", () => {
  for (const lang of ["es", "en"]) {
    const html = render({
      lang,
      files: [{ ...a, name: "<script>alert(1)</script>.pdf" }],
      settings: [props.settings[0]],
    });
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /order-steps|aria-current="step"/);
    assert.match(html, /type="file"/);
    assert.match(html, /type="datetime-local"/);
    assert.match(html, /type="submit">GO/);
  }
});
