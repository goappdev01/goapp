import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('../modules/go-space-capture-native/src/index.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'explicit-native-capability-fixture', setup(builder) {
    builder.onResolve({ filter: /^expo$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: 'export const requireOptionalNativeModule=()=>globalThis.__goNativeCapability;', loader: 'js' }));
  } }],
});
const adapter = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const sample = { version: 1, status: 'sample', sequence: 1, captureTimestampSeconds: 100,
  timestampBasis: 'camera_monotonic', sourceWidth: 3840, sourceHeight: 2160,
  rotationDegrees: 0, light: 140, detail: 12, edgeCoverage: 0.1, valid: true,
  reason: null, imageChange: 0.03, overlapVerified: false };

test('Expo Go never receives unsupported native props or false capability', () => {
  globalThis.__goNativeCapability = undefined;
  assert.equal(adapter.nativeFrameAnalysisAvailable(), false);
  assert.deepEqual(adapter.nativeFrameAnalysisProps(true, () => assert.fail()), {});
  globalThis.__goNativeCapability = { goFrameAnalysisVersion: 999 };
  assert.deepEqual(adapter.nativeFrameAnalysisProps(true, () => assert.fail()), {});
});

test('real-binary capability exposes only validated metrics and honest unavailability', () => {
  globalThis.__goNativeCapability = { goFrameAnalysisVersion: 1 };
  const events = [];
  const props = adapter.nativeFrameAnalysisProps(true, event => events.push(event));
  assert.equal(props.goFrameAnalysisEnabled, true);
  props.onGoFrameQuality({ nativeEvent: sample });
  props.onGoFrameQuality({ nativeEvent: { ...sample, light: NaN } });
  props.onGoFrameQuality({ nativeEvent: { ...sample, overlapVerified: true } });
  props.onGoFrameQuality({ nativeEvent: { ...sample, valid: false, reason: null } });
  props.onGoFrameQuality({ nativeEvent: { version: 1, status: 'unavailable', reason: 'unsupported_output_combination' } });
  assert.equal(events.length, 2);
  assert.equal(events[0].overlapVerified, false);
  assert.equal(events[1].status, 'unavailable');
  assert.equal(adapter.validNativeQualitySample({ ...sample, sourceWidth: 0 }), false);
});
