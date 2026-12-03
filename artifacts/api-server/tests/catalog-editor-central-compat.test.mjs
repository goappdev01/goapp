import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';

// Matches the installed central engine: catalogue/timeline, no optional promotions module.
// Isolated PostgreSQL proves migration compatibility, not a production acceptance run.
test('editor works with the installed canonical engine without creating a promotions dependency and the migration rolls back atomically',async()=>{
 const db=new PGlite({extensions:{btree_gist,pgcrypto}}),owner=randomUUID(),client=randomUUID(),outsider=randomUUID(),business=randomUUID(),service=randomUUID();
 const sql=async file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;create table public.admin_memberships(user_id uuid primary key,level text,active boolean default true,permissions text[] default '{}',created_at timestamptz default now());");
  for(const name of ['0001_initial_go_schema.sql','20260918142240_booking_owner_security.sql','20260918142416_booking_generated_resource_guard.sql','20260918142534_isolate_booking_extension.sql','20260918145823_mobile_booking_fields.sql','20261006064253_business_verification_access.sql'])await db.exec(await sql('migrations/'+name));
  for(const name of ['booking_multi_service_v2.sql','booking_negotiation_v1.sql','booking_verification_v1.sql','booking_timeline_v1.sql','booking_phase_wait_v1.sql','booking_gap_policy_v1.sql','booking_calendar_exceptions_v1.sql','catalog_associations_v1.sql','catalog_voluntary_v1.sql'])await db.exec(await sql('drafts/'+name));
  await db.exec(await sql('migrations/20261126105540_go_restaurant_bookings_v1.sql'));
  await db.exec(await sql('migrations/20261201121733_go_owner_business_documents.sql'));
  await db.query('insert into auth.users(id) values($1),($2),($3)',[owner,client,outsider]);
  await db.query("insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,'Isolated business',true,true,'Europe/Madrid','{\"sectorId\":\"belleza\",\"subId\":\"unas\"}')",[business,owner]);
  await db.query("insert into public.services(id,business_id,name,duration_minutes,price,currency,ui_metadata) values($1,$2,'Isolated service',30,20,'EUR','{\"catalogKind\":\"service\"}')",[service,business]);
  await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) select $1,day,'08:00','23:00','Europe/Madrid' from generate_series(0,6) day",[business]);
  const as=async(actor,query,args=[])=>{
   await db.exec('begin;set local role authenticated');try{await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);const result=await db.query(query,args);await db.exec('commit');return result.rows[0]?.result;}catch(e){await db.exec('rollback');throw e;}
  };
  const scope={kind:'business',businessId:business},instant='2090-01-10T09:00:00+01:00';
  const legacy=await as(client,'select public.go_catalog_quote($1,$2::uuid[],$3::uuid[]) result',[business,[service],[]]);
  const before=(await db.query("select pg_get_functiondef('go_catalog_private.create_booking(uuid,uuid[],uuid[],timestamptz,uuid,text,jsonb,jsonb,timestamptz,text,uuid)'::regprocedure) as definition")).rows[0].definition;
  assert.match(before,/q:=go_catalog_private.quote\(p_business,p_roots,p_selected\)/);
  assert.equal((await db.query("select to_regnamespace('go_booking_discounts_private') as promotions")).rows[0].promotions,null);
  const migration=await sql('drafts/catalog_structure_editor_v1.sql');
  await db.exec('begin;'+migration+';rollback;');
  assert.equal((await db.query("select to_regclass('go_catalog_private.editor_structures') as structure")).rows[0].structure,null);
  assert.equal((await db.query("select pg_get_functiondef('go_catalog_private.create_booking(uuid,uuid[],uuid[],timestamptz,uuid,text,jsonb,jsonb,timestamptz,text,uuid)'::regprocedure) as definition")).rows[0].definition,before);
  await db.exec(migration);
  assert.equal((await db.query("select to_regnamespace('go_booking_discounts_private') as promotions")).rows[0].promotions,null,'editor never installs promotions');
  const unchanged=await as(client,'select public.go_catalog_editor_quote($1,$2::uuid[],$3::uuid[]) result',[business,[service],[]]);assert.deepEqual(unchanged,legacy);
  const base=await as(owner,'select public.go_catalog_editor_read($1::jsonb) result',[JSON.stringify(scope)]);
  const graph={version:1,revision:0,scope,groups:[{id:'g',name:'Group',order:0,archived:false}],subgroups:[{id:'s',groupId:'g',name:'Subgroup',order:0,archived:false}],memberships:[{id:'m',itemId:service,subgroupId:'s',order:0,archived:false,priceOverride:{amountCents:1500,currency:'EUR'},restrictions:{dateRanges:[{from:'2090-01-10',to:'2090-01-10'}]}}]};
  await as(owner,'select public.go_catalog_editor_save($1::jsonb,$2,$3,$4,$5::jsonb,$6::jsonb) result',[JSON.stringify(scope),0,base.catalogToken,randomUUID(),JSON.stringify(graph),'[]']);
  const quote=await as(client,'select public.go_catalog_editor_discount_quote($1,$2::uuid[],$3::uuid[],$4::text[],$5::timestamptz) result',[business,[service],[],['m'],instant]);
  assert.equal(quote.totalPrice,15);assert.equal(quote.discountTotal,undefined);
  const bookingQuery='select public.go_create_catalog_booking(p_business_id=>$1,p_root_ids=>$2::uuid[],p_selected_ids=>$3::uuid[],p_starts_at=>$4::timestamptz,p_staff_id=>null::uuid,p_request_key=>$5,p_expected_quote=>$6::jsonb) result';
  const args=[business,[service],[],instant,'without-promotions',JSON.stringify(quote)];
  const booked=await as(client,bookingQuery,args);assert.equal(Number(booked.total_price),15);assert.deepEqual(booked.catalog_snapshot.editorOfferMembershipIds,['m']);
  assert.equal((await as(client,bookingQuery,args)).id,booked.id);
  assert.equal((await db.query('select count(*)::int as count from public.bookings')).rows[0].count,1);
  await assert.rejects(as(outsider,'select public.go_catalog_editor_read($1::jsonb) result',[JSON.stringify(scope)]),/CATALOG_SCOPE_DENIED/);
  await assert.rejects(as(client,"select public.go_negotiate_booking($1,'propose',$2,0,null,'2090-01-11','09:00','2090-01-11T09:00:00+01:00'::timestamptz,true) result",[booked.id,randomUUID()]),/CATALOG_OFFER_RESTRICTED|CATALOG_OFFER_RESCHEDULE_REVIEW_REQUIRED/);
  assert.equal(Number((await db.query('select total_price from public.bookings where id=$1',[booked.id])).rows[0].total_price),15);
 }finally{await db.close();}
});
