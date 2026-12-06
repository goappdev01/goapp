import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  createPrintDemoApi, getPrintDemoOrigin, printShopQr,
} from "../components/imprimir/printDemoApi.ts";

test("la integración nativa exige DEV, HTTPS privado y QR de establecimiento sin credenciales", () => {
  const origin = "https://demo.team.ts.net:8443";
  assert.equal(getPrintDemoOrigin(origin, true), origin);
  assert.equal(getPrintDemoOrigin(origin, false), null);
  for (const address of ["https://prod.invalid", "http://demo.team.ts.net", origin + "/imprimir", origin + "?test=1"]) {
    assert.equal(getPrintDemoOrigin(address, true), null);
  }
  assert.equal(printShopQr(origin + "/imprimir/demo-opciones", origin), true);
  assert.equal(printShopQr(origin + "/imprimir/demo-opciones#token=no", origin), false);
  assert.equal(printShopQr("https://else.team.ts.net/imprimir/demo-opciones", origin), false);
});

test("el cliente nativo verifica origen y usa un transporte sin credenciales de GO APP", async () => {
  const origin = "https://demo.team.ts.net";
  let redirected = false;
  const client = createPrintDemoApi(origin, async (url, init) => {
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), null);
    return { ok: true, url: redirected ? "https://other.invalid/demo/salud" : url,
      text: async () => "GO Imprimir V2 · Orden 24 · demostracion sintetica" };
  }, new AbortController().signal);
  await client.checkHost();
  redirected = true;
  await assert.rejects(() => client.checkHost(), /origen distinto/);
});

const origin = process.env.GO_PRINT_DEMO_HTTP;
test("API independiente: PDF, idempotencia, orientación y escala, presupuesto y recepción profesional", { skip: !origin }, async () => {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const api = createPrintDemoApi(origin, fetch, new AbortController().signal);
  await api.checkHost();
  const catalog = await api.loadCatalog();
  const shop = await api.resolveStoreQr(origin + "/imprimir/demo-opciones");
  assert.equal(shop.business, catalog.shop.business_id);
  const option = catalog.options.find(row => row.active && row.options.paper_size === "A4" &&
    row.options.color_mode === "black_white" && row.options.sides === "single");
  const file = await api.sample();
  const settings = { print_option_id: option.id, copies: 1, orientation: "portrait",
    layout: { mode: "fit", scale_percent: 100 }, product_ids: [] };
  const idempotency = randomBytes(32).toString("base64url");
  const draft = await api.create(catalog, [settings, settings], file, idempotency, "es");
  const retry = await api.create(catalog, [settings, settings], file, idempotency, "es");
  assert.equal(retry.order.id, draft.order.id);
  await api.upload(draft, file, 0);
  await api.upload(draft, file, 1);
  const first = await api.prepare(draft, [settings, settings]);
  const before = await api.preview(draft, first, 0);
  const landscape = await api.prepare(draft, [{ ...settings, copies: 2, orientation: "landscape", layout: { mode: "scale", scale_percent: 35 } }, settings]);
  assert.notEqual(first.review.print_result.documents[0].configuration_hash, landscape.review.print_result.documents[0].configuration_hash);
  assert.equal(landscape.price.total_minor, 3 * first.price.total_minor / 2);
  assert.equal(landscape.review.print_result.documents[1].configuration_hash, first.review.print_result.documents[1].configuration_hash);
  assert.notDeepEqual(await api.preview(draft, landscape, 0), before);
  await assert.rejects(() => api.preview(draft, first, 0), /configuración/);
  await assert.rejects(() => api.submit(draft, first), /cambió/);
  const completed = await api.submit(draft, landscape);
  assert.equal(completed.state, "submitted");
  assert.equal((await api.submit(draft, landscape)).order.id, draft.order.id);
  assert.equal((await api.tracking(draft)).order.id, draft.order.id);
  const staff = await api.professionalLogin("profesional@example.invalid", "prueba-ficticia-24");
  const queue = await api.queue(catalog, staff);
  const received = queue.find(item => item.id === draft.order.id);
  assert.ok(received);
  assert.equal((await api.staffOrder(catalog, received, staff)).documents.length, 2);
  await api.logout(staff);
});

test("API independiente: catálogo, foto, consulta, reserva y cancelación con compra cerrada", { skip: !origin }, async () => {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const api = createPrintDemoApi(origin, fetch, new AbortController().signal);
  const catalog = await api.loadCatalog();
  const storefront = await api.storefront(catalog);
  const visible = storefront.products.find(product => product.has_photo && product.fields.available);
  assert.ok(visible);
  assert.ok((await api.photo(visible)).bytes.length);
  const credential = await api.demoCustomer();
  const initial = await api.productActivity(catalog, visible, credential);
  assert.equal(initial.can_purchase, false);
  assert.equal(initial.can_inquire, true);
  const asked = await api.sendProductAction(catalog, visible, credential, { action: "inquire", request_id: randomUUID() });
  assert.equal(asked.activities.at(-1).state, "submitted");
  const command = { action: "reserve", request_id: randomUUID() };
  const reserved = await api.sendProductAction(catalog, visible, credential, command);
  const repeated = await api.sendProductAction(catalog, visible, credential, command);
  assert.deepEqual(repeated.activities, reserved.activities);
  const booking = reserved.activities.at(-1);
  assert.equal(booking.state, "pending");
  const cancelled = await api.sendProductAction(catalog, visible, credential, {
    action: "cancel", request_id: randomUUID(), reservation_id: booking.id, expected_version: booking.version,
  });
  assert.equal(cancelled.activities.find(item => item.id === booking.id).state, "cancelled");
});
