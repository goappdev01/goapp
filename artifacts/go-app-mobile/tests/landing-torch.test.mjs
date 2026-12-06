import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { React, createRoot, document, evaluate, rn } = require("./helpers/react-lifecycle.cjs");
const granted = { granted: true, canAskAgain: true };

async function fixture({ permission = async () => granted, request = async () => granted } = {}) {
  const root = createRoot(document.createElement("div"));
  const listeners = new Set();
  const errors = [];
  const timers = new Map();
  let button, camera, nextTimer = 0, focused = true, visible = true;
  const appState = {
    currentState: "active",
    addEventListener(_event, listener) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  };
  const native = { ...rn, AppState: appState };
  const { LandingTorchShortcut } = evaluate("components/landing/LandingTorchShortcut.tsx", {
    "react-native": native,
    "expo-router": { useIsFocused: () => focused },
    "expo-camera": {
      Camera: { getCameraPermissionsAsync: permission, requestCameraPermissionsAsync: request },
      CameraView(props) {
        React.useLayoutEffect(() => () => { camera = undefined; }, []);
        React.useLayoutEffect(() => { camera = props; }, [props]);
        return null;
      },
    },
    "@/lib/goDeviceTools": evaluate("lib/goDeviceTools.ts", {
      "react-native": native,
      expo: { requireOptionalNativeModule: () => null, isRunningInExpoGo: () => true },
    }),
    "./LandingQuickTool": { LandingQuickTool: props => { button = props; return null; } },
  }, {
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const render = () => root.render(visible ? React.createElement(LandingTorchShortcut, {
    label: "Linterna", left: 0, top: 0, visualSize: 44, touchSize: 44,
    onError: message => errors.push(message),
  }) : null);
  await React.act(async () => render());

  return {
    errors,
    get camera() { return camera; },
    get button() { return button; },
    tap: () => React.act(async () => { await button.onPress(); }),
    state: state => React.act(async () => {
      appState.currentState = state;
      listeners.forEach(listener => listener(state));
    }),
    show: value => React.act(async () => { visible = value; render(); }),
    focus: value => React.act(async () => { focused = value; render(); }),
    timeout: () => React.act(async () => [...timers.values()].forEach(fn => fn())),
    close: () => React.act(async () => root.unmount()),
  };
}

test("iOS requests the rear LED through Expo and releases the camera on the second tap", async () => {
  const ui = await fixture();
  try {
    assert.equal(ui.camera, undefined);
    await ui.tap();
    assert.equal(ui.camera.facing, "back");
    assert.equal(ui.camera.mode, "picture");
    assert.equal(ui.camera.enableTorch, false);
    assert.equal(ui.button.busy, true);
    await React.act(async () => ui.camera.onCameraReady());
    assert.equal(ui.camera.enableTorch, true);
    assert.equal(ui.button.busy, false);
    assert.equal(ui.button.active, false);
    await ui.tap();
    assert.equal(ui.camera, undefined);
    assert.deepEqual(ui.errors, []);
  } finally { await ui.close(); }
});

test("background, route blur and overlay replacement release the camera without restarting it", async () => {
  const ui = await fixture();
  try {
    for (const [interrupt, restore] of [
      [() => ui.state("background"), () => ui.state("active")],
      [() => ui.focus(false), () => ui.focus(true)],
      [() => ui.show(false), () => ui.show(true)],
    ]) {
      await ui.tap();
      const { onCameraReady } = ui.camera;
      await React.act(async () => onCameraReady());
      await interrupt();
      assert.equal(ui.camera, undefined);
      await restore();
      await React.act(async () => onCameraReady());
      assert.equal(ui.camera, undefined);
    }
  } finally { await ui.close(); }
});

test("denied permission cannot mount a camera", async () => {
  const denied = { granted: false, canAskAgain: true };
  let requests = 0;
  const ui = await fixture({ permission: async () => denied, request: async () => { requests++; return denied; } });
  try {
    await ui.tap();
    assert.equal(requests, 1);
    assert.equal(ui.camera, undefined);
    assert.match(ui.errors[0], /permiso de cámara/);
  } finally { await ui.close(); }
});

test("a permission grant received after backgrounding cannot activate the torch", async () => {
  let grant, activate;
  const pending = new Promise(resolve => { grant = resolve; });
  const ui = await fixture({
    permission: async () => ({ granted: false, canAskAgain: true }),
    request: () => pending,
  });
  try {
    await React.act(async () => { activate = ui.button.onPress(); await Promise.resolve(); });
    await ui.state("inactive");
    await ui.state("background");
    await ui.state("active");
    await React.act(async () => { grant(granted); await activate; });
    assert.equal(ui.camera, undefined);
  } finally { await ui.close(); }
});

test("camera errors and a missing ready event release the session for a retry", async () => {
  const ui = await fixture();
  try {
    await ui.tap();
    const first = ui.camera;
    await React.act(async () => first.onMountError());
    assert.equal(ui.camera, undefined);
    assert.match(ui.errors[0], /cámara trasera/);
    await ui.tap();
    await React.act(async () => first.onCameraReady());
    assert.equal(ui.camera.enableTorch, false);
    await ui.timeout();
    assert.equal(ui.camera, undefined);
    assert.match(ui.errors[1], /Vuelve a intentarlo/);
    await ui.tap();
    await React.act(async () => ui.camera.onCameraReady());
    assert.equal(ui.camera.enableTorch, true);
  } finally { await ui.close(); }
});
