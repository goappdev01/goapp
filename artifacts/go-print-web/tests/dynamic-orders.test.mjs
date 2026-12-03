import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.resolve("react-dom/server")), React = require("react");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = await mkdtemp(path.join(root, ".cache/go-print-dynamic-tests-"));
after(() => rm(dir, { recursive: true, force: true }));
await build({ stdin: { contents: 'export * from "./src/order-overview";export * from "./src/order-access";export * from "./src/session-orders";export * from "./src/orbital-layout";export * from "./src/orbital";export * from "./src/client-actions";export * from "./src/orbit-model";export * from "./src/api";', loader: "tsx", resolveDir: path.join(root, "artifacts/go-print-web") }, outfile: path.join(dir, "test.mjs"), bundle: true, platform: "node", format: "esm", jsx: "automatic", alias: { "@workspace/api-zod/go-print": path.join(root, "lib/api-zod/src/go-print/index.ts") }, plugins: [{ name: "single-react", setup(b) { b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(require.resolve(a.path)).href, external: true })); } }] });
const m = await import(pathToFileURL(path.join(dir, "test.mjs")));
const render = (C, props) => renderToStaticMarkup(React.createElement(C, props));
const business = "11111111-1111-4111-8111-111111111111", other = "33333333-3333-4333-8333-333333333333";
const access = { business, order: "22222222-2222-4222-8222-222222222222", token: "a".repeat(43), control: "b".repeat(43), pickup: "A123B456C789D012", lang: "es" };
const order = { id: access.order, status: "recibido", requested_deadline_at: null, proposed_deadline_at: null, confirmed_deadline_at: null, quote_status: "none", price_minor: null, currency: "EUR", payment_method: "in_store", version: 1, fulfilment_mode: "immediate" };
const record = { access, order, documents: [], immediate: null, label: "Prueba.pdf", observed_at: 500 };
function storage() { const data = new Map(); return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }; }
function nav(tree, path = []) { return { path, node: m.orbitAt(tree, path), orbits: m.orbitChildren(tree, path), depth: path.length, trail: [tree, ...path.map((_, i) => m.orbitAt(tree, path.slice(0, i + 1)))], open() {}, back() {}, home() {}, jump() {} }; }

test("empty session has only GO and Documents; first/last document shows/hides the three editors", () => {
  assert.deepEqual(m.clientOrbitIds(0, []), ["documents"]);
  for (const count of [1, 2, 5]) assert.deepEqual(m.clientOrbitIds(count, []), ["documents", "options", "copies", "review"]);
  assert.deepEqual(m.clientOrbitIds(0, []), ["documents"]);
});
test("Tracking needs a verified order; Collection needs an outstanding collection, never an immediate or closed order", () => {
  assert.deepEqual(m.clientOrbitIds(0, [order]), ["documents", "tracking"]);
  for (const status of ["recibido", "aceptado", "en_produccion", "preparado"])
    assert.deepEqual(m.clientOrbitIds(0, [{ ...order, fulfilment_mode: "collection", status }]), ["documents", "deadline", "tracking"]);
  for (const status of ["entregado", "rechazado", "cancelado"])
    assert.deepEqual(m.clientOrbitIds(0, [{ ...order, fulfilment_mode: "collection", status }]), ["documents", "tracking"]);
});
test("legacy collection links retain pickup visibility and requested/confirmed dates without changing API contracts", () => {
  const legacy = { ...order, fulfilment_mode: undefined, requested_deadline_at: "2026-10-19T10:00:00Z" };
  assert.equal(m.needsCollection(legacy), true);
  assert.equal(m.needsCollection({ ...legacy, requested_deadline_at: null }), false);
  const html = render(m.OrderCards, { items: [{ id: legacy.id, order: legacy }], lang: "es", timezone: "Europe/Madrid", shop: "Esta imprenta", onOpen() {} });
  assert.match(html, /Solicitado/); assert.match(html, /Horario pendiente de confirmar/);
});
test("actual server order dates survive tracking refresh; missing or malformed dates are never invented", () => {
  assert.equal(m.retainOrderDates(order).created_at, undefined);
  assert.equal(m.retainOrderDates(order, { ...order, created_at: "invalid" }).created_at, undefined);
  assert.equal(m.retainOrderDates(order, { ...order, created_at: "2026-10-18T10:00:00Z" }).created_at, "2026-10-18T10:00:00Z");
});
test("dynamic shell removes unavailable buttons from the DOM, while retaining internal private/order routes", () => {
  const tree = m.clientActionTree(["black_white"], false);
  for (const [docs, orders] of [[0, []], [1, []], [0, [order]], [2, [{ ...order, fulfilment_mode: "collection" }]]]) {
    const visible = m.clientOrbitIds(docs, orders);
    const html = render(m.OrbitalShell, { lang: "es", audience: "client", title: "", navigation: nav(tree), visibleOrbitIds: visible, onNewOrder() {} });
    assert.deepEqual([...html.matchAll(/data-orbit="([^"]+)"/g)].map(x => x[1]), visible);
    assert.match(html, /class="go-core/);
    assert.doesNotMatch(html, /<form|textarea|type="number"/);
  }
  for (const path of [["tracking", "status"], ["deadline", "quote"], ["review", "collection_prepare"]]) assert.equal(m.orbitAt(tree, path).id, path.at(-1));
});
test("one to six satellites have compact bounds, no overlaps, and no reserved holes at mobile/tablet/desktop widths", () => {
  for (const width of [230, 270, 351, 366, 406, 420]) for (let n = 1; n <= 6; n++) {
    const layout = m.clientOrbitLayout(n);
    assert.equal(layout.points.length, n);
    const circles = [{ x: 0, y: 0, r: .1825 }, ...layout.points.map(p => ({ x: p.x * .335, y: p.y * .335, r: .15 }))];
    for (const a of circles) {
      assert.ok((a.y + layout.originY - a.r) * width > -1e-7);
      assert.ok((a.y + layout.originY + a.r) * width <= layout.height * width + 1e-7);
      assert.ok(Math.abs(a.x) + a.r <= .5);
      for (const b of circles) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r, `overlap with ${n} satellites`);
    }
    assert.ok(Math.abs(Math.max(...circles.map(a => a.y + layout.originY + a.r)) - layout.height) < 1e-9);
  }
  assert.ok(m.clientOrbitLayout(1).height < m.clientOrbitLayout(6).height);
});
test("current documents offer their own options without adding a second upload or confirmation form", () => {
  const html = render(m.ClientDocuments, { files: [{ name: "Uno.pdf" }, { name: "Dos.pdf" }], index: 1, lang: "es", onSelect() {}, onRemove() {}, onAdd() {}, onOptions() {} });
  assert.equal((html.match(/>Opciones</g) ?? []).length, 2);
  assert.match(html, /aria-pressed="true">Dos.pdf/);
  assert.doesNotMatch(html, /type="submit"|textarea|Biblioteca|Históricos/);
});
test("a shop without published modalities shows the real blocking condition instead of an empty editor or inert orbit", () => {
  const html = render(m.ClientOptions, { files: [{ name: "Uno.pdf" }], index: 0, settings: [{ print_option_id: "", copies: "1" }], lang: "es", busy: false, options: [], products: null, onSelect() {}, onSetting() {} });
  assert.match(html, /no tiene modalidades de impresión disponibles/);
  assert.doesNotMatch(html, /<fieldset|<form|type="file"|type="submit"/);
});
test("collection creation is in Review, not in an empty Collection list, and never duplicates confirmation GO", () => {
  const html = render(m.ClientReview, { files: [{ name: "Uno.pdf", size: 1, type: "application/pdf" }], settings: [{ print_option_id: "", copies: "1" }], options: [], products: null, shop: { max_copies: 100 }, controller: { view: null, items: {}, preparing: false, sending: false }, lang: "es", onOptions() {}, onCollection() {}, canCreateCollection: true });
  assert.match(html, /Preparar pedido para recoger/);
  assert.equal((html.match(/>GO</g) ?? []).length, 1);
  assert.doesNotMatch(html, /datetime-local|Subir archivo/);
});
test("active orders precede historical ones and actual server dates sort newest first inside each section", () => {
  const a = { id: "a", order: { ...order, created_at: "2026-10-10T10:00:00Z" } }, b = { id: "b", order: { ...order, created_at: "2026-10-18T10:00:00Z" } };
  const c = { id: "c", order: { ...order, status: "entregado", created_at: "2026-10-19T10:00:00Z" } };
  assert.deepEqual(m.orderedOverview([c, a, b], "es").map(x => x.id), ["b", "a", "c"]);
});
test("mixed queue outcomes and completed queue outcomes never claim a document was physically printed or collected", () => {
  const item = { id: order.id, order, immediate: { jobs: [{ state: "completed" }, { state: "processing" }] } };
  assert.equal(m.orderState(item, "es").group, "preparing");
  item.immediate.jobs[1].state = "completed";
  const state = m.orderState(item, "es"); assert.equal(state.history, true); assert.match(state.label, /cola/); assert.doesNotMatch(state.label, /Impreso|Entregado/);
  item.immediate.jobs[0].state = "uncertain"; assert.equal(m.orderState(item, "es").tone, "attention");
});
test("professional group colours and text distinguish actual pending, preparation, ready, completed and cancelled states", () => {
  for (const [status, group] of [["recibido", "pending"], ["en_produccion", "preparing"], ["preparado", "ready"], ["entregado", "finished"], ["cancelado", "cancelled"]])
    assert.equal(m.orderState({ id: order.id, order: { ...order, fulfilment_mode: "collection", status } }, "es").group, group);
});
test("client and professional cards show real modes/dates/state, escape names and never show UUIDs, grants or code fields", () => {
  for (const staff of [false, true]) for (const lang of ["es", "en"]) {
    const html = render(m.OrderCards, { items: [{ id: order.id, title: "<img>.pdf", order: { ...order, fulfilment_mode: "collection", requested_deadline_at: "2026-10-19T10:00:00Z" } }], lang, timezone: "Europe/Madrid", shop: "Empresa de prueba", staff, onOpen() {} });
    assert.match(html, /&lt;img&gt;.pdf/); assert.match(html, /Empresa de prueba/); assert.match(html, /state-pending/);
    assert.match(html, lang === "es" ? /Horario pendiente de confirmar/ : /Time awaiting confirmation/);
    for (const secret of [order.id, access.token, access.control, access.pickup]) assert.ok(!html.includes(secret));
    assert.doesNotMatch(html, /<input|<textarea|<form|<img/);
  }
});
test("no orders yields no empty client lists or fictitious delivery modes", () => {
  assert.equal(render(m.OrderCards, { items: [], lang: "es", timezone: "Europe/Madrid", shop: "", onOpen() {} }), "");
  const html = render(m.OrderCards, { items: [{ id: order.id, order }], lang: "es", timezone: "Europe/Madrid", shop: "Esta imprenta", onOpen() {} });
  assert.doesNotMatch(html, /domicilio|reparto|Confirmado|Solicitado/);
});
test("guest access cache stores no order metadata, prices, document contents or document history", () => {
  const store = storage(); m.cacheOrderAccesses(store, "demo", business, [record], 1000);
  const text = [...store.data.values()][0];
  assert.doesNotMatch(text, /Prueba.pdf|documents|price_minor|status|observed_at|label/);
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", business, 2000), [access]);
});
test("guest access cache is scoped to the establishment and tab, bounded, malformed-safe and expires without extending on refresh", () => {
  const store = storage(); m.cacheOrderAccesses(store, "demo", business, [record], 1000);
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", other, 2000), []);
  assert.deepEqual(m.cachedOrderAccesses(store, "other-shop", business, 2000), []);
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", business, 999), []);
  m.cacheOrderAccesses(store, "demo", business, [record], 1000 + 3600000);
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", business, 1000 + 24 * 3600000), []);
  store.data.set([...store.data.keys()][0], "not-json");
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", business), []);
  m.cacheOrderAccesses(store, "demo", business, [], 2000); assert.equal(store.data.size, 0);
});
test("a forged cache entry cannot inject a grant from another business", () => {
  const store = storage(); m.cacheOrderAccesses(store, "demo", business, [record], 1000);
  const key = [...store.data.keys()][0]; store.data.set(key, store.data.get(key).replace(business, other));
  assert.deepEqual(m.cachedOrderAccesses(store, "demo", business, 2000), []);
});
test("unconfirmed saved grants can survive an offline refresh without showing cached metadata or overriding the current grant", () => {
  const store = storage(), read = { ...access, control: undefined, pickup: undefined };
  m.cacheOrderAccesses(store, "demo", business, [{ access: read }, { access }], 1000);
  const restored = m.cachedOrderAccesses(store, "demo", business, 2000);
  assert.equal(restored.length, 1); assert.equal(restored[0].control, undefined);
  assert.doesNotMatch([...store.data.values()][0], /Prueba.pdf|price_minor|documents/);
});
test("restoring a guest order always authorises the exact order on the server, never enumerating a business queue", async () => {
  const calls = [], send = async (path, options) => { calls.push({ path, options }); return path.includes("/immediate/") ? { order, jobs: [] } : { order, documents: [] }; };
  const result = await m.verifySessionOrder(access, business, send);
  assert.equal(result.order.id, access.order); assert.equal(calls.length, 2);
  assert.ok(calls.every(c => c.path.includes(access.order) && c.options.headers["X-GO-Print-Token"] === access.token));
  assert.ok(calls.every(c => !c.path.endsWith("/orders")));
  await assert.rejects(m.verifySessionOrder(access, other, send), e => e.status === 403); assert.equal(calls.length, 2);
});
test("invalid, revoked or expired server grants are rejected, not recovered using an administrative identity", async () => {
  for (const status of [401, 403, 404, 410]) {
    const error = new m.ApiError("PRINT_ORDER_NOT_FOUND", status);
    await assert.rejects(m.verifySessionOrder(access, business, async () => { throw error; }), e => e === error);
    assert.equal(m.deniedOrderAccess(error), true);
  }
  assert.equal(m.deniedOrderAccess(new m.ApiError("REQUEST_FAILED", 503)), false);
});
test("server responses with another order cannot contaminate the restored history", async () => {
  await assert.rejects(m.verifySessionOrder(access, business, async () => ({ order: { ...order, id: "wrong" }, documents: [] })), e => e.status === 403);
});
test("late history replies cannot replace a newer order version or transfer state across businesses", () => {
  const current = [{ ...record, order: { ...order, version: 3 } }];
  assert.deepEqual(m.mergeKnownOrders(current, record), current);
  const next = m.mergeKnownOrders(current, { ...record, access: { ...access, business: other } });
  assert.equal(next.length, 2); assert.equal(next[1].order.version, 3);
});
test("private QR opens the scoped order using an opaque read grant in the fragment, without account/control/pickup credentials", () => {
  const url = new URL(m.orderQrLink(access, "https://go.example", "demo"));
  assert.equal(url.search, ""); assert.equal(url.pathname, "/imprimir/demo");
  const read = m.parsePrivateLink(url.hash); assert.equal(read.order, access.order);
  assert.equal(read.token, access.token); assert.equal(read.control, undefined); assert.equal(read.pickup, undefined);
  assert.ok(!url.href.includes(access.control) && !url.href.includes(access.pickup));
});
test("recovery actions never render private tokens, technical IDs, editable link fields or a fake account library", () => {
  const html = render(m.OrderAccessActions, { access, slug: "demo", lang: "es" });
  assert.match(html, /Guardar o compartir acceso/); assert.match(html, /Copiar acceso privado/);
  for (const secret of [access.order, access.token, access.control, access.pickup]) assert.ok(!html.includes(secret));
  assert.doesNotMatch(html, /<input|<textarea|<form|Biblioteca/);
});
test("fragment navigation is scrubbed immediately and professional logout clears tab-scoped guest accesses", async () => {
  const main = await readFile(path.join(root, "artifacts/go-print-web/src/main.tsx"), "utf8");
  const history = await readFile(path.join(root, "artifacts/go-print-web/src/session-orders.ts"), "utf8");
  assert.match(main, /hashchange/); assert.match(main, /history.replaceState\(null, "", location.pathname\)/);
  assert.match(main, /go-print-session-cleared/); assert.match(history, /go-print-session-cleared/);
  assert.doesNotMatch(history, /localStorage|customer_id|Authorization:|Bearer/);
});
