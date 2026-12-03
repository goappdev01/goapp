import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,readdir,rm,writeFile,access as fileExists} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import express from 'express';
import {localPrintPostgres} from '../../tests/helpers/go-print-native.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
import {testRasterPdf,testPreviewPng} from '../../tests/helpers/go-print-files.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url)),digest=b=>createHash('sha256').update(b).digest('hex');

test('guided document acceptance: isolated PostgreSQL and HTTP; scanner/converter are explicit test doubles only',async t=>{
 const dir=await mkdtemp(path.join(root,'.cache/go-print-review-sql-')),local=await localPrintPostgres(root),pool=local.pool;let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await local.stop();if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe test directory');await rm(dir,{recursive:true,force:true});});
 await build({stdin:{contents:'export * from "./artifacts/api-server/src/go-print/index";export * from "./artifacts/api-server/src/go-print/files";',resolveDir:root,loader:'ts'},outfile:path.join(dir,'review.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
 const m=await import(pathToFileURL(path.join(dir,'review.mjs')));
 await pool.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
 for(const name of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>/^\d+_go_print_.*\.sql$/.test(n)).sort())await pool.query(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
 await pool.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
 await pool.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
 await pool.query("insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'synthetic-review',true,'Europe/Madrid',0,7,100),($2,'other-review',true,'Europe/Madrid',0,7,100)",[f.ids.business,f.ids.otherBusiness]);
 const owner={id:f.ids.owner,anonymous:false},customer={id:f.ids.customer,anonymous:false},store=new m.PrintReviewStore(pool),objects=new Map();
 const storage={async put(k,b){assert.ok(!objects.has(k));objects.set(k,Buffer.from(b));},async get(k,max){const b=objects.get(k);if(!b||b.length>max)throw Error('STORAGE_UNAVAILABLE');return Buffer.from(b);},async delete(k){objects.delete(k);}};
 const source=testRasterPdf({pages:2}),preview=testPreviewPng(),image='sha256:'+'a'.repeat(64);
 // These synthetic protocol adapters are never loaded by the demo/runtime.
 const scanner={async scan(bytes){return {verdict:'clean',report:{sha256:digest(bytes),engine:'ClamAV',version:'1.5.0',database_version:'27999',signatures_at:new Date(Date.now()-60000).toISOString(),scanned_at:new Date().toISOString(),verdict:'clean'}};}};
 const converter={async convert(bytes){return {metadata:{format:'raster_pdf_v1',source_sha256:digest(bytes),converter:image,pages:[1,2].map(number=>({number,width_pt:100,height_pt:100,width_px:417,height_px:417}))},pdf:testRasterPdf({pages:2}),previews:[Buffer.from(preview),Buffer.from(preview)]};}};
 const options={paper_size:'A4',paper_type:'SYNTHETIC PAPER',color_mode:'black_white',sides:'single'},tariff={id:randomUUID(),...options,billing_unit:'printed_side',unit_price_minor:7,active:true};
 await pool.query("insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'SYNTHETIC ONLY',$3,true,'EUR')",[f.ids.option,f.ids.business,options]);
 await store.setTariffs(f.ids.business,{business_id:f.ids.business,expected_version:0,currency:'EUR',items:[tariff]},owner);
 const option=(await pool.query('select id from public.print_options where business_id=$1',[f.ids.business])).rows[0].id;
 const app=express();app.use(express.json());app.use('/api/go-print',m.createPrintRouter({store,storage,analyzer:m.unavailablePrintAnalyzer,async resolveIdentity(h){return h==='Bearer owner'?owner:h==='Bearer customer'?customer:h==='Bearer other'?{id:f.ids.otherCustomer,anonymous:false}:null;}}));
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/go-print`,bp=`/businesses/${f.ids.business}`;
 const access=o=>({identity:null,upload_token:o.upload_token}),headers=o=>({'x-go-print-upload-token':o.upload_token}),op=o=>bp+`/orders/${o.order.id}`,dp=(o,i=0)=>op(o)+`/documents/${o.documents[i].id}`;
 async function http(url,body,auth={},method=body===undefined?'GET':'POST'){const r=await fetch(base+url,{method,headers:{...auth,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)}),bytes=Buffer.from(await r.arrayBuffer());let value;try{value=JSON.parse(bytes.toString());}catch{value=bytes;}return {status:r.status,value,headers:r.headers};}
 async function draft(count=1,identity=null){return store.createImmediate(f.ids.business,{business_id:f.ids.business,language:'es',documents:Array.from({length:count},(_,i)=>({original_name:`SYNTHETIC-${i}.pdf`,mime_type:'application/pdf',size_bytes:source.length,print_option_id:option,copies:i+1,product_ids:[],orientation:'portrait'})),items:[]},identity);}
 async function upload(o,index=0){const r=await fetch(base+dp(o,index),{method:'PUT',headers:{...headers(o),'Content-Type':'application/pdf'},body:source});assert.equal(r.status,202,await r.text());}
 const review=o=>store.orderReview(f.ids.business,o.order.id,access(o));
 async function configure(o){const r=await review(o);for(const d of r.documents)await store.acceptConfiguration(f.ids.business,o.order.id,d.document_id,{configuration_hash:d.configuration_hash},access(o));}
 async function release(o){for(let i=0;i<o.documents.length;i++){assert.equal(await m.processPrintDocument(store,storage,scanner,converter,f.ids.business),true);}}
 async function receipts(o,index){const values=[];for(const page of [1,2]){const r=await http(dp(o,index)+`/preview/${page}`,undefined,headers(o));assert.equal(r.status,200,JSON.stringify(r.value));assert.deepEqual(r.value,preview);assert.equal(r.headers.get('cache-control'),'no-store');values.push(JSON.parse(Buffer.from(r.headers.get('x-go-preview-receipt'),'base64url')));}return values;}
 const visualCommand=(d,receipts)=>({configuration_hash:d.configuration_hash,document_revision:d.document_revision,artifact_revision:d.preview.artifact_revision,receipts:receipts.map(r=>r.token)});
 async function acceptAll(o){await configure(o);for(const [i,d] of (await review(o)).documents.entries()){await store.acceptVisual(f.ids.business,o.order.id,d.document_id,visualCommand(d,await receipts(o,i)),access(o));}const r=await review(o);await store.acceptDocumentSet(f.ids.business,o.order.id,{set_hash:r.set_hash},access(o));return review(o);}
 async function selection(o,copies,index=0){const v=await store.immediateView(f.ids.business,o.order.id,access(o)),r=await review(o);await store.updateImmediateSelection(f.ids.business,o.order.id,{expected_version:v.order.version,lines:r.documents.map((d,i)=>({document_id:d.document_id,print_option_id:option,copies:i===index?copies:Number(d.configuration.copies),product_ids:[],orientation:'portrait'})),items:[]},access(o));}
 // Optional browser harness in this disposable test database only. It has no
 // connection to the preserved demo, Windows agent, physical queues or secrets.
 if(process.env.GO_PRINT_REVIEW_UI_FIXTURE==='1'){
  app.use(express.static(path.join(root,'artifacts/go-print-web/dist')));
  app.get('/imprimir/synthetic-review',async(_req,res)=>res.type('html').send(await readFile(path.join(root,'artifacts/go-print-web/dist/index.html'),'utf8')));
  await writeFile(path.join(dir,'FIRST-SYNTHETIC.pdf'),source);await writeFile(path.join(dir,'SECOND-SYNTHETIC.pdf'),source);
  const stop=path.join(dir,'STOP'),info={origin:base.replace('/api/go-print',''),directory:dir,stop,qualification:'TEST DOUBLES ONLY - NOT DOCUMENT SECURITY QUALIFICATION'};
  await writeFile(path.join(root,'.cache/go-print-review-browser.json'),JSON.stringify(info));console.log(JSON.stringify(info));
  const end=Date.now()+15*60000;while(Date.now()<end){if(await fileExists(stop).then(()=>true,()=>false))break;await m.processPrintDocument(store,storage,scanner,converter,f.ids.business);await new Promise(r=>setTimeout(r,100));}
  return;
 }
 let order,acceptedReceipts;
 await t.test('new flow separates configuration, visual acceptance and submission; quarantine cannot be accepted',async()=>{
  order=await draft(2);for(let i=0;i<2;i++)await upload(order,i);await configure(order);const r=await review(order);assert.equal(r.required,true);assert.equal(r.all_configured,true);assert.equal(r.all_visuals_accepted,false);assert.equal(r.set_accepted,false);assert.equal(r.documents[0].preview.ready,false);
  assert.ok((await http(dp(order)+'/preview/1',undefined,headers(order))).status>=400);
  await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,order.documents[0].id,{configuration_hash:r.documents[0].configuration_hash,document_revision:digest(source),artifact_revision:randomUUID(),receipts:['a'.repeat(43)]},access(order)),/DOCUMENT_PREVIEW_UNAVAILABLE/);
  await assert.rejects(()=>store.acceptDocumentSet(f.ids.business,order.order.id,{set_hash:r.set_hash},access(order)),/DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED/);
  const v=await store.immediateView(f.ids.business,order.order.id,access(order));assert.equal(v.price,null);await assert.rejects(()=>store.submitImmediate(f.ids.business,order.order.id,{expected_version:v.order.version,expected_total_minor:null,calculation_hash:null},access(order)),/DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED/);
 });
 await t.test('only authorized customer session can record acceptance; staff can read without impersonating it',async()=>{
  const d=(await review(order)).documents[0],body={configuration_hash:d.configuration_hash};
  for(const auth of [{},{Authorization:'Bearer owner'},{Authorization:'Bearer other'},{'x-go-print-token':order.tracking_token}])assert.ok((await http(dp(order)+'/configuration/accept',body,auth)).status>=400);
  assert.ok((await http(op(order).replace(f.ids.business,f.ids.otherBusiness)+'/review',undefined,headers(order))).status>=400);
  assert.equal((await http(op(order)+'/review',undefined,{Authorization:'Bearer owner'})).value.can_accept,false);
  const unrelated=await draft();assert.ok((await http(op(order)+'/review',undefined,headers(unrelated))).status>=400);
 });
 await t.test('real normalized PNG response binds private receipts to all pages, actor, source and configuration',async()=>{
  await release(order);let r=await review(order);assert.equal(r.documents[0].preview.page_count,2);assert.equal(r.documents[0].configuration_accepted,true);
  acceptedReceipts=await receipts(order,0);assert.notEqual(acceptedReceipts[0].token,acceptedReceipts[1].token);
  await assert.rejects(()=>store.issuePreviewReceipt(f.ids.business,order.order.id,r.documents[0].document_id,1,access(order),'a'.repeat(64)),/DOCUMENT_REVIEW_CHANGED/);
  const d=r.documents[0];await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,d.document_id,visualCommand(d,[acceptedReceipts[0]]),access(order)),/DOCUMENT_PAGES_NOT_VIEWED/);
  await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,d.document_id,visualCommand(d,[acceptedReceipts[0],acceptedReceipts[0]]),access(order)),/DOCUMENT_PAGES_NOT_VIEWED/);
  const otherDoc=r.documents[1];await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,otherDoc.document_id,visualCommand(otherDoc,acceptedReceipts),access(order)),/DOCUMENT_PAGES_NOT_VIEWED/);
  await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,d.document_id,{...visualCommand(d,acceptedReceipts),configuration_hash:'a'.repeat(64)},access(order)),/DOCUMENT_REVIEW_CHANGED/);
  await store.acceptVisual(f.ids.business,order.order.id,d.document_id,visualCommand(d,acceptedReceipts),access(order));r=await review(order);assert.equal(r.documents[0].visual_accepted,true);assert.equal(r.documents[1].visual_accepted,false);
  const staff=await http(dp(order)+'/preview/1',undefined,{Authorization:'Bearer owner'});assert.equal(staff.status,200);assert.equal(staff.headers.get('x-go-preview-receipt'),null);
 });
 await t.test('general acceptance waits for every document, is separate from GO and uses immutable individual events',async()=>{
  let r=await review(order);await assert.rejects(()=>store.acceptDocumentSet(f.ids.business,order.order.id,{set_hash:r.set_hash},access(order)),/DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED/);
  await store.acceptVisual(f.ids.business,order.order.id,r.documents[1].document_id,visualCommand(r.documents[1],await receipts(order,1)),access(order));r=await review(order);assert.equal(r.all_visuals_accepted,true);assert.equal(r.set_accepted,false);
  await store.acceptDocumentSet(f.ids.business,order.order.id,{set_hash:r.set_hash},access(order));r=await review(order);assert.equal(r.set_accepted,true);assert.equal((await store.immediateView(f.ids.business,order.order.id,access(order))).state,'draft');assert.equal((await store.queue(f.ids.business,owner)).length,0);
  const d=r.documents[0];await store.acceptVisual(f.ids.business,order.order.id,d.document_id,visualCommand(d,acceptedReceipts),access(order));assert.equal((await pool.query("select count(*)::int n from go_print_private.document_acceptances where document_id=$1 and kind='visual'",[d.document_id])).rows[0].n,1);
  await assert.rejects(pool.query('update go_print_private.document_acceptances set configuration_revision=99 where document_id=$1',[d.document_id]),/immutable/i);
 });
 await t.test('changing copies invalidates only affected document; returning to old settings cannot revive old acceptance',async()=>{
  const before=await review(order);await selection(order,17);let after=await review(order);assert.equal(after.documents[0].configuration_accepted,false);assert.equal(after.documents[0].visual_accepted,false);assert.equal(after.documents[1].visual_accepted,true);assert.equal(after.set_accepted,false);assert.notEqual(after.documents[0].configuration_hash,before.documents[0].configuration_hash);
  await selection(order,1);after=await review(order);assert.equal(after.documents[0].visual_accepted,false);assert.notEqual(after.documents[0].configuration_hash,before.documents[0].configuration_hash);await configure(order);
  await assert.rejects(()=>store.acceptVisual(f.ids.business,order.order.id,after.documents[0].document_id,visualCommand(after.documents[0],acceptedReceipts),access(order)),/DOCUMENT_PAGES_NOT_VIEWED/);
 });
 await t.test('adding/removing files preserves retained upload IDs, configuration and preview acceptance',async()=>{
  await acceptAll(order);const before=await review(order),v=await store.immediateView(f.ids.business,order.order.id,access(order)),oldCount=objects.size;
  const command={expected_version:v.order.version,documents:[...before.documents.map(d=>({document_id:d.document_id,print_option_id:option,copies:Number(d.configuration.copies),product_ids:[],orientation:'portrait'})),{client_key:'3',original_name:'NEW-SYNTHETIC.pdf',mime_type:'application/pdf',size_bytes:source.length,print_option_id:option,copies:100,product_ids:[],orientation:'portrait'}],items:[]};
  const result=await store.reviseDocuments(f.ids.business,order.order.id,command,access(order));assert.equal(objects.size,oldCount);assert.deepEqual(result.documents.slice(0,2).map(d=>d.id),order.documents.map(d=>d.id));assert.equal(result.documents[2].client_key,'3');let r=await review(order);assert.equal(r.documents[0].visual_accepted,true);assert.equal(r.documents[1].visual_accepted,true);assert.equal(r.documents[2].configuration_accepted,false);assert.equal(r.set_accepted,false);
  await assert.rejects(()=>store.reviseDocuments(f.ids.business,order.order.id,command,access(order)),/PRINT_VERSION_CONFLICT/);
  const next=await store.immediateView(f.ids.business,order.order.id,access(order));await store.reviseDocuments(f.ids.business,order.order.id,{...command,expected_version:next.order.version,documents:command.documents.slice(0,2)},access(order));r=await review(order);assert.equal(r.documents.length,2);assert.equal(r.documents[0].visual_accepted,true);assert.equal((await pool.query('select status from public.print_documents where id=$1',[result.documents[2].id])).rows[0].status,'deleted');
 });
 await t.test('unoffered options cannot be configuration-accepted, even with an old valid hash',async()=>{
  const d=(await review(order)).documents[0];await pool.query('update public.print_options set active=false where id=$1',[option]);await assert.rejects(()=>store.acceptConfiguration(f.ids.business,order.order.id,d.document_id,{configuration_hash:d.configuration_hash},access(order)),/PRINT_OPTION_NOT_AVAILABLE|PRINT_OPTION_UNAVAILABLE/);await pool.query('update public.print_options set active=true where id=$1',[option]);
 });
 await t.test('server validates price after visual acceptance; tariff-only changes do not invalidate document visualization',async()=>{
  await acceptAll(order);let v=await store.immediateView(f.ids.business,order.order.id,access(order));assert.equal(v.can_confirm,true);assert.equal(v.price.total_minor,42);
  await assert.rejects(()=>store.submitImmediate(f.ids.business,order.order.id,{expected_version:v.order.version,calculation_hash:v.calculation_hash,expected_total_minor:1},access(order)),/PRINT_PRICE_CHANGED/);
  await store.setTariffs(f.ids.business,{business_id:f.ids.business,expected_version:1,currency:'EUR',items:[{...tariff,unit_price_minor:9}]},owner);assert.equal((await review(order)).set_accepted,true);
  await assert.rejects(()=>store.submitImmediate(f.ids.business,order.order.id,{expected_version:v.order.version,calculation_hash:v.calculation_hash,expected_total_minor:v.price.total_minor},access(order)),/PRINT_PRICE_CHANGED/);
  v=await store.immediateView(f.ids.business,order.order.id,access(order));assert.equal(v.price.total_minor,54);const c={expected_version:v.order.version,calculation_hash:v.calculation_hash,expected_total_minor:v.price.total_minor};const results=await Promise.all([store.submitImmediate(f.ids.business,order.order.id,c,access(order)),store.submitImmediate(f.ids.business,order.order.id,c,access(order))]);assert.ok(results.every(r=>r.submitted));assert.equal((await store.queue(f.ids.business,owner)).length,1);
 });
 await t.test('verified personal identity can accept its own draft; another identity or revoked guest grant cannot',async()=>{
  const o=await draft(1,customer);await upload(o);await release(o);const a={identity:customer};let r=await store.orderReview(f.ids.business,o.order.id,a);assert.equal(r.can_accept,true);
  const d=r.documents[0];await store.acceptConfiguration(f.ids.business,o.order.id,d.document_id,{configuration_hash:d.configuration_hash},a);
  const tokens=[];for(const page of [1,2]){const response=await http(dp(o)+`/preview/${page}`,undefined,{Authorization:'Bearer customer'});assert.equal(response.status,200);tokens.push(JSON.parse(Buffer.from(response.headers.get('x-go-preview-receipt'),'base64url')));}
  await pool.query("update go_print_private.review_page_receipts set expires_at=now()-interval '1 second' where document_id=$1",[d.document_id]);await assert.rejects(()=>store.acceptVisual(f.ids.business,o.order.id,d.document_id,visualCommand(d,tokens),a),/DOCUMENT_PAGES_NOT_VIEWED/);
  const fresh=[];for(const page of [1,2])fresh.push(JSON.parse(Buffer.from((await http(dp(o)+`/preview/${page}`,undefined,{Authorization:'Bearer customer'})).headers.get('x-go-preview-receipt'),'base64url')));
  await store.acceptVisual(f.ids.business,o.order.id,d.document_id,visualCommand(d,fresh),a);r=await store.orderReview(f.ids.business,o.order.id,a);assert.equal(r.documents[0].actor_kind,'customer');assert.equal(r.documents[0].visual_accepted,true);
  await assert.rejects(()=>store.orderReview(f.ids.business,o.order.id,{identity:{id:f.ids.otherCustomer,anonymous:false}}),/PRINT_ORDER_NOT_FOUND/);
  const guest=await draft();await store.revokeOrderQr(f.ids.business,guest.order.id,{identity:owner});assert.ok((await http(op(guest)+'/review',undefined,headers(guest))).status>=400);assert.ok((await http(dp(guest)+'/configuration/accept',{configuration_hash:'a'.repeat(64)},headers(guest))).status>=400);
 });
 await t.test('professional consultation keeps immutable configured terms and minimal history after price changes and document deletion',async()=>{
  const before=await review(order);await store.setTariffs(f.ids.business,{business_id:f.ids.business,expected_version:2,currency:'EUR',items:[{...tariff,unit_price_minor:99}]},owner);
  await pool.query("update public.print_options set options=jsonb_set(options,'{paper_type}','\"CHANGED CATALOGUE\"') where id=$1",[option]);
  await pool.query("update public.print_documents set status='deleted' where order_id=$1",[order.order.id]);await pool.query("update go_print_private.document_security set state='expired' where order_id=$1",[order.order.id]);
  const r=await store.orderReview(f.ids.business,order.order.id,{identity:owner},true);assert.equal(r.set_accepted,true);assert.equal(r.documents[0].visual_accepted,true);assert.equal(r.documents[0].preview.ready,false);assert.equal(r.documents[0].configuration.options.paper_type,'SYNTHETIC PAPER');assert.equal(r.documents[0].configuration_hash,before.documents[0].configuration_hash);assert.ok(r.history.length>=6);assert.doesNotMatch(JSON.stringify(r),new RegExp(order.upload_token+'|actor_digest|source_key|token_hash'));assert.equal((await store.immediateView(f.ids.business,order.order.id,{identity:owner})).price.total_minor,54);
 });
 await t.test('RLS and ordinary database roles cannot read another business acceptance evidence',async()=>{
  const c=await pool.connect();try{await c.query('begin');await c.query('set local role go_print_backend');await c.query("select set_config('go_print.business_id',$1,true)",[f.ids.otherBusiness]);for(const name of ['order_reviews','document_review_versions','document_acceptances','review_page_receipts'])assert.equal((await c.query(`select * from go_print_private.${name}`)).rows.length,0);await c.query('rollback');}finally{c.release();}
  const rows=await pool.query("select relforcerowsecurity from pg_class where oid='go_print_private.document_acceptances'::regclass");assert.equal(rows.rows[0].relforcerowsecurity,true);
 });
});
