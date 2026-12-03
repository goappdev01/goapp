import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {localPrintPostgres} from '../../tests/helpers/go-print-native.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
test('GO Print pricing schema: tenant permissions, immutable accepted terms and document workloads',async t=>{
  const local=await localPrintPostgres(root),pool=local.pool;
  t.after(()=>local.stop());
  t.diagnostic(local.version);
  for(const file of ['./go-print-bootstrap.sql','../migrations/20261014224133_go_print_stage1.sql','../migrations/20261015065239_go_print_stage2.sql','../migrations/20261015221344_go_print_pricing.sql'])await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));
  await pool.query('insert into auth.users(id) values($1),($2),($3)',[f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
  await pool.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
  await pool.query(`insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies)
    values($1,'pricing-a',true,'Europe/Madrid',0,7,100),($2,'pricing-b',true,'Europe/Madrid',0,7,100)`,[f.ids.business,f.ids.otherBusiness]);
  const secondOption=randomUUID();
  await pool.query(`insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'TEST A',$3,true,'EUR'),($4,$5,'TEST B',$3,true,'EUR')`,[f.ids.option,f.ids.business,f.options,secondOption,f.ids.otherBusiness]);
  async function scoped(business,identity,work){
    const client=await pool.connect();
    try{
      await client.query('begin');await client.query('set local role go_print_backend');
      await client.query("select set_config('go_print.business_id',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claims',$3,true)",[business??'',identity??'',JSON.stringify({is_anonymous:false})]);
      const result=await work(client);await client.query('commit');return result;
    }catch(error){await client.query('rollback');throw error}finally{client.release()}
  }
  const owner=work=>scoped(f.ids.business,f.ids.owner,work);
  async function order(mode='special',pages=[3]){
    const id=randomUUID(),documents=[];
    await pool.query(`insert into public.print_orders(id,business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at,pricing_mode)
      values($1,$2,$3,$4,2,'es','EUR',now()+interval '4 hours',$5)`,[id,f.ids.business,f.ids.customer,f.ids.option,mode]);
    for(const pageCount of pages){
      const document=randomUUID();documents.push(document);
      await pool.query(`insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
        values($1,$2,$3,'synthetic-test.pdf','application/pdf',100,$4,now()+interval '1 day')`,[document,f.ids.business,id,`${f.ids.business}/${id}/${document}/${randomUUID()}.bin`]);
      // SQL-only fixture metadata. No analyser or production document is involved.
      await pool.query("update public.print_documents set status='validated',sha256=$2,page_count=$3,validated_at=now() where id=$1",[document,'a'.repeat(64),pageCount]);
    }
    return {id,documents,lines:documents.map((document,index)=>({document_id:document,print_option_id:f.ids.option,copies:index===0?2:3,options_snapshot:f.options}))};
  }
  const save=record=>owner(client=>client.query('insert into go_print_private.order_pricing(business_id,order_id,mode,lines) values($1,$2,$3,$4)',[f.ids.business,record.id,'automatic',JSON.stringify(record.lines)]));
  const snapshot=record=>({schema_version:1,business_id:f.ids.business,tariff_version:1,currency:'EUR',lines:record.lines.map(line=>({...line,page_count:3,printed_sides:6,physical_sheets:6,billable_units:6,tariff_snapshot:{},line_total_minor:100})),total_minor:100,total_printed_sides:6,total_physical_sheets:6});
  async function confirm(record){
    await owner(async client=>{
      await client.query('update go_print_private.order_pricing set revision=revision+1,accepted_snapshot=$3,accepted_hash=$4,accepted_at=now() where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify(snapshot(record)),'b'.repeat(64)]);
      await client.query("update public.print_orders set price_minor=100,quote_status='quoted' where business_id=$1 and id=$2",[f.ids.business,record.id]);
      await client.query("update public.print_orders set quote_status='agreed',customer_approved_at=now(),auto_price_confirmed=true where business_id=$1 and id=$2",[f.ids.business,record.id]);
    });
  }

  await t.test('pricing tables force RLS and deny direct public-client and service-role access',async()=>{
    const result=await pool.query("select n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relname in ('print_tariff_books','order_pricing')");
    assert.equal(result.rows.length,2);for(const row of result.rows){assert.equal(row.relrowsecurity,true);assert.equal(row.relforcerowsecurity,true)}
    for(const role of ['anon','authenticated','service_role'])for(const table of ['public.print_tariff_books','go_print_private.order_pricing']){
      const privileges=(await pool.query("select has_table_privilege($1,$2,'select,insert,update,delete') as allowed",[role,table])).rows[0];assert.equal(privileges.allowed,false,`${role} must not access ${table}`);
    }
  });
  await t.test('only the verified shop owner may insert or revise tariffs; tenant scope is always required',async()=>{
    await assert.rejects(scoped(f.ids.business,f.ids.customer,client=>client.query("insert into public.print_tariff_books(business_id,version,currency,items) values($1,1,'EUR','[]')",[f.ids.business])),error=>error.code==='42501');
    await assert.rejects(scoped(f.ids.otherBusiness,f.ids.owner,client=>client.query("insert into public.print_tariff_books(business_id,version,currency,items) values($1,1,'EUR','[]')",[f.ids.business])),error=>error.code==='42501');
    await owner(client=>client.query("insert into public.print_tariff_books(business_id,version,currency,items) values($1,1,'EUR','[]')",[f.ids.business]));
    assert.equal((await scoped(f.ids.business,null,client=>client.query('select * from public.print_tariff_books'))).rows.length,1);
    assert.equal((await scoped(f.ids.otherBusiness,f.ids.otherCustomer,client=>client.query('select * from public.print_tariff_books'))).rows.length,0);
    assert.equal((await scoped(null,null,client=>client.query('select * from public.print_tariff_books'))).rows.length,0);
    assert.equal((await scoped(f.ids.business,f.ids.customer,client=>client.query('update public.print_tariff_books set version=2'))).rowCount,0);
    await assert.rejects(owner(client=>client.query('update public.print_tariff_books set version=1')),error=>error.code==='23514');
    await owner(client=>client.query('update public.print_tariff_books set version=2'));
    assert.equal((await pool.query('select version from public.print_tariff_books')).rows[0].version,2);
    await assert.rejects(owner(client=>client.query("update public.print_tariff_books set version=3,currency='USD'")),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query('update public.print_tariff_books set version=3,items=$1',[JSON.stringify(Array(501).fill({}))])),error=>error.code==='23514');
    const racing=await Promise.all([owner(client=>client.query('update public.print_tariff_books set version=3 where business_id=$1 and version=2 returning version',[f.ids.business])),owner(client=>client.query('update public.print_tariff_books set version=3 where business_id=$1 and version=2 returning version',[f.ids.business]))]);
    assert.deepEqual(racing.map(result=>result.rowCount).sort(),[0,1],'Only one concurrent CAS may replace a tariff version');
  });
  await t.test('pricing lines belong to the order and shop, are unique and require sequential revisions',async()=>{
    const record=await order('automatic',[3,5]);await save(record);
    assert.equal((await scoped(f.ids.otherBusiness,f.ids.otherCustomer,client=>client.query('select * from go_print_private.order_pricing'))).rows.length,0);
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set lines=$3 where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify(record.lines)])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,lines=$3 where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify([record.lines[0],record.lines[0]])])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,lines=$3 where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify([{...record.lines[0],print_option_id:secondOption},record.lines[1]])])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,lines=$3 where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify([record.lines[0]])])),error=>error.code==='23514');
    await owner(client=>client.query('update go_print_private.order_pricing set revision=2,lines=$3 where business_id=$1 and order_id=$2',[f.ids.business,record.id,JSON.stringify(record.lines.map(line=>({...line,copies:4})))]));
  });
  await t.test('automatic confirmation requires one complete snapshot matching selected choices and amount',async()=>{
    const record=await order('automatic');await save(record);
    await owner(client=>client.query("update public.print_orders set quote_status='quoted',price_minor=100 where id=$1",[record.id]));
    await assert.rejects(owner(client=>client.query("update public.print_orders set quote_status='agreed',customer_approved_at=now(),auto_price_confirmed=true where id=$1",[record.id])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,accepted_hash=$2 where order_id=$1',[record.id,'b'.repeat(64)])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query("update go_print_private.order_pricing set revision=2,accepted_snapshot='{}',accepted_hash=$2,accepted_at=now() where order_id=$1",[record.id,'b'.repeat(64)])),error=>error.code==='23514');
    const wrong=snapshot(record);wrong.lines[0].copies=7;
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,accepted_snapshot=$2,accepted_hash=$3,accepted_at=now() where order_id=$1',[record.id,JSON.stringify(wrong),'b'.repeat(64)])),error=>error.code==='23514');
    const nullCurrency=snapshot(record);nullCurrency.currency=null;
    await assert.rejects(owner(client=>client.query('update go_print_private.order_pricing set revision=2,accepted_snapshot=$2,accepted_hash=$3,accepted_at=now() where order_id=$1',[record.id,JSON.stringify(nullCurrency),'b'.repeat(64)])),error=>error.code==='23514');
    await assert.rejects(owner(async client=>{
      await client.query('update go_print_private.order_pricing set revision=2,accepted_snapshot=$2,accepted_hash=$3,accepted_at=now() where order_id=$1',[record.id,JSON.stringify(snapshot(record)),'b'.repeat(64)]);
      await client.query("update public.print_orders set price_minor=101,quote_status='quoted' where id=$1",[record.id]);
      await client.query("update public.print_orders set quote_status='agreed',customer_approved_at=now(),auto_price_confirmed=true where id=$1",[record.id]);
    }),error=>error.code==='23514');
    await confirm(record);
    assert.equal((await pool.query('select auto_price_confirmed from public.print_orders where id=$1',[record.id])).rows[0].auto_price_confirmed,true);
  });
  await t.test('accepted snapshots, selected choices and automatic price terms are immutable; cancellation remains available',async()=>{
    const record=await order('automatic');await save(record);await confirm(record);
    for(const assignment of ['revision=revision+1','accepted_snapshot=null,accepted_hash=null,accepted_at=null','accepted_hash=repeat(\'c\',64)','lines=\'[]\''])await assert.rejects(owner(client=>client.query(`update go_print_private.order_pricing set ${assignment} where order_id=$1`,[record.id])),error=>error.code==='23514');
    for(const assignment of ["pricing_mode='special'",'auto_price_confirmed=false',"quote_status='quoted',customer_approved_at=null",'price_minor=101','proposed_deadline_at=now()+interval \'5 hours\''])await assert.rejects(owner(client=>client.query(`update public.print_orders set ${assignment} where id=$1`,[record.id])),error=>error.code==='23514');
    await owner(client=>client.query("update public.print_orders set status='cancelado' where id=$1",[record.id]));
    assert.equal((await pool.query('select price_minor::integer,auto_price_confirmed from public.print_orders where id=$1',[record.id])).rows[0].price_minor,100);
  });
  await t.test('automatic confirmation freezes documents while terminal deletion remains possible',async()=>{
    const record=await order('automatic');await save(record);await confirm(record);
    await assert.rejects(owner(client=>client.query('update public.print_documents set page_count=4 where id=$1',[record.documents[0]])),error=>error.code==='23514');
    await assert.rejects(owner(client=>client.query("update public.print_documents set status='deleted' where id=$1",[record.documents[0]])),error=>error.code==='23514');
    await owner(client=>client.query("update public.print_orders set status='cancelado' where id=$1",[record.id]));
    await owner(client=>client.query("update public.print_documents set status='deleted' where id=$1",[record.documents[0]]));
  });
  await t.test('capacity sums different document copy counts and keeps legacy fallback',async()=>{
    const record=await order('automatic',[3,5]);await save(record);await confirm(record);
    const legacy=await order('special',[2]);
    assert.equal((await owner(client=>client.query('select go_print_private.document_copies($1,$2,$3,2) as copies',[f.ids.business,legacy.id,legacy.documents[0]]))).rows[0].copies,2);
    const missing=await order('automatic');
    await assert.rejects(owner(client=>client.query('select go_print_private.document_copies($1,$2,$3,2)',[f.ids.business,missing.id,missing.documents[0]])),error=>error.code==='23514');
    const slot=randomUUID();
    await pool.query("insert into public.print_capacity_slots(id,business_id,starts_at,ends_at,enabled,max_orders,max_units) values($1,$2,now()+interval '1 hour',now()+interval '2 hours',true,2,21)",[slot,f.ids.business]);
    await owner(client=>client.query("update public.print_orders set status='pendiente_revision' where id=$1",[record.id]));
    await assert.rejects(owner(client=>client.query("update public.print_orders set status='aceptado',capacity_slot_id=$2,confirmed_deadline_at=requested_deadline_at,reserved_units=16 where id=$1",[record.id,slot])),error=>error.code==='23514');
    await owner(client=>client.query("update public.print_orders set status='aceptado',capacity_slot_id=$2,confirmed_deadline_at=requested_deadline_at,reserved_units=21 where id=$1",[record.id,slot]));
    const reserved=(await pool.query('select reserved_orders,reserved_units from public.print_capacity_slots where id=$1',[slot])).rows[0];
    assert.deepEqual(reserved,{reserved_orders:1,reserved_units:21});
  });
});
