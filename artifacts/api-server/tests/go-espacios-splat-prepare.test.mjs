import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

test('private Gaussian extraction ignores other ZIP entries and preserves the exact PLY', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-space-splat-'));
  try {
    const outfile = path.join(dir, 'prepare.mjs');
    await build({ entryPoints: [fileURLToPath(new URL('../src/lib/spaceSplatPrepare.ts', import.meta.url))],
      outfile, bundle: true, platform: 'node', format: 'esm' });
    const { extractPrivateSplat, preparePrivateSog } = await import(pathToFileURL(outfile).href);
    const ply = Buffer.from('ply\nformat binary_little_endian 1.0\nelement vertex 0\nend_header\n');
    const archive = zipSync({ '3DModel.glb': Buffer.from('glTF'), 'nested/3DGS.ply': ply,
      'unused.txt': Buffer.from('not a model') });
    async function* pieces() { for (let i = 0; i < archive.length; i += 17) yield archive.subarray(i, i + 17); }
    assert.deepEqual(Buffer.from(await extractPrivateSplat(pieces())), ply);
    await assert.rejects(extractPrivateSplat((async function* () {
      yield zipSync({ 'only.glb': Buffer.from('glTF') }); })()), /no Gaussian PLY/);
    await assert.rejects(extractPrivateSplat((async function* () {
      yield zipSync({ 'bad.ply': Buffer.from('not a PLY') }); })()), /invalid/);
    await assert.rejects(preparePrivateSog(Buffer.from('not a PLY')), /invalid/);

    // Optional private integration fixture: no private data is part of Git or test output.
    if (process.env.GO_SPACE_TEST_PRIVATE_ARCHIVE && process.env.GO_SPACE_TEST_PRIVATE_PLY) {
      const actual = await extractPrivateSplat(createReadStream(process.env.GO_SPACE_TEST_PRIVATE_ARCHIVE));
      const expected = readFileSync(process.env.GO_SPACE_TEST_PRIVATE_PLY);
      assert.equal(createHash('sha256').update(actual).digest('hex'),
        createHash('sha256').update(expected).digest('hex'));
      assert.equal(actual.length, expected.length);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
