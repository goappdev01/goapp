import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const { createLocalSpaceModelMiddleware } = require('../scripts/local-space-model-server.cjs');
const { withBuildInfo } = require('../../../tools/metro-sync/build-info.cjs');

test('official version middleware preserves the private reconstruction guard and ordinary Metro routes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'go-private-model-composition-'));
  const privateModels = createLocalSpaceModelMiddleware({ apiBase: 'https://dev-api.example/api', root: join(root, 'models') });
  const config = withBuildInfo({ server: { enhanceMiddleware: next =>
    (req, res, finish) => privateModels(req, res, () => next(req, res, finish)) } }, join(root, 'artifacts', 'go-app-mobile'));
  const handler = config.server.enhanceMiddleware((_req, res) => { res.writeHead(404); res.end(); });
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const version = await (await fetch(base + '/__go/version')).json();
    assert.equal(version.schema, 1); assert.equal(JSON.stringify(version).includes(root), false);
    assert.equal((await fetch(base + '/_go-spaces-local/catalog', { method: 'POST' })).status, 401);
    assert.equal((await fetch(base + '/status')).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
    await rm(root, { recursive: true, force: true });
  }
});

for (const provider of ['colmap-openmvs', 'go-hybrid']) test(`private ${provider} adapter checks ownership and expires signed access`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'go-private-model-policy-'));
  const id = '11111111-1111-4111-8111-111111111111', spaceId = '22222222-2222-4222-8222-222222222222';
  const versionId = '33333333-3333-4333-8333-333333333333';
  // Byte fixture tests HTTP access policy only, not a reconstruction or a working mesh.
  const bytes = Buffer.from('glTF-access-policy-fixture-only');
  await mkdir(join(root, id)); await writeFile(join(root, id, 'model.glb'), bytes);
  const manifest = { id, spaceId, versionId, modelVersion: (provider === 'go-hybrid' ? 'hybrid-' : 'colmap-') + 'a'.repeat(32),
    provider, provenance: { simulated: provider === 'go-hybrid' }, name: 'Private fixture', calibratedMeters: false, partial: true, bytes: bytes.length,
    reviewDisposition: { decisionId: '44444444-4444-4444-8444-444444444444', hidden: true },
    sha256: createHash('sha256').update(bytes).digest('hex') };
  await writeFile(join(root, id, 'manifest.json'), JSON.stringify(manifest));
  let time = 0, calls = 0;
  const middleware = createLocalSpaceModelMiddleware({ apiBase: 'https://dev-api.example/api', root, now: () => time, fetch: async (url, options) => {
    calls++; assert.equal(url, 'https://dev-api.example/api/supabase/admin/spaces/private-captures');
    return new Response(JSON.stringify({ spaces: options.headers.Authorization === 'Bearer owner'
      ? [{ id: spaceId, import_key: 'go-capture-' + spaceId }] : [] }), { status: 200 });
  } });
  const server = http.createServer((req, res) => middleware(req, res, () => { res.writeHead(404); res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, token, body = {}) => fetch(base + '/_go-spaces-local/' + path, { method: 'POST',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post('catalog')).status, 401); assert.equal(calls, 0);
    assert.deepEqual((await (await post('catalog', 'other')).json()).models, []);
    assert.equal((await post('access', 'other', { id })).status, 404);
    const catalogue = await (await post('catalog', 'owner')).json();
    assert.equal(catalogue.models[0].id, id); assert.equal(JSON.stringify(catalogue).includes(root), false);
    assert.deepEqual(catalogue.models[0].reviewDisposition,manifest.reviewDisposition,'retired geometry is retained for original incident links');
    assert.equal((await fetch(base + '/_go-spaces-local/file/unknown')).status, 403);
    const receipt = await (await post('access', 'owner', { id })).json();
    assert.equal(receipt.expiresIn, 300);
    const actual = await fetch(base + receipt.path);
    assert.deepEqual(Buffer.from(await actual.arrayBuffer()), bytes);
    time = 300001;
    assert.equal((await fetch(base + receipt.path)).status, 403);
    if (provider === 'go-hybrid') {
      await writeFile(join(root, id, 'manifest.json'), JSON.stringify({ ...manifest, provenance: { simulated: false } }));
      assert.equal((await post('catalog', 'owner')).status, 503);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
    await rm(root, { recursive: true, force: true });
  }
});
