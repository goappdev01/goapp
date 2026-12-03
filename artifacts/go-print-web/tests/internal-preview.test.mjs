import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import express from 'express';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mountInternalPreview,internalPreviewRequest} from '../tools/internal-preview.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-internal-tests-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({entryPoints:[path.join(root,'lib/api-zod/src/go-print/print-layout.ts')],outfile:path.join(dir,'layout.mjs'),bundle:true,platform:'node',format:'esm'});
const runtime=await import(pathToFileURL(path.join(dir,'layout.mjs'))),settings={document:'synthetic-one',paper:'A4',orientation:'portrait',color_mode:'color',sides:'single',copies:1,layout:{}};
async function server(config={}){
 let clock=Date.now(),revoked=false;const app=express();app.use(express.json({limit:'16kb'}));
 mountInternalPreview(app,{runtime,business:'local-only',enabled:true,users:['internal-a','internal-b'],resolveIdentity:async token=>!revoked&&['Bearer internal-a','Bearer internal-b','Bearer other'].includes(token)?{id:token.slice(7),anonymous:false}:null,now:()=>clock,...config});
 const http=app.listen(0,'127.0.0.1');await new Promise(r=>http.once('listening',r));
 const url=`http://127.0.0.1:${http.address().port}`,call=(suffix,body,token='internal-a')=>fetch(url+'/__demo/preview'+suffix,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {call,expire:()=>clock+=11*60000,revoke:()=>revoked=true,close:()=>new Promise(r=>http.close(r))};
}
test('internal synthetic preview is off by default and unavailable in production even with explicit flags',async()=>{
 for(const config of [{enabled:false},{users:[]}]){const s=await server(config);try{assert.equal((await s.call('/capabilities')).status,404);}finally{await s.close();}}
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';const s=await server();try{assert.equal((await s.call('/capabilities')).status,404);}finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;await s.close();}
});
test('business authentication alone cannot grant internal access, and every image request rechecks authorisation',async()=>{
 const s=await server();try{for(const token of ['','other'])assert.equal((await s.call('/capabilities',undefined,token)).status,403);assert.equal((await s.call('/capabilities')).status,200);s.revoke();assert.equal((await s.call('/capabilities')).status,403);}finally{await s.close();}
});
test('only fixed generated document types and bounded numeric settings are accepted; files, paths and URLs are refused',()=>{
 for(const patch of [{document:'uploaded-admin.pdf'},{file:'known.pdf'},{path:'C:/file.pdf'},{url:'https://example.invalid/'},{copies:101},{copies:0},{paper:'Invented size'},{layout:{scale_percent:401}},{layout:{page_range:{from:1,to:2}}}])assert.throws(()=>internalPreviewRequest({...settings,...patch},runtime));
 const a=internalPreviewRequest({...settings,document:'synthetic-three',sides:'double',layout:{page_range:{from:2,to:3},mode:'scale',scale_percent:35}},runtime);assert.equal(a.plan.pages.length,2);assert.equal(a.plan.sheets_per_copy,1);assert.equal(a.plan.pages[0].source_page,2);assert.equal(a.plan.pages[0].scale,.35);assert.equal(a.plan.paper.verified,false);
});
test('the real pixel compositor produces protected A4/A3 PNGs; scale and orientation change the actual output',async()=>{
 const s=await server();try{
  let previous='';for(const percent of [25,35,85,100]){const response=await s.call('/compose',{...settings,paper:percent===100?'A3':'A4',orientation:percent===100?'landscape':'portrait',layout:{mode:'scale',scale_percent:percent}});assert.equal(response.status,200);const v=await response.json();assert.equal(v.provenance,'generated_synthetic_v1');assert.notEqual(v.render_sha256,previous);previous=v.render_sha256;assert.equal(v.plan.settings.scale_percent,percent);assert.ok(v.plan.warnings.includes('PRINTABLE_AREA_UNVERIFIED'));assert.equal(v.plan.paper.printer_id,null);assert.equal('price' in v,false);const base=v.preview_path.replace('/__demo/preview','');const page=await s.call(base+'/preview/1');assert.equal(page.status,200);assert.equal(page.headers.get('x-go-preview-provenance'),'generated_synthetic_v1');assert.equal(page.headers.get('cache-control'),'no-store');const png=Buffer.from(await page.arrayBuffer());assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.ok(png.length>1000);assert.equal((await s.call(base+'/preview/1',undefined,'internal-b')).status,404);}
 }finally{await s.close();}
});
test('multiple pages, acceptance hashes, duplicate confirmation, expiry and revocation stay scoped without creating orders',async()=>{
 const s=await server();try{
  const response=await s.call('/compose',{...settings,document:'synthetic-three',sides:'double'});assert.equal(response.status,200);const v=await response.json(),base=v.preview_path.replace('/__demo/preview','');assert.equal(v.plan.pages.length,3);assert.equal(v.plan.sheets_per_copy,2);
  const status=await (await s.call(base+'/security')).json();assert.equal(status.state,'synthetic');assert.equal(status.page_count,3);assert.equal((await s.call(base+'/preview/3')).status,200);assert.equal((await s.call(base+'/preview/4')).status,404);
  assert.equal((await s.call(base+'/accept',{configuration_hash:'stale'})).status,409);
  const first=await (await s.call(base+'/accept',{configuration_hash:v.configuration_hash})).json(),second=await (await s.call(base+'/accept',{configuration_hash:v.configuration_hash})).json();assert.deepEqual(first,second);assert.equal(first.order_created,false);assert.equal(first.physical_printing,false);
  s.expire();assert.equal((await s.call(base+'/preview/1')).status,404);s.revoke();assert.equal((await s.call(base+'/security')).status,403);
 }finally{await s.close();}
});
test('a missing compositor fails explicitly and never claims a ready or accepted preview',async()=>{
 const s=await server({compose:async()=>{throw Error('unavailable');}});try{const r=await s.call('/compose',settings);assert.equal(r.status,503);assert.deepEqual(await r.json(),{code:'INTERNAL_SYNTHETIC_RENDER_UNAVAILABLE'});}finally{await s.close();}
});
