import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function bundle(entry) {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-catalog-photo-'));
  const outfile = path.join(dir, 'module.mjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm',
    banner: { js: `import {createRequire} from 'node:module';const require=createRequire(import.meta.url);` } });
  return { module: await import(pathToFileURL(outfile)), cleanup: () => rm(dir, { recursive: true, force: true }) };
}

const business = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const photo = '33333333-3333-4333-8333-333333333333';

test('photo references stay in the owning business and examples match bundled assets', async () => {
  const { module: photos, cleanup } = await bundle('src/lib/catalogPhotos.ts');
  try {
    const reference = photos.catalogPhotoReference(business, photo);
    assert.equal(photos.catalogPhotoObjectPath(reference, business), `${business}/${photo}.jpg`);
    assert.equal(photos.catalogPhotoObjectPath(reference, other), null);
    assert.equal(photos.allowedCatalogPhotoReference(reference, business), true);
    assert.equal(photos.allowedCatalogPhotoReference(reference, other), false);
    assert.equal(photos.allowedCatalogPhotoReference('https://example.invalid/photo.jpg', business), false);
    assert.equal(photos.allowedCatalogPhotoReference('data:image/jpeg;base64,AA==', business), false);
    assert.equal(photos.allowedConfiguredPhotos({ services: [{ photoUri: reference }] }, business), true);
    assert.equal(photos.allowedConfiguredPhotos({ services: [{ photoUri: reference }] }, other), false);
    const source = await readFile('../go-app-mobile/data/demoCatalogPhotos.ts', 'utf8');
    const ids = [...source.matchAll(/^\s*"?([a-z0-9-]+)"?: \(\) => require\(/gm)].map(match => match[1]);
    assert.equal(ids.length, 86);
    for (const id of ids) assert.equal(photos.allowedCatalogPhotoReference(`demo-catalog:${id}`, business), true);
    assert.equal(photos.allowedCatalogPhotoReference('demo-catalog:missing', business), false);
  } finally { await cleanup(); }
});

test('JPEG cleaning rejects oversized or malformed data and strips EXIF segments', async () => {
  const { module: photos, cleanup } = await bundle('src/lib/catalogPhotos.ts');
  try {
    const metadata = Buffer.from([0xff,0xe1,0x00,0x08,69,88,73,70,0,0]);
    const sof = Buffer.from([0xff,0xc0,0x00,0x0b,8,0,10,0,10,1,1,0x11,0]);
    const scan = Buffer.from([0xff,0xda,0,8,1,1,0,0,63,0,1,2,3,4,5,6,7,0xff,0xd9]);
    const jpeg = Buffer.concat([Buffer.from([0xff,0xd8]),metadata,sof,scan]);
    const clean = photos.cleanCatalogJpeg(jpeg);
    assert.ok(clean);
    assert.equal(clean.includes(Buffer.from('EXIF')), false);
    assert.equal(clean.length, jpeg.length - metadata.length);
    assert.equal(photos.cleanCatalogJpeg(Buffer.from('not a jpeg')), null);
    assert.equal(photos.cleanCatalogJpeg(Buffer.alloc(270001)), null);
  } finally { await cleanup(); }
});

test('upload and signed URL require authentication and the owning business', async () => {
  const { module: photos, cleanup } = await bundle('src/routes/catalogPhotos.ts');
  const { default: express } = await import('express');
  const app = express(); app.use(express.json()); app.use(photos.default);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const fetchOriginal = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://test.invalid'; process.env.SUPABASE_PUBLISHABLE_KEY = 'test';
  let owns = true, uploads = 0;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://test.invalid')) return fetchOriginal(url, init);
    const target = new URL(url);
    if (target.pathname === '/auth/v1/user') return Response.json({ id: other });
    if (target.pathname === '/rest/v1/businesses') return Response.json(owns ? [{ id: business }] : []);
    if (target.pathname.includes('/storage/v1/object/sign/')) return Response.json({ signedURL: `/object/sign/go-catalog-photos/${business}/${photo}.jpg?token=test` });
    if (target.pathname.includes('/storage/v1/object/go-catalog-photos/')) { uploads++; return Response.json({}, { status: 200 }); }
    throw new Error(`Unexpected test URL: ${target.pathname}`);
  };
  const sof = Buffer.from([0xff,0xc0,0,11,8,0,10,0,10,1,1,0x11,0]);
  const scan = Buffer.from([0xff,0xda,0,8,1,1,0,0,63,0,1,2,3,4,5,6,7,0xff,0xd9]);
  const encoded = Buffer.concat([Buffer.from([0xff,0xd8]),sof,scan]).toString('base64');
  const post = (auth = true) => fetchOriginal(`${base}/businesses/${business}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer synthetic' } : {}) },
    body: JSON.stringify({ mime_type: 'image/jpeg', content_base64: encoded }) });
  try {
    assert.equal((await post(false)).status, 401);
    const uploaded = await post();
    assert.equal(uploaded.status, 201, await uploaded.text());
    assert.equal(uploads, 1);
    owns = false;
    assert.equal((await post()).status, 404);
    assert.equal(uploads, 1);
    const signed = await fetchOriginal(`${base}/signed-url?${new URLSearchParams({ reference: `catalog-photo:${business}/${photo}.jpg` })}`,
      { headers: { Authorization: 'Bearer synthetic' } });
    assert.equal(signed.status, 200);
    assert.match((await signed.json()).url, /^https:\/\/test\.invalid\/storage\/v1\/object\/sign\//);
    assert.equal((await fetchOriginal(`${base}/signed-url?reference=bad`, { headers: { Authorization: 'Bearer synthetic' } })).status, 400);
  } finally {
    globalThis.fetch = fetchOriginal;
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_PUBLISHABLE_KEY;
    await new Promise(resolve => server.close(resolve)); await cleanup();
  }
});
