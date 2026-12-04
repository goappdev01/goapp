import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canNavigateGoImprimirDemo, getGoImprimirDemoOrigin, verifyGoImprimirDemoHost,
} from "../components/imprimir/goImprimirDemoAccess.ts";

const origin = "https://demo.team.ts.net";
test("la demo requiere desarrollo y un origen Tailscale HTTPS sin credenciales", () => {
  assert.equal(getGoImprimirDemoOrigin(origin, true), origin);
  assert.equal(getGoImprimirDemoOrigin(origin + ":8443/", true), origin + ":8443");
  assert.equal(getGoImprimirDemoOrigin(origin, false), null);
  for (const input of [
    undefined, "", "http://demo.team.ts.net", "https://demo.example.invalid",
    "https://demo.team.ts.net.example.invalid", "https://user:pass@demo.team.ts.net",
    origin + ":8080", origin + "/imprimir", origin + "?clave=1", origin + "/#test",
  ]) assert.equal(getGoImprimirDemoOrigin(input, true), null, input);
});

test("la navegación queda dentro del módulo en el origen de ensayo", () => {
  for (const path of ["/imprimir", "/imprimir/demo-opciones", "/imprimir/demo-opciones/panel"]) {
    assert.equal(canNavigateGoImprimirDemo(origin + path, origin), true, path);
  }
  for (const address of [
    origin + "/admin", origin + "/imprimir/../admin", origin + "/imprimir/%2e%2e/admin", origin + "/imprimir-v1",
    "https://another.team.ts.net/imprimir/demo-opciones", "file:///test", "mailto:example@example.invalid",
    "https://test:privado@demo.team.ts.net/imprimir", "about:blank",
  ]) assert.equal(canNavigateGoImprimirDemo(address, origin), false, address);
});

test("el marcador de ensayo debe venir del destino esperado sin credenciales de GO APP", async (t) => {
  const marker = "GO Imprimir V2 · Orden 24 · demostracion sintetica";
  const expected = origin + "/demo/salud";
  const controller = new AbortController();
  const response = { ok: true, url: expected, text: async () => marker };
  const fetch = t.mock.method(globalThis, "fetch", async () => response);
  assert.equal(await verifyGoImprimirDemoHost(origin, controller.signal), true);
  assert.deepEqual(fetch.mock.calls[0].arguments, [expected, {
    signal: controller.signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
  }]);
  response.url = "https://another.team.ts.net/demo/salud";
  assert.equal(await verifyGoImprimirDemoHost(origin, controller.signal), false);
  response.url = expected;
  response.text = async () => "otro servicio";
  assert.equal(await verifyGoImprimirDemoHost(origin, controller.signal), false);
});
