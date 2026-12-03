import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire as makeRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-desktop-unit-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./lib/api-zod/src/go-print/index";export * from "./artifacts/api-server/src/go-print/desktop-assets";export * from "./artifacts/api-server/src/go-print/desktop-router";export * from "./artifacts/go-print-agent/src/desktop";export * from "./artifacts/go-print-agent/src/agent";',resolveDir:root,loader:'ts'},outfile:path.join(dir,'runtime.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'}});
const m=await import(pathToFileURL(path.join(dir,'runtime.mjs'))),digest=b=>createHash('sha256').update(b).digest('hex');
const scope={business:randomUUID(),id:randomUUID()},url='http://100.105.48.111:5185/imprimir/test-shop';
function envelope(kind='test_page') {const asset=m.createDemoAsset(kind,kind==='shop_qr'?url:null);const manifest={version:1,id:randomUUID(),business:scope.business,agent:scope.id,queue:'PHYSICAL TEST QUEUE',kind,asset_sha256:asset.hash,shop_url:kind==='shop_qr'?url:null,expires_at:new Date(Date.now()+60000).toISOString(),copies:1};return {manifest,manifest_hash:digest(m.canonicalPrintJSON(manifest))};}
test('desktop commands admit only three built-in fixtures, one copy and explicit consent',()=>{
 const value={agent_id:scope.id,queue:'TEST',kind:'test_page',request_key:randomUUID(),consent:true};assert.ok(m.demoPrintCommandSchema.safeParse(value).success);
 for(const bad of [{...value,kind:'customer_pdf'},{...value,consent:false},{...value,document_url:'https://private.invalid'},{...value,copies:100}])assert.equal(m.demoPrintCommandSchema.safeParse(bad).success,false);
 const e=envelope();assert.equal(m.demoManifestSchema.safeParse({...e.manifest,copies:2}).success,false);
});
test('agent transport requires HTTPS or exact loopback; rejects credentials, queries and private HTTP',()=>{
 for(const value of ['https://go.example.invalid','http://127.0.0.1:5190','http://localhost:5190'])assert.ok(m.desktopOrigin(value));
 for(const value of ['http://100.105.48.111:5185','https://user:secret@host.invalid','https://host.invalid/path','https://host.invalid/?token=x'])assert.throws(()=>m.desktopOrigin(value));
});
test('the generated shop QR decodes to its unchanged public service link',async()=>{
 const a=m.createDemoAsset('shop_qr',url),rgba=new Uint8ClampedArray(a.raster.width*a.raster.height*4);for(let p=0,i=0;p<a.raster.pixels.length;p+=3,i+=4){rgba[i]=a.raster.pixels[p];rgba[i+1]=a.raster.pixels[p+1];rgba[i+2]=a.raster.pixels[p+2];rgba[i+3]=255;}
 const require=makeRequire(path.join(root,'artifacts/go-print-web/package.json')),decode=require('jsqr');assert.equal(decode(rgba,a.raster.width,a.raster.height)?.data,url);
});
test('the fictional PDF contains exactly the built-in raster and no active or external content',()=>{
 const pdf=Buffer.from(m.demoFixturePdf()),raster=m.demoRaster('fixture_pdf');assert.ok(pdf.includes(Buffer.from(raster.pixels)));assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,1);assert.doesNotMatch(pdf.toString('latin1'),/\/JavaScript|\/OpenAction|\/URI|\/EmbeddedFile|\/AcroForm/);assert.ok(pdf.toString('latin1').endsWith('%%EOF\n'));
});
test('payloads verify the manifest, content and scope before reaching the native printer',async()=>{
 const e=envelope('shop_qr');assert.equal(m.nativeDemoPayload(e).raster.pixels.length>0,true);
 assert.throws(()=>m.nativeDemoPayload({...e,manifest:{...e.manifest,queue:'OTHER'}}),/DEMO_MANIFEST_CHANGED/);
 const bad={...e.manifest,asset_sha256:'0'.repeat(64)};assert.throws(()=>m.nativeDemoPayload({manifest:bad,manifest_hash:digest(m.canonicalPrintJSON(bad))}),/DEMO_ASSET_CHANGED/);
 await assert.rejects(m.executeDemoEnvelope(e,{...scope,business:randomUUID()},new m.FileDispatchJournal(path.join(dir,'scope')),()=>assert.fail('Must not invoke native printing')),/AGENT_SCOPE_MISMATCH/);
});
test('restart and acknowledgement retries never send a second physical job',async()=>{
 const e=envelope(),journal=new m.FileDispatchJournal(path.join(dir,'dedup'));let prints=0,observations=0;
 const native=async op=>op==='--demo-spool'?(prints++,{spool_id:42}):(observations++,{state:'processing'});
 const first=await m.executeDemoEnvelope(e,scope,journal,native);assert.equal(first.state,'enqueued');
 const retry=await m.executeDemoEnvelope(e,scope,new m.FileDispatchJournal(path.join(dir,'dedup')),native);assert.equal(retry.state,'processing');assert.equal(prints,1);assert.equal(observations,1);
});
test('an interrupted native attempt becomes uncertain and is never resubmitted',async()=>{
 const e=envelope(),journal=new m.FileDispatchJournal(path.join(dir,'uncertain'));let calls=0;
 const native=async()=>{calls++;throw Error('NATIVE_CONNECTION_LOST');};assert.equal((await m.executeDemoEnvelope(e,scope,journal,native)).state,'uncertain');assert.equal((await m.executeDemoEnvelope(e,scope,journal,native)).state,'uncertain');assert.equal(calls,1);
});
test('queue disappearance is uncertain, while only explicit Windows completion is accepted as evidence',async()=>{
 const e=envelope(),journal=new m.FileDispatchJournal(path.join(dir,'evidence'));await m.executeDemoEnvelope(e,scope,journal,async()=>({spool_id:7}));
 assert.equal((await m.executeDemoEnvelope(e,scope,journal,async()=>({state:'uncertain'}))).state,'uncertain');
 const done=await m.executeDemoEnvelope(e,scope,journal,async()=>({state:'completed'}));assert.equal(done.code,'WINDOWS_QUEUE_COMPLETED');assert.equal(done.spool_id,'7');
});
test('virtual output queues are never treated as physical printers',()=>{
 for(const device of [{queue:'Microsoft Print to PDF'},{model:'Microsoft XPS Document Writer'},{connection:'PORTPROMPT:'},{model:'AnyDesk v4 Printer Driver'}])assert.equal(m.isVirtualPrintDevice(device),true);assert.equal(m.isVirtualPrintDevice({queue:'Shop USB',model:'Test manufacturer',connection:'USB001'}),false);
});
