import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {startRestaurantPostgres,prepareRestaurantSchema} from './helpers/restaurant-postgres.mjs';
import {renderRestaurantTableRecovery,restaurantTableContainmentSql,restaurantTableRecoveryPostimageSql} from '../scripts/render-restaurant-table-recovery.mjs';
const binary=process.env.GO_RESTAURANT_POSTGRES_BIN;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const day='2090-01-10',at=t=>`${day}T${t}:00Z`;

test('native PostgreSQL: two independent backends, exact DEV definitions, atomic table claims and recovery',{skip:!binary},async t=>{
 const server=await startRestaurantPostgres(binary),connections=[];const evidence={postgres:'native',port:server.port,cases:[],privatePreimage:false};
 const connect=async()=>{const c=await server.connect();connections.push(c);return c;};
 try{
  const db=await connect(),preimage=process.env.GO_RESTAURANT_SQL_PREIMAGE?JSON.parse(await readFile(process.env.GO_RESTAURANT_SQL_PREIMAGE,'utf8')):null;
  evidence.privatePreimage=!!preimage;
  const legacy={owner:randomUUID(),customer:randomUUID(),business:randomUUID(),service:randomUUID()};let priorBooking,priorSecurity;
  const securitySql=`select jsonb_build_object('guard',(select jsonb_build_object('oid',oid,'definition',pg_get_functiondef(oid),'acl',proacl) from pg_proc where oid='go_restaurant_private.guard_booking()'::regprocedure),
   'table',(select jsonb_build_object('acl',relacl,'rls',relrowsecurity,'forceRls',relforcerowsecurity) from pg_class where oid='public.bookings'::regclass),
   'policies',(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where schemaname='public' and tablename='bookings'),
   'contracts',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',proowner,'acl',proacl) order by oid) from pg_proc where oid in ('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)'::regprocedure,'go_reservation_negotiation.receipt(uuid)'::regprocedure,'go_booking_timeline_private.create_booking(uuid,uuid[],timestamptz,uuid,text,text,public.booking_status,uuid,jsonb,timestamptz)'::regprocedure)),
   'keys',(select jsonb_agg(jsonb_build_object('name',conname,'definition',pg_get_constraintdef(oid)) order by conname) from pg_constraint where conrelid='public.bookings'::regclass and contype in ('p','f','u','x')),
   'indexes',(select jsonb_agg(to_jsonb(i) order by indexname) from pg_indexes i where schemaname='public' and tablename='bookings')) result`;
  evidence.migration=await prepareRestaurantSchema(db,preimage,async()=>{
   for(const id of [legacy.owner,legacy.customer])await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);
   await db.query("insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,'SYNTHETIC EXISTING HAIR',true,true,'UTC','{\"category\":\"peluqueria\"}')",[legacy.business,legacy.owner]);
   await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) select $1,d,'08:00','23:00','UTC' from generate_series(0,6) d",[legacy.business]);
   await db.query("insert into public.services(id,business_id,name,duration_minutes,price,currency) values($1,$2,'SYNTHETIC EXISTING SERVICE',30,20,'EUR')",[legacy.service,legacy.business]);
   await db.query('begin;set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[legacy.customer]);
   await db.query('select public.go_create_timeline_booking($1,$2,$3,null,$4)',[legacy.business,[legacy.service],at('10:00'),'existing-hair']);await db.query('commit');
   priorBooking=(await db.query('select to_jsonb(b) result from public.bookings b where business_id=$1',[legacy.business])).rows[0].result;
   priorSecurity=(await db.query(securitySql)).rows[0].result;
  });
  await t.test('activation preserves a pre-existing hair reservation, identifiers, guard OID/ACL and RLS',async()=>{
   assert.deepEqual((await db.query('select to_jsonb(b) result from public.bookings b where business_id=$1',[legacy.business])).rows[0].result,priorBooking);
   assert.deepEqual((await db.query(securitySql)).rows[0].result,priorSecurity);
   evidence.cases.push({name:'existing-reservation-security',unchanged:true});
  });
  let recovery;
  if(preimage)await t.test('exact structural recovery works before data and can be re-applied safely',async()=>{
   const postimage=(await db.query(restaurantTableRecoveryPostimageSql)).rows;
   recovery=renderRestaurantTableRecovery(preimage,postimage);await db.query(recovery);
   const restored=(await db.query("select to_regprocedure('public.go_restaurant_tables(uuid,date,integer,timestamptz)') absent,(select attnotnull from pg_attribute where attrelid='public.bookings'::regclass and attname='service_id') required")).rows[0];
   assert.equal(restored.absent,null);assert.equal(restored.required,true);
   await db.query(await readFile('supabase/migrations/'+evidence.migration,'utf8'));evidence.cases.push({name:'structural-recovery-before-data',restored:true});
  });
  if(recovery)await t.test('structural recovery refuses a concurrent trigger edit without applying partial restoration',async()=>{
   await db.query('begin');await db.query("create or replace trigger zzz_restaurant_booking before insert or update on public.bookings for each row when (new.service_id is null) execute function go_restaurant_private.guard_booking()");
   await assert.rejects(db.query(recovery),/RESTAURANT_RECOVERY_CONCURRENT_CHANGE/);await db.query('rollback');
   assert.deepEqual((await db.query(securitySql)).rows[0].result,priorSecurity);
  });
  const owner=randomUUID(),customer=randomUUID(),other=randomUUID(),business=randomUUID();
  for(const id of [owner,customer,other])await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);
  await db.query('select go_admin_private.bootstrap_owner($1,$2)',[customer,'Isolated concurrency fixture']);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customer]);
  await db.query('select public.admin_set_membership($1,$2,true,$3)',[other,['admin.access','development'],'Isolated second concurrent fixture']);
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  await db.query("insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,'SYNTHETIC LOCAL ONLY',true,true,'UTC','{\"category\":\"restaurante\"}')",[business,owner]);
  await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) select $1,d,'08:00','23:00','UTC' from generate_series(0,6) d",[business]);
  const settings={restaurantBooking:{version:1,durationMinutes:60,bufferMinutes:15},floorPlan:{id:'local-only',businessId:business,persistenceRevision:1,elements:[{id:'one-table',type:'mesa',label:'SYNTHETIC',capacity:4,status:'disponible',reservable:true,x:0,y:0,width:100,height:100}]}};
  await db.query('insert into public.business_settings(business_id,payload) values($1,$2)',[business,settings]);
  const a=await connect(),b=await connect(),monitor=await connect();
  const pidA=(await a.query('select pg_backend_pid() pid')).rows[0].pid,pidB=(await b.query('select pg_backend_pid() pid')).rows[0].pid;
  assert.notEqual(pidA,pidB);evidence.backendPids=[pidA,pidB];
  const begin=async(c,actor)=>{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);};
  const plans=async time=>{await begin(monitor,customer);try{return (await monitor.query('select public.go_restaurant_tables($1,$2,2,$3) result',[business,day,at(time)])).rows[0].result.tables[0].plan;}finally{await monitor.query('commit');}};
  const claim=(c,key,plan)=>c.query('select public.go_create_restaurant_table_booking($1,2,$2,$3,$4,$5) result',[business,'one-table',plan.startsAt,key,plan]);
  const blocked=async()=>{for(let i=0;i<60;i++){const {rows:[s]}=await db.query('select wait_event_type,wait_event from pg_stat_activity where pid=$1',[pidB]);if(s?.wait_event_type==='Lock')return s;await pause(15);}throw Error('Second backend did not wait for the real transaction lock');};
  await t.test('different customers race: one row commits and the waiting competitor is rejected',async()=>{
   const plan=await plans('10:00');await begin(a,customer);await begin(b,other);
   const first=await claim(a,'race-a',plan);const pending=claim(b,'race-b',plan).then(value=>({value}),error=>({error}));
   evidence.cases.push({name:'same-table-race',wait:await blocked()});await a.query('commit');const outcome=await pending;
   assert.match(outcome.error?.message??'',/RESTAURANT_TABLE_UNAVAILABLE/);await b.query('rollback');
   assert.equal((await db.query('select count(*)::int n from public.bookings where business_id=$1',[business])).rows[0].n,1);assert.ok(first.rows[0].result.id);
  });
  await t.test('same caller and durable retry key converge to the same committed identifier',async()=>{
   const plan=await plans('12:00');await begin(a,customer);await begin(b,customer);
   const first=await claim(a,'same-key',plan);const pending=claim(b,'same-key',plan);await blocked();await a.query('commit');
   const repeated=await pending;await b.query('commit');assert.equal(repeated.rows[0].result.id,first.rows[0].result.id);
   assert.equal((await db.query('select count(*)::int n from public.bookings where business_id=$1',[business])).rows[0].n,2);evidence.cases.push({name:'durable-key-race',sameId:true});
  });
  await t.test('a rolled-back winner releases the claim and the waiting transaction can book',async()=>{
   const plan=await plans('14:00');await begin(a,customer);await begin(b,other);
   await claim(a,'will-rollback',plan);const pending=claim(b,'after-rollback',plan);await blocked();await a.query('rollback');
   await pending;await b.query('commit');assert.equal((await db.query('select count(*)::int n from public.bookings where business_id=$1',[business])).rows[0].n,3);
   evidence.cases.push({name:'rollback-releases-table',rows:3});
  });
  await t.test('configuration uses the same lock; stale reviewed terms cannot be confirmed',async()=>{
   const plan=await plans('16:00');await begin(a,owner);
   await a.query('update public.business_settings set payload=$1 where business_id=$2',[{...settings,restaurantBooking:{version:1,durationMinutes:90,bufferMinutes:15}},business]);
   await begin(b,customer);const pending=claim(b,'stale-after-config',plan).then(value=>({value}),error=>({error}));await blocked();await a.query('commit');
   const outcome=await pending;assert.match(outcome.error?.message??'',/BOOKING_SELECTION_STALE/);await b.query('rollback');evidence.cases.push({name:'configuration-race',staleRejected:true});
  });
  await t.test('recovery containment disables only new entry points and preserves readable reservations',async()=>{
   const before=(await db.query('select count(*)::int n from public.bookings')).rows[0].n;
   if(recovery){await assert.rejects(db.query(recovery),/RESTAURANT_RECOVERY_WOULD_AFFECT_RESERVATIONS/);await db.query('rollback');}
   await db.query(restaurantTableContainmentSql);
   await begin(a,customer);await assert.rejects(a.query('select public.go_restaurant_tables($1,$2,2,null)',[business,day]),/permission denied/);await a.query('rollback');
   await begin(a,customer);const receipts=(await a.query('select public.go_booking_receipts() result')).rows[0].result;await a.query('commit');assert.ok(receipts.length>=1);
   assert.equal((await db.query('select count(*)::int n from public.bookings')).rows[0].n,before);evidence.cases.push({name:'containment',rowsPreserved:before});
  });
  evidence.passed=true;evidence.definitionHashes=preimage?.functions.map(f=>({name:f.schema+'.'+f.name,sha256:createHash('sha256').update(f.definition).digest('hex')}));
  await mkdir('../../.local/dev-activation-20261206',{recursive:true});await writeFile('../../.local/dev-activation-20261206/concurrency.json',JSON.stringify(evidence,null,2));
 }finally{for(const c of connections)await c.end();server.stop();}
});
