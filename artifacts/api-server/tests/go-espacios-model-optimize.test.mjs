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

test('mesh simplification compacts positions and UVs together without changing the original', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'go-space-simplify-'));
  try {
    const file = join(directory, 'optimize.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceModelOptimize.ts', import.meta.url))],
      outfile: file, bundle: true, platform: 'node', format: 'esm',
      external: ['sharp'],
      banner: { js: "import { createRequire as __testCreateRequire } from 'node:module'; globalThis.require = __testCreateRequire(import.meta.url);" } });
    const { simplifyGeometry } = await import(pathToFileURL(file).href);
    const document = new Document();
    const buffer = document.createBuffer();
    const side = 32;
    const positions = [], uvs = [], indices = [];
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) {
      positions.push(x, y, Math.sin(x / 5) * Math.cos(y / 5));
      uvs.push(x / side, y / side);
    }
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const a = y * (side + 1) + x, b = a + 1, c = a + side + 1, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
    const primitive = document.createPrimitive()
      .setAttribute('POSITION', document.createAccessor().setType('VEC3')
        .setArray(new Float32Array(positions)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', document.createAccessor().setType('VEC2')
        .setArray(new Float32Array(uvs)).setBuffer(buffer))
      .setIndices(document.createAccessor().setArray(new Uint32Array(indices)).setBuffer(buffer));
    document.createScene().addChild(document.createNode().setMesh(document.createMesh().addPrimitive(primitive)));
    const source = await new NodeIO().writeBinary(document);
    const result = await simplifyGeometry(document, 0.18);
    assert.ok(result.after > 0 && result.after < result.before);
    const reducedPositions = primitive.getAttribute('POSITION').getArray();
    const reducedUvs = primitive.getAttribute('TEXCOORD_0').getArray();
    const reducedIndices = primitive.getIndices().getArray();
    assert.equal(reducedPositions.length / 3, reducedUvs.length / 2);
    assert.ok(Math.max(...reducedIndices) < reducedPositions.length / 3);
    for (let i = 0; i < reducedUvs.length / 2; i++) {
      assert.ok(Math.abs(reducedUvs[i * 2] - reducedPositions[i * 3] / side) < 1e-6);
      assert.ok(Math.abs(reducedUvs[i * 2 + 1] - reducedPositions[i * 3 + 1] / side) < 1e-6);
    }
    const derivative = await new NodeIO().writeBinary(document);
    assert.ok(derivative.length < source.length);
    assert.equal((await new NodeIO().readBinary(source)).getRoot().listMeshes().length, 1);
    const reopened = await new NodeIO().readBinary(derivative);
    const reopenedPrimitive = reopened.getRoot().listMeshes()[0].listPrimitives()[0];
    assert.equal(reopenedPrimitive.getIndices().getCount(), reducedIndices.length);
    assert.equal(reopenedPrimitive.getAttribute('POSITION').getCount(), reducedPositions.length / 3);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('triangle-soup photogrammetry vertices are welded before simplification', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'go-space-weld-'));
  try {
    const file = join(directory, 'optimize.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceModelOptimize.ts', import.meta.url))],
      outfile: file, bundle: true, platform: 'node', format: 'esm', external: ['sharp'],
      banner: { js: "import { createRequire as __testCreateRequire } from 'node:module'; globalThis.require = __testCreateRequire(import.meta.url);" } });
    const { simplifyGeometry } = await import(pathToFileURL(file).href);
    const document = new Document(), buffer = document.createBuffer();
    const positions = [], uvs = [], side = 24;
    const corner = (x, y) => { positions.push(x, y, Math.sin(x / 4) * Math.cos(y / 4)); uvs.push(x / side, y / side); };
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      corner(x, y); corner(x + 1, y); corner(x, y + 1);
      corner(x + 1, y); corner(x + 1, y + 1); corner(x, y + 1);
    }
    const primitive = document.createPrimitive()
      .setAttribute('POSITION', document.createAccessor().setType('VEC3')
        .setArray(new Float32Array(positions)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', document.createAccessor().setType('VEC2')
        .setArray(new Float32Array(uvs)).setBuffer(buffer));
    document.createScene().addChild(document.createNode().setMesh(document.createMesh().addPrimitive(primitive)));
    const result = await simplifyGeometry(document, 0.18);
    assert.ok(result.after < result.before / 2, `expected substantial reduction, got ${result.after}/${result.before}`);
    const glb = await new NodeIO().writeBinary(document);
    const reopened = (await new NodeIO().readBinary(glb)).getRoot().listMeshes()[0].listPrimitives()[0];
    assert.equal(reopened.getIndices().getCount() / 3, result.after);
    assert.equal(reopened.getAttribute('POSITION').getCount(), reopened.getAttribute('TEXCOORD_0').getCount());
  } finally { await rm(directory, { recursive: true, force: true }); }
});
