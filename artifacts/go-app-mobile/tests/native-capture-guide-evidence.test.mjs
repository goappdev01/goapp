import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
const compiled = await build({ entryPoints: [fileURLToPath(new URL('../components/espacios/nativeCaptureGuideEvidence.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm' });
const { nativeGuideEvidence, newNativeEvidenceClock } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const sample = { version: 1, status: 'sample', sequence: 1, captureTimestampSeconds: 100,
  timestampBasis: 'camera_monotonic', sourceWidth: 3840, sourceHeight: 2160,
  rotationDegrees: 0, light: 140, detail: 12, edgeCoverage: 0.1, valid: true,
  reason: null, overlapVerified: false };
const poses = time => [{ at: time - .18, sector: 2, motion: 'stable' }, { at: time, sector: 2, motion: 'stable' }];
test('native frames require fresh agreeing sensor times and monotonic unique frame IDs', () => {
  assert.equal(nativeGuideEvidence(sample, [], newNativeEvidenceClock(), 1000), null);
  assert.equal(nativeGuideEvidence(sample, poses(10), newNativeEvidenceClock(), 1000), null);
  const clock = newNativeEvidenceClock();
  const first = nativeGuideEvidence(sample, poses(100), clock, 1000);
  assert.equal(first.sector, 2); assert.equal(first.at, 1000); assert.equal(first.frame.valid, true);
  assert.equal(nativeGuideEvidence(sample, poses(100), clock, 1000), null, 'duplicate');
  assert.equal(nativeGuideEvidence({ ...sample, sequence: 2, captureTimestampSeconds: 99 }, poses(99), clock, 1000), null, 'old time');
  assert.equal(nativeGuideEvidence({ ...sample, sequence: 3, captureTimestampSeconds: 101 }, poses(101), clock, 1001)?.at, 1001);
  assert.equal(nativeGuideEvidence({ ...sample, sequence: 4, captureTimestampSeconds: 102 }, poses(102), clock, 1005), null, 'delayed delivery');
});
test('sector changes or movement keep quality evidence from granting stable acceptance', () => {
  const moving = poses(100); moving[0].motion = 'moving';
  assert.equal(nativeGuideEvidence(sample, moving, newNativeEvidenceClock(), 1000)?.motion, 'moving');
  const changing = poses(100); changing[0].sector = 1;
  assert.equal(nativeGuideEvidence(sample, changing, newNativeEvidenceClock(), 1000), null);
  const detail = nativeGuideEvidence({ ...sample, valid: false, reason: 'detail' }, poses(100), newNativeEvidenceClock(), 1000);
  assert.equal(detail.frame.reason, 'blur'); assert.equal(detail.frame.valid, false);
});
