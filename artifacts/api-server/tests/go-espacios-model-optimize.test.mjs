import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Document, NodeIO } from '@gltf-transform/core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('mobile derivative keeps a small valid GLB byte-for-byte', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'go-space-optimize-'));
  try {
    const file = join(directory, 'optimize.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceModelOptimize.ts', import.meta.url))],
      outfile: file, bundle: true, platform: 'node', format: 'esm',
      external: ['sharp'],
      banner: { js: "import { createRequire as __testCreateRequire } from 'node:module'; globalThis.require = __testCreateRequire(import.meta.url);" } });
    const { optimizeSpaceGlb } = await import(pathToFileURL(file).href);
    const document = new Document();
    const buffer = document.createBuffer();
    const positions = document.createAccessor().setType('VEC3').setArray(
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer);
    const mesh = document.createMesh().addPrimitive(document.createPrimitive()
      .setAttribute('POSITION', positions));
    document.createScene().addChild(document.createNode().setMesh(mesh));
    const source = await new NodeIO().writeBinary(document);
    assert.deepEqual(Buffer.from(await optimizeSpaceGlb(source)), Buffer.from(source));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
