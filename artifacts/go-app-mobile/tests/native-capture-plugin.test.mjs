import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { applyNativeCapturePatch, planNativeCapturePatch, expectedVersion } =
  require('../modules/go-space-capture-native/plugin/patch.cjs');
const sourceRoot = dirname(require.resolve('expo-camera/package.json'));
const files = ['package.json', 'ios/CameraViewModule.swift', 'ios/Current/CameraView.swift',
  'android/src/main/java/expo/modules/camera/CameraViewModule.kt',
  'android/src/main/java/expo/modules/camera/ExpoCameraView.kt'];
async function copyFixture() {
  const root = await mkdtemp(join(tmpdir(), 'go-native-patch-'));
  for (const file of files) { await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), await readFile(join(sourceRoot, file))); }
  return root;
}

test('native plugin patches installed SDK58 source copies deterministically and preserves existing camera/recorder', async () => {
  const root = await copyFixture();
  const originals = await Promise.all(files.map(file => readFile(join(sourceRoot, file))));
  try {
    const plan = planNativeCapturePatch(root);
    assert.equal(plan.version, expectedVersion);
    assert.equal(plan.files.length, 6);
    const receipt = applyNativeCapturePatch(root);
    assert.equal(receipt.files.length, 6);
    const swift = await readFile(join(root, files[2]), 'utf8');
    assert.match(swift, /sessionManager\.currentVideoFileOutput != nil/);
    assert.match(swift, /GoSpaceFrameAnalyzer/);
    const startup = swift.slice(swift.indexOf('  func startSessionIfNeeded()'), swift.indexOf('  public func onAppForegrounded()'));
    assert.ok(startup.indexOf('self.configureGoFrameAnalysis()') < startup.indexOf('self.sessionManager.updateCameraIsActive()'));
    assert.ok(startup.indexOf('self.configureGoFrameAnalysis()') < startup.indexOf('self.onCameraReady()'));
    const kotlin = await readFile(join(root, files[4]), 'utf8');
    assert.match(kotlin, /addUseCase\(videoCapture\)/);
    assert.match(kotlin, /unsupported_output_combination/);
    assert.match(kotlin, /EventDispatcher<Bundle>/);
    const analyzer = await readFile(join(root, 'android/src/main/java/expo/modules/camera/GoSpaceFrameAnalyzer.kt'), 'utf8');
    assert.match(analyzer, /finally \{ image\.close\(\) \}/);
    assert.equal(applyNativeCapturePatch(root).alreadyPatched, true);
    for (let i = 0; i < files.length; i++) assert.deepEqual(await readFile(join(sourceRoot, files[i])), originals[i]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('native plugin rejects unknown versions and source drift before any writes', async () => {
  const root = await copyFixture();
  try {
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    await writeFile(join(root, 'package.json'), JSON.stringify({ ...pkg, version: '0.0.0' }));
    assert.throws(() => applyNativeCapturePatch(root), /supports expo-camera/);
    await writeFile(join(root, 'package.json'), JSON.stringify(pkg));
    const before = await readFile(join(root, files[1]), 'utf8');
    await writeFile(join(root, files[1]), before.replace('    Name("ExpoCamera")', '    Name("DifferentCamera")'));
    assert.throws(() => applyNativeCapturePatch(root), /unsupported source/);
    assert.equal((await readFile(join(root, files[2]), 'utf8')).includes('GO_SPACE_FRAME_ANALYSIS_V1'), false);
  } finally { await rm(root, { recursive: true, force: true }); }
});
