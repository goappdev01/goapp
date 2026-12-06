import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const guided = readFileSync(new URL("components/espacios/GuidedRoomCapture.tsx", root), "utf8");
const capturePanel = readFileSync(new URL("components/espacios/SpaceCapturePanel.tsx", root), "utf8");

test("the capture guide keeps the camera full-screen and removes manual view checking", () => {
  assert.match(guided, /style=\{StyleSheet\.absoluteFill\}/);
  assert.doesNotMatch(guided, /Comprobar vista/);
  assert.match(guided, /orientation: "default"/);
  assert.match(guided, /supportedOrientations=\{\["portrait", "landscape-left", "landscape-right"\]\}/);
  assert.doesNotMatch(guided, /portrait-upside-down|orientation: "all"/);
  assert.match(guided, /facing="back" mirror=\{false\}/);
});

test("recording does not depend on every guide mark and the saved video is reviewed before upload", () => {
  const start = guided.slice(guided.indexOf("const startVideo"), guided.indexOf("const stopVideo"));
  assert.match(start, /!horizontalRef\.current/);
  assert.match(guided, /Pon el móvil en horizontal para grabar el vídeo/);
  assert.doesNotMatch(start, /validated|cells\.every/);
  assert.match(capturePanel, /inspectVideoFrames\(localUri, durationSeconds,/);
  assert.ok(capturePanel.indexOf("inspectVideoFrames(localUri, durationSeconds,")
    < capturePanel.indexOf("await upload(savedItem, spaceId, queue)"));
});

test("starting the guide shows an immediate busy state and recording labels direction without claiming coverage", () => {
  assert.match(guided, /setError\(""\); setStartingVideo\(true\)/);
  assert.match(guided, /finally \{\s*if \(current\(\)\) \{ preparingGuide\.current = false; setStartingVideo\(false\);/);
  assert.doesNotMatch(guided, /#55b6ff|marca azul|muted size/);
  assert.match(guided, /stroke=\{color\[state\]\}/);
  assert.match(guided, /newGuideSession/);
  const record = guided.slice(guided.indexOf("const runVideo"), guided.indexOf("const startVideo"));
  assert.doesNotMatch(record, /emptyCells\(/);
  assert.match(guided, /vídeo se revisa al terminar/i);
});
