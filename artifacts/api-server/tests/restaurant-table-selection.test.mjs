import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner=id(1),customer=id(2),second=id(3),stranger=id(4),business=id(10),hair=id(20),service=id(21);
const day='2090-01-10',at=t=>`${day}T${t}:00Z`;
const drafts=['booking_multi_service_v2.sql','booking_negotiation_v1.sql','booking_verification_v1.sql','booking_timeline_v1.sql',
 'booking_phase_wait_v1.sql','booking_gap_policy_v1.sql','booking_calendar_exceptions_v1.sql',
 'catalog_associations_v1.sql','catalog_voluntary_v1.sql','booking_discounts_v1.sql','admin_memberships.sql'];

test('real PostgreSQL table reservations use the common booking engine without fictitious services',async t=>{
 const db=new PGlite({extensions:{btree_gist,pgcrypto}});
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;");
  for(const name of (await readdir('supabase/migrations')).filter(n=>n.endsWith('.sql')&&n<'202611').sort())await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  for(const name of drafts)await db.exec(await readFile('supabase/drafts/'+name,'utf8'));
  for(const name of ['20261126105540_go_restaurant_bookings_v1.sql','20261126155047_go_booking_change_selection_v1.sql','20261201121733_go_owner_business_documents.sql','20261201131559_restaurant_group_capacities.sql'])await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  const migration=(await readdir('supabase/migrations')).find(n=>n.endsWith('_restaurant_table_selection_v1.sql'));
  await db.exec(await readFile('supabase/migrations/'+migration,'utf8'));
  const changeAvailabilityMigration=(await readdir('supabase/migrations')).find(n=>n.endsWith('_restaurant_table_change_availability_v1.sql'));
  assert.ok(changeAvailabilityMigration,'table change availability migration is required');
  await db.exec(await readFile('supabase/migrations/'+changeAvailabilityMigration,'utf8'));
  for(const actor of [owner,customer,second,stranger])await db.query('insert into auth.users(id,email) values($1,$2)',[actor,`${actor}@example.invalid`]);
  await db.query('select go_admin_private.bootstrap_owner($1,$2)',[customer,'Isolated restaurant table test']);
  const as=async(actor,fn)=>{await db.exec('begin;set local role authenticated');try{await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);const result=await fn();await db.exec('commit');return result;}catch(e){await db.exec('rollback');throw e;}};
  await as(customer,()=>db.query('select public.admin_set_membership($1,$2,true,$3)',[second,['admin.access','development'],'Isolated second concurrent test actor']));
  await db.query("insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,'Isolated restaurant',true,true,'UTC','{\"category\":\"restaurante\"}'),($3,$2,'Isolated hair',true,true,'UTC','{\"category\":\"peluqueria\"}')",[business,owner,hair]);
  for(const biz of [business,hair])await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) select $1,day,'08:00','23:00','UTC' from generate_series(0,6) day",[biz]);
  await db.query("insert into public.services(id,business_id,name,duration_minutes,price,currency) values($1,$2,'Real hair service',30,20,'EUR')",[service,hair]);
  const floor={id:'preserved-floor',businessId:business,persistenceRevision:1,elements:[
   {id:'small',type:'mesa',label:'Mesa pequeña',capacity:2,status:'disponible',reservable:true,x:12,y:14,width:80,height:80},
   {id:'large',type:'mesa',label:'Mesa grande',capacity:4,status:'disponible',reservable:true,x:130,y:14,width:110,height:110}]};
  const config={floorPlan:floor,restaurantBooking:{version:1,durationMinutes:105,bufferMinutes:15,shifts:[{from:'14:00',to:'16:00'},{from:'16:00',to:'18:00'}]}};
  await as(owner,()=>db.query('insert into public.business_settings(business_id,payload) values($1,$2)',[business,config]));
  const tables=(actor=customer,time='14:00',party=2,biz=business)=>as(actor,async()=>(await db.query('select public.go_restaurant_tables($1,$2,$3,$4) result',[biz,day,party,time?at(time):null])).rows[0].result);
  const reserve=(actor,key,plan,table=plan.tableId,party=plan.partySize)=>as(actor,async()=>(await db.query('select public.go_create_restaurant_table_booking($1,$2,$3,$4,$5,$6) result',[business,party,table,plan.startsAt,key,plan])).rows[0].result);
  const changeAvailability=(actor,booking,serviceIds=[],date=day,days=1,datesOnly=false,step=15)=>as(actor,async()=>(await db.query('select public.go_booking_change_availability($1,$2,$3,null,$4,$5,$6) result',[booking,serviceIds,date,days,datesOnly,step])).rows[0].result);
  let first,initial;
  await t.test('today skips elapsed slots instead of aborting the whole availability request',async()=>{
   const today=(await db.query('select current_date::text as date_iso')).rows[0].date_iso;
   const result=await as(customer,()=>db.query('select public.go_restaurant_tables($1,$2,2,null) result',[business,today]));
   assert.ok(Array.isArray(result.rows[0].result.slots));
   assert.ok(result.rows[0].result.slots.every(slot=>Date.parse(slot.startsAt)>Date.now()));
  });
  await t.test('server returns exact saved geometry, capacity and accepted departure',async()=>{
   initial=await tables();assert.equal(initial.tables.length,2);assert.equal(initial.tables[0].x,12);assert.equal(initial.tables[0].plan.latestDeparture,at('15:45').replace('Z','+00:00'));
   assert.deepEqual(initial.tables[0].plan.serviceIds,[]);assert.equal(initial.tables[0].plan.staffId,null);
  });
  await t.test('chosen table, no service, durable idempotency and unchanged floor',async()=>{
   const plan=initial.tables.find(t=>t.id==='large').plan;first=await reserve(customer,'first',plan);
   assert.equal(first.restaurant_table_id,'large');assert.equal(first.service_id,null);assert.equal(first.staff_id,null);
   assert.equal(first.party_size,2);assert.equal((await reserve(customer,'first',plan)).id,first.id);
   const cold=await as(owner,()=>db.query('select payload from public.business_settings where business_id=$1',[business]));assert.deepEqual(cold.rows[0].payload,config);
   assert.equal((await db.query('select count(*)::int n from public.services where business_id=$1',[business])).rows[0].n,0);
  });
  await t.test('availability is per interval and prevents two customers taking the same table',async()=>{
   const current=await tables(second);assert.equal(current.tables.find(t=>t.id==='large').available,false);assert.equal(current.tables.find(t=>t.id==='small').available,true);
   await assert.rejects(reserve(second,'competing',initial.tables.find(t=>t.id==='large').plan),/RESTAURANT_TABLE_UNAVAILABLE/);
   const other=await reserve(second,'other-table',current.tables.find(t=>t.id==='small').plan);assert.notEqual(other.id,first.id);
   assert.equal((await tables(customer,'16:00')).tables.find(t=>t.id==='large').available,true);
  });
  await t.test('table-only change preview preserves saved table, party, terms and shift boundaries',async()=>{
   const preview=await changeAvailability(customer,first.id);assert.equal(preview.availableDates.includes(day),true);
   const slots=preview.slots.filter(plan=>plan.kind==='restaurant-table');assert.ok(slots.length>0);
   assert.ok(slots.every(plan=>plan.tableId==='large'&&plan.partySize===2&&plan.totalClientMinutes===105&&plan.serviceIds.length===0));
   assert.ok(slots.some(plan=>Date.parse(plan.startsAt)===Date.parse(at('16:00'))),'exact shift boundary is offered');
   assert.ok(!slots.some(plan=>Date.parse(plan.startsAt)===Date.parse(at('15:00'))),'a time whose duration crosses the shift boundary is excluded');
   await assert.rejects(changeAvailability(customer,first.id,[service]),/BOOKING_SERVICE_UNAVAILABLE/,'table-only booking cannot acquire a service from another business');
   await assert.rejects(as(customer,()=>db.query('select public.go_booking_change_availability($1,$2,$3,$4,1,false,15)',[first.id,[],day,randomUUID()])),/BOOKING_INVALID_RANGE/,'a table reservation cannot acquire a professional');
  });
  await t.test('capacity, stale criteria, stale policy and retries cannot change the confirmed destination',async()=>{
   const future=(await tables(customer,'16:00')).tables.find(t=>t.id==='large').plan;
   await assert.rejects(reserve(customer,'wrong-party',future,'large',4),/RESTAURANT_TABLE_SELECTION_REQUIRED/);
   await assert.rejects(reserve(customer,'wrong-table',future,'small'),/RESTAURANT_TABLE_SELECTION_REQUIRED/);
   const tooSmall=await tables(customer,'16:00',4);assert.equal(tooSmall.tables.find(t=>t.id==='small').available,false);
   await assert.rejects(reserve(customer,'first',future),/BOOKING_REQUEST_REUSED/);
   const stale=structuredClone(future);stale.restaurantTerms.durationMinutes=5;await assert.rejects(reserve(customer,'stale',stale),/BOOKING_SELECTION_STALE/);
  });
  await t.test('ADMIN membership is effective, ordinary/anonymous and other sectors are rejected',async()=>{
   await assert.rejects(tables(stranger),/RESTAURANT_TABLE_ADMIN_REQUIRED/);
   await assert.rejects(as(null,()=>db.query('select public.go_restaurant_tables($1,$2,2,null)',[business,day])),/RESTAURANT_TABLE_ADMIN_REQUIRED/);
   await assert.rejects(tables(customer,'16:00',2,hair),/RESTAURANT_BOOKING_UNAVAILABLE/);
   assert.equal((await as(stranger,()=>db.query('select id from public.bookings where business_id=$1',[business]))).rows.length,0);
  });
  await t.test('shared negotiation preserves identity, table and accepted terms until acceptance',async()=>{
   const proposal=await as(customer,()=>db.query("select public.go_negotiate_booking_selection(p_booking_id=>$1,p_operation=>'propose',p_request_id=>$2,p_expected_revision=>0,p_date_iso=>$3,p_time=>'16:00',p_financial_consent=>true,p_selection=>null) result",[first.id,randomUUID(),day]));
   const before=await db.query('select * from public.bookings where id=$1',[first.id]);assert.equal(Date.parse(before.rows[0].starts_at),Date.parse(at('14:00')));
   const competingPlan=(await tables(second,'16:00')).tables.find(table=>table.id==='large').plan;
   const competitor=await reserve(second,'competing-change-target',competingPlan);
   await assert.rejects(as(owner,()=>db.query("select public.go_negotiate_booking_selection(p_booking_id=>$1,p_operation=>'accept',p_request_id=>$2,p_expected_revision=>1,p_proposal_id=>$3,p_financial_consent=>true,p_selection=>null) result",[first.id,randomUUID(),proposal.rows[0].result.change_proposal.id])),/RESTAURANT_TABLE_UNAVAILABLE/);
   assert.equal(Date.parse((await db.query('select starts_at from public.bookings where id=$1',[first.id])).rows[0].starts_at),Date.parse(at('14:00')),'a concurrent claim leaves the original reservation in place');
   await as(second,()=>db.query("select public.go_negotiate_booking_selection(p_booking_id=>$1,p_operation=>'cancel',p_request_id=>$2,p_expected_revision=>0,p_selection=>null)",[competitor.id,randomUUID()]));
   const accepted=await as(owner,()=>db.query("select public.go_negotiate_booking_selection(p_booking_id=>$1,p_operation=>'accept',p_request_id=>$2,p_expected_revision=>1,p_proposal_id=>$3,p_financial_consent=>true,p_selection=>null) result",[first.id,randomUUID(),proposal.rows[0].result.change_proposal.id]));
   assert.equal(accepted.rows[0].result.id,first.id);assert.equal(accepted.rows[0].result.restaurant_table_id,'large');assert.equal(Date.parse(accepted.rows[0].result.starts_at),Date.parse(at('16:00')));
   assert.equal(accepted.rows[0].result.timing_snapshot.restaurantTerms.durationMinutes,105);
   await assert.rejects(as(stranger,()=>db.query("select public.go_negotiate_booking(p_booking_id=>$1,p_operation=>'cancel',p_request_id=>$2,p_expected_revision=>2)",[first.id,randomUUID()])),/BOOKING_NOT_FOUND|BOOKING_FORBIDDEN/);
  });
  await t.test('common receipt/history, cancellation and ownership use the same persistent row',async()=>{
   const receipt=await as(customer,()=>db.query('select public.go_booking_receipts() result'));assert.ok(receipt.rows[0].result.some(row=>row.id===first.id));
   assert.equal((await as(owner,()=>db.query("select id from public.bookings where business_id=$1 and status in ('PENDING','CONFIRMED')",[business]))).rows.length,2);
   await as(customer,()=>db.query("update public.bookings set status='CANCELLED' where id=$1",[first.id]));
   assert.equal((await tables(second)).tables.find(t=>t.id==='large').available,true);
  });
  await t.test('hair salon retains service duration, duplicate safety and service requirement',async()=>{
   const created=await as(stranger,()=>db.query('select public.go_create_timeline_booking($1,$2,$3,null,$4) result',[hair,[service],at('10:00'),'hair']));
   assert.equal(created.rows[0].result.service_id,service);
   await assert.rejects(as(stranger,()=>db.query('select public.go_create_timeline_booking($1,$2,$3,null,$4)',[hair,[],at('11:00'),'no-hair-service'])),/RESTAURANT_BOOKING_UNAVAILABLE/);
  });
  await t.test('manual acceptance stays pending and payment policies cannot be bypassed',async()=>{
   const manual={...config,approvalPolicy:1};await as(owner,()=>db.query('update public.business_settings set payload=$1 where business_id=$2',[manual,business]));
   const plan=(await tables(customer,'16:00')).tables.find(t=>t.id==='small').plan;
   const pending=await reserve(customer,'manual-approval',plan);assert.equal(pending.status,'PENDING');
   await as(owner,()=>db.query('update public.business_settings set payload=$1 where business_id=$2',[{...manual,paymentPolicy:1},business]));
   await assert.rejects(tables(customer,'16:00'),/RESTAURANT_PAYMENT_REQUIRES_CONFIGURATION/);
  });
 }finally{await db.close();}
});
