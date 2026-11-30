import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { zipSync } from 'fflate';

test('KIRI result downloader rejects private and reserved IPv4 destinations', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'go-space-model-download-'));
  try {
    const file = join(directory, 'download.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceModelDownload.ts', import.meta.url))],
      outfile: file, bundle: true, platform: 'node', format: 'esm' });
    const { publicAssetIpv4, pinnedPublicLookup, downloadKiriModels,
      extractKiriModelStream, captureArchiveChunks } = await import(pathToFileURL(file).href);
    for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.16.0.1',
      '192.168.1.34', '100.69.103.120', '203.0.113.7', '::1'])
      assert.equal(publicAssetIpv4(ip), false, ip);
    assert.equal(publicAssetIpv4('8.8.8.8'), true);
    const pinned = pinnedPublicLookup('8.8.8.8');
    pinned('example.com', { all: true }, (error, answers) => {
      assert.equal(error, null);
      assert.deepEqual(answers, [{ address: '8.8.8.8', family: 4 }]);
    });
    pinned('example.com', { all: false }, (error, address, family) => {
      assert.equal(error, null);
      assert.equal(address, '8.8.8.8');
      assert.equal(family, 4);
    });
    await assert.rejects(downloadKiriModels(new URL('https://127.0.0.1/archive.zip')), /unsafe/);
    await assert.rejects(downloadKiriModels(new URL('http://example.com/archive.zip')), /unsafe/);
    const glb = Buffer.alloc(12);
    glb.write('glTF'); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(12, 8);
    const archive = zipSync({ 'unused/noise.bin': randomBytes(41_000_000), 'room.glb': glb },
      { level: 0 });
    assert.ok(archive.length > 40_000_000);
    async function* pieces() {
      for (let offset = 0; offset < archive.length; offset += 65536)
        yield archive.subarray(offset, offset + 65536);
    }
    const files = await extractKiriModelStream(pieces());
    assert.deepEqual(files.map(row => row.kind), ['mesh']);
    assert.deepEqual(Buffer.from(files[0].bytes), glb);
    const noMesh = zipSync({ 'result/scene.ply': Buffer.from('ply\nformat ascii 1.0\nend_header\n'),
      'result/preview.jpg': Buffer.from([255, 216, 255]) });
    await assert.rejects(extractKiriModelStream((async function* () { yield noMesh; })()),
      /glb=0\/0, large=0, invalid=0, ply=1\//);
    const raw = randomBytes(30_000_101), stored = [];
    let completed = null, streamed = 0;
    for await (const chunk of captureArchiveChunks((async function* () {
      yield raw.subarray(0, 7); yield raw.subarray(7);
    })(), { onPart: async (index, bytes) => { stored[index] = Buffer.from(bytes); },
      onComplete: async (parts, bytes) => { completed = { parts, bytes }; } })) streamed += chunk.length;
    assert.deepEqual(completed, { parts: 2, bytes: raw.length });
    assert.deepEqual(stored.map(part => part.length), [30_000_000, 101]);
    assert.deepEqual(Buffer.concat(stored), raw);
    assert.equal(streamed, raw.length);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
