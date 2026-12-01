import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { randomFillSync } from 'node:crypto';

async function compiled(entry, plugins = []) {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-catalog-intake-'));
  const outfile = path.join(dir, 'module.mjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm', plugins,
    banner: { js: "import {createRequire as createIntakeRequire} from 'node:module';const require=createIntakeRequire(import.meta.url);" } });
  return { module: await import(pathToFileURL(outfile)), dispose: () => rm(dir, { recursive: true, force: true }) };
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, bytes) {
  const head = Buffer.alloc(8), checksum = Buffer.alloc(4);
  head.writeUInt32BE(bytes.length); head.write(type, 4);
  checksum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), bytes])));
  return Buffer.concat([head, bytes, checksum]);
}
// A decodable PNG, deliberately noisy to exercise phone-size transport. This is NOT a menu OCR acceptance fixture.
function largePng(side = 1200) {
  const header = Buffer.alloc(13), pixels = randomFillSync(Buffer.alloc((side * 3 + 1) * side));
  header.writeUInt32BE(side); header.writeUInt32BE(side, 4); header[8] = 8; header[9] = 2;
  for (let row = 0; row < side; row++) pixels[row * (side * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

test('real-size image and PDF bytes pass bounded Base64 intake without V8 regex recursion', async () => {
  const { module: doc, dispose } = await compiled('src/lib/catalogDocument.ts');
  const { module: encoding, dispose: disposeEncoding } = await compiled('src/lib/catalogFileEncoding.ts');
  try {
    const png = largePng();
    assert.ok(png.length > 4_000_000 && png.length < 5 * 1024 * 1024);
    assert.deepEqual(doc.catalogDocumentBytes('image', 'image/png', png.toString('base64')), png);
    // A real PDF containing a large attachment, not a forged PDF signature.
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.create(); pdf.addPage();
    await pdf.attach(randomFillSync(Buffer.alloc(4_000_000)), 'intake.bin');
    const bytes = Buffer.from(await pdf.save());
    assert.deepEqual(doc.catalogDocumentBytes('pdf', 'application/pdf', bytes.toString('base64')), bytes);
    const max = 5 * 1024 * 1024;
    for (const size of [max - 2, max - 1, max])
      assert.equal(encoding.decodeCatalogBase64(Buffer.alloc(size, 255).toString('base64'), max).length, size);
    assert.equal(encoding.decodeCatalogBase64(Buffer.alloc(max + 1).toString('base64'), max), null);
    for (const invalid of ['', '%%%=', 'YQ=', 'YQ===', 'YQ==\n', 'Y Q=', 'YR==', 'YWF=', 'AAAA====', '=AAA'])
      assert.equal(encoding.decodeCatalogBase64(invalid, max), null, invalid);
  } finally { await dispose(); await disposeEncoding(); }
});

test('native engine failures preserve distinct safe diagnostics (fault injection, not OCR acceptance)', async () => {
  const plugin = {name:'engine-failure',setup(build) {
    build.onResolve({filter:/^node:child_process$/},()=>({path:'cli',namespace:'fault'}));
    build.onLoad({filter:/.*/,namespace:'fault'},()=>({loader:'js',contents:`
      import {promisify} from 'node:util';
      export function execFile(){}
      execFile[promisify.custom]=async()=>{throw Object.assign(new Error('private document path'),globalThis.__intakeFault,{stderr:'private document text'});};
    `}));
  }};
  const { module: doc, dispose } = await compiled('src/lib/catalogDocument.ts', [plugin]);
  const oldWarn = console.warn, logs = [];
  console.warn = (...values) => logs.push(values);
  try {
    const png = largePng(100).toString('base64');
    for (const [fault, code] of [
      [{code:'ENOENT'},'CATALOG_ENGINE_MISSING'],
      [{code:1,killed:true,signal:'SIGTERM'},'CATALOG_ENGINE_TIMEOUT'],
      [{code:'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'},'CATALOG_ENGINE_OUTPUT_LIMIT'],
      [{code:1},'CATALOG_ENGINE_FAILED'],
    ]) {
      globalThis.__intakeFault = fault;
      await assert.rejects(() => doc.extractCatalogDocument('image','image/png',png), error => error.code === code);
      assert.equal(logs.at(-1)[1].code, code);
    }
    assert.doesNotMatch(JSON.stringify(logs),/private document/);
  } finally { console.warn = oldWarn; delete globalThis.__intakeFault; await dispose(); }
});

test('actual Express body limits accept a 5 MiB document for owner and verified-business extract and AI routes', async () => {
  const oldMode = process.env.NODE_ENV, oldLevel = process.env.LOG_LEVEL;
  process.env.NODE_ENV = 'production'; process.env.LOG_LEVEL = 'silent';
  const { module: { default: app }, dispose } = await compiled('src/app.ts');
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const id = '11111111-1111-4111-8111-111111111111';
  const body = JSON.stringify({source:'pdf',mime:'application/pdf',content_base64:Buffer.alloc(5 * 1024 * 1024).toString('base64')});
  const base = `http://127.0.0.1:${server.address().port}/api/supabase`;
  const post = (route, payload = body) => fetch(base + route, {method:'POST',headers:{'content-type':'application/json'},body:payload});
  try {
    for (const prefix of [`/admin/business-documents/${id}`, '/admin/business-documents/legacy', `/manage/businesses/${id}`]) {
      for (const suffix of ['/extract', '/ai/interpret']) {
        const response = await post(`${prefix}/catalog-import${suffix}`);
        assert.equal(response.status, 401, 'File must reach the existing authentication gate, never 413/502');
        await response.arrayBuffer();
      }
    }
    const oversized = await post(`/admin/business-documents/${id}/catalog-import/extract`, JSON.stringify({content_base64:'A'.repeat(7 * 1024 * 1024)}));
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).code, 'CATALOG_FILE_TOO_LARGE');
  } finally {
    await new Promise(resolve => server.close(resolve)); await dispose();
    if (oldMode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldMode;
    if (oldLevel === undefined) delete process.env.LOG_LEVEL; else process.env.LOG_LEVEL = oldLevel;
  }
});
