import { test,after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL,fileURLToPath } from 'node:url';
import { testPdf,testPng,jpegMarkerFixture,pngChunk } from './helpers/go-print-files.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(tmpdir(),'go-print-files-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({entryPoints:[path.join(root,'artifacts/api-server/src/go-print/files.ts')],outfile:path.join(dir,'files.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')}});
const p=await import(pathToFileURL(path.join(dir,'files.mjs')));
const fails=(fn,code)=>assert.throws(fn,error=>error.code===code);
test('preflight inspects PDF/PNG/JPEG bytes and never claims safe validation',async()=>{
  for(const [bytes,mime] of [[testPdf(),'application/pdf'],[testPng(),'image/png'],[jpegMarkerFixture(),'image/jpeg']]){
    assert.equal(p.preflightPrintFile(bytes,mime).validation,'preflight_only');
    assert.equal((await p.unavailablePrintAnalyzer.analyze(bytes,mime)).verdict,'unavailable');
  }
});
test('MIME spoofing, programs, unknown formats, empty and oversized files are rejected',()=>{
  fails(()=>p.preflightPrintFile(Buffer.from('MZprogram.exe'),'application/pdf'),'FILE_CONTENT_MISMATCH');
  fails(()=>p.preflightPrintFile(testPng(),'application/pdf'),'FILE_CONTENT_MISMATCH');
  fails(()=>p.preflightPrintFile(testPdf(),'image/svg+xml'),'FILE_TYPE_NOT_SUPPORTED');
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(20971521)])fails(()=>p.preflightPrintFile(bytes,'image/png'),'FILE_SIZE_EXCEEDED');
});
test('PDF actions, escaped names, attachments, encryption and active forms are rejected',()=>{
  for(const active of ['/JS (alert)', '/J#61vaScript 1 0 R','/OpenAction 1 0 R','/EmbeddedFile 1 0 R','/Encrypt 1 0 R','/XFA 1 0 R','/URI (https://test.invalid)'])
    fails(()=>p.preflightPrintFile(testPdf(active),'application/pdf'),'ACTIVE_PDF_REJECTED');
  fails(()=>p.preflightPrintFile(Buffer.concat([testPdf(),Buffer.from('program')]),'application/pdf'),'INVALID_PDF');
});
test('PNG rejects corrupt CRC, trailing data, decompression-size risks and animation',()=>{
  const corrupt=Buffer.from(testPng());corrupt[20]^=1;
  fails(()=>p.preflightPrintFile(corrupt,'image/png'),'INVALID_PNG_CRC');
  fails(()=>p.preflightPrintFile(Buffer.concat([testPng(),Buffer.from('extra')]),'image/png'),'INVALID_PNG');
  fails(()=>p.preflightPrintFile(testPng(25000,25000),'image/png'),'IMAGE_DIMENSION_LIMIT');
  const normal=testPng();const animated=Buffer.concat([normal.subarray(0,33),pngChunk('acTL',Buffer.alloc(8)),normal.subarray(33)]);
  fails(()=>p.preflightPrintFile(animated,'image/png'),'ANIMATED_IMAGE_NOT_SUPPORTED');
});
test('JPEG rejects truncation, trailing bytes and oversized dimensions',()=>{
  fails(()=>p.preflightPrintFile(jpegMarkerFixture().subarray(0,-2),'image/jpeg'),'INVALID_JPEG');
  fails(()=>p.preflightPrintFile(Buffer.concat([jpegMarkerFixture(),Buffer.from('extra')]),'image/jpeg'),'INVALID_JPEG');
  const large=jpegMarkerFixture();large.writeUInt16BE(25001,9);
  fails(()=>p.preflightPrintFile(large,'image/jpeg'),'IMAGE_DIMENSION_LIMIT');
});
test('private Storage uses a fixed bucket, server credentials and unique non-upsert keys',async()=>{
  const calls=[],key='11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333/44444444-4444-4444-8444-444444444444.bin';
  const storage=new p.SupabasePrintStorage('https://test.invalid','server-only',async(url,init)=>{calls.push({url,init});return new Response(init.method==='GET'?testPdf():null,{status:200});});
  await storage.put(key,testPdf(),'application/pdf');await storage.get(key,20971520);await storage.delete(key);
  assert.equal(calls[0].init.headers['x-upsert'],'false');assert.equal(calls[0].init.headers.Authorization,'Bearer server-only');
  assert.ok(calls.every(call=>call.url.includes('/storage/v1/object/go-print-documents/')));
  await assert.rejects(storage.get('../public/file',20971520),error=>error.code==='INVALID_STORAGE_KEY');
});

test('private reads are concurrency-bounded and release their slots after size errors',async()=>{
  const key='11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333/44444444-4444-4444-8444-444444444444.bin',pending=[];let held=true;
  const storage=new p.SupabasePrintStorage('https://test.invalid','TEST ONLY',async()=>held?new Promise(resolve=>pending.push(resolve)):new Response(testPdf()));
  const first=storage.get(key,20971520),second=storage.get(key,20971520);await assert.rejects(storage.get(key,20971520),e=>e.code==='PRINT_DOWNLOAD_BUSY');
  held=false;pending.forEach(resolve=>resolve(new Response(testPdf())));assert.equal((await Promise.all([first,second])).length,2);
  await assert.rejects(storage.get(key,1),e=>e.code==='STORED_FILE_SIZE_MISMATCH');assert.deepEqual(await storage.get(key,20971520),testPdf());
});
