import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('large private capture is prepared once and retry never starts reconstruction', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-space-large-capture-'));
  const savedFetch = globalThis.fetch;
  const savedUrl = process.env.SUPABASE_URL;
  const savedKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  let server;
  try {
    await build({ entryPoints: ['src/routes/goSpaces.ts'], outfile: path.join(dir, 'router.mjs'),
      bundle: true, platform: 'node', format: 'esm', plugins: [{ name: 'video-fixture', setup(builder) {
        builder.onResolve({ filter: /spaceVideoPrepare$/ }, args => ({ path: args.path, namespace: 'video-fixture' }));
        builder.onLoad({ filter: /.*/, namespace: 'video-fixture' }, () => ({ loader: 'js', contents: `
          export const MAX_PRIVATE_CAPTURE_BYTES = 120000000;
          export const MAX_PREPARED_CAPTURE_BYTES = 40000000;
          export async function prepareKiriVideo() {
            globalThis.__largeCapturePrepares++;
            return {bytes: Uint8Array.from([0,0,0,12,102,116,121,112,105,115,111,109]),
              durationSeconds:77,width:1920,height:1080,fileName:'captura.mp4',
              source:{durationSeconds:77,width:1920,height:1080,codec:'hevc'}};
          }
          export async function inspectKiriVideo() {
            return {durationSeconds:77,width:1920,height:1080};
          }` }));
      } }], banner: { js: `import {createRequire as createRequireForTest} from 'node:module'; const require=createRequireForTest(import.meta.url);` } });
    const { default: router } = await import(pathToFileURL(path.join(dir, 'router.mjs')));
    const { default: express } = await import('express');
    const app = express(); app.use('/spaces', router);
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    process.env.SUPABASE_URL = 'https://test.invalid';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'synthetic-key';
    globalThis.__largeCapturePrepares = 0;
    const space = '22222222-2222-4222-8222-222222222222';
    const other = '33333333-3333-4333-8333-333333333333';
    let media = null, storageWrites = 0, reconstructionCalls = 0;
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      if (u.hostname === '127.0.0.1') return savedFetch(url, init);
      if (u.pathname === '/auth/v1/user') return Response.json({ id: '11111111-1111-4111-8111-111111111111' });
      if (u.pathname === '/rest/v1/admin_memberships')
        return Response.json([{ user_id: '11111111-1111-4111-8111-111111111111',
          level: 'owner', active: true, permissions: [] }]);
      if (u.pathname === '/rest/v1/go_spaces') return Response.json(u.search.includes(space) ? [{ id: space }] : []);
      if (u.pathname === '/rest/v1/go_space_media' && init.method === 'POST') {
        media = JSON.parse(init.body); return Response.json([media]);
      }
      if (u.pathname === '/rest/v1/go_space_media') return Response.json(media ? [media] : []);
      if (u.pathname.startsWith('/storage/v1/object/go-space-files/')) {
        storageWrites++; assert.equal(init.headers['Content-Type'], 'video/mp4');
        return Response.json({ Key: u.pathname });
      }
      if (u.pathname.includes('reconstruction') || u.hostname.includes('kiriengine')) reconstructionCalls++;
      return Response.json({ code: 'unexpected' }, { status: 500 });
    };
    const source = Buffer.alloc(40_000_001);
    source.write('ftyp', 4, 'ascii');
    const send = (target, auth = 'Bearer synthetic') => savedFetch(
      `http://127.0.0.1:${server.address().port}/spaces/${target}/media/capture-1/content`, {
        method: 'POST', headers: { Authorization: auth, 'Content-Type': 'video/quicktime',
          'x-go-space-usage': 'capture' }, body: source });
    assert.equal((await send(space, '')).status, 401);
    assert.equal((await send(other)).status, 403);
    assert.equal(globalThis.__largeCapturePrepares, 0);
    const first = await send(space);
    assert.equal(first.status, 200);
    const receipt = (await first.json()).media;
    assert.equal(receipt.metadata.sourceBytes, source.length);
    assert.equal(receipt.metadata.sourceDurationSeconds, 77);
    assert.equal(receipt.mime_type, 'video/mp4');
    assert.equal(receipt.byte_size, 12);
    assert.equal(storageWrites, 1);
    const replay = await send(space);
    assert.equal(replay.status, 200);
    assert.equal(globalThis.__largeCapturePrepares, 1);
    assert.equal(storageWrites, 1);
    assert.equal(reconstructionCalls, 0);
  } finally {
    globalThis.fetch = savedFetch;
    delete globalThis.__largeCapturePrepares;
    if (savedUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = savedUrl;
    if (savedKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = savedKey;
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
