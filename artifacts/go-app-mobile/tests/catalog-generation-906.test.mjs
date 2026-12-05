import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "../../api-server/node_modules/esbuild/lib/main.js";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { outputFiles: [bundle] } = await build({
  entryPoints: ["../../lib/api-zod/src/index.ts"], bundle: true, format: "esm", platform: "node", write: false,
});
const work = mkdtempSync(join(tmpdir(), "go-906-contracts-"));
after(() => rmSync(work, { recursive: true, force: true }));
const artifact = join(work, "contracts.mjs");
writeFileSync(artifact, bundle.contents);
const contracts = await import(pathToFileURL(artifact));
function load(file, imports) {
  const box = { exports: {}, Date, Error, setTimeout, URL, require(name) {
    if (name === "@workspace/api-zod") return contracts;
    if (name in (imports ?? {})) return imports[name];
    throw Error("Unexpected import " + name);
  } };
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(compiled.outputText, box);
  return box.exports;
}
const { createCatalogueGenerationRepository: repository } = load("data/catalogGeneration.ts");
const examples = load("data/goVisualExamples.ts");
const { simulateNailCatalogue } = load("data/catalogGenerationDemo.ts", { "./goVisualExamples": examples });

const owner = "10000000-0000-4000-8000-000000000001";
const target = { scope: { kind: "owner-document", ownerUserId: owner, documentKey: "legacy", businessId: "demo_business_" + owner }, activity: "unas", businessName: "GO UÑAS prueba" };
const canonical = value => JSON.parse(JSON.stringify(value));
function fixture(engine = simulateNailCatalogue) {
  let allowed = true, occupied = false, rejectStorage = false;
  const rows = new Map(), writes = [];
  const storage = {
    getItem: async key => rows.get(key) ?? null,
    setItem: async (key, value) => {
      if (rejectStorage) throw Error("Almacenamiento interrumpido");
      writes.push(value); rows.set(key, value);
    },
  };
  const auth = async empty => {
    if (!allowed) throw Error("ADMIN revocado");
    if (empty && occupied) throw Error("Empresa con catálogo");
  };
  const repo = (id = target) => repository(storage, id, auth, engine);
  return { repo, storage, rows, writes, deny() { allowed = false; }, fill() { occupied = true; }, storageFailure(value) { rejectStorage = value; } };
}
const run = (store, signal = new AbortController().signal, phases = []) => store.generate(signal, phase => phases.push(phase));
const exampleFor = draft => ({ ...draft, id: "nails", label: "Nails", demo: true, templateRevision: 1, resources: new Set(),
  items: draft.items.map(item => ({ ...item, businessId: draft.catalog.scope.businessId })) });

test("empty owned DEMO receives one complete, scoped and editable GO VISUAL draft", async () => {
  const f = fixture(), store = f.repo(), phases = [];
  assert.equal(await store.load(), null);
  const completed = await run(store, undefined, phases);
  assert.deepEqual(phases, ["research", "generation", "validation", "storage"]);
  assert.equal(completed.status, "ready");
  assert.equal(completed.draft.items.length, 26);
  assert.equal(completed.draft.document.zones.length, 20);
  assert.equal(completed.draft.document.groups.find(group => group.id === "product").min, 1);
  assert.equal(completed.draft.items.filter(item => item.kind === "product").length, 2);
  assert.ok(completed.draft.items.every(item => item.private));
  assert.equal(completed.usage.generation.calls, 0);
  assert.equal(completed.usage.generation.inputTokens, null);
  assert.equal(completed.draft.catalog.scope.businessId, target.scope.businessId);
  assert.deepEqual(canonical(await f.repo().load()), canonical(completed));
  const before = f.writes.length;
  assert.equal((await run(f.repo())).id, completed.id);
  assert.equal(f.writes.length, before);
});

test("uses existing selection, rule and cloning engines and preserves catalog edits on reopen", async () => {
  const f = fixture(), store = f.repo(), done = await run(store);
  const { document, catalog } = done.draft;
  const invalid = { ...done.selection, zones: [{ zoneId: "nail-0", offerMembershipIds: ["offer-design-french"] }] };
  assert.equal(contracts.inspectGoVisualSelection(document, invalid, catalog).readyForQuote, false);
  const valid = { ...done.selection, zones: [{ zoneId: "nail-0", offerMembershipIds: ["offer-product-gel", "offer-design-french"] }] };
  const copied = contracts.cloneGoVisualSelection(document, valid, catalog, "nail-0", ["nail-1"]);
  assert.equal(examples.goVisualExamplePreview(exampleFor(done.draft), copied).selectedTargets, 2);
  const first = await store.saveVisual(done.revision, document, copied);
  const editor = store.editor, base = await editor.read();
  const item = base.items.find(item => item.id === "hand-care");
  const command = { expectedRevision: base.graph.revision, catalogToken: base.catalogToken, requestId: "b2e8b866-2329-4cfd-8c5f-d14f63f3c3b9",
    graph: base.graph, changes: [{ ...item, name: "Manicura ajustada", duration: 40, price: 20 }] };
  await editor.save(base, command);
  const reopened = await f.repo().load();
  assert.equal(reopened.draft.items.find(item => item.id === "hand-care" && item.name === "Manicura ajustada").price, 20);
  assert.equal(reopened.selection.zones.length, 2);
  assert.equal(reopened.draft.document.catalogRevision, base.graph.revision + 1);
  await assert.rejects(store.saveVisual(first.revision, document, copied), /cambió/);
});

test("parallel generation and cancellation preserve a single recoverable job ID", async () => {
  let reached, release;
  const ready = new Promise(resolve => reached = resolve);
  let hold = true;
  const f = fixture(async (target, report, signal) => {
    if (hold) { await report("research"); reached(); await new Promise(resolve => release = resolve); }
    return simulateNailCatalogue(target, report, signal);
  });
  const control = new AbortController(), first = run(f.repo(), control.signal);
  await ready;
  await assert.rejects(run(f.repo()), /Ya hay una operación/);
  control.abort(); release();
  await assert.rejects(first, /cancelada/);
  const cancelled = await f.repo().load();
  assert.equal(cancelled.status, "cancelled"); assert.equal(cancelled.draft, undefined);
  hold = false;
  const resumed = await run(f.repo());
  assert.equal(resumed.id, cancelled.id);
  assert.equal(resumed.status, "ready");
});

test("rejects company overwrite, account revocation, tampered references and corrupted records", async () => {
  const documentKey = "10000000-0000-4000-8000-000000000002";
  const other = { ...target, scope: { ...target.scope, documentKey, businessId: "demo_business_" + owner + "_" + documentKey } };
  const f = fixture(), original = await run(f.repo());
  assert.equal(await f.repo(other).load(), null);
  f.fill(); await assert.rejects(run(f.repo(other)), /Empresa con catálogo/);
  assert.equal((await f.repo().load()).id, original.id);
  f.deny(); await assert.rejects(f.repo().load(), /ADMIN revocado/);
  const bad = fixture(async (...args) => {
    const draft = await simulateNailCatalogue(...args);
    draft.document.zones[0].resourceId = "unverified-resource";
    return draft;
  });
  await assert.rejects(run(bad.repo()), /VISUAL_RESOURCE_UNVERIFIED/);
  const [key] = bad.rows.keys(); bad.rows.set(key, "{bad");
  await assert.rejects(bad.repo().load(), /sin sobrescribir/);
  assert.equal(bad.rows.get(key), "{bad");
});

test("write errors leave no confirmed catalogue and can be retried", async () => {
  const f = fixture();
  f.storageFailure(true);
  await assert.rejects(run(f.repo()), /Almacenamiento interrumpido/);
  assert.equal(await f.repo().load(), null);
  f.storageFailure(false);
  assert.equal((await run(f.repo())).status, "ready");
});

test("ADMIN opens the workspace, generates from an empty DEMO and sees the same twenty visual zones", async () => {
  const life = require("./helpers/react-lifecycle.cjs");
  const { React, createRoot, document, rn, native } = life;
  const { load: evaluate } = require("./helpers/unified-note-fixture.cjs");
  const f = fixture();
  const buttons = new Map(), config = { subId: "unas", businessName: "GO UÑAS prueba", services: [] };
  const demo = { ownerUserId: owner, businessId: target.scope.businessId, documentKey: "legacy", getSnapshot: () => ({ config }) };
  let granted = false, presentedCanvas;
  const host = ({ children, accessibilityLabel, testID, onPress, disabled }) => {
    if (accessibilityLabel || testID) buttons.set(accessibilityLabel || testID, { onPress, disabled });
    return React.createElement("button", null, children);
  };
  const { CatalogueGenerationScreen } = evaluate("components/catalog/CatalogueGenerationScreen.tsx", {
    "react-native": { ...rn, AppState: { currentState: "active" }, ActivityIndicator: native("ActivityIndicator"), useWindowDimensions: () => ({ width: 390, height: 844 }) },
    "@react-native-async-storage/async-storage": { __esModule: true, default: f.storage },
    "expo-router": { router: { canGoBack: () => true, back() {} } },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "@/contexts/GoViewContext": { useGoView: () => ({ isAdminView: true }) },
    "@/contexts/GoAdminAccessContext": { useAdminAccess: () => ({ userId: owner, isOwner: granted }) },
    "@/contexts/OwnerBusinessDemoContext": { useOwnerBusinessDemo: () => ({ demo, config, loaded: true }) },
    "@/components/ui/GoPressable": { GoPressable: host },
    "@/components/ui/GoCloseButton": { GoCloseButton: host },
    "@/components/empresa/CatalogUniversalEditor": { CatalogUniversalEditorScreen: () => null },
    "@/data/adminAccess": { getAdminAccess: async () => ({ userId: owner, level: "owner", allowed: granted }) },
    "@/data/catalogGeneration": { createCatalogueGenerationRepository: repository },
    "@/data/catalogGenerationDemo": { simulateNailCatalogue },
    "@/data/goVisualExamples": examples,
    "./GoVisualCanvas": { GoVisualCanvas: props => { presentedCanvas = props; return React.createElement("div", null, props.document.surface.name); } },
    "./GoVisualExampleSurface": { GoVisualExampleSurface: () => null },
  }, { AbortController });
  const element = document.createElement("div"), root = createRoot(element);
  const render = () => root.render(React.createElement(CatalogueGenerationScreen));
  try {
    await React.act(async () => render());
    assert.match(element.textContent, /acceso ADMIN propietario/);
    assert.equal(f.writes.length, 0);
    granted = true;
    await React.act(async () => render());
    assert.ok(buttons.get("generate-local-catalogue"));
    await React.act(async () => { await buttons.get("generate-local-catalogue").onPress(); });
    assert.match(element.textContent, /26 fichas.*20 zonas/s);
    assert.equal(presentedCanvas.document.scope.businessId, target.scope.businessId);
    assert.deepEqual(config.services, []);
    assert.equal(presentedCanvas.mode, "client");
  } finally { await React.act(async () => root.unmount()); }
});
