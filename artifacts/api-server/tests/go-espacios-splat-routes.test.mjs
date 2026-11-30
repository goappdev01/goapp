import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

test('preparing a private splat is idempotent and never requests another reconstruction', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-space-splat-route-'));
  const previous = { fetch: globalThis.fetch, url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY, kiri: process.env.KIRI_API_KEY };
  let server;
  try {
    const outfile = path.join(dir, 'router.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/routes/goSpaces.ts', import.meta.url))],
      outfile, bundle: true, platform: 'node', format: 'esm',
      plugins: [{ name: 'synthetic-splat', setup(builder) {
        builder.onResolve({ filter: /spaceSplatPrepare$/ }, args =>
          ({ path: args.path, namespace: 'synthetic-splat' }));
        builder.onLoad({ filter: /.*/, namespace: 'synthetic-splat' }, () => ({
          contents: 'export async function extractPrivateSplat(chunks) { for await (const _ of chunks) {} return new Uint8Array([1]); } export async function preparePrivateSog() { await new Promise(resolve => setTimeout(resolve, 20)); return {bytes:new Uint8Array(120),splats:679033}; }',
          loader: 'js',
        }));
      } }], banner: { js:
        `import {createRequire as createRequireForTest} from 'node:module';const require=createRequireForTest(import.meta.url);` } });
    const { default: router } = await import(pathToFileURL(outfile).href);
    const { default: express } = await import('express');
    const app = express(); app.use(express.json()); app.use('/spaces', router);
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    process.env.SUPABASE_URL = 'https://test.invalid';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'synthetic-key';
    delete process.env.KIRI_API_KEY;
    const actor = '11111111-1111-4111-8111-111111111111';
    const space = '22222222-2222-4222-8222-222222222222';
    const jobId = '33333333-3333-4333-8333-333333333333';
    const versionId = '44444444-4444-4444-8444-444444444444';
    const meshId = `${jobId.replace(/-/g, '')}-mesh`;
    const splatId = `${jobId.replace(/-/g, '')}-splat-sog`;
    const archive = Buffer.from('private synthetic archive');
    const manifest = { jobId, spaceId: space, parts: 1, bytes: archive.length,
      sha256: createHash('sha256').update(archive).digest('hex') };
    let splat = null, uploads = 0, calls = 0;
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      if (u.hostname === '127.0.0.1') return previous.fetch(url, init);
      if (u.hostname === 'api.kiriengine.app') throw Error('A reconstruction provider was contacted');
      if (u.pathname === '/auth/v1/user') return Response.json({ id: actor });
      if (u.pathname === '/rest/v1/admin_memberships')
        return Response.json([{ user_id: actor, level: 'owner', active: true, permissions: [] }]);
      if (u.pathname === '/rest/v1/go_space_reconstruction_jobs')
        return Response.json([{ id: jobId, space_id: space, owner_id: actor,
          state: 'review', result_media_id: meshId, provider_task_id: 'existing-task' }]);
      if (u.pathname === '/rest/v1/go_space_media' && init.method === 'POST') {
        splat = JSON.parse(init.body); return Response.json([splat]);
      }
      if (u.pathname === '/rest/v1/go_space_media') {
        const id = u.searchParams.get('id');
        if (id === `eq.${meshId}`) return Response.json([{ object_path: `${space}/${meshId}.glb`,
          mime_type: 'model/gltf-binary', metadata: { jobId, versionId, role: 'mesh' } }]);
        if (id === `eq.${splatId}`) return Response.json(splat ? [splat] : []);
      }
      if (u.pathname.includes('-archive-manifest.bin')) return Response.json(manifest);
      if (u.pathname.includes('-archive-0.bin')) return new Response(archive);
      if (u.pathname.startsWith('/storage/v1/object/go-space-files/')
        && u.pathname.endsWith('.sog') && init.method === 'POST') {
        uploads++; return Response.json({ Key: u.pathname });
      }
      if (u.pathname.includes('/storage/v1/object/sign/')) {
        const signedURL = `/object/sign/go-space-files/${u.pathname.split('/go-space-files/')[1]}?token=synthetic`;
        return Response.json({ signedURL });
      }
      calls++; return Response.json({ code: 'unexpected' }, { status: 500 });
    };
    const endpoint = `http://127.0.0.1:${server.address().port}/spaces/${space}/reconstructions/${jobId}`;
    const fetchApi = (route, method = 'GET') => previous.fetch(`${endpoint}${route}`, {
      method, headers: { Authorization: 'Bearer synthetic', 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: '{}' } : {}),
    });
    const first = await fetchApi('/prepare-splat', 'POST');
    assert.equal(first.status, 202);
    const replay = await fetchApi('/prepare-splat', 'POST');
    assert.ok([200, 202].includes(replay.status));
    assert.ok(['ready', 'preparing'].includes((await replay.json()).state));
    let status;
    for (let attempt = 0; attempt < 30; attempt++) {
      status = await (await fetchApi('/splat-status')).json();
      if (status.state === 'ready') break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(status.state, 'ready');
    assert.equal(uploads, 1);
    assert.equal((await (await fetchApi('/prepare-splat', 'POST')).json()).state, 'ready');
    const viewResponse = await fetchApi('/view', 'POST');
    const view = await viewResponse.json();
    assert.equal(viewResponse.status, 200, JSON.stringify(view));
    assert.match(view.splatUrl, /splat-sog\.sog\?token=synthetic/);
    assert.equal(view.versionId, versionId);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previous.fetch;
    for (const [key, value] of Object.entries({ SUPABASE_URL: previous.url,
      SUPABASE_PUBLISHABLE_KEY: previous.key, KIRI_API_KEY: previous.kiri })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
