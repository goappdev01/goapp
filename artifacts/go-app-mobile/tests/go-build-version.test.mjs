import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load, React, createRoot, document, settle } = createRequire(import.meta.url)("./helpers/unified-note-fixture.cjs");
const SHA = "1234567890abcdef1234567890abcdef12345678";
const authorized = { userId: "authorized-admin", allowed: true, level: "owner", permissions: ["admin.access"], checking: false, unavailable: false };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

async function fixture({ access = authorized, lang = "es", info = {}, clipboard = async () => true } = {}) {
  const handlers = new Map(), writes = [], timers = new Map(); let timerId = 0;
  const host = name => props => {
    if (props.testID) handlers.set(props.testID, props);
    const children = typeof props.children === "function" ? props.children({ pressed: false }) : props.children;
    return React.createElement("div", { "data-testid": props.testID, "data-native": name }, children);
  };
  const native = { Text: host("Text"), View: host("View"), Pressable: host("Pressable"), ActivityIndicator: host("ActivityIndicator"),
    Alert: { alert() { throw Error("No generic alert expected"); } }, StyleSheet: { create: x => x } };
  const pressable = load("components/ui/GoPressable.tsx", { "react-native": native, "./goPressAction": load("components/ui/goPressAction.ts") });
  const build = { sha: SHA, branch: "codex/development", machine: "PC2", port: 8089, dirty: false, ...info };
  const module = load("components/dev/GoBuildVersion.tsx", {
    "react-native": native, "@expo/vector-icons": { Feather: host("Feather") }, "@/components/ui/GoPressable": pressable,
    "expo-clipboard": { setStringAsync: value => { writes.push(value); return clipboard(value); } },
    "@/lib/__generated__/goBuildInfo": { goBuildInfo: build },
    "@/contexts/LanguageContext": { useLanguage: () => ({ lang }) },
    "@/contexts/GoAdminAccessContext": { useAdminAccess: () => access },
  }, { fetch() { throw Error("The loaded version must not come from a server request"); },
    setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; }, clearTimeout: id => timers.delete(id) });
  const container = document.createElement("div"), root = createRoot(container);
  const find = id => { const visit = node => node.attributes?.["data-testid"] === id ? node : node.childNodes?.map(visit).find(Boolean); return visit(container); };
  const render = async next => { if (next) access = next; await settle(() => root.render(React.createElement(module.GoBuildVersion))); };
  await render();
  return { container, handlers, writes, timers, find, render,
    press: () => settle(() => { const p = handlers.get("go-copy-loaded-sha"); assert.ok(find("go-copy-loaded-sha")); if (!p.disabled) p.onPress({}); }),
    flushTimers: () => settle(() => { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn()); }),
    close: () => settle(() => root.unmount()) };
}

test("ordinary, business, professional, anonymous and pending sessions see only the commercial version", async () => {
  for (const access of [
    { ...authorized, userId: "ordinary", allowed: false }, { ...authorized, userId: "business", allowed: false },
    { ...authorized, userId: "professional", allowed: false }, { ...authorized, userId: null, allowed: false },
    { ...authorized, checking: true }, { ...authorized, unavailable: true }, { ...authorized, userId: null },
  ]) {
    const f = await fixture({ access, info: { dirty: true } });
    try {
      assert.equal(f.find("go-commercial-version").textContent, "V.1");
      assert.equal(f.find("go-admin-build-version"), undefined);
      assert.equal(f.find("go-copy-loaded-sha"), undefined);
      for (const technical of [SHA, "PC2", "8089", "codex/development", "Cambios locales"]) assert.equal(f.container.textContent.includes(technical), false);
      assert.equal(f.writes.length, 0);
    } finally { await f.close(); }
  }
});

test("authorized ADMIN sees the complete bundled SHA and keeps development diagnostics", async () => {
  for (const level of ["owner", "technical"]) for (const dirty of [true, false]) {
    const f = await fixture({ access: { ...authorized, level }, info: { dirty } });
    try {
      assert.equal(f.find("go-commercial-version").textContent, "V.1");
      assert.equal(f.find("go-loaded-sha").textContent, SHA);
      assert.ok(f.container.textContent.includes("8089"));
      assert.equal(f.container.textContent.includes("Cambios locales"), dirty);
      assert.equal(f.handlers.get("go-copy-loaded-sha").accessibilityLabel, "Copiar SHA completo de la versión");
    } finally { await f.close(); }
  }
});

test("copy waits for the real clipboard result, blocks duplicate taps and briefly confirms the full SHA", async () => {
  const pending = deferred(), f = await fixture({ clipboard: () => pending.promise });
  try {
    await settle(() => { const p = f.handlers.get("go-copy-loaded-sha"); p.onPress({}); p.onPress({}); });
    assert.deepEqual(f.writes, [SHA]);
    assert.equal(f.find("go-version-copy-notice"), undefined);
    assert.equal(f.handlers.get("go-copy-loaded-sha").disabled, true);
    await settle(() => pending.resolve(true));
    assert.equal(f.find("go-version-copy-notice").textContent, "Versión copiada");
    assert.equal(f.handlers.get("go-copy-loaded-sha").disabled, false);
    await f.flushTimers();
    assert.equal(f.find("go-version-copy-notice"), undefined);
  } finally { await f.close(); }
});

test("failed or denied clipboard writes never report success and can be retried", async () => {
  for (const first of [false, new Error("clipboard denied")]) {
    let attempt = 0;
    const f = await fixture({ clipboard: async () => { if (attempt++ === 0) { if (first instanceof Error) throw first; return first; } return true; } });
    try {
      await f.press();
      assert.equal(f.find("go-version-copy-notice").textContent, "No se pudo copiar. Vuelve a intentarlo.");
      assert.equal(f.container.textContent.includes("Versión copiada"), false);
      await f.press();
      assert.equal(f.find("go-version-copy-notice").textContent, "Versión copiada");
      assert.deepEqual(f.writes, [SHA, SHA]);
    } finally { await f.close(); }
  }
});

test("permission loss or account change removes diagnostics immediately and clears pending copy feedback", async () => {
  const pending = deferred(), f = await fixture({ clipboard: () => pending.promise });
  try {
    await f.press();
    await f.render({ ...authorized, userId: "ordinary-user", allowed: false });
    assert.equal(f.find("go-admin-build-version"), undefined);
    assert.equal(f.container.textContent.includes(SHA), false);
    await settle(() => pending.resolve(true));
    assert.equal(f.find("go-version-copy-notice"), undefined);
    await f.render({ ...authorized, userId: "another-admin" });
    assert.equal(f.find("go-loaded-sha").textContent, SHA);
    assert.equal(f.find("go-version-copy-notice"), undefined);
    await f.press();
    assert.equal(f.find("go-version-copy-notice").textContent, "Versión copiada");
    await f.render({ ...authorized, checking: true });
    assert.equal(f.find("go-admin-build-version"), undefined);
    assert.equal(f.timers.size, 0);
  } finally { await f.close(); }
});

test("unverified or malformed revisions are never offered as a copied SHA", async () => {
  for (const sha of ["unavailable", "1234567", "incorrect-version"]) {
    const f = await fixture({ info: { sha } });
    try {
      assert.equal(f.find("go-loaded-sha").textContent, "Revisión sin verificar");
      assert.equal(f.find("go-copy-loaded-sha"), undefined);
      assert.equal(f.writes.length, 0);
    } finally { await f.close(); }
  }
});

test("English accessibility and feedback use the existing language preference", async () => {
  const f = await fixture({ lang: "en" });
  try {
    assert.ok(f.container.textContent.includes("GO version"));
    assert.equal(f.handlers.get("go-copy-loaded-sha").accessibilityLabel, "Copy full version SHA");
    await f.press();
    assert.equal(f.find("go-version-copy-notice").textContent, "Version copied");
  } finally { await f.close(); }
  assert.equal(f.timers.size, 0);
});
