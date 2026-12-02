import assert from "node:assert/strict";
import test from "node:test";
import { angularCell, assessFrame, classifyGuideSample, GUIDE_BANDS, GUIDE_SECTORS, imageChange,
  nextGuideHint } from "../components/espacios/captureGuideCore.ts";

const frame = (pixel) => {
  const width = 64, height = 64, data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = pixel(x, y), i = (y * width + x) * 4;
    data[i] = value; data[i + 1] = value; data[i + 2] = value; data[i + 3] = 255;
  }
  return { width, height, data };
};

test("color verde exige mediciones de luz y detalle de una imagen", () => {
  assert.equal(assessFrame(frame(() => 12)).reason, "dark");
  assert.equal(assessFrame(frame(() => 250)).reason, "bright");
  assert.equal(assessFrame(frame(() => 125)).reason, "blur");
  assert.equal(assessFrame(frame((x) => 60 + (x % 3) * 60)).valid, true);
});

test("las marcas del guiado usan imagen real y movimiento medido; no afirman cobertura", () => {
  const good = assessFrame(frame((x) => 60 + (x % 3) * 60));
  const dark = assessFrame(frame(() => 12));
  assert.equal(classifyGuideSample(good, "stable"), "validated");
  assert.equal(classifyGuideSample(good, "moving"), "insufficient");
  assert.equal(classifyGuideSample(good, "unavailable"), "insufficient");
  assert.equal(classifyGuideSample(dark, "stable"), "failed");
});

test("orientación envuelve 360 grados y distingue suelo, centro y techo", () => {
  const originYaw = 3.12;
  assert.equal(angularCell(-3.12, 0, originYaw, 0), GUIDE_SECTORS);
  assert.equal(angularCell(0, -0.5, 0, 0), 0);
  assert.equal(angularCell(0, 0.5, 0, 0), GUIDE_SECTORS * 2);
  assert.equal(GUIDE_BANDS * GUIDE_SECTORS, 36);
});

test("diferencia visual y cobertura pendiente no dependen del tiempo", () => {
  assert.equal(imageChange([0, 255], [0, 255]), 0);
  assert.equal(imageChange([0, 0], [255, 255]), 1);
  assert.match(nextGuideHint(Array(36).fill("pending")), /Gira despacio/);
  assert.match(nextGuideHint(Array(36).fill("validated")), /no se ha verificado la cobertura/);
});
