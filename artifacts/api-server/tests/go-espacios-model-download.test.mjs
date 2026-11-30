import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('KIRI result downloader rejects private and reserved IPv4 destinations', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'go-space-model-download-'));
  try {
    const file = join(directory, 'download.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceModelDownload.ts', import.meta.url))],
      outfile: file, bundle: true, platform: 'node', format: 'esm' });
    const { publicAssetIpv4, pinnedPublicLookup, downloadKiriArchive } = await import(pathToFileURL(file).href);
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
    await assert.rejects(downloadKiriArchive(new URL('https://127.0.0.1/archive.zip')), /unsafe/);
    await assert.rejects(downloadKiriArchive(new URL('http://example.com/archive.zip')), /unsafe/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
