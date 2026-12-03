import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { localPrintPostgres } from '../../tests/helpers/go-print-native.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const uuid=n=>`${n.toString(16).padStart(8,'0')}-dddd-4ddd-8ddd-dddddddddddd`;
test('personal account migration: isolated PostgreSQL, ownership and company authorization',async t=>{
 const local=await localPrintPostgres(root);t.after(()=>local.stop());const db=local.pool;
 await db.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
 await db.query("alter table public.businesses add column name text not null default 'Synthetic business',add column timezone text not null default 'UTC'");
 for(const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>/go_print.*\.sql$/.test(n)).sort())await db.query(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 await db.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
 await db.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$2,true),($4,$2,false),($5,$2,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,uuid(300),uuid(301)]);
 for(const [business,slug,option] of [[f.ids.business,'synthetic-a',f.ids.option],[f.ids.otherBusiness,'synthetic-b',uuid(302)]]){
  await db.query("insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,$2,true,'UTC',0,7,100)",[business,slug]);
  await db.query("insert into public.print_options(id,business_id,label,options,currency,active) values($1,$2,'Synthetic option',$3,'EUR',true)",[option,business,JSON.stringify({paper_size:'A4',paper_type:'TEST',color_mode:'black_white',sides:'single'})]);
 }
 async function order(id,business=f.ids.business,customer=f.ids.customer,kind='authenticated'){
  await db.query("insert into public.print_orders(id,business_id,customer_id,customer_kind,print_option_id,copies,language,currency,requested_deadline_at) values($1,$2,$3,$4,$5,2,'es','EUR',now()+interval '3 hours')",[id,business,customer,kind,business===f.ids.business?f.ids.option:uuid(302)]);
 }
 await order(uuid(1));await order(uuid(2),f.ids.otherBusiness);await order(uuid(3),f.ids.business,f.ids.otherCustomer);await order(uuid(4),f.ids.business,f.ids.customer,'guest');
 async function as(user,action,role='go_print_backend',anonymous=false){
  const client=await db.connect();try{await client.query('begin');await client.query(`set local role ${role}`);await client.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('go_print.business_id','',true)",[user??'',JSON.stringify({is_anonymous:anonymous})]);return await action(client);}finally{await client.query('rollback');client.release();}
 }
 async function history(user,offset=0){return as(user,async c=>(await c.query('select go_print_private.personal_history($1) data',[offset])).rows[0].data);}
 await t.test('one customer sees only their authenticated orders across both establishments',async()=>{
  const h=await history(f.ids.customer);assert.deepEqual(new Set(h.orders.map(o=>o.id)),new Set([uuid(1),uuid(2)]));assert.deepEqual(new Set(h.orders.map(o=>o.slug)),new Set(['synthetic-a','synthetic-b']));
  assert.doesNotMatch(JSON.stringify(h),/customer_id|storage_key|token|sha256/);
 });
 await t.test('another customer cannot obtain the first customer history, and guest collisions are excluded',async()=>{
  const h=await history(f.ids.otherCustomer);assert.deepEqual(h.orders.map(o=>o.id),[uuid(3)]);
  assert.equal((await history(f.ids.owner)).orders.length,0);
 });
 await t.test('history RPC does not open unrestricted table access or public execution',async()=>{
  await as(f.ids.customer,async c=>assert.equal((await c.query('select id from public.print_orders')).rows.length,0));
  await assert.rejects(as(f.ids.customer,c=>c.query('select go_print_private.personal_history(0)'),'authenticated'),e=>e.code==='42501');
  await assert.rejects(as(null,c=>c.query('select go_print_private.personal_history(0)')),e=>e.code==='42501');
  await assert.rejects(as(f.ids.customer,c=>c.query('select go_print_private.personal_history(0)'),'go_print_backend',true),e=>e.code==='42501');
 });
 await t.test('metadata survives original deletion without offering the document as retained',async()=>{
  const doc=uuid(70);await db.query("insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at) values($1,$2,$3,'Synthetic blank.pdf','application/pdf',100,$4,now()+interval '1 day')",[doc,f.ids.business,uuid(1),`${f.ids.business}/${uuid(1)}/${doc}/blank.pdf`]);
  await db.query("update public.print_documents set status='deleted' where id=$1",[doc]);
  const h=await history(f.ids.customer);const found=h.orders.find(o=>o.id===uuid(1));assert.equal(found.documents[0].status,'deleted');assert.equal(found.documents[0].retained,false);
 });
 await t.test('a company pending verification cannot provision a print shop',async()=>{
  await assert.rejects(as(f.ids.owner,c=>c.query('select go_print_private.enroll_shop($1,$2)',[uuid(300),'pending'])) ,e=>e.code==='42501');
 });
 await t.test('verified ownership provisions only its shop, idempotently, without touching existing configuration',async()=>{
  const c=await db.connect();try{await c.query('begin');await c.query('set local role go_print_backend');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[f.ids.owner]);const r=await c.query('select go_print_private.enroll_shop($1,$2) data',[uuid(301),'new-synthetic']);assert.equal(r.rows[0].data.slug,'new-synthetic');const old=await c.query('select go_print_private.enroll_shop($1,$2) data',[f.ids.business,'do-not-change-existing']);assert.equal(old.rows[0].data.slug,'synthetic-a');}finally{await c.query('rollback');c.release();}
  await assert.rejects(as(f.ids.customer,c=>c.query('select go_print_private.enroll_shop($1,$2)',[f.ids.business,'foreign'])) ,e=>e.code==='42501');
 });
 await t.test('history is paged with active orders first and historic orders last',async()=>{
  await db.query("update public.print_orders set status='cancelado',version=version+1 where id=$1",[uuid(1)]);
  for(let i=100;i<151;i++)await order(uuid(i));
  const first=await history(f.ids.customer);assert.equal(first.orders.length,50);assert.equal(first.next_offset,50);assert.ok(first.orders.every(o=>o.order.status!=='cancelado'));
  const second=await history(f.ids.customer,50);assert.equal(second.orders.length,3);assert.equal(second.next_offset,null);assert.equal(second.orders.at(-1).id,uuid(1));assert.equal(new Set([...first.orders,...second.orders].map(o=>o.id)).size,53);
 });
});
