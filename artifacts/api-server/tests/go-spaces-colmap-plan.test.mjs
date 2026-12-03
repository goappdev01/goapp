import assert from 'node:assert/strict';
import test from 'node:test';
import { colmapSteps, frameFilter, sourceIdentity } from '../scripts/space-colmap-plan.mjs';
test('COLMAP 4 uses actual modern CPU options and two threads; legacy 3 remains usable', () => {
  for (const [version, extraction, matching] of [['4.2.0', 'FeatureExtraction', 'FeatureMatching'],
    ['3.10', 'SiftExtraction', 'SiftMatching']]) {
    const steps = colmapSteps({ output: 'private-workspace', version });
    assert.ok(steps[0][1].includes(`--${extraction}.use_gpu`));
    assert.ok(steps[0][1].includes(`--${extraction}.num_threads`));
    assert.ok(steps[1][1].includes(`--${matching}.use_gpu`));
    assert.equal(steps.length, 3);
  }
  assert.throws(() => colmapSteps({ output: 'private-workspace', version: null }), /desconocida/);
});
test('preparation records source geometry and rotation; aspect-preserving frames never crop or claim metric scale', () => {
  const result = sourceIdentity({ streams: [{ width: 1280, height: 720,
    side_data_list: [{ rotation: -90 }] }], format: { duration: '21.103333', size: '26300043' } }, 'hash');
  assert.equal(result.displayWidth, 720); assert.equal(result.displayHeight, 1280);
  assert.equal(result.sourceSha256, 'hash'); assert.equal(result.durationSeconds, 21.103333);
  assert.match(frameFilter, /force_original_aspect_ratio=decrease/); assert.doesNotMatch(frameFilter, /crop/);
  assert.throws(() => sourceIdentity({ streams: [{ width: 0, height: 720 }], format: { duration: '12' } }, 'h'));
});
