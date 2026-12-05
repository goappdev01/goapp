import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createToolsConversation, persistToolPreferences, toolPreferenceEntries } from "../lib/toolsConversation.ts";
import { createKaiWake } from "../lib/kaiWake.ts";

const initial = {
  size: "estandar", hand: "right", guidance: 5, view: "semana",
  appearance: "mixto", density: "auto", hours: true,
};

function preferences() {
  let prefs = { ...initial };
  let allowed = true;
  let writes = 0;
  const controller = createToolsConversation({
    authorize: async () => allowed,
    read: () => prefs,
    save: async (_, changes, active) => {
      if (!active()) return false;
      writes++;
      prefs = { ...prefs, ...changes };
      return true;
    },
  });
  return { ...controller, current: () => prefs, writes: () => writes,
    deny: () => { allowed = false; }, change: settings => { prefs = { ...prefs, ...settings }; } };
}

test("una petición escrita o transcrita revisa todo y guarda solo con confirmación explícita", async () => {
  const settings = preferences();
  assert.match(await settings.run("Dime mis ajustes"), /Interfaz|interfaz/);
  assert.equal(await settings.run("¿Cuál es el tamaño de la interfaz?"), "Tamaño de interfaz: estándar.");
  const review = await settings.run("Pon la interfaz grande y activa modo zurdo, ajusta el nivel de guía a siete");
  assert.match(review, /Tamaño de interfaz: grande.*Lateralidad: zurdo.*Nivel de guía: 7/);
  assert.match(await settings.run("sí"), /confirmo los ajustes/);
  assert.deepEqual(settings.current(), initial);
  assert.match(await settings.run("Confirmo los ajustes."), /guardados/);
  assert.deepEqual(settings.current(), { ...initial, size: "grande", hand: "left", guidance: 7 });
  assert.match(await settings.run("Confirmo los ajustes"), /No hay ajustes pendientes/);
  assert.equal(settings.writes(), 1);
});

test("centrar GO conserva la lateralidad de base", async () => {
  const settings = preferences();
  assert.match(await settings.run("Pon GO al centro"), /Lateralidad: centrado/);
  assert.match(await settings.run("Confirmo los ajustes"), /guardados/);
  assert.deepEqual(toolPreferenceEntries({ hand: settings.current().hand }), []);
});

test("interpreta los valores de calendario y mantiene las mismas claves de rehidratación", async () => {
  const settings = preferences();
  const review = await settings.run("Pon el calendario en mes, visión nocturna y calendario cada quince minutos y oculta las horas");
  assert.match(review, /mes lineal.*oscuro.*15 minutos.*ocultas/);
  await settings.run("Confirmo los ajustes");
  const { view, appearance, density, hours } = settings.current();
  const entries = toolPreferenceEntries({ view, appearance, density, hours });
  assert.deepEqual(Object.fromEntries(entries), {
    cal_view: "mes_lineal", go_cal_view_mode_v1: "mes_lineal",
    cal_day_night_mode_v1: "oscuro", cal_density: "15min", go_cal_density_v1: "15min",
    cal_show_hours: "false", go_cal_show_hours_v1: "false",
  });
});

test("cancelación, cuenta revocada, valores ambiguos, cierre y cambios concurrentes descartan el borrador", async () => {
  const settings = preferences();
  assert.equal(await settings.run("¿Qué reservas tengo el jueves?"), null);
  assert.match(await settings.run("Pon la interfaz grande y envía un mensaje"), /No pude preparar todos/);
  assert.match(await settings.run("Pon la interfaz grande y pon la interfaz compacta"), /dos valores/);
  await settings.run("activa modo zurdo");
  assert.match(await settings.run("cancela los ajustes"), /cancelados/);
  assert.match(await settings.run("confirmo los ajustes"), /No hay ajustes/);
  await settings.run("activa modo zurdo");
  settings.reset();
  assert.match(await settings.run("confirmo los ajustes"), /No hay ajustes/);
  await settings.run("activa modo zurdo");
  settings.change({ hand: "left" });
  assert.match(await settings.run("confirmo los ajustes"), /cambiaron/);
  await settings.run("activa modo diestro");
  settings.deny();
  assert.match(await settings.run("confirmo los ajustes"), /acceso ADMIN/);
  assert.equal(settings.writes(), 0);
});

test("un guardado verificado puede restaurarse después de fallo parcial o de pérdida de contexto", async () => {
  const values = new Map([["go_ui_scale_v1", "estandar"]]);
  let fault = true;
  const storage = {
    multiGet: async keys => keys.map(key => [key, values.get(key) ?? null]),
    multiSet: async entries => {
      for (const [key, value] of entries) {
        values.set(key, value);
        if (fault && key === "go_handedness_v1") { fault = false; throw Error("offline"); }
      }
    },
    multiRemove: async keys => keys.forEach(key => values.delete(key)),
  };
  const writes = toolPreferenceEntries({ size: "grande", hand: "left" });
  await assert.rejects(persistToolPreferences(storage, writes, () => true), /offline/);
  assert.deepEqual(Object.fromEntries(values), { go_ui_scale_v1: "estandar" });
  let checks = 0;
  assert.equal(await persistToolPreferences(storage, writes, () => ++checks === 1), false);
  assert.deepEqual(Object.fromEntries(values), { go_ui_scale_v1: "estandar" });
  assert.equal(await persistToolPreferences(storage, writes, () => true), true);
  assert.deepEqual(Object.fromEntries(values), { go_ui_scale_v1: "grande", go_handedness_v1: "left" });
});

function simulatedSpeech(t, duration = 10000) {
  const events = [];
  let callbacks;
  let starts = 0;
  let aborts = 0;
  const wake = createKaiWake({
    async start(listeners) { callbacks = listeners; starts++; },
    abort() { aborts++; },
  }, duration);
  t.after(() => wake.stop());
  return {
    wake, events, callbacks: () => callbacks, starts: () => starts, aborts: () => aborts,
    start: () => wake.start({
      started: () => events.push("started"),
      finished: outcome => events.push(outcome),
    }),
  };
}

test("la prueba local solo despierta con la palabra final completa y nunca se rearma", async t => {
  const capture = simulatedSpeech(t);
  await capture.start();
  capture.callbacks().partial("Kai");
  capture.callbacks().started();
  capture.callbacks().ended("Kai ven aquí");
  assert.deepEqual(capture.events, ["started", "other"]);
  assert.equal(capture.starts(), 1);
  await capture.start();
  capture.callbacks().ended("¡Kai!");
  capture.callbacks().ended("Kai");
  assert.deepEqual(capture.events, ["started", "other", "wake"]);
  assert.equal(capture.starts(), 2);
});

test("una parada manual o un vencimiento abortan el reconocedor y descartan resultados atrasados", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const capture = simulatedSpeech(t, 10);
  await capture.start();
  capture.wake.stop();
  capture.callbacks().ended("Kai");
  assert.deepEqual(capture.events, []);
  await capture.start();
  t.mock.timers.tick(10);
  capture.callbacks().ended("Kai");
  assert.deepEqual(capture.events, ["timeout"]);
  assert.equal(capture.aborts(), 4);
});

test("la opción de voz es ADMIN y opt-in, con escucha ligada a Herramientas y estado de aplicación", async () => {
  const [landing, panel, adapter] = await Promise.all([
    readFile(new URL("../app/index.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/herramientas/HerramientasPanel.tsx", import.meta.url), "utf8"),
    readFile(new URL("../hooks/useKaiListening.ts", import.meta.url), "utf8"),
  ]);
  assert.match(landing, /goView\.isAdminView && adminAccess\.allowed && !adminAccess\.checking/);
  assert.match(landing, /await getAdminAccess\(\)/);
  assert.match(landing, /toolsFocused && optionsOpen && !listOpen && !goChatOpen/);
  assert.ok(panel.indexOf("Gestos rápidos IA") < panel.indexOf('accessibilityLabel="Kai escucha"'));
  assert.match(adapter, /EXPO_PUBLIC_GO_KAI_WAKE_PILOT === "true"/);
  assert.match(adapter, /"go_kai_listening_v1:" \+ userId/);
  assert.match(adapter, /if \(state !== "active"\) stop\(\)/);
});
