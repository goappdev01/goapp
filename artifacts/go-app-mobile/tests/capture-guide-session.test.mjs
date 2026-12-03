import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assessFrame } from '../components/espacios/captureGuideCore.ts';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
const compiled = await build({ entryPoints: [fileURLToPath(new URL('../components/espacios/captureGuideSession.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm' });
const { acceptGuideEvidence, directionSector, newGuideSession, nextGuideDirection, permitGuideVoice, poseForFrame,
  videoReviewWindows, sustainedQualityCorrection } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

const good = { valid: true, reason: null, light: 140, detail: 18, clipped: 0, signature: [20, 40] };
test('screen ring and arrows agree with normalised sensor yaw; completion needs all measured views', () => {
  assert.equal(directionSector(-Math.PI / 6, 0), 1, 'right turn advances clockwise');
  assert.equal(directionSector(Math.PI / 6, 0), 11, 'left turn advances counterclockwise');
  let session = newGuideSession();
  for (let sector = 0; sector < 12; sector++) {
    session = acceptGuideEvidence(session, { at: 1, sector, motion: 'stable', frame: good });
    session = acceptGuideEvidence(session, { at: 3, sector, motion: 'stable', frame: good });
  }
  assert.equal(nextGuideDirection(session, 0).direction, 'complete');
});
test('green requires two distinct good measured images; remains green across motion, failures and revisits', () => {
  let session = newGuideSession();
  assert.ok(session.every(c => c.state === 'pending'));
  session = acceptGuideEvidence(session, { at: 1, sector: 0, motion: 'stable', frame: good });
  assert.equal(session[0].state, 'insufficient');
  session = acceptGuideEvidence(session, { at: 1, sector: 0, motion: 'stable', frame: good });
  assert.equal(session[0].state, 'insufficient');
  session = acceptGuideEvidence(session, { at: 2, sector: 0, motion: 'moving', frame: good });
  assert.equal(session[0].state, 'insufficient');
  session = acceptGuideEvidence(session, { at: 3, sector: 0, motion: 'stable', frame: good });
  assert.equal(session[0].state, 'validated');
  session = acceptGuideEvidence(session, { at: 4, sector: 0, motion: 'moving', frame: { ...good, valid: false } });
  session = acceptGuideEvidence(session, { at: 5, sector: 1, motion: 'stable', frame: good });
  assert.equal(session[0].state, 'validated');
  assert.equal(session[1].state, 'insufficient');
  assert.equal(nextGuideDirection(session, 0).target, 1);
  assert.equal(nextGuideDirection(session, 0).direction, 'right');
  assert.equal(nextGuideDirection(session, 1).direction, 'hold');
  assert.equal(nextGuideDirection(session, null).direction, 'unknown');
  assert.equal(nextGuideDirection(session, 1, [1]).target, 2);
  assert.equal(session[1].state, 'insufficient', 'visited direction cannot become green');
});

test('missing poses, uncertain timestamps and transitions never create sector evidence', () => {
  assert.equal(poseForFrame([], 1), null);
  const poses = [{ at: 0.9, sector: 2, motion: 'stable' }, { at: 1.1, sector: 2, motion: 'stable' }];
  assert.equal(poseForFrame(poses, 1).sector, 2);
  assert.equal(poseForFrame(poses, 6), null);
  assert.equal(poseForFrame([...poses, { at: 1, sector: 3, motion: 'stable' }], 1), null);
  assert.equal(poseForFrame([...poses, { at: 1, sector: 2, motion: 'moving' }], 1).motion, 'moving');
});

test('bounded video sampling examines neighbouring frames throughout long and short clips', () => {
  assert.equal(videoReviewWindows(0).length, 0);
  for (const duration of [1, 3, 78, 180]) {
    const windows = videoReviewWindows(duration);
    assert.ok(windows.length >= 2 && windows.length <= 24);
    assert.ok(windows.flat().length <= 72);
    assert.ok(windows.flat().every(t => t > 0 && t < duration));
    assert.ok(windows.every(times => new Set(times).size === times.length));
  }
});

test('voice rate limits alternating instructions and repeats, independent of sensor update frequency', () => {
  const ledger = { lastAt: -Infinity, spoken: {} };
  assert.equal(permitGuideVoice(ledger, 'start', 0), true);
  assert.equal(permitGuideVoice(ledger, 'motion', 180), false);
  assert.equal(permitGuideVoice(ledger, 'motion', 20000), true);
  assert.equal(permitGuideVoice(ledger, 'motion', 40000), false);
  assert.equal(permitGuideVoice(ledger, 'saved', 40000), true);
  assert.equal(permitGuideVoice(ledger, 'motion', 80000), true);
});

test('short poor-detail runs do not trigger voice; sustained or repeated real problems remain eligible', () => {
  const signal = { reason: null, since: 0, lastAt: 0 };
  for (let ms = 0; ms <= 600; ms += 100) assert.equal(sustainedQualityCorrection(signal, 'blur', ms), false);
  assert.equal(sustainedQualityCorrection(signal, null, 700), false);
  assert.equal(sustainedQualityCorrection(signal, 'blur', 1500), false);
  assert.equal(sustainedQualityCorrection(signal, 'blur', 3000), false);
  assert.equal(sustainedQualityCorrection(signal, 'blur', 4500), true);
  assert.equal(sustainedQualityCorrection(signal, 'dark', 4600), false);
});

test('a dark doorway in a detailed well-lit frame is not falsely classified as overexposure', () => {
  const width = 64, height = 64, data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, light = x < 36 ? 15 : 150 + (x % 3) * 35;
    data[i] = data[i + 1] = data[i + 2] = light; data[i + 3] = 255;
  }
  assert.equal(assessFrame({ width, height, data }).valid, true);
});
