import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { Readable } from 'node:stream';
const require = createRequire(import.meta.url);
const { createLocalSpaceRecoveryMiddleware } = require('../scripts/local-space-recovery-server.cjs');
const SPACE = '5111d445-783c-44e4-be07-0360014ae4af';
test('recovery requires official ownership, preserves exact originals and isolates partial, duplicate and conflicting uploads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'go-salon-recovery-'));
  let calls = 0;
  const handler = createLocalSpaceRecoveryMiddleware({ apiBase: 'https://dev-api.example/api', root, fetch: async (url, options) => {
    calls++;
    assert.equal(url, 'https://dev-api.example/api/supabase/admin/spaces/private-captures');
    return new Response(JSON.stringify({ spaces: options.headers.Authorization === 'Bearer owner' ? [{ id: SPACE }] : [] }));
  } });
  const server = http.createServer((req, res) => handler(req, res, () => { res.writeHead(404); res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/_go-spaces-local/recover/`;
  const original = Buffer.from('local-video-byte-fixture-not-a-real-reconstruction');
  const send = (token, bytes = original, expected = bytes.length, space = SPACE) => fetch(base + space + '/video-1', {
    method: 'POST', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'Content-Type': 'video/mp4', 'x-go-file-bytes': String(expected), 'x-go-file-name': 'original.mp4' }, body: bytes,
  });
  try {
    assert.equal((await send(null)).status, 401); assert.equal(calls, 0);
    assert.equal((await send('other')).status, 403);
    assert.equal((await send('owner', original, original.length, '22222222-2222-4222-8222-222222222222')).status, 404);
    assert.equal((await send('owner', original, 1000000001)).status, 413);
    const first = await (await send('owner')).json();
    assert.equal(first.sha256, createHash('sha256').update(original).digest('hex'));
    assert.equal(first.bytes, original.length);
    const second = await (await send('owner')).json(); assert.equal(first.sha256, second.sha256);
    const changed = await (await send('owner', Buffer.from('different-retained-original'))).json();
    assert.notEqual(changed.sha256, first.sha256);
    const files = await readdir(join(root, SPACE));
    assert.equal(files.filter(name => name.endsWith('.mp4')).length, 2);
    assert.deepEqual(await readFile(join(root, SPACE, `video-1-${first.sha256}.mp4`)), original);
    assert.equal((await fetch(base + SPACE + '/video-1')).status, 404); // No unauthenticated downloads.
    assert.equal((await send('owner', original, original.length + 1)).status, 503);
    assert.equal((await readdir(join(root, SPACE))).filter(name => name.endsWith('.mp4')).length, 2);
    const report = { version: 1, spaceId: SPACE, items: [{ id: 'video-1', name: 'video.MOV', available: true,
      declaredBytes: original.length, actualBytes: original.length, outcome: 'saved', sha256: first.sha256,
      extraPath: 'file:///never-persist-this' }] };
    const inventoryResult = await fetch(base + SPACE + '/report', { method: 'POST', headers: {
      Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(report) });
    assert.equal(inventoryResult.status, 200);
    const inventoryFile = (await readdir(join(root, SPACE))).find(name => name.startsWith('device-inventory-'));
    const inventory = JSON.parse(await readFile(join(root, SPACE, inventoryFile), 'utf8'));
    assert.equal(inventory.items[0].sha256, first.sha256);
    assert.equal(JSON.stringify(inventory).includes('file:///'), false);

    // Transport fixture, not a video/reconstruction: exercise a complete original
    // beyond the previous 120 MB cutoff without allocating the file in memory.
    const chunk=Buffer.alloc(1024*1024,17),digest=createHash('sha256');
    async function* bytes(){for(let i=0;i<128;i++){digest.update(chunk);yield chunk;}}
    const large=await fetch(base+SPACE+'/large-original',{method:'POST',headers:{Authorization:'Bearer owner',
      'Content-Type':'video/quicktime','x-go-file-bytes':String(chunk.length*128)},body:Readable.from(bytes()),duplex:'half'});
    assert.equal(large.status,200);const receipt=await large.json();
    assert.equal(receipt.bytes,134217728);assert.equal(receipt.sha256,digest.digest('hex'));
    assert.equal((await readdir(join(root,SPACE))).filter(name=>name.startsWith('large-original-')&&name.endsWith('.mov')).length,1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
    await rm(root, { recursive: true, force: true });
  }
});
