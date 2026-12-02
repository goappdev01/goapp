import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';

const mocks = {
  'expo-video': 'export const createVideoPlayer=()=>globalThis.__goReviewFixture.player;',
  'expo-image-manipulator': 'export const ImageManipulator={manipulate:t=>globalThis.__goReviewFixture.manipulate(t)}; export const SaveFormat={JPEG:"jpeg"};',
  'expo-file-system/legacy': 'export const documentDirectory="file:///private/"; export const getInfoAsync=async()=>({exists:true,size:12000}); export const deleteAsync=async()=>{}; export const writeAsStringAsync=async(uri,data)=>{globalThis.__goReviewFixture.sidecar=JSON.parse(data)};',
  'base64-js': 'export const toByteArray=value=>new TextEncoder().encode(value);',
  'jpeg-js': 'export const decode=bytes=>globalThis.__goReviewFixture.frame(Number(new TextDecoder().decode(bytes)));',
};
const compiled = await build({
  entryPoints: [fileURLToPath(new URL('../components/espacios/videoCaptureReview.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'explicit-native-fixtures', setup(builder) {
    builder.onResolve({ filter: /^(expo-video|expo-image-manipulator|expo-file-system\/legacy|base64-js|jpeg-js)$/ },
      args => ({ path: args.path, namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }],
});
const { inspectVideoFrames } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

function fixture({ missing = false, timestamps = true, portrait = false, decodeFails = false } = {}) {
  const state = { calls: 0, released: 0, thumbnailsReleased: 0, sidecar: null };
  state.player = { status: 'readyToPlay', duration: 6, videoTrack: { size: { width: 1920, height: 1080 } },
    generateThumbnailsAsync: async time => {
      state.calls++;
      if (missing || state.calls === 1) throw Error('explicit extraction failure fixture');
      return [{ requestedTime: time, ...(timestamps ? { actualTime: time } : {}),
        width: portrait ? 144 : 256, height: portrait ? 256 : 144,
        release: () => state.thumbnailsReleased++ }];
    }, release: () => state.released++ };
  state.manipulate = t => ({ release() {}, renderAsync: async () => ({ release() {},
    saveAsync: async () => ({ uri: 'file:///temporary/sample.jpg', base64: String(t.requestedTime) }) }) });
  state.frame = time => {
    if (decodeFails && time === 1.5) throw Error('explicit decode failure fixture');
    const width = 64, height = 64, data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, light = time === 1.5 ? 10 : 70 + (x % 3) * 60;
      data[i] = data[i + 1] = data[i + 2] = light; data[i + 3] = 255;
    }
    return { width, height, data };
  };
  globalThis.__goReviewFixture = state;
  return state;
}
const poses = Array.from({ length: 34 }, (_, index) => ({ at: index * 0.18, sector: 0, motion: 'stable' }));

test('native fixtures: neighbours rescue a poor frame, extraction errors stay separate, and resources are released', async () => {
  const state = fixture(), progress = [];
  const result = await inspectVideoFrames('file:///private/video.mp4', 6,
    { poses, onProgress: (done, total) => progress.push([done, total]) });
  assert.equal(result.candidateCount, 6);
  assert.equal(result.extractionFailures, 1);
  assert.equal(result.analysisFailures, 0);
  assert.equal(result.extractedFrames, 5);
  assert.equal(result.acceptedFrames, 4);
  assert.equal(result.rejectedFrames, 1);
  assert.equal(result.observations.filter(o => o.reason === 'dark').length, 1);
  assert.equal(result.acceptedWindows, 2);
  assert.equal(result.reviewedWindows, 2);
  assert.equal(result.needsAttention, true, 'extraction failure remains visible');
  assert.ok(result.evidence.length > 0);
  assert.equal(result.coverageVerified, false);
  assert.equal(result.overlapVerified, false);
  assert.deepEqual(progress, [[1, 2], [2, 2]]);
  assert.equal(state.sidecar.version, 2);
  assert.equal(state.sidecar.poses.length, poses.length);
  assert.equal(state.released, 1);
  assert.equal(state.thumbnailsReleased, 5);
});

test('native fixtures: preferred rotation determines displayed portrait dimensions; decode errors are not quality rejections', async () => {
  fixture({ portrait: true, decodeFails: true });
  const result = await inspectVideoFrames('file:///private/portrait.mp4', 6);
  assert.equal(result.encodedWidth, 1920);
  assert.equal(result.encodedHeight, 1080);
  assert.equal(result.width, 1080);
  assert.equal(result.height, 1920);
  assert.equal(result.horizontal, false);
  assert.equal(result.extractionFailures, 1);
  assert.equal(result.analysisFailures, 1);
  assert.equal(result.rejectedFrames, 0);
  assert.equal(result.candidateReasons.dark, 0);
});

test('native fixtures: old videos without actual sensor/frame timestamps never acquire made-up sectors', async () => {
  fixture({ timestamps: false });
  const result = await inspectVideoFrames('file:///private/video.mp4', 6, { poses });
  assert.equal(result.evidence.length, 0);
});

test('native fixtures: no extracted images reports an error, never a successful review', async () => {
  const state = fixture({ missing: true });
  await assert.rejects(inspectVideoFrames('file:///private/video.mp4', 6), /No se pudieron revisar/);
  assert.equal(state.released, 1);
  assert.equal(state.sidecar, null);
});
