import test from "node:test";
import assert from "node:assert/strict";
import life from "./helpers/react-lifecycle.cjs";
import { instructionReviewResultSchema } from "../../../lib/api-zod/src/instruction-review.ts";

const { React, createRoot, document, evaluate } = life;

function setup(t) {
  const calls = [], copies = [], controls = [], sessionListeners = new Set();
  const host = document.createElement("div"), root = createRoot(host);
  const admin = { userId: "A", allowed: true, checking: false };
  let reply;
  const { BoardInstructionReview } = evaluate("components/boards/BoardInstructionReview.tsx", {
    "react-native": { ...life.rn, AppState: { currentState: "active" } },
    "expo-clipboard": { setStringAsync: async text => { copies.push(text); return true; } },
    "@workspace/api-zod": { instructionReviewResultSchema },
    "@/components/ui/GoPressable": {
      GoPressable: props => { controls.push(props); return React.createElement("div", {}, props.children); },
    },
    "@/contexts/GoAdminAccessContext": { useAdminAccess: () => admin },
    "@/data/adminAccess": { getAdminAccess: async () => ({ ...admin }) },
    "@/lib/authSession": { captureAuthIdentity: async () => ({ userId: admin.userId }), isAuthIdentityCurrent: async () => true },
    "@/lib/centralAssistant": { centralAssistantApi: (...args) => { calls.push(args); return reply(); } },
    "@/lib/sessionEvents": { onSessionChanged: cb => { sessionListeners.add(cb); return () => sessionListeners.delete(cb); } },
  }, { AbortController });
  const button = label => controls.findLast(props => React.Children.toArray(props.children)[0]?.props?.children === label);
  const render = async (instructions, owner = "A") => {
    controls.length = 0;
    await React.act(async () => root.render(React.createElement(BoardInstructionReview, { owner, instructions })));
  };
  const press = async label => { await React.act(async () => { await button(label).onPress(); }); };
  t.after(() => React.act(async () => root.unmount()));
  return { admin, calls, copies, host, button, render, press, setResponse: handler => { reply = handler; }, sessionListeners };
}

test("ADMIN sees preview, copies only after a separate press, and the request excludes unrelated context", async t => {
  const f = setup(t), source = "Lo usaré más tarde.\n\nObjetivo: documentar.";
  const instructions = "Objetivo: documentar.";
  f.setResponse(async () => ({ instructions, removed: 1, charactersSaved: source.length - instructions.length, privacyReview: "none" }));
  await f.render(source, "B");
  assert.doesNotMatch(f.host.textContent, /Revisar instrucciones/);
  f.admin.allowed = false;
  await f.render(source);
  assert.doesNotMatch(f.host.textContent, /Revisar instrucciones/);
  f.admin.allowed = true;
  await f.render(source);
  await f.press("Revisar instrucciones para copiar");
  assert.equal(f.calls[0][0], "A");
  assert.equal(f.calls[0][1], "/instructions/review");
  assert.deepEqual(Object.entries(f.calls[0][2]), [["instructions", source]]);
  assert.match(f.host.textContent, /Objetivo: documentar/);
  assert.deepEqual(f.copies, []);
  await f.press("Copiar texto revisado");
  assert.deepEqual(f.copies, [instructions]);
});

test("credentials block prepared copy and account revocation stops a preview already shown", async t => {
  const f = setup(t), source = "API_KEY=fake-invalid";
  await f.render(source);
  f.setResponse(async () => ({ instructions: source, removed: 0, charactersSaved: 0, privacyReview: "credential" }));
  await f.press("Revisar instrucciones para copiar");
  assert.match(f.host.textContent, /podría contener una credencial/);
  assert.doesNotMatch(f.host.textContent, /Copiar texto revisado/);
  const next = "Objetivo: comprobar.";
  await f.render(next);
  f.setResponse(async () => ({ instructions: next, removed: 0, charactersSaved: 0, privacyReview: "none" }));
  await f.press("Revisar instrucciones para copiar");
  f.admin.allowed = false;
  await f.press("Copiar texto revisado");
  assert.deepEqual(f.copies, []);
  await f.render(next);
  assert.doesNotMatch(f.host.textContent, /Objetivo|Copiar/);
});

test("changing a version or session cancels the previous request and cannot expose its result", async t => {
  const f = setup(t);
  const old = "Primer borrador";
  await f.render(old);
  let resolve, pending;
  f.setResponse(() => new Promise(done => { resolve = done; }));
  await React.act(async () => { pending = f.button("Revisar instrucciones para copiar").onPress(); });
  await f.render("Otro borrador");
  assert.equal(f.calls[0][3].aborted, true);
  await React.act(async () => {
    resolve({ instructions: old, removed: 0, charactersSaved: 0, privacyReview: "none" });
    await pending;
  });
  assert.doesNotMatch(f.host.textContent, /Primer borrador/);
  f.setResponse(async () => ({ instructions: "Otro borrador", removed: 0, charactersSaved: 0, privacyReview: "none" }));
  await f.press("Revisar instrucciones para copiar");
  assert.match(f.host.textContent, /Otro borrador/);
  await React.act(async () => { for (const listener of f.sessionListeners) listener(); });
  assert.doesNotMatch(f.host.textContent, /Otro borrador/);
});
