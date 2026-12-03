import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import express from 'express';
import {localPrintPostgres} from '../../tests/helpers/go-print-native.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
import {testPdf,testRasterPdf,testPreviewPng} from '../../tests/helpers/go-print-files.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url)),digest=b=>createHash('sha256').update(b).digest('hex');

test('document security: isolated PostgreSQL, scoped HTTP and explicitly simulated scanner/converter adapters',async t=>{
 const dir=await mkdtemp(path.join(root,'.cache/go-print-security-sql-')),local=await localPrintPostgres(root),pool=local.pool;let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await local.stop();if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe test directory');await rm(dir,{recursive:true,force:true});});
 await build({stdin:{contents:'export * from "./artifacts/api-server/src/go-print/index";export * from "./artifacts/api-server/src/go-print/files";',resolveDir:root,loader:'ts'},outfile:path.join(dir,'security.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
 const m=await import(pathToFileURL(path.join(dir,'security.mjs')));
 await pool.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
 for(const name of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>/^\d+_go_print_.*\.sql$/.test(n)).sort())await pool.query(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
 await pool.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
 await pool.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
 await pool.query(`insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'test-a',true,'Europe/Madrid',0,7,100),($2,'test-b',true,'Europe/Madrid',0,7,100)`,[f.ids.business,f.ids.otherBusiness]);
 await pool.query(`insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'SYNTHETIC ONLY',$3,true,'EUR')`,[f.ids.option,f.ids.business,f.options]);
 const objects=new Map(),deleted=[];let failDelete=false;
 const storage={async put(key,bytes){if(objects.has(key))throw Error('COLLISION');objects.set(key,Buffer.from(bytes));},async get(key,max){const v=objects.get(key);if(!v||v.length>max)throw Error('STORAGE_UNAVAILABLE');return Buffer.from(v);},async delete(key){if(failDelete){failDelete=false;throw Error('DELETE_FAILED');}deleted.push(key);objects.delete(key);}};
 const store=new m.PrintDocumentSecurityStore(pool),owner={id:f.ids.owner,anonymous:false},identity=async a=>a==='Bearer owner'?owner:a==='Bearer other'?{id:f.ids.otherCustomer,anonymous:false}:null;
 const app=express();app.use(express.json({limit:'128kb'}));app.use('/api/go-print',m.createPrintRouter({store,storage,analyzer:m.unavailablePrintAnalyzer,resolveIdentity:identity}));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/go-print`;
 const source=testPdf(),normalized=testRasterPdf(),preview=testPreviewPng(),image='sha256:'+'a'.repeat(64);
 // TEST DOUBLES ONLY. Never installed in a runtime or a live demo.
 const scanner={async scan(bytes=source){return {verdict:'clean',report:{sha256:digest(bytes),engine:'ClamAV',version:'1.5.0',database_version:'27999',signatures_at:new Date(Date.now()-60000).toISOString(),scanned_at:new Date().toISOString(),verdict:'clean'}};}};
 const converter={async convert(bytes){return {metadata:{format:'raster_pdf_v1',source_sha256:digest(bytes),converter:image,pages:[{number:1,width_pt:100,height_pt:100,width_px:417,height_px:417}]},pdf:Buffer.from(normalized),previews:[Buffer.from(preview)]};}};
 const access=o=>({identity:null,tracking_token:o.tracking_token,upload_token:o.upload_token}),headers=o=>({'x-go-print-upload-token':o.upload_token});
 const url=o=>`/businesses/${f.ids.business}/orders/${o.order.id}/documents/${o.documents[0].id}`;
 async function http(path,init={}){const r=await fetch(base+path,init);const bytes=Buffer.from(await r.arrayBuffer());let body;try{body=JSON.parse(bytes.toString());}catch{body=bytes;}return {status:r.status,body,headers:r.headers};}
 async function draft(customStore=store,bytes=source,name='synthetic.pdf',mime='application/pdf'){
   return customStore.create(f.ids.business,{...f.request,requested_deadline_at:new Date(Date.now()+3600000).toISOString(),documents:[{original_name:name,mime_type:mime,size_bytes:bytes.length}]},null);
 }
 const upload=(o,bytes=source)=>http(url(o),{method:'PUT',headers:{...headers(o),'Content-Type':o.documents[0].mime_type},body:bytes});
 const row=o=>pool.query('select * from go_print_private.document_security where document_id=$1',[o.documents[0].id]).then(r=>r.rows[0]);
 let good;
 await t.test('receipt remains private quarantine; real byte size and false extensions/MIME are rejected',async()=>{
  const o=await draft();assert.equal((await upload(o)).status,202);assert.equal((await row(o)).state,'queued');assert.equal((await http(url(o)+'/download',{headers:headers(o)})).status,423);assert.equal((await http(url(o)+'/preview/1',{headers:headers(o)})).status,423);
  const mismatch=await draft(store,source,'false.png');assert.equal((await upload(mismatch)).status,422);
  const corrupt=await draft(store,Buffer.from('not a PDF'));assert.equal((await upload(corrupt,Buffer.from('not a PDF'))).status,422);
  const wrong=await draft();assert.equal((await upload(wrong,source.subarray(0,-1))).status,413);
  const tooBig=await http(url(wrong),{method:'PUT',headers:{...headers(wrong),'Content-Type':'image/png'},body:source});assert.ok(tooBig.status>=400);
  await pool.query("update go_print_private.document_security set retry_at=now()+interval '1 day' where document_id=$1",[o.documents[0].id]);
  // Synthetic pricing fixture in this disposable DB only, required by the real
  // immediate-order contract. No business prices or demo configuration change.
  await store.setTariffs(f.ids.business,{business_id:f.ids.business,expected_version:0,currency:'EUR',items:[{id:randomUUID(),...f.options,paper_size:'A4',billing_unit:'printed_side',unit_price_minor:7,active:true}]},owner);
  const immediateOption=(await pool.query("select id from public.print_options where business_id=$1 and options->>'paper_size'='A4'",[f.ids.business])).rows[0].id;
  const immediate=await store.createImmediate(f.ids.business,{business_id:f.ids.business,language:'es',documents:[{original_name:'immediate.pdf',mime_type:'application/pdf',size_bytes:source.length,print_option_id:immediateOption,copies:1,product_ids:[],orientation:'portrait'}],items:[]},null);
  const expiry=(await pool.query('select expires_at from public.print_documents where id=$1',[immediate.documents[0].id])).rows[0].expires_at;
  assert.ok(expiry.getTime()<=Date.now()+86401000);
  const futureDeadline=new Date(Date.now()+3*86400000).toISOString(),future=await store.create(f.ids.business,{...f.request,requested_deadline_at:futureDeadline,documents:[{original_name:'future.pdf',mime_type:'application/pdf',size_bytes:source.length}]},null);
  const futureExpiry=(await pool.query('select expires_at from public.print_documents where id=$1',[future.documents[0].id])).rows[0].expires_at;
  assert.ok(futureExpiry.getTime()>Date.parse(futureDeadline),'Collection retention must not be shortened to an immediate guest lifetime');
 });
 await t.test('simultaneous claims have a single owner; state jumps and cross-business claims fail',async()=>{
  const o=await draft();await upload(o);const claims=await Promise.all([store.claimDocument(f.ids.business),store.claimDocument(f.ids.business)]);assert.equal(claims.filter(Boolean).length,1);const job=claims.find(Boolean);
  assert.equal(await store.claimDocument(f.ids.otherBusiness),null);await assert.rejects(store.publishDocument(job));
  const c=await pool.connect();try{await c.query('begin');await c.query('set local role go_print_backend');await c.query("select set_config('go_print.business_id',$1,true)",[f.ids.otherBusiness]);assert.equal((await c.query('select * from go_print_private.document_security')).rows.length,0);assert.equal((await c.query("update go_print_private.document_security set state='validated' where document_id=$1 returning document_id",[job.document])).rows.length,0);await c.query('rollback');}finally{c.release();}
  await store.failDocument(job,'blocked','SYNTHETIC_TEST_BLOCK');await pool.query("update go_print_private.document_security set retry_at=now()+interval '1 day' where document_id=$1",[job.document]);
  assert.equal((await pool.query("select relrowsecurity,relforcerowsecurity from pg_class where oid='go_print_private.document_security'::regclass")).rows[0].relforcerowsecurity,true);
 });
 await t.test('malware detection rejects, antivirus unavailable blocks, and neither calls a converter',async()=>{
  for(const verdict of ['infected','indeterminate']){const o=await draft();await upload(o);let calls=0;await m.processPrintDocument(store,storage,{async scan(){return {verdict,reason:verdict==='infected'?'MALWARE_DETECTED':'SCANNER_UNAVAILABLE'};}},{async convert(){calls++;throw Error('MUST_NOT_CONVERT');}},f.ids.business);assert.equal(calls,0);assert.equal((await row(o)).state,verdict==='infected'?'rejected':'blocked');assert.equal((await http(url(o)+'/download',{headers:headers(o)})).status,423);}
 });
 await t.test('source hash changes and partial conversion never release a preview or a price',async()=>{
  const changed=await draft();await upload(changed);
  const actual=(await pool.query('select storage_key from public.print_documents where id=$1',[changed.documents[0].id])).rows[0].storage_key;objects.set(actual,Buffer.from('tampered'));
  await m.processPrintDocument(store,storage,scanner,converter,f.ids.business);assert.equal((await row(changed)).state,'blocked');
  const incomplete=await draft();await upload(incomplete);await m.processPrintDocument(store,storage,scanner,{async convert(b){return {...await converter.convert(b),previews:[]};}},f.ids.business);assert.equal((await row(incomplete)).state,'conversion_error');
 });
 await t.test('complete conversion scans every derivative, stores originals unchanged and serves only normalized artifacts',async()=>{
  good=await draft();await upload(good);let scanned=0;await m.processPrintDocument(store,storage,{async scan(...args){scanned++;return scanner.scan(...args);}},converter,f.ids.business);assert.equal(scanned,3);
  const s=await row(good);assert.equal(s.state,'validated');assert.equal(s.artifact_scans.length,2);assert.equal(s.source_sha256,digest(source));assert.deepEqual(objects.get(s.source_key),source);
  await assert.rejects(pool.query("update public.print_documents set sha256=$2 where id=$1",[good.documents[0].id,'f'.repeat(64)]),/immutable/i);
  const pdf=await http(url(good)+'/download',{headers:headers(good)});assert.equal(pdf.status,200);assert.deepEqual(pdf.body,normalized);assert.notDeepEqual(pdf.body,source);
  const png=await http(url(good)+'/preview/1',{headers:headers(good)});assert.equal(png.status,200);assert.deepEqual(png.body,preview);assert.equal(png.headers.get('cache-control'),'no-store');
  const detail=await http(url(good)+'/security',{headers:headers(good)});assert.equal(detail.body.page_count,1);assert.ok(!JSON.stringify(detail.body).includes(s.source_key));
 });
 await t.test('scan and conversion timeouts block release even when a simulated adapter completes late',async()=>{
  for(const stage of ['scan','convert']){
   const o=await draft();await upload(o);const abort=new AbortController();
   const lateScan={async scan(){setTimeout(()=>abort.abort(),5);return new Promise(()=>{});}};
   const lateConvert={async convert(bytes){const copy=Buffer.from(bytes);setTimeout(()=>abort.abort(),5);return new Promise(resolve=>setTimeout(async()=>{resolve(await converter.convert(copy));copy.fill(0);},25));}};
   await m.processPrintDocument(store,storage,stage==='scan'?lateScan:scanner,stage==='convert'?lateConvert:converter,f.ids.business,abort.signal);
   await new Promise(r=>setTimeout(r,35));assert.equal((await row(o)).state,stage==='scan'?'analysis_error':'conversion_error');
   assert.ok((await http(url(o)+'/preview/1',{headers:headers(o)})).status>=400);
  }
 });
 await t.test('the agent receives the normalized artifact only with its own company binding and live job lease',async()=>{
  const binding=await store.registerAgent(f.ids.business,{name:'TEST ONLY - NO WINDOWS CONNECTION',mode:'windows'},owner),s=await row(good),job=randomUUID(),lease='l'.repeat(43);
  const manifest={authorization:'validated',sha256:s.artifacts.print.sha256,size_bytes:s.artifacts.print.size_bytes,expires_at:new Date(Date.now()+60000).toISOString(),artifact:{id:s.artifacts.print.id,format:'raster_pdf_v1',source_sha256:s.source_sha256}};
  await pool.query('insert into go_print_private.dispatch_jobs(id,business_id,order_id,document_id,agent_id,printer_id,manifest,manifest_hash,lease_hash,claimed_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,now())',[job,f.ids.business,good.order.id,good.documents[0].id,binding.id,randomUUID(),manifest,digest(JSON.stringify(manifest)),digest(lease)]);
  const path=`/businesses/${f.ids.business}/agents/${binding.id}/jobs/${job}/document`,auth={'x-go-print-agent-token':binding.token,'x-go-print-lease':lease};
  const fetched=await http(path,{headers:auth});assert.equal(fetched.status,200);assert.deepEqual(fetched.body,normalized);assert.notDeepEqual(fetched.body,source);
  assert.ok((await http(path,{headers:{...auth,'x-go-print-lease':'x'.repeat(43)}})).status>=400);
  assert.ok((await http(path.replace(f.ids.business,f.ids.otherBusiness),{headers:auth})).status>=400);
  await pool.query('update public.businesses set verified=false where id=$1',[f.ids.business]);assert.ok((await http(path,{headers:auth})).status>=400);await pool.query('update public.businesses set verified=true where id=$1',[f.ids.business]);
  await pool.query("update go_print_private.dispatch_jobs set claimed_at=now()-interval '10 minutes' where id=$1",[job]);assert.ok((await http(path,{headers:auth})).status>=400);
 });
 await t.test('guest grants, customers and professionals never gain another company or order documents',async()=>{
  assert.ok((await http(url(good)+'/preview/1')).status>=400);assert.ok((await http(url(good)+'/security',{headers:{Authorization:'Bearer other'}})).status>=400);
  assert.ok((await http(url(good).replace(f.ids.business,f.ids.otherBusiness)+'/preview/1',{headers:headers(good)})).status>=400);
  const unrelated=await draft();assert.ok((await http(url(good)+'/preview/1',{headers:headers(unrelated)})).status>=400);
 });
 await t.test('a stored derivative changed after validation invalidates access instead of delivering it',async()=>{
  const s=await row(good);objects.set(s.artifacts.print.key,Buffer.from('changed derivative'));
  assert.ok((await http(url(good)+'/download',{headers:headers(good)})).status>=400);assert.equal((await row(good)).state,'blocked');assert.ok((await http(url(good)+'/preview/1',{headers:headers(good)})).status>=400);
  const state=await store.get(f.ids.business,good.order.id,access(good));assert.equal(state.documents[0].status,'quarantined');
  const management=await store.staffDetail(f.ids.business,good.order.id,owner);assert.ok(management.actions.transitions.filter(t=>['aceptado','en_produccion','preparado'].includes(t.status)).every(t=>t.blocked_reason==='DOCUMENT_NOT_VALIDATED'));
 });
 await t.test('restart recovery replaces only expired leases; late conversion completion cannot publish',async()=>{
  const o=await draft();await upload(o);const first=await store.claimDocument(f.ids.business);await store.converting(first,(await scanner.scan()).report);
  await pool.query("update go_print_private.document_security set lease_until=now()-interval '1 second' where document_id=$1",[first.document]);const resumed=await store.claimDocument(f.ids.business);assert.notEqual(first.lease,resumed.lease);assert.equal(resumed.document,first.document);await assert.rejects(store.publishDocument(first));await store.failDocument(resumed,'blocked','SYNTHETIC_RESTART_TEST');
 });
 await t.test('expired grants deny previews and cleanup retries failed deletion without losing order metadata',async()=>{
  class ShortLivedStore extends m.PrintDocumentSecurityStore{documentExpiry(now){return new Date(now.getTime()+1500);}}
  const short=new ShortLivedStore(pool),o=await draft(short),up=await short.beginUpload(f.ids.business,o.order.id,o.documents[0].id,access(o));await storage.put(up.document.storage_key,source,'application/pdf');await short.finishUpload(f.ids.business,o.order.id,up.document,up.lease_id,digest(source),{verdict:'unavailable',reason:'ASYNC_ANALYSIS_REQUIRED'},true,null);
  await m.processPrintDocument(short,storage,scanner,converter,f.ids.business);await new Promise(r=>setTimeout(r,1600));await assert.rejects(short.secureDocumentBytes(storage,f.ids.business,o.order.id,o.documents[0].id,access(o)));
  await short.sweepDocumentSecurity(f.ids.business);failDelete=true;const first=await m.runPrintCleanup(short,storage,f.ids.business,100);assert.ok(first.failed>=1);
  await pool.query("update go_print_private.file_objects set cleanup_until=now()-interval '1 second' where status='delete_pending'");const retry=await m.runPrintCleanup(short,storage,f.ids.business,100);assert.ok(retry.removed>=1);assert.equal((await pool.query('select count(*)::int as n from public.print_orders where id=$1',[o.order.id])).rows[0].n,1);
 });
 await t.test('completed usage follows configured retention and deletes bytes while preserving order history',async()=>{
  const o=await draft();await upload(o);await m.processPrintDocument(store,storage,scanner,converter,f.ids.business);
  await store.transition(f.ids.business,o.order.id,{business_id:f.ids.business,order_id:o.order.id,expected_version:o.order.version,status:'cancelado',reason:'SYNTHETIC RETENTION TEST'},owner);
  await pool.query('insert into go_print_private.operation_books(business_id,version,retention_minutes) values($1,1,0) on conflict(business_id) do update set retention_minutes=0',[f.ids.business]);
  await store.sweepDocumentSecurity(f.ids.business);assert.equal((await row(o)).state,'expired');await m.runPrintCleanup(store,storage,f.ids.business,100);
  assert.equal((await pool.query("select count(*)::int as n from go_print_private.file_objects where document_id=$1 and status<>'deleted'",[o.documents[0].id])).rows[0].n,0);
  assert.equal((await store.get(f.ids.business,o.order.id,access(o))).order.status,'cancelado');
 });
});
