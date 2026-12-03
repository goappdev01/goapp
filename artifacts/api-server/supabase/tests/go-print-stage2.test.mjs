import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL,fileURLToPath } from 'node:url';
import express from 'express';
import { localPrintPostgres } from '../../tests/helpers/go-print-native.mjs';
import { testPdf,testPng } from '../../tests/helpers/go-print-files.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));

test('GO Print stage 2: HTTP API, private files and real multi-session concurrency',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'go-print-api-'));
  const local=await localPrintPostgres(root),pool=local.pool,servers=[];
  t.after(async()=>{
    for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await local.stop();await rm(dir,{recursive:true,force:true});
  });
  t.diagnostic(local.version);
  await build({entryPoints:[path.join(root,'artifacts/api-server/src/go-print/index.ts')],outfile:path.join(dir,'router.mjs'),
    bundle:true,platform:'node',format:'esm',external:['@replit/connectors-sdk'],
    alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},
    banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
  const {createPrintRouter,runPrintCleanup,PrintStore}=await import(pathToFileURL(path.join(dir,'router.mjs')));
  const store=new PrintStore(pool);
  const objects=new Map(),deleted=[];
  let failPut=false,failDelete=false,delayPut=0;
  const storage={async put(key,bytes){objects.set(key,Buffer.from(bytes));if(delayPut)await new Promise(resolve=>setTimeout(resolve,delayPut));if(failPut){failPut=false;throw new Error('Test storage failure');}},
    async get(key){if(!objects.has(key))throw new Error('Missing test object');return Buffer.from(objects.get(key));},
    async delete(key){if(failDelete){failDelete=false;throw new Error('Test deletion failure');}deleted.push(key);objects.delete(key);}};
  const identity=async authorization=>{
    if(!authorization)return null;
    const id={'Bearer test-owner':f.ids.owner,'Bearer test-other-owner':f.ids.otherCustomer,'Bearer test-customer':f.ids.customer}[authorization];
    if(!id)throw Object.assign(new Error('Denied'),{code:'PRINT_AUTH_REQUIRED'});
    return {id,anonymous:false};
  };
  const unavailable={name:'unavailable',async analyze(){return {verdict:'unavailable',reason:'RELIABLE_ANALYZER_NOT_CONFIGURED'}}};
  // ONLY a deterministic test double. No production scanner can be enabled this way.
  const fakeAnalyzer={name:'TEST_DOUBLE_ONLY',async analyze(bytes){const {createHash}=await import('node:crypto');return {verdict:'validated',sha256:createHash('sha256').update(bytes).digest('hex'),page_count:3}}};
  async function serve(analyzer=unavailable){
    const app=express();app.use(express.json({limit:'128kb'}));app.use('/api/go-print',createPrintRouter({store,storage,analyzer,resolveIdentity:identity}));
    const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));servers.push(server);return `http://127.0.0.1:${server.address().port}/api/go-print`;
  }
  let base,safeBase;
  const pathFor=order=>`/businesses/${f.ids.business}/orders/${order.order.id}`;
  const owner={Authorization:'Bearer test-owner'};
  const access=order=>({'x-go-print-upload-token':order.upload_token});
  async function request(baseUrl,url,{method='GET',json,bytes,headers={}}={}) {
    const response=await fetch(baseUrl+url,{method,headers:{...(json?{'Content-Type':'application/json'}:{}),...headers},body:json?JSON.stringify(json):bytes});
    const text=await response.text();let body;try{body=JSON.parse(text)}catch{body=text}return {status:response.status,body,headers:response.headers};
  }
  const payload=(bytes=testPdf(),mime='application/pdf')=>({...f.request,requested_deadline_at:new Date(Date.now()+3*3600000).toISOString(),documents:[{original_name:'test.pdf',mime_type:mime,size_bytes:bytes.length}]});
  const direct=async(bytes=testPdf())=>store.create(f.ids.business,payload(bytes),null);
  async function upload(order,bytes=testPdf(),baseUrl=base,extraHeaders={}){return request(baseUrl,pathFor(order)+`/documents/${order.documents[0].id}`,{method:'PUT',bytes,headers:{...access(order),'Content-Type':order.documents[0].mime_type,...extraHeaders}});}
  async function transition(order,status,extra={},baseUrl=safeBase){return request(baseUrl,pathFor(order)+'/transitions',{method:'POST',headers:owner,json:{business_id:f.ids.business,order_id:order.order.id,expected_version:order.order.version,status,...extra}});}
  async function agreedOrder(deadline){
    let order=deadline?await store.create(f.ids.business,{...payload(),requested_deadline_at:deadline},null):await direct();assert.equal((await upload(order,testPdf(),safeBase)).status,200);
    let result=await transition(order,'pendiente_revision');assert.equal(result.status,200);order.order=result.body;
    result=await request(safeBase,pathFor(order)+'/quote',{method:'POST',headers:owner,json:{business_id:f.ids.business,order_id:order.order.id,expected_version:order.order.version,price_minor:100,currency:'EUR',proposed_deadline_at:null}});
    assert.equal(result.status,200);order.order=result.body;
    result=await request(safeBase,pathFor(order)+'/approve',{method:'POST',headers:access(order),json:{business_id:f.ids.business,order_id:order.order.id,expected_version:order.order.version}});
    assert.equal(result.status,200);order.order=result.body;return order;
  }
  {
    await pool.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
    await pool.query(await readFile(new URL('../migrations/20261014224133_go_print_stage1.sql',import.meta.url),'utf8'));
    await pool.query(await readFile(new URL('../migrations/20261015065239_go_print_stage2.sql',import.meta.url),'utf8'));
    await pool.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
    await pool.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
    await pool.query(`insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies)
      values($1,'test-a',true,'Europe/Madrid',30,7,100),($2,'test-b',true,'Europe/Madrid',30,7,100)`,[f.ids.business,f.ids.otherBusiness]);
    await pool.query(`insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'TEST ONLY',$3,true,'EUR')`,[f.ids.option,f.ids.business,f.options]);
    await pool.query(`insert into public.print_capacity_slots(id,business_id,starts_at,ends_at,enabled,max_orders,max_units)
      values($1,$2,now()+interval '1 hour',now()+interval '2 hours',true,1,6)`,[f.ids.slot,f.ids.business]);
    await pool.query('insert into public.print_drawers(id,business_id,number,enabled) values($1,$2,1,true)',[f.ids.drawer,f.ids.business]);
    base=await serve();safeBase=await serve(fakeAnalyzer);
    await t.test('stage 3 management endpoint is staff-only and supplies server actions without personal identities',async()=>{
      const order=await direct(),url=pathFor(order)+'/management';
      assert.equal((await request(base,url)).status,403);
      assert.equal((await request(base,url,{headers:access(order)})).status,403);
      assert.equal((await request(base,url,{headers:{Authorization:'Bearer test-other-owner'}})).status,403);
      const detail=await request(base,url,{headers:owner});assert.equal(detail.status,200);
      assert.equal('customer_id' in detail.body.order,false);assert.equal('storage_key' in detail.body.documents[0],false);
      assert.deepEqual(detail.body.actions.transitions.map(value=>value.status),['pendiente_revision','rechazado','cancelado']);
      const lookup=await request(base,`/businesses/${f.ids.business}/pickup/lookup`,{method:'POST',headers:owner,json:{code:order.pickup_code.match(/.{1,4}/g).join(' ')}});
      assert.equal(lookup.status,200);assert.equal(lookup.body.order_id,order.order.id);
      const configuration=await request(base,`/businesses/${f.ids.business}/configuration`,{headers:owner});
      assert.equal(configuration.status,200);assert.equal(configuration.body.slots[0].available_orders,1);assert.equal(configuration.body.drawers[0].occupied,false);
      const next=await transition(order,'pendiente_revision',{},base);order.order=next.body;
      const review=await request(base,url,{headers:owner});assert.equal(review.body.actions.can_quote,true);
      assert.equal(review.body.actions.transitions.find(value=>value.status==='aceptado').blocked_reason,'DOCUMENT_NOT_VALIDATED');
    });
    await t.test('stage 3 customer can reject only their current quoted offer; concurrent approval cannot overwrite rejection',async()=>{
      const order=await agreedOrder();
      // Offer a fresh quote, revoking the previous approval.
      const offer=await request(base,pathFor(order)+'/quote',{method:'POST',headers:owner,json:{business_id:f.ids.business,order_id:order.order.id,expected_version:order.order.version,price_minor:250,currency:'EUR',proposed_deadline_at:null}});order.order=offer.body;
      const command={business_id:f.ids.business,order_id:order.order.id,expected_version:order.order.version};
      const url=pathFor(order)+'/decline';
      assert.equal((await request(base,url,{method:'POST',headers:{'x-go-print-token':order.tracking_token},json:command})).status,404);
      assert.equal((await request(base,url,{method:'POST',headers:owner,json:command})).status,404);
      assert.equal((await request(base,url,{method:'POST',headers:access(order),json:{...command,expected_version:1}})).status,409);
      const results=await Promise.all(['decline','approve'].map(action=>request(base,pathFor(order)+'/'+action,{method:'POST',headers:access(order),json:command})));
      assert.deepEqual(results.map(value=>value.status).sort(),[200,409]);
      const saved=await request(base,pathFor(order),{headers:access(order)});assert.equal(saved.body.order.version,order.order.version+1);
      if(results[0].status===200){assert.equal(saved.body.order.status,'cancelado');assert.equal(saved.body.order.quote_status,'quoted')}
      else assert.equal(saved.body.order.quote_status,'agreed');
      const other=await direct();assert.equal((await request(base,pathFor(other)+'/decline',{method:'POST',headers:access(order),json:{...command,order_id:other.order.id}})).status,404);
    });
    let first;
    await t.test('catalogue and creation expose scoped credentials, never global permissions or raw storage paths',async()=>{
      const catalog=await request(base,'/shops/test-a');assert.equal(catalog.status,200);assert.equal(catalog.body.options.length,1);
      const created=await request(base,`/businesses/${f.ids.business}/orders`,{method:'POST',json:payload()});
      assert.equal(created.status,201,JSON.stringify(created.body));first=created.body;
      assert.equal(first.tracking_token.length,43);assert.equal(first.upload_token.length,43);assert.notEqual(first.tracking_token,first.upload_token);
      assert.match(first.pickup_code,/^[A-F0-9]{16}$/);assert.equal('customer_id' in first.order,false);assert.equal('storage_key' in first.documents[0],false);
      assert.equal((await pool.query('select count(*)::int as count from auth.users')).rows[0].count,3);
      const secret=(await pool.query('select * from go_print_private.order_secrets where order_id=$1',[first.order.id])).rows[0];
      assert.notEqual(secret.tracking_token_hash,first.tracking_token);assert.notEqual(secret.pickup_code_hash,first.pickup_code);
    });
    await t.test('missing, wrong and other-business credentials cannot read orders or upload',async()=>{
      assert.equal((await request(base,pathFor(first))).status,404);
      assert.equal((await request(base,pathFor(first),{headers:{'x-go-print-token':'x'.repeat(43)}})).status,404);
      assert.equal((await request(base,pathFor(first),{headers:{Authorization:'Bearer test-other-owner'}})).status,404);
      assert.equal((await request(base,`/businesses/${f.ids.otherBusiness}/orders/${first.order.id}`,{headers:access(first)})).status,404);
      assert.equal((await request(base,pathFor(first),{headers:{'x-go-print-token':first.tracking_token}})).status,200);
      assert.equal((await upload(first,testPdf(),base,{'x-go-print-upload-token':'','x-go-print-token':first.tracking_token})).status,404);
    });
    await t.test('valid preflight remains quarantined; download and production stay blocked',async()=>{
      const result=await upload(first);assert.equal(result.status,202,JSON.stringify(result.body));assert.equal(result.body.status,'quarantined');
      assert.equal(result.body.analysis_reason,'RELIABLE_ANALYZER_NOT_CONFIGURED');
      const blocked=await request(base,pathFor(first)+`/documents/${first.documents[0].id}/download`,{headers:access(first)});assert.equal(blocked.status,423);
      assert.equal((await upload(first)).status,409);
    });
    await t.test('fake MIME and active PDF content are rejected before storage, including escaped names',async()=>{
      const fake=await direct(testPng());const before=objects.size;
      const result=await upload(fake,testPng());assert.equal(result.status,422);assert.equal(result.body.status,'rejected');assert.equal(objects.size,before);
      const bytes=testPdf('/J#61vaScript 1 0 R'),active=await direct(bytes);
      assert.equal((await upload(active,bytes)).body.analysis_reason,'ACTIVE_PDF_REJECTED');
    });
    await t.test('metadata and received byte counts enforce five files, 20 MiB and 50 MiB',async()=>{
      for(const documents of [Array(6).fill(payload().documents[0]),[{...payload().documents[0],size_bytes:20971521}],Array(3).fill({...payload().documents[0],size_bytes:20971520})])
        assert.equal((await request(base,`/businesses/${f.ids.business}/orders`,{method:'POST',json:{...payload(),documents}})).status,400);
      const short=await direct();assert.equal((await upload(short,Buffer.concat([testPdf(),Buffer.from('x')]))).status,413);
      const tiny=await direct();assert.equal((await upload(tiny,testPdf().subarray(0,-1))).status,413);
    });
    await t.test('competing uploads acquire one receipt lease and create one stored object',async()=>{
      const order=await direct();delayPut=60;
      const results=await Promise.all([upload(order),upload(order)]);delayPut=0;
      assert.deepEqual(results.map(result=>result.status).sort(),[202,409]);
      assert.equal((await pool.query('select count(*)::int as count from go_print_private.file_objects where document_id=$1',[order.documents[0].id])).rows[0].count,1);
    });
    await t.test('ambiguous storage failure stays blocked and retries use a new tracked object key',async()=>{
      const order=await direct();failPut=true;
      assert.equal((await upload(order)).status,503);
      assert.equal((await upload(order)).status,202);
      const rows=(await pool.query('select storage_key,status from go_print_private.file_objects where document_id=$1',[order.documents[0].id])).rows;
      assert.equal(new Set(rows.map(row=>row.storage_key)).size,2);assert.ok(rows.some(row=>row.status==='delete_pending'));
    });
    await t.test('analyzer failure or a digest for other bytes cannot release quarantine',async()=>{
      for(const analyzer of [{name:'TEST_FAILURE',async analyze(){throw new Error('Test analyzer failure');}},
        {name:'TEST_BAD_DIGEST',async analyze(){return {verdict:'validated',sha256:'0'.repeat(64),page_count:1}}}]){
        const testBase=await serve(analyzer),order=await direct(),result=await upload(order,testPdf(),testBase);
        assert.equal(result.status,202);assert.equal(result.body.status,'quarantined');
        assert.equal((await request(testBase,pathFor(order)+`/documents/${order.documents[0].id}/download`,{headers:access(order)})).status,423);
      }
    });
    await t.test('guest capabilities cannot manage queues, quote orders or look up pickup codes',async()=>{
      assert.equal((await request(base,`/businesses/${f.ids.business}/queue`,{headers:access(first)})).status,403);
      assert.equal((await request(base,pathFor(first)+'/transitions',{method:'POST',headers:access(first),json:{business_id:f.ids.business,order_id:first.order.id,expected_version:1,status:'pendiente_revision'}})).status,403);
      assert.equal((await request(base,`/businesses/${f.ids.business}/pickup/lookup`,{method:'POST',headers:access(first),json:{code:first.pickup_code}})).status,403);
      const lookup=await request(base,`/businesses/${f.ids.business}/pickup/lookup`,{method:'POST',headers:owner,json:{code:first.pickup_code}});
      assert.equal(lookup.status,200);assert.equal(lookup.body.order_id,first.order.id);assert.equal(lookup.body.drawer_number,null);
    });
    await t.test('duplicate state commands with the same version cannot both commit',async()=>{
      const order=await direct();const results=await Promise.all([transition(order,'pendiente_revision'),transition(order,'pendiente_revision')]);
      assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);assert.equal(results.find(result=>result.status===409).body.code,'PRINT_VERSION_CONFLICT');
    });
    await t.test('quarantine blocks acceptance even after a real customer approves the quoted terms',async()=>{
      let result=await transition(first,'pendiente_revision');assert.equal(result.status,200);first.order=result.body;
      result=await request(base,pathFor(first)+'/quote',{method:'POST',headers:owner,json:{business_id:f.ids.business,order_id:first.order.id,expected_version:first.order.version,price_minor:100,currency:'EUR',proposed_deadline_at:null}});assert.equal(result.status,200);first.order=result.body;
      result=await request(base,pathFor(first)+'/approve',{method:'POST',headers:{'x-go-print-token':first.tracking_token},json:{business_id:f.ids.business,order_id:first.order.id,expected_version:first.order.version}});assert.equal(result.status,404);
      result=await request(base,pathFor(first)+'/approve',{method:'POST',headers:access(first),json:{business_id:f.ids.business,order_id:first.order.id,expected_version:first.order.version}});assert.equal(result.status,200);first.order=result.body;
      result=await transition(first,'aceptado',{confirmed_deadline_at:first.order.requested_deadline_at,capacity_slot_id:f.ids.slot});assert.equal(result.status,423);assert.equal(result.body.code,'DOCUMENT_NOT_VALIDATED');
    });
    let winner;
    await t.test('two HTTP acceptances competing for one slot commit only one capacity reservation',async()=>{
      const orders=await Promise.all([agreedOrder(),agreedOrder()]);
      const results=await Promise.all(orders.map(order=>transition(order,'aceptado',{confirmed_deadline_at:order.order.requested_deadline_at,capacity_slot_id:f.ids.slot})));
      assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
      const index=results.findIndex(result=>result.status===200);winner=orders[index];winner.order=results[index].body;
      assert.deepEqual((await pool.query('select reserved_orders,reserved_units from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0],{reserved_orders:1,reserved_units:6});
    });
    await t.test('validated test-double bytes download only after authorization and matching digest',async()=>{
      const result=await request(safeBase,pathFor(winner)+`/documents/${winner.documents[0].id}/download`,{headers:access(winner)});assert.equal(result.status,200);assert.match(result.headers.get('content-disposition'),/^attachment/);
      assert.equal(result.body, testPdf().toString());
      const row=(await pool.query('select storage_key from public.print_documents where id=$1',[winner.documents[0].id])).rows[0],original=objects.get(row.storage_key);
      objects.set(row.storage_key,Buffer.from('tampered'));assert.equal((await request(safeBase,pathFor(winner)+`/documents/${winner.documents[0].id}/download`,{headers:access(winner)})).status,409);objects.set(row.storage_key,original);
    });
    await t.test('preparation releases capacity and authenticated pickup resolves its drawer',async()=>{
      let result=await transition(winner,'en_produccion');assert.equal(result.status,200);winner.order=result.body;
      result=await transition(winner,'preparado',{drawer_id:f.ids.drawer});assert.equal(result.status,200);winner.order=result.body;
      assert.equal((await pool.query('select reserved_orders from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0].reserved_orders,0);
      result=await request(base,`/businesses/${f.ids.business}/pickup/lookup`,{method:'POST',headers:owner,json:{code:winner.pickup_code}});assert.equal(result.body.drawer_number,1);
      result=await transition(winner,'entregado');assert.equal(result.status,200);winner.order=result.body;
    });
    await t.test('two preparations cannot occupy the same drawer and the loser retains its reservation',async()=>{
      await pool.query('update public.print_capacity_slots set max_orders=2,max_units=12 where id=$1',[f.ids.slot]);
      const orders=await Promise.all([agreedOrder(),agreedOrder()]);
      for(const order of orders){let result=await transition(order,'aceptado',{confirmed_deadline_at:order.order.requested_deadline_at,capacity_slot_id:f.ids.slot});assert.equal(result.status,200);order.order=result.body;result=await transition(order,'en_produccion');assert.equal(result.status,200);order.order=result.body;}
      const results=await Promise.all(orders.map(order=>transition(order,'preparado',{drawer_id:f.ids.drawer})));
      assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
      assert.equal((await pool.query("select count(*)::int as count from public.print_orders where business_id=$1 and status='preparado'",[f.ids.business])).rows[0].count,1);
      assert.equal((await pool.query('select reserved_orders from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0].reserved_orders,1);
    });
    await t.test('staff verification is live, and the database role enforces scope without a WHERE filter',async()=>{
      await pool.query('update public.businesses set verified=false where id=$1',[f.ids.business]);assert.equal((await request(base,`/businesses/${f.ids.business}/queue`,{headers:owner})).status,403);
      await pool.query('update public.businesses set verified=true where id=$1',[f.ids.business]);
      const client=await pool.connect();try{await client.query('begin');await client.query('set local role go_print_backend');await client.query("select set_config('go_print.business_id',$1,true)",[f.ids.otherBusiness]);assert.equal((await client.query('select id from public.print_orders')).rows.length,0);await assert.rejects(client.query('select * from auth.users'),error=>error.code==='42501');}finally{await client.query('rollback');client.release();}
    });
    await t.test('acceptance cannot promise a production window after the document expires',async()=>{
      await pool.query('update public.print_shops set retention_days=1 where business_id=$1',[f.ids.business]);
      const order=await agreedOrder(new Date(Date.now()+30*3600000).toISOString());
      await pool.query('update public.print_shops set retention_days=7 where business_id=$1',[f.ids.business]);
      const slot=(await pool.query(`insert into public.print_capacity_slots(business_id,starts_at,ends_at,enabled,max_orders,max_units)
        values($1,now()+interval '26 hours',now()+interval '27 hours',true,1,6) returning id`,[f.ids.business])).rows[0].id;
      const result=await transition(order,'aceptado',{confirmed_deadline_at:order.order.requested_deadline_at,capacity_slot_id:slot});
      assert.equal(result.status,409);assert.equal(result.body.code,'DOCUMENT_EXPIRES_BEFORE_PRODUCTION');
    });
    await t.test('requested deletion blocks access immediately; concurrent cleanup is idempotent and retries errors',async()=>{
      const result=await request(base,pathFor(first)+`/documents/${first.documents[0].id}`,{method:'DELETE',headers:access(first)});assert.equal(result.status,204);
      failDelete=true;const initial=await runPrintCleanup(store,storage,f.ids.business);assert.equal(initial.failed,1);
      await pool.query("update go_print_private.file_objects set cleanup_until=now()-interval '1 second' where status='delete_pending'");
      await Promise.all([runPrintCleanup(store,storage,f.ids.business),runPrintCleanup(store,storage,f.ids.business)]);
      const key=(await pool.query('select storage_key from public.print_documents where id=$1',[first.documents[0].id])).rows[0].storage_key;assert.equal(objects.has(key),false);
      assert.equal((await pool.query("select count(*)::int as count from go_print_private.operations where operation='cleanup_finished' and result='DELETED'")).rows[0].count>0,true);
      assert.equal(new Set(deleted).size,deleted.length);
    });
    await t.test('cleanup cannot delete an object belonging to an active upload lease',async()=>{
      await runPrintCleanup(store,storage,f.ids.business,100);
      const order=await direct(),documentId=order.documents[0].id,auth={identity:null,upload_token:order.upload_token};
      const firstAttempt=await store.beginUpload(f.ids.business,order.order.id,documentId,auth);
      await store.abandonUpload(f.ids.business,order.order.id,documentId,firstAttempt.lease_id,null);
      const current=await store.beginUpload(f.ids.business,order.order.id,documentId,auth);
      await pool.query("update go_print_private.file_objects set status='delete_pending' where document_id=$1",[documentId]);
      const candidate=await store.claimCleanup(f.ids.business);assert.equal(candidate.key,firstAttempt.document.storage_key);
      await store.finishCleanup(f.ids.business,candidate,true);assert.equal(await store.claimCleanup(f.ids.business),null);
      await store.abandonUpload(f.ids.business,order.order.id,documentId,current.lease_id,null);
      assert.equal((await store.claimCleanup(f.ids.business)).key,current.document.storage_key);
    });
    await t.test('operation records contain no capabilities, pickup code, names or document content',async()=>{
      const logs=JSON.stringify((await pool.query('select * from go_print_private.operations')).rows);
      for(const secret of [first.tracking_token,first.upload_token,first.pickup_code,'test.pdf','%PDF-'])assert.equal(logs.includes(secret),false);
    });
  }
});
