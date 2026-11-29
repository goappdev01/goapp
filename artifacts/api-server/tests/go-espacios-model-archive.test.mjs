import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';

test('KIRI ZIP accepts actual GLB geometry and optional PLY, rejecting absent or forged mesh', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'space-archive-'));
  try {
    const outfile = path.join(dir, 'archive.mjs');
    await build({ entryPoints: ['src/lib/spaceModelArchive.ts'], outfile,
      bundle: true, platform: 'node', format: 'esm' });
    const { extractKiriModels } = await import(pathToFileURL(outfile));
    const glb = Buffer.alloc(12);
    glb.write('glTF', 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(12, 8);
    const ply = Buffer.from('ply\nformat binary_little_endian 1.0\nend_header\n');
    const files = extractKiriModels(zipSync({ 'assets/room.glb': glb,
      'assets/splat.ply': ply, '../outside.txt': Buffer.from('ignored') }));
    assert.deepEqual(files.map(file => file.kind), ['mesh', 'splat']);
    assert.deepEqual(files.map(file => file.extension), ['glb', 'ply']);
    assert.throws(() => extractKiriModels(zipSync({ 'fake.glb': Buffer.from('not a GLB file') })), /malla GLB/);
    assert.throws(() => extractKiriModels(Buffer.from('not a zip')), /ZIP válido/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
