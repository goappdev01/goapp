import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

for (const sourceType of ['video/mp4', 'video/quicktime']) test(`a private ADMIN ${sourceType} is submitted once; replay and missing consent never spend another credit`, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'space-reconstruct-'));
  const saved = { fetch: globalThis.fetch, supabase: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY, kiri: process.env.KIRI_API_KEY };
  let server;
  try {
    const outfile = path.join(dir, 'router.mjs');
    await build({ entryPoints: ['src/routes/goSpaces.ts'], outfile, bundle: true,
      platform: 'node', format: 'esm', plugins: [{ name: 'synthetic-video-preparation', setup(builder) {
        builder.onResolve({ filter: /spaceVideoPrepare$/ }, args =>
          ({ path: args.path, namespace: 'synthetic-video-preparation' }));
        builder.onLoad({ filter: /.*/, namespace: 'synthetic-video-preparation' }, () => ({
          contents: 'export const MAX_PRIVATE_CAPTURE_BYTES=120000000; export const MAX_PREPARED_CAPTURE_BYTES=40000000; export async function inspectKiriVideo() { return {durationSeconds:30, width:1280, height:720} }; export async function prepareKiriVideo(bytes) { return {bytes, durationSeconds:30, width:1280, height:720, fileName:"captura.mp4"} }',
          loader: 'js',
        }));
      } }], banner: { js:
        `import {createRequire as createRequireForTest} from 'node:module';const require=createRequireForTest(import.meta.url);` } });
    const { default: router } = await import(pathToFileURL(outfile));
    const { default: express } = await import('express');
    const app = express(); app.use(express.json()); app.use('/spaces', router);
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    process.env.SUPABASE_URL = 'https://test.invalid';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'synthetic-key';
    process.env.KIRI_API_KEY = 'synthetic-kiri-key';
    const actor = '11111111-1111-4111-8111-111111111111';
    const space = '22222222-2222-4222-8222-222222222222';
    const jobId = '33333333-3333-4333-8333-333333333333';
    const mediaId = 'capture-1';
    const mp4 = Buffer.from([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]);
    let job = null, providerPosts = 0, inserts = 0, providerStatus = -1, retryAvailable = false;
    const allJobs = new Map();
    globalThis.fetch = async (url, init = {}) => {
      const u = new URL(url);
      if (u.hostname === '127.0.0.1') return saved.fetch(url, init);
      if (u.hostname === 'api.kiriengine.app') {
        if (u.pathname.endsWith('/balance')) return Response.json({ code: 0, data: { balance: 10 } });
        if (u.pathname.endsWith('/3dgs/video')) {
          assert.equal(init.body.get('videoFile').type, 'video/mp4');
          assert.equal(init.body.get('videoFile').name, 'captura.mp4');
          providerPosts++;
          return Response.json({ code: 0, data: { serialize: `kiri-task-123${providerPosts}` } }); }
        return Response.json({ code: 0, data: { serialize: u.searchParams.get('serialize'), status: providerStatus } });
      }
      if (u.pathname === '/auth/v1/user') return Response.json({ id: actor });
      if (u.pathname === '/rest/v1/admin_memberships')
        return Response.json([{ user_id: actor, level: 'owner', active: true, permissions: [] }]);
      if (u.pathname === '/rest/v1/go_spaces') return Response.json([
        { id: space, kind: 'demo', published: false, business_id: null }]);
      if (u.pathname === '/rest/v1/go_space_media') return Response.json([
        { id: mediaId, space_id: space, kind: 'video', phase: null,
          object_path: `${space}/${mediaId}.${sourceType === 'video/mp4' ? 'mp4' : 'mov'}`,
          mime_type: sourceType, byte_size: mp4.length,
          metadata: { usage: 'capture', name: `salon.${sourceType === 'video/mp4' ? 'mp4' : 'mov'}`,
            durationSeconds: 30, width: 1280, height: 720 } }]);
      if (u.pathname === '/rest/v1/go_space_reconstruction_jobs' && init.method === 'POST') {
        inserts++;
        if (job) return Response.json([]);
        job = { ...JSON.parse(init.body), state: 'submitting', provider_task_id: null,
          result_media_id: null, created_at: '2026-11-29T10:00:00Z', updated_at: '2026-11-29T10:00:00Z' };
        allJobs.set(job.id, job);
        return Response.json([job]);
      }
      if (u.pathname === '/rest/v1/go_space_reconstruction_jobs') {
        const id = u.searchParams.get('id')?.replace(/^eq\./, '');
        return Response.json(id ? allJobs.has(id) ? [allJobs.get(id)] : [] : [...allJobs.values()]);
      }
      if (u.pathname === '/rest/v1/rpc/go_space_reconstruction_retry_capability')
        return retryAvailable ? Response.json({ version: 1, available: true })
          : Response.json({ code: 'PGRST202' }, { status: 404 });
      if (u.pathname === '/rest/v1/rpc/go_space_reconstruction_retry_claim') {
        if (!retryAvailable) return Response.json({ code: 'PGRST202' }, { status: 404 });
        const body = JSON.parse(init.body), previous = allJobs.get(body.p_previous_job_id);
        if (allJobs.has(body.p_job_id)) return Response.json({ claimed: false, job: allJobs.get(body.p_job_id) });
        if (!previous || !['failed','expired'].includes(previous.state)
          || [...allJobs.values()].some(row => row.retry_of_job_id === previous.id))
          return Response.json({ code: '23505' }, { status: 409 });
        assert.equal(body.p_credit_limit, 1);
        assert.equal(body.p_cost_snapshot.credits, 1);
        job = { ...previous, id: body.p_job_id, state: 'submitting', provider_task_id: null,
          retry_of_job_id: previous.id, authorized_credit_limit: 1, cost_snapshot: body.p_cost_snapshot };
        allJobs.set(job.id, job);
        return Response.json({ claimed: true, job });
      }
      if (u.pathname === '/rest/v1/rpc/go_space_reconstruction_advance') {
        const body = JSON.parse(init.body);
        job = { ...allJobs.get(body.p_job_id), state: body.p_state, provider_task_id: body.p_provider_task_id };
        allJobs.set(job.id, job);
        return Response.json(job);
      }
      if (u.pathname.startsWith('/storage/v1/object/authenticated/')) return new Response(mp4);
      return Response.json({ code: 'unexpected' }, { status: 500 });
    };
    const request = (body, auth = 'Bearer synthetic') => saved.fetch(
      `http://127.0.0.1:${server.address().port}/spaces/${space}/reconstructions`, {
        method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) });
    const body = { requestId: jobId, mediaId, durationSeconds: 30, width: 1280,
      height: 720, consentToExternalTransfer: true };
    assert.equal((await request(body, '')).status, 401);
    assert.equal((await request({ ...body, consentToExternalTransfer: false })).status, 400);
    assert.equal(providerPosts, 0);
    const first = await request(body);
    assert.equal(first.status, 202);
    assert.equal((await first.json()).job.state, 'queued');
    const replay = await request(body);
    assert.equal(replay.status, 202);
    assert.equal((await replay.json()).job.id, jobId);
    assert.equal(inserts, 2);
    assert.equal(providerPosts, 1);
    const refresh = () => saved.fetch(
      `http://127.0.0.1:${server.address().port}/spaces/${space}/reconstructions/${jobId}`,
      { headers: { Authorization: 'Bearer synthetic' } });
    const uploading = await refresh();
    assert.equal(uploading.status, 200);
    assert.equal((await uploading.json()).job.state, 'queued');
    providerStatus = 0;
    const processing = await refresh();
    assert.equal(processing.status, 200);
    assert.equal((await processing.json()).job.state, 'processing');
    providerStatus = 1;
    const failed = await refresh();
    assert.equal(failed.status, 200);
    assert.equal((await failed.json()).job.state, 'failed');
    assert.equal(job.source_media_id, mediaId);
    assert.equal(job.result_media_id, null);
    assert.equal(providerPosts, 1);
    const retryId = '44444444-4444-4444-8444-444444444444';
    const policy = () => saved.fetch(`http://127.0.0.1:${server.address().port}/spaces/reconstruction/retry-policy`,
      { headers: { Authorization: 'Bearer synthetic' } });
    assert.equal((await (await policy()).json()).available, false);
    const retryBody = { ...body, requestId: retryId, retryOfJobId: jobId, authorizedCreditLimit: 1 };
    assert.equal((await request({ ...retryBody, consentToExternalTransfer: false })).status, 400);
    assert.equal((await request({ ...retryBody, authorizedCreditLimit: 2 })).status, 400);
    const notInstalled = await request(retryBody);
    assert.equal(notInstalled.status, 503);
    assert.equal((await notInstalled.json()).code, 'RECONSTRUCTION_RETRY_NOT_AVAILABLE');
    assert.equal(providerPosts, 1, 'missing local migration must never reach provider submission');
    retryAvailable = true;
    assert.equal((await (await policy()).json()).available, true);
    const retry = await request(retryBody);
    assert.equal(retry.status, 202);
    assert.equal((await retry.json()).job.retry_of_job_id, jobId);
    assert.equal(providerPosts, 2);
    assert.equal(allJobs.get(jobId).state, 'failed');
    assert.equal(allJobs.size, 2);
    assert.equal((await request(retryBody)).status, 202);
    assert.equal(providerPosts, 2, 'retrying HTTP request reuses claim and never spends another credit');
    assert.equal((await request({ ...retryBody, requestId: '55555555-5555-4555-8555-555555555555' })).status, 409);
    assert.equal(providerPosts, 2);
  } finally {
    globalThis.fetch = saved.fetch;
    for (const [name, value] of Object.entries({ SUPABASE_URL: saved.supabase,
      SUPABASE_PUBLISHABLE_KEY: saved.key, KIRI_API_KEY: saved.kiri })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
