import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {testPdf,testPng,testRasterPdf,testPreviewPng,pngChunk} from './helpers/go-print-files.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-security-unit-'));
after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unexpected test directory');return rm(dir,{recursive:true,force:true});});
await build({stdin:{contents:'export * from "./artifacts/api-server/src/go-print/document-scanner";export * from "./artifacts/api-server/src/go-print/document-converter";export * from "./artifacts/api-server/src/go-print/document-worker";export * from "./lib/api-zod/src/go-print/index";',resolveDir:root,loader:'ts'},outfile:path.join(dir,'security.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')}});
const m=await import(pathToFileURL(path.join(dir,'security.mjs')));
const now=new Date('2026-10-19T08:00:00Z'),version='ClamAV 1.5.0/27999/Mon Oct 19 06:00:00 2026',image='sha256:'+'a'.repeat(64);
const report={engine:'ClamAV',version:'1.5.0',database_version:'27999',signatures_at:'2026-10-19T06:00:00.000Z',scanned_at:now.toISOString(),verdict:'clean'};
const clean=()=>new m.ClamAvScanner(async command=>command==='PING'?'PONG':command==='VERSION'?version:'stream: OK',['1.5.0'],()=>now);
const source=testPdf(),metadata={format:'raster_pdf_v1',source_sha256:(await import('node:crypto')).createHash('sha256').update(source).digest('hex'),converter:image,pages:[{number:1,width_pt:100,height_pt:100,width_px:417,height_px:417}]};
function envelope(meta=metadata,pdf=testRasterPdf(),previews=[testPreviewPng()]){return Buffer.concat([Buffer.from('GPD1'),...[Buffer.from(JSON.stringify(meta)),pdf,...previews].flatMap(b=>{const n=Buffer.alloc(4);n.writeUInt32BE(b.length);return [n,b];})]);}

test('explicit document-security transitions cannot jump from quarantine to validated',()=>{
 for(const [a,b] of [['queued','scanning'],['scanning','converting'],['converting','validated'],['validated','blocked']])assert.equal(m.canTransitionDocumentSecurity(a,b),true);
 for(const [a,b] of [['queued','validated'],['rejected','validated'],['expired','scanning'],['scanning','validated']])assert.equal(m.canTransitionDocumentSecurity(a,b),false);
});
test('ClamAV transport checks health, approved version, signatures and exact scan result',async()=>{
 const commands=[];const scanner=new m.ClamAvScanner(async(command,bytes)=>{commands.push(command);if(command==='INSTREAM')assert.deepEqual(bytes,source);return command==='PING'?'PONG':command==='VERSION'?version:'stream: OK';},['1.5.0'],()=>now);
 const result=await scanner.scan(source,AbortSignal.timeout(1000));assert.equal(result.verdict,'clean');assert.equal(result.report.engine,'ClamAV');assert.deepEqual(commands,['PING','VERSION','INSTREAM','VERSION']);
});
test('missing, stale, future or unapproved signatures never approve a scan',async()=>{
 for(const value of ['ClamAV 1.5.0','ClamAV 1.5.0/1/Thu Oct 01 00:00:00 2026','ClamAV 1.5.0/1/Tue Oct 20 00:00:00 2026','ClamAV 0.99/1/Mon Oct 19 06:00:00 2026'])assert.throws(()=>m.parseClamVersion(value,['1.5.0'],now));
 assert.throws(()=>new m.ClamAvScanner(async()=>'',[]));assert.throws(()=>m.unixClamTransport('http://scanner.example.invalid:3310'));
});
test('positive, error, truncated, mixed and changing-database replies fail closed',async()=>{
 for(const [reply,expected] of [['stream: Synthetic-Test-Signature FOUND','infected'],['stream: ERROR','indeterminate'],['stream: OK\nstream: bad FOUND','indeterminate'],['stream: OK extra','indeterminate'],['','indeterminate']]){
  const scanner=new m.ClamAvScanner(async c=>c==='PING'?'PONG':c==='VERSION'?version:reply,['1.5.0'],()=>now);assert.equal((await scanner.scan(source,AbortSignal.timeout(1000))).verdict,expected);
 }
 let count=0;const changed=new m.ClamAvScanner(async c=>c==='PING'?'PONG':c==='VERSION'?(++count===1?version:version.replace('27999','28000')):'stream: OK',['1.5.0'],()=>now);assert.equal((await changed.scan(source,AbortSignal.timeout(1000))).verdict,'indeterminate');
});
test('antivirus unavailable and scan abort never call a clean fallback',async()=>{
 const down=new m.ClamAvScanner(async()=>{throw Error('SCANNER_UNAVAILABLE');},['1.5.0'],()=>now);assert.equal((await down.scan(source,AbortSignal.timeout(500))).verdict,'indeterminate');
 const stalled=new m.ClamAvScanner((_,__,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('SCAN_TIMEOUT')),{once:true})),['1.5.0'],()=>now);
 const abort=new AbortController(),pending=stalled.scan(source,abort.signal);abort.abort();assert.equal((await pending).verdict,'indeterminate');
});
test('conversion envelope requires all real pages, print bytes, previews and matching source',()=>{
 const result=m.parseConversionEnvelope(envelope(),source,image);assert.equal(result.metadata.pages.length,1);assert.notDeepEqual(result.pdf,source);assert.equal(result.previews.length,1);
 for(const bytes of [envelope().subarray(0,-1),Buffer.concat([envelope(),Buffer.from('extra')]),envelope({...metadata,source_sha256:'b'.repeat(64)}),envelope({...metadata,pages:[{...metadata.pages[0],number:2}]}),envelope({...metadata,pages:Array.from({length:101},(_,i)=>({...metadata.pages[0],number:i+1}))}),envelope({...metadata,pages:[{...metadata.pages[0],width_pt:10000}]}),envelope({...metadata,pages:[{...metadata.pages[0],width_px:25000,height_px:25000}]})])assert.throws(()=>m.parseConversionEnvelope(bytes,source,image));
});
test('a compromised converter cannot pass an original, active PDF, extra objects, wrong streams or rich PNG metadata as raster output',()=>{
 for(const pdf of [source,testPdf('/OpenAction 1 0 R'),Buffer.concat([testRasterPdf(),Buffer.from('trailing data')]),Buffer.from(testRasterPdf().toString('latin1').replace('/DeviceRGB','/DeviceCMY'),'latin1'),Buffer.from(testRasterPdf().toString('latin1').replace('/P Do Q','/J Do Q'),'latin1'),Buffer.from(testRasterPdf().toString('latin1').replace('/Width 417','/Width 418'),'latin1')])assert.throws(()=>m.parseConversionEnvelope(envelope(metadata,pdf),source,image));
 const png=testPreviewPng(),extra=Buffer.concat([png.subarray(0,33),pngChunk('tEXt',Buffer.from('UNEXPECTED')),png.subarray(33)]);
 for(const preview of [testPng(),extra,Buffer.concat([png,Buffer.from('extra')])])assert.throws(()=>m.parseConversionEnvelope(envelope(metadata,testRasterPdf(),[preview]),source,image));
});
const info={OSType:'linux',SecurityOptions:['name=rootless','name=seccomp,profile=builtin'],CgroupVersion:'2',MemoryLimit:true,SwapLimit:true,PidsLimit:true,CpuCfsQuota:true};
test('isolated converter enforces rootless, no network, no mounts, no privileges, resource caps and pinned image',async()=>{
 const calls=[];const converter=new m.IsolatedDocumentConverter(image,async(args,input)=>{calls.push(args);if(args[0]==='info')return Buffer.from(JSON.stringify(info));if(args[0]==='rm')return Buffer.alloc(0);if(args[0]==='run')assert.ok(args.includes('--log-driver=none'));assert.deepEqual(input,source);return envelope();});
 await converter.convert(source,'application/pdf',AbortSignal.timeout(1000));const args=calls.find(v=>v[0]==='run');for(const flag of ['--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true','--user=65532:65532','--memory=512m','--pids-limit=32','--pull=never'])assert.ok(args.includes(flag));assert.ok(!args.some(v=>/mount|privileged|publish|SYS_ADMIN/.test(v)));assert.equal(calls.at(-1)[0],'rm');
 assert.throws(()=>new m.IsolatedDocumentConverter('latest'));
});
test('missing isolation and conversion timeout cannot fall back to an in-process renderer',async()=>{
 for(const bad of [{...info,OSType:'windows'},{...info,MemoryLimit:false},{...info,SecurityOptions:['name=seccomp']},{...info,CgroupVersion:'1'}]){
  const converter=new m.IsolatedDocumentConverter(image,async args=>{assert.equal(args[0],'info');return Buffer.from(JSON.stringify(bad));});await assert.rejects(converter.convert(source,'application/pdf',AbortSignal.timeout(1000)),/ISOLATION_UNAVAILABLE/);
 }
 const calls=[],converter=new m.IsolatedDocumentConverter(image,async(args,_,__,signal)=>{calls.push(args[0]);if(args[0]==='info')return Buffer.from(JSON.stringify(info));if(args[0]==='rm')return Buffer.alloc(0);return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('CONVERSION_TIMEOUT')),{once:true}));});
 const abort=new AbortController(),pending=converter.convert(source,'application/pdf',abort.signal);setTimeout(()=>abort.abort(),5);await assert.rejects(pending,/TIMEOUT/);assert.equal(calls.at(-1),'rm');
});
test('physical manifests reject an original-only validated flag',()=>{
 const id='11111111-1111-4111-8111-111111111111';const job={schema_version:1,business_id:id,order_id:id,job_id:id,document_id:id,printer_id:id,agent_id:id,sha256:metadata.source_sha256,size_bytes:source.length,mime_type:'application/pdf',queue:'SYNTHETIC',mode:'windows',authorization:'validated',options:{paper_size:'A4',paper_type:'standard',grammage:null,color_mode:'black_white',sides:'single'},copies:1,page_count:1,printed_sides:1,physical_sheets:1,expires_at:new Date(Date.now()+60000).toISOString()};
 assert.equal(m.printJobManifestSchema.safeParse(job).success,false);assert.equal(m.printJobManifestSchema.safeParse({...job,artifact:{id,format:'raster_pdf_v1',source_sha256:metadata.source_sha256}}).success,true);
});
