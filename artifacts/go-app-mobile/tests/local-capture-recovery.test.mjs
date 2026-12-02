import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
const SPACE = '5111d445-783c-44e4-be07-0360014ae4af';
test('phone recovery finds retained MOV originals behind prepared metadata, preserves files and queue, and reports missing/failed copies', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'go-device-recovery-test-'));
  const root = 'file:///fixture/go-espacios-demo/owner/';
  const files = new Map([[root + 'first.mov', { exists: true, size: 84682807 }],
    [root + 'pending.mp4', { exists: true, size: 120 }], [root + 'rejected.mov', { exists: true, size: 130 }]]);
  const uploads = [], progress = [];
  const originalFetch = globalThis.fetch;
  let inventory;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `http://100.105.48.111:8089/_go-spaces-local/recover/${SPACE}/report`);
    inventory = JSON.parse(options.body); return new Response('{}', { status: 200 });
  };
  globalThis.goRecoveryFixture = {
    constants: { expoConfig: { hostUri: '100.105.48.111:8089' } },
    fs: { documentDirectory: 'file:///fixture/', FileSystemUploadType: { BINARY_CONTENT: 0 },
      makeDirectoryAsync: async () => { throw Error('Recovery must not modify the device directory.'); },
      copyAsync: async () => { throw Error('Recovery must not replace the device original.'); },
      deleteAsync: async () => { throw Error('Recovery must not remove the device original.'); },
      getInfoAsync: async uri => files.get(uri) || { exists: false },
      uploadAsync: async (url, uri, options) => {
        uploads.push({ url, uri, options });
        if (uri.includes('rejected')) return { status: 503, body: '{}' };
        const id = url.split('/').at(-1);
        return { status: 200, body: JSON.stringify({ spaceId: SPACE, id, bytes: files.get(uri).size, sha256: 'a'.repeat(64) }) };
      },
    },
    session: async () => ({ user: { id: 'owner' }, access_token: 'fixture-only-not-a-real-token' }),
  };
  try {
    const result = await build({ entryPoints: [fileURLToPath(new URL('../components/espacios/localCaptureRecovery.ts', import.meta.url))],
      bundle: true, write: false, format: 'esm', platform: 'node', define: { __DEV__: 'true' }, plugins: [{
        name: 'explicit-device-fixtures', setup(builder) {
          builder.onResolve({ filter: /^(expo-constants|expo-file-system\/legacy|@\/lib\/authSession)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
          builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === 'expo-constants'
            ? 'export default globalThis.goRecoveryFixture.constants;'
            : args.path === '@/lib/authSession' ? 'export const ensureAuthSession=(...args)=>globalThis.goRecoveryFixture.session(...args);'
              : 'export const {documentDirectory,FileSystemUploadType,getInfoAsync,uploadAsync,makeDirectoryAsync,copyAsync,deleteAsync}=globalThis.goRecoveryFixture.fs;' }));
        },
      }] });
    const modulePath = join(folder, 'recovery.mjs'); await writeFile(modulePath, result.outputFiles[0].text);
    const api = await import(pathToFileURL(modulePath).href);
    assert.equal(api.canRecoverCapturesOnPc1(SPACE), true);
    assert.equal(api.canRecoverCapturesOnPc1('22222222-2222-4222-8222-222222222222'), false);
    globalThis.goRecoveryFixture.constants.expoConfig.hostUri = 'another-computer:8089';
    assert.equal(api.canRecoverCapturesOnPc1(SPACE), false);
    globalThis.goRecoveryFixture.constants.expoConfig.hostUri = '100.105.48.111:8089';
    const item = id => ({ id, kind: 'video', phase: null, name: id + '.MOV', mimeType: 'video/mp4', bytes: 38418233,
      fileKey: `go-espacios-demo/owner/${id}-prepared.mp4` });
    const queue = [item('first'), item('pending'), item('missing'), item('rejected')], before = JSON.stringify(queue);
    const summary = await api.recoverCapturesOnPc1('owner', SPACE, queue, (done, total) => progress.push([done, total]));
    assert.deepEqual(summary, { saved: 2, missing: 1, failed: 1 });
    assert.equal(JSON.stringify(queue), before); assert.equal(files.size, 3);
    assert.equal(uploads.length, 3); assert.equal(uploads[0].uri, root + 'first.mov');
    assert.equal(uploads[0].options.headers['Content-Type'], 'video/quicktime');
    assert.equal(uploads[0].options.headers['x-go-file-bytes'], '84682807');
    assert.deepEqual(progress.at(-1), [4, 4]);
    assert.equal(inventory.items.length, 4);
    assert.equal(inventory.items.find(row => row.id === 'first').actualBytes, 84682807);
    assert.equal(inventory.items.find(row => row.id === 'first').outcome, 'saved');
    assert.equal(inventory.items.find(row => row.id === 'missing').outcome, 'missing');
    assert.equal(inventory.items.find(row => row.id === 'rejected').outcome, 'failed');
    assert.equal(JSON.stringify(inventory).includes('file:///'), false);
    globalThis.goRecoveryFixture.session = async () => ({ user: { id: 'other' }, access_token: 'other-fixture' });
    await assert.rejects(api.recoverCapturesOnPc1('owner', SPACE, [item('pending')], () => {}), /sesión/);
    assert.equal(uploads.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.goRecoveryFixture;
    assert.ok(resolve(folder).startsWith(resolve(tmpdir()) + sep));
    await rm(folder, { recursive: true, force: true });
  }
});
