import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('KIRI adapter uses consent and limits before requests, then normalizes real status codes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'space-provider-'));
  try {
    const outfile = path.join(dir, 'provider.mjs');
    await build({ entryPoints: ['src/lib/spaceReconstructionProvider.ts'], outfile,
      bundle: true, platform: 'node', format: 'esm' });
    const { createKiriVideoAdapter } = await import(pathToFileURL(outfile));
    const calls = [];
    let status = 3;
    let responseCode = 0;
    let responseOk = true;
    const fetcher = async (url, init) => {
      calls.push({ url, init });
      if (String(url).includes('/3dgs/video')) {
        assert.equal(init.body.get('isMesh'), '1');
        assert.equal(init.body.get('fileFormat'), 'glb');
        return Response.json({ code: responseCode, ok: responseOk, data: { serialize: 'synthetic-task-123' } });
      }
      if (String(url).endsWith('/balance'))
        return Response.json({ code: responseCode, ok: responseOk, data: { balance: 10 } });
      if (String(url).includes('/getModelZip'))
        return Response.json({ code: responseCode, ok: responseOk, data: { serialize: 'synthetic-task-123',
          modelUrl: 'https://assets.kiriengine.app/model.zip' } });
      return Response.json({ code: responseCode, ok: responseOk, data: { serialize: 'synthetic-task-123', status } });
    };
    assert.throws(() => createKiriVideoAdapter('', fetcher), /clave/);
    const adapter = createKiriVideoAdapter('synthetic-test-key', fetcher);
    assert.equal(await adapter.balance(), 10);
    const input = { video: Uint8Array.from([0, 0, 0, 12, 102, 116, 121, 112]),
      fileName: 'Salon.mp4', mimeType: 'video/mp4', durationSeconds: 30,
      width: 1280, height: 720, consentToExternalTransfer: false };
    await assert.rejects(adapter.submit(input), /autorización/);
    await assert.rejects(adapter.submit({ ...input, consentToExternalTransfer: true,
      durationSeconds: 181 }), /límites/);
    assert.equal(calls.length, 1); // the balance preflight is read-only
    assert.deepEqual(await adapter.submit({ ...input, consentToExternalTransfer: true }),
      { provider: 'kiri', taskId: 'synthetic-task-123', state: 'queued' });
    assert.equal(calls.filter(call => String(call.url).includes('/3dgs/video')).length, 1);
    assert.equal((await adapter.status('synthetic-task-123')).state, 'queued');
    status = -1;
    assert.equal((await adapter.status('synthetic-task-123')).state, 'uploading');
    status = 0;
    assert.equal((await adapter.status('synthetic-task-123')).state, 'processing');
    status = 1;
    assert.equal((await adapter.status('synthetic-task-123')).state, 'failed');
    status = 2;
    assert.equal((await adapter.status('synthetic-task-123')).state, 'provider_ready');
    status = 4;
    assert.equal((await adapter.status('synthetic-task-123')).state, 'expired');
    status = 5;
    await assert.rejects(adapter.status('synthetic-task-123'), /desconocido/);
    status = 2;
    assert.equal((await adapter.resultZipUrl('synthetic-task-123')).protocol, 'https:');
    assert.equal(calls.every(call => String(call.url).startsWith('https://api.kiriengine.app/')), true);
    responseCode = 200;
    assert.equal(await adapter.balance(), 10);
    assert.equal((await adapter.submit({ ...input, consentToExternalTransfer: true })).state, 'queued');
    assert.equal((await adapter.status('synthetic-task-123')).state, 'provider_ready');
    assert.equal((await adapter.resultZipUrl('synthetic-task-123')).protocol, 'https:');
    responseOk = false;
    await assert.rejects(adapter.balance(), /rechazó/);
    const emptyBalance = createKiriVideoAdapter('synthetic-test-key', async () =>
      Response.json({ code: 200, ok: true, data: {} }));
    await assert.rejects(emptyBalance.balance(), /saldo no válido/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
