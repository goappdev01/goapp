import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('GO Espacios API requires a live ADMIN session and confirms hosted config and private references', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-space-routes-'));
  const outfile = path.join(dir, 'router.mjs');
  await build({ entryPoints: ['src/routes/goSpaces.ts'], outfile, bundle: true, platform: 'node', format: 'esm',
    banner: { js: `import {createRequire as createRequireForTest} from 'node:module';const require=createRequireForTest(import.meta.url);` } });
  const toolOutfile = path.join(dir, 'space-tool.mjs');
  await build({ entryPoints: ['src/lib/centralAiSpaceTools.ts'], outfile: toolOutfile, bundle: true, platform: 'node', format: 'esm',
    banner: { js: `import {createRequire as createRequireForTest} from 'node:module';const require=createRequireForTest(import.meta.url);` } });
  const { default: router } = await import(pathToFileURL(outfile));
  const { readCentralSpaceContext } = await import(pathToFileURL(toolOutfile));
  const { default: express } = await import('express');
  const app = express(); app.use(express.json()); app.use('/supabase/admin/spaces', router);
  app.use('/api/supabase/admin/spaces', router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const fetchOriginal = globalThis.fetch;
  const urlOriginal = process.env.SUPABASE_URL, keyOriginal = process.env.SUPABASE_PUBLISHABLE_KEY;
  const portOriginal = process.env.PORT;
  process.env.SUPABASE_URL = 'https://test.invalid'; process.env.SUPABASE_PUBLISHABLE_KEY = 'synthetic-key';
  process.env.PORT = String(server.address().port);
  const actor = '11111111-1111-4111-8111-111111111111';
  const space = '22222222-2222-4222-8222-222222222222';
  const calls = [];
  let enabled = true;
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith('https://test.invalid')) return fetchOriginal(url, init);
    const u = new URL(url); calls.push({ path: u.pathname, method: init.method ?? 'GET', body: init.body });
    if (u.pathname === '/auth/v1/user') return Response.json({ id: actor });
    if (u.pathname === '/rest/v1/admin_memberships')
      return Response.json([{ user_id: actor, level: 'owner', active: enabled, permissions: [] }]);
    if (u.pathname === '/rest/v1/go_space_template_state') return Response.json([]);
    if (u.pathname === '/rest/v1/go_spaces' && u.searchParams.has('import_key')) return Response.json([
      { id: space, import_key: 'go-capture-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Vivienda propia',
        kind: 'demo', published: false, created_at: '2026-11-29T10:00:00Z' }]);
    if (u.pathname === '/rest/v1/go_spaces') return Response.json([
      { id: space, import_key: 'go-espacios-demo-home', business_id: null }]);
    if (u.pathname === '/rest/v1/rpc/go_space_create_private_capture') {
      const body = JSON.parse(init.body);
      return Response.json({ id: space, importKey: `go-capture-${body.p_request_id}`,
        name: body.p_name, kind: 'demo', published: false });
    }
    if (u.pathname === '/rest/v1/go_space_incidents') return Response.json([
      { space_id: space, id: 'incident-1', number: 1, title: 'Grieta', priority: 'alta', status: 'pendiente',
        planned_for: '2026-11-30', due_on: '2026-12-06', anchor: { roomId: 'salon', surfaceId: 'wall-1' },
        record: { description: 'Pared', responsibleId: 'ana' } },
    ]);
    if (u.pathname === '/rest/v1/rpc/go_space_config_set') {
      const body = JSON.parse(init.body);
      return Response.json({ owner_id: actor, revision: 0, state: body.p_state });
    }
    if (u.pathname === '/rest/v1/go_space_media' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      return Response.json([body]);
    }
    if (u.pathname === '/rest/v1/go_space_media' && u.searchParams.has('id')) return Response.json([]);
    if (u.pathname === '/rest/v1/go_space_media') return Response.json([
      { id: 'plan-1', space_id: space, kind: 'photo', phase: null, mime_type: 'image/jpeg',
        byte_size: 120, metadata: { name: 'Plano', usage: 'plan' }, created_at: '2026-11-28T10:00:00Z' },
      { id: 'manual-1', space_id: space, kind: 'document', phase: null, mime_type: 'application/pdf',
        byte_size: 120, metadata: { name: 'Manual', usage: 'document', documentType: 'manual' },
        created_at: '2026-11-28T10:00:00Z' },
      { id: 'inc-1', space_id: space, kind: 'photo', phase: 'before', mime_type: 'image/jpeg',
        byte_size: 120, metadata: { name: 'Grieta' }, created_at: '2026-11-28T10:00:00Z' },
      { id: 'capture-1', space_id: space, kind: 'video', phase: null, mime_type: 'video/mp4',
        byte_size: 120, metadata: { name: 'Salón', usage: 'capture' }, created_at: '2026-11-29T10:00:00Z' },
    ]);
    if (u.pathname.startsWith('/storage/v1/object/go-space-files/')) return Response.json({ Key: u.pathname });
    return Response.json({ code: 'unexpected' }, { status: 500 });
  };
  const request = (route, init = {}) => fetchOriginal(`http://127.0.0.1:${server.address().port}/supabase/admin/spaces${route}`,
    { ...init, headers: { Authorization: 'Bearer synthetic', 'Content-Type': 'application/json', ...init.headers } });
  try {
    assert.equal((await request('/config/templates', { headers: { Authorization: '' } })).status, 401);
    enabled = false;
    assert.equal((await request('/config/templates')).status, 403);
    enabled = true;
    assert.deepEqual(await (await request('/config/templates')).json(), { configuration: null });
    const state = { templates: [], assignments: [], activeTemplateId: null };
    const saved = await request('/config/templates', { method: 'PUT', body: JSON.stringify({ state,
      expectedRevision: -1, requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }) });
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).configuration.state, state);
    assert.equal(calls.find(call => call.path.endsWith('/go_space_config_set'))?.method, 'POST');
    assert.equal((await request('/config/templates', { method: 'PUT', body: JSON.stringify({ state,
      expectedRevision: -1, requestId: 'invalid' }) })).status, 400);
    const refs = await request(`/${space}/references`);
    assert.equal(refs.status, 200);
    assert.deepEqual((await refs.json()).references.map(row => row.id), ['plan-1', 'manual-1']);
    assert.equal((await request('/private-captures', { headers: { Authorization: '' } })).status, 401);
    const privateList = await request('/private-captures');
    assert.deepEqual((await privateList.json()).spaces.map(row => row.name), ['Vivienda propia']);
    const created = await request('/private-captures', { method: 'POST', body: JSON.stringify({
      requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Vivienda propia' }) });
    assert.equal(created.status, 200);
    assert.equal((await created.json()).space.published, false);
    const captures = await request(`/${space}/captures`);
    assert.deepEqual((await captures.json()).captures.map(row => row.id), ['capture-1']);
    const calendar = await request('/calendar?from=2026-11-30&to=2026-12-06');
    assert.equal(calendar.status, 200);
    assert.deepEqual((await calendar.json()).events.map(row => [row.id, row.dateISO]), [
      ['go-espacios:go-espacios-demo-home:incident-1:actuation', '2026-11-30'],
      ['go-espacios:go-espacios-demo-home:incident-1:deadline', '2026-12-06'],
    ]);
    const context = await request('/incidents/incident-1/context');
    assert.equal(context.status, 200);
    const incident = (await context.json()).incident;
    assert.deepEqual([incident.id, incident.title, incident.description], ['incident-1', 'Grieta', 'Pared']);
    assert.equal('record' in incident, false);
    assert.equal('anchor' in incident, false);
    const aiContext = await readCentralSpaceContext('Bearer synthetic', 'incident-1', '{}', new AbortController().signal);
    assert.deepEqual([aiContext.id, aiContext.title], ['incident-1', 'Grieta']);
    await assert.rejects(() => readCentralSpaceContext('Bearer synthetic', 'another-incident', '{}', new AbortController().signal));
    const badFile = await request(`/${space}/media/media-1/content`, { method: 'POST',
      headers: { 'Content-Type': 'application/pdf' }, body: 'not a PDF' });
    assert.equal(badFile.status, 400);
    assert.equal(calls.filter(call => call.path.startsWith('/storage/')).length, 0);
    const goodFile = await request(`/${space}/media/media-1/content`, { method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-go-space-usage': 'plan' },
      body: '%PDF-1.4\nsynthetic document' });
    assert.equal(goodFile.status, 200);
    const receipt = (await goodFile.json()).media;
    assert.equal(receipt.id, 'media-1');
    assert.equal(receipt.metadata.usage, 'plan');
    assert.equal(calls.filter(call => call.path.startsWith('/storage/')).length, 1);
    const invalidDocument = await request(`/${space}/media/manual-invalid/content`, { method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-go-space-usage': 'document',
        'x-go-space-document-type': 'unlisted' }, body: '%PDF-1.4\nsynthetic document' });
    assert.equal(invalidDocument.status, 400);
    const document = await request(`/${space}/media/manual-valid/content`, { method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-go-space-usage': 'document',
        'x-go-space-document-type': 'manual' }, body: '%PDF-1.4\nsynthetic document' });
    assert.equal(document.status, 200);
    assert.deepEqual((await document.json()).media.metadata,
      { name: 'archivo.pdf', usage: 'document', documentType: 'manual' });
    const badCapture = await request(`/${space}/media/photo-capture/content`, { method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'x-go-space-usage': 'capture' },
      body: Buffer.from([255, 216, 255, 1]) });
    assert.equal(badCapture.status, 400);
    const video = await request(`/${space}/media/video-capture/content`, { method: 'POST',
      headers: { 'Content-Type': 'video/mp4', 'x-go-space-usage': 'capture' },
      body: Buffer.from([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]) });
    assert.equal(video.status, 422);
    assert.equal((await video.json()).code, 'RECONSTRUCTION_VIDEO_INVALID');
  } finally {
    globalThis.fetch = fetchOriginal;
    if (urlOriginal === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = urlOriginal;
    if (keyOriginal === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = keyOriginal;
    if (portOriginal === undefined) delete process.env.PORT; else process.env.PORT = portOriginal;
    await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true });
  }
});
