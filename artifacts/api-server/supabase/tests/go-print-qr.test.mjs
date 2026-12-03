import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import express from 'express';
import {localPrintPostgres} from '../../tests/helpers/go-print-native.mjs';
import {testPdf} from '../../tests/helpers/go-print-files.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));

test('global QR: real scoped PostgreSQL and HTTP; no camera, email or physical printing',async t=>{
 const folder=await mkdtemp(path.join(root,'.cache/go-print-qr-test-')),local=await localPrintPostgres(root),db=local.pool;let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await local.stop();if(!path.resolve(folder).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unexpected test directory');await rm(folder,{recursive:true,force:true});});
 await db.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
 for(const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>/go_print.*\.sql$/.test(n)).sort())await db.query(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 await build({entryPoints:[path.join(root,'artifacts/api-server/src/go-print/index.ts')],outfile:path.join(folder,'runtime.mjs'),bundle:true,platform:'node',format:'esm',external:['@replit/connectors-sdk'],alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
 const m=await import(pathToFileURL(path.join(folder,'runtime.mjs')));
 await db.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
 await db.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
 await db.query("insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'qr-test',true,'UTC',0,7,100),($2,'other-test',true,'UTC',0,7,100)",[f.ids.business,f.ids.otherBusiness]);
 const options={paper_size:'A4',paper_type:'SYNTHETIC',color_mode:'black_white',sides:'single'};
 await db.query("insert into public.print_options(id,business_id,label,options,currency,active) values($1,$2,'TEST ONLY',$3,'EUR',true)",[f.ids.option,f.ids.business,options]);
 await db.query("insert into public.print_capacity_slots(id,business_id,starts_at,ends_at,enabled,max_orders,max_units) values($1,$2,now()+interval '1 hour',now()+interval '2 hours',true,20,1000)",[f.ids.slot,f.ids.business]);
 await db.query('insert into public.print_drawers(id,business_id,number,enabled) values($1,$2,1,true)',[f.ids.drawer,f.ids.business]);
 const bytes=testPdf(),sha=createHash('sha256').update(bytes).digest('hex');
 const store=new m.PrintOperationsStore(db,{name:'EXPLICIT_BLANK_TEST_ONLY',documents:new Map([[sha,{page_count:1,mime_type:'application/pdf'}]])});
 const objects=new Map(),storage={async put(k,b){objects.set(k,Buffer.from(b));},async get(k){return objects.get(k);},async delete(k){objects.delete(k);}};
 const identities={owner:{id:f.ids.owner,anonymous:false},customer:{id:f.ids.customer,anonymous:false},other:{id:f.ids.otherCustomer,anonymous:false}};
 const app=express();app.use(express.json());app.use('/api/go-print',m.createPrintRouter({store,storage,analyzer:m.unavailablePrintAnalyzer,resolveIdentity:async h=>identities[h?.replace(/^Bearer /,'')]??null}));
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/go-print`;
 const owner={Authorization:'Bearer owner'},customer={Authorization:'Bearer customer'},other={Authorization:'Bearer other'};
 const endpoint=o=>`/businesses/${f.ids.business}/orders/${o.order.id}`;
 const read=o=>({'X-GO-Print-Token':o.tracking_token}),control=o=>({'X-GO-Print-Upload-Token':o.upload_token});
 async function http(url,body,headers={},method=body===undefined?'GET':'POST'){
  const r=await fetch(base+url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json(),headers:r.headers};
 }
 const create=(identity=null)=>store.create(f.ids.business,{...f.request,documents:[{original_name:'SYNTHETIC blank.pdf',mime_type:'application/pdf',size_bytes:bytes.length}],requested_deadline_at:new Date(Date.now()+3*3600000).toISOString()},identity);
 const ref=o=>({kind:'order',slug:'qr-test',business:f.ids.business,order:o.order.id,token:o.tracking_token});
 const resolve=(o,audience='client',headers={},reference=ref(o))=>http('/qr/resolve',{reference,audience},headers);
 let guest,personal;
 await t.test('one public establishment QR opens the existing catalogue without registering or creating an order',async()=>{
  const before=(await db.query('select count(*)::int n from public.print_orders')).rows[0].n;
  const r=await http('/qr/resolve',{reference:{kind:'shop',slug:'qr-test'},audience:'client'});assert.equal(r.status,200);assert.equal(r.body.business,f.ids.business);
  assert.equal((await db.query('select count(*)::int n from public.print_orders')).rows[0].n,before);
  guest=await create();personal=await create(identities.customer);
 });
 await t.test('order QR is a stable read-only access; repeated generation and scanning do not create or change orders',async()=>{
  const a=await http(endpoint(guest)+'/qr',undefined,read(guest)),b=await http(endpoint(guest)+'/qr',undefined,read(guest));assert.equal(a.status,200);assert.deepEqual(a.body,b.body);
  const scans=await Promise.all([resolve(guest),resolve(guest)]);assert.ok(scans.every(r=>r.status===200));
  assert.equal((await store.get(f.ids.business,guest.order.id,{identity:null,tracking_token:guest.tracking_token})).order.version,1);
  assert.equal((await db.query('select count(*)::int n from public.print_orders')).rows[0].n,2);
  assert.doesNotMatch(JSON.stringify(a.body),/token|pickup|customer|storage|password/);assert.equal(a.headers.get('cache-control'),'no-store');
 });
 await t.test('identifiers alone, another customer, tampered tokens and mismatched shops cannot open the order',async()=>{
  const own={...ref(personal)};delete own.token;
  assert.equal((await resolve(personal,'client',{},own)).status,401);
  assert.equal((await resolve(personal,'client',other,own)).status,404);
  assert.equal((await resolve(personal,'client',customer,own)).status,200);
  assert.equal((await resolve(guest,'client',{}, {...ref(guest),token:'x'.repeat(43)})).status,404);
  assert.equal((await resolve(guest,'client',{}, {...ref(guest),slug:'other-test'})).status,404);
  assert.equal((await resolve(guest,'client',{}, {...ref(guest),business:f.ids.otherBusiness})).status,404);
 });
 await t.test('professional scanning requires its own business permission, irrespective of the QR guest token',async()=>{
  assert.equal((await resolve(guest,'staff')).status,403);assert.equal((await resolve(guest,'staff',other)).status,403);
  assert.equal((await resolve(personal,'staff',customer)).status,403);
  assert.equal((await resolve(guest,'staff',owner)).status,200);
  const r=await http(endpoint(guest)+'/management',undefined,owner);assert.equal(r.status,200);assert.equal(r.body.order.id,guest.order.id);assert.equal(r.body.order.status,'recibido');
 });
 await t.test('expiry denies QR access and guest links but does not erase authenticated history ownership',async()=>{
  await db.query("update go_print_private.order_secrets set access_expires_at=now()-interval '1 second' where order_id=$1",[personal.order.id]);
  assert.equal((await resolve(personal)).status,404);assert.equal((await http(endpoint(personal)+'/qr',undefined,customer)).status,410);
  assert.equal((await http(endpoint(personal),undefined,customer)).status,200);
 });
 await t.test('read-only guests cannot revoke; authorized revocation is idempotent and invalidates saved guest links',async()=>{
  assert.equal((await http(endpoint(guest)+'/qr/revoke',{},read(guest))).status,404);
  assert.equal((await http(endpoint(guest)+'/qr/revoke',{},other)).status,404);
  const repeated=await Promise.all([http(endpoint(guest)+'/qr/revoke',{},owner),http(endpoint(guest)+'/qr/revoke',{},owner)]);assert.ok(repeated.every(r=>r.status===200));
  assert.equal((await resolve(guest)).status,404);assert.equal((await resolve(guest,'staff',owner)).status,410);
  assert.equal((await http(endpoint(guest),undefined,control(guest))).status,404);
  assert.equal((await db.query("select count(*)::int n from go_print_private.operations where order_id=$1 and operation='private_access_revoked'",[guest.order.id])).rows[0].n,1);
  assert.equal((await store.get(f.ids.business,guest.order.id,{identity:identities.owner})).order.version,1);
 });
 await t.test('drafts cannot publish QR; explicit fixture confirmation enables it without validating unknown documents',async()=>{
  await store.setTariffs(f.ids.business,{business_id:f.ids.business,expected_version:0,currency:'EUR',items:[{id:randomUUID(),...options,billing_unit:'printed_side',unit_price_minor:7,active:true}]},identities.owner);
  const draft=await store.createImmediate(f.ids.business,{business_id:f.ids.business,language:'es',documents:[{original_name:'SYNTHETIC blank.pdf',mime_type:'application/pdf',size_bytes:bytes.length,print_option_id:f.ids.option,copies:1,orientation:'portrait',product_ids:[]}],items:[]},null);
  assert.equal((await http(endpoint(draft)+'/qr',undefined,read(draft))).status,409);
  const scope={identity:null,upload_token:draft.upload_token},lease=await store.beginUpload(f.ids.business,draft.order.id,draft.documents[0].id,scope);
  await storage.put(lease.document.storage_key,bytes);await store.finishUpload(f.ids.business,draft.order.id,lease.document,lease.lease_id,sha,await m.unavailablePrintAnalyzer.analyze(bytes,'application/pdf'),true,null);
  const view=await store.immediateView(f.ids.business,draft.order.id,scope);assert.equal(view.fixture_only,true);
  await store.submitImmediate(f.ids.business,draft.order.id,{expected_version:view.order.version,calculation_hash:view.calculation_hash,expected_total_minor:view.price.total_minor},scope);
  assert.equal((await http(endpoint(draft)+'/qr',undefined,read(draft))).status,200);
  assert.equal((await store.get(f.ids.business,draft.order.id,scope)).documents[0].status,'quarantined');
  await assert.rejects(()=>store.download(f.ids.business,draft.order.id,draft.documents[0].id,{identity:identities.owner}),/DOCUMENT_NOT_VALIDATED/);
  assert.equal((await http(endpoint(draft)+'/qr/revoke',{},owner)).status,200);
  assert.equal((await http(endpoint(draft)+'/qr',undefined,read(draft))).status,404);
  assert.equal((await store.get(f.ids.business,draft.order.id,{identity:identities.owner})).documents[0].status,'quarantined');
 });
 await t.test('scan locates a prepared order; only explicit versioned collection confirmation changes it, once',async()=>{
  const o=await create(),p=endpoint(o);let version=o.order.version;
  // Isolated test fixture metadata, never a production analyzer or a real file.
  await db.query("update public.print_documents set status='validated',sha256=$2,page_count=1,validated_at=now() where order_id=$1",[o.order.id,sha]);
  async function transition(status,extra={}){const r=await http(p+'/transitions',{business_id:f.ids.business,order_id:o.order.id,expected_version:version,status,...extra},owner);assert.equal(r.status,200,JSON.stringify(r.body));version=r.body.version;}
  await transition('pendiente_revision');
  const q=await http(p+'/quote',{business_id:f.ids.business,order_id:o.order.id,expected_version:version,price_minor:100,currency:'EUR',proposed_deadline_at:null},owner);assert.equal(q.status,200);version=q.body.version;
  const agreed=await http(p+'/approve',{business_id:f.ids.business,order_id:o.order.id,expected_version:version},control(o));assert.equal(agreed.status,200);version=agreed.body.version;
  await transition('aceptado',{capacity_slot_id:f.ids.slot,confirmed_deadline_at:o.order.requested_deadline_at});await transition('en_produccion');await transition('preparado',{drawer_id:f.ids.drawer});
  assert.equal((await resolve(o,'staff',owner)).status,200);
  assert.equal((await http(p,undefined,read(o))).body.order.status,'preparado');
  const command={business_id:f.ids.business,order_id:o.order.id,expected_version:version,status:'entregado'};
  assert.equal((await http(p+'/transitions',command,read(o))).status,403);
  const repeated=await Promise.all([http(p+'/transitions',command,owner),http(p+'/transitions',command,owner)]);assert.deepEqual(repeated.map(r=>r.status).sort(),[200,409]);
  assert.equal((await http(p,undefined,read(o))).body.order.status,'entregado');assert.equal((await resolve(o)).status,200);
  assert.equal((await db.query("select count(*)::int n from public.print_order_events where order_id=$1 and to_status='entregado'",[o.order.id])).rows[0].n,1);
 });
 await t.test('QR rows keep FORCE RLS; a business-scoped backend cannot read or revoke another business',async()=>{
  const flags=(await db.query("select c.relrowsecurity,c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='go_print_private' and c.relname='order_secrets'")).rows[0];assert.deepEqual(flags,{relrowsecurity:true,relforcerowsecurity:true});
  const c=await db.connect();try{await c.query('begin');await c.query('set local role go_print_backend');await c.query("select set_config('go_print.business_id',$1,true)",[f.ids.otherBusiness]);
   assert.equal((await c.query('select order_id from go_print_private.order_secrets where business_id=$1',[f.ids.business])).rows.length,0);
   assert.equal((await c.query('update go_print_private.order_secrets set access_revoked_at=now() where business_id=$1 returning order_id',[f.ids.business])).rows.length,0);
  }finally{await c.query('rollback');c.release();}
 });
});
