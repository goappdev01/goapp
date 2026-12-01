import test from 'node:test';
import assert from 'node:assert/strict';
import { assessMotion, summarizeVideoFrames } from '../components/espacios/captureGuideCore.ts';

const frame = (signature, reason = null) => ({
  light: 120, clipped: 0.02, detail: 18, valid: reason === null, reason, signature,
});

test('motion guide reports sensor evidence without describing room coverage', () => {
  assert.equal(assessMotion({ alpha: 1, beta: 1, gamma: 1 }, { x: 0, y: 0, z: 0 }), 'stable');
  assert.equal(assessMotion({ alpha: 25, beta: 0, gamma: 0 }, { x: 0, y: 0, z: 0 }), 'moving');
  assert.equal(assessMotion(null, null), 'unavailable');
});

test('video sample summary passes only measured light/detail and visual change signals', () => {
  const first = frame([20, 40, 60]);
  const second = frame([45, 70, 95]);
  const result = summarizeVideoFrames([first, second]);
  assert.deepEqual({ samples: result.sampleCount, valid: result.validFrames,
    changes: result.visualChanges, attention: result.needsAttention },
  { samples: 2, valid: 2, changes: 1, attention: false });
  assert.equal('coverageVerified' in result, false);
});

test('dark, bright, blurred, repeated, and missing samples request human review', () => {
  const reference = frame([20, 40, 60]);
  const repeated = summarizeVideoFrames([reference, frame([20, 40, 60])]);
  const dark = summarizeVideoFrames([frame([20], 'dark'), frame([35, 55, 75])]);
  const bright = summarizeVideoFrames([frame([20], 'bright'), frame([35, 55, 75])]);
  const blur = summarizeVideoFrames([frame([20], 'blur'), frame([35, 55, 75])]);
  const missing = summarizeVideoFrames([]);
  assert.equal(repeated.needsAttention, true);
  assert.equal(dark.invalidReasons.dark, 1);
  assert.equal(bright.invalidReasons.bright, 1);
  assert.equal(blur.invalidReasons.blur, 1);
  assert.equal(dark.needsAttention && bright.needsAttention && blur.needsAttention, true);
  assert.equal(missing.needsAttention, true);
});
