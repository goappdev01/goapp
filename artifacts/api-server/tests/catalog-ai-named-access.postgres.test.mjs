import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const admin='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',foreign='33333333-3333-4333-8333-333333333333';
test('review-only named catalogue access keeps budget/secret isolation and never grants ADMIN or booking authority',async()=>{
 const db=new PGlite(),secret='isolated-capability-'.repeat(4);
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create table public.admin_memberships(user_id uuid,active boolean);create table public.businesses(id uuid,owner_id uuid,verified boolean);");
  await db.query('insert into auth.users values($1,now()),($2,now()),($3,now())',[admin,owner,foreign]);
  await db.query('insert into public.admin_memberships values($1,true)',[admin]);
  await db.query('insert into public.businesses values($1,$2,true)',[foreign,owner]);
  await db.exec(await readFile('supabase/migrations/20261127120000_go_central_ai_test_budget.sql','utf8'));
  await db.query("update go_ai_private.test_budget set enabled=true,secret_hash=sha256(convert_to($1,'UTF8')),authorized_users=array[$2::uuid]",[secret,admin]);
  const call=(op,p={},cap=secret)=>db.query('select public.go_ai_test_control($1,$2,$3::jsonb) as result',[cap,op,JSON.stringify(p)]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await assert.rejects(call('status'),/AI_ACCESS_DENIED/);
  const draft=await readFile('supabase/drafts/catalog_ai_named_test_access_v1.sql','utf8');
  await assert.rejects(db.exec(draft),/NAMED_OWNER_REQUIRED/);
  await db.query("select set_config('go.catalog_ai_test_user',$1,false)",[owner]);await db.exec(draft);await db.exec(draft);
  assert.equal((await db.query('select count(*)::int as n from public.admin_memberships')).rows[0].n,1);
  assert.equal((await db.query('select cardinality(authorized_users) as n from go_ai_private.test_budget')).rows[0].n,2);
  assert.equal((await call('status')).rows[0].result.limitMicroUsd,4000000);
  for(const operation of ['current','prepare','confirm','invalidate'])await assert.rejects(call(operation),/AI_ACCESS_DENIED/);
  await assert.rejects(call('status',{},'wrong-capability'),/AI_ACCESS_DENIED/);
  const request='44444444-4444-4444-8444-444444444444';
  await call('reserve',{id:request,maximum:200000});await assert.rejects(call('reserve',{id:request,maximum:200000}),/AI_REQUEST_EXISTS/);
  await call('settle',{id:request,cost:300,input:100,output:50,calls:1,certain:true});
  assert.equal((await call('status')).rows[0].result.chargedMicroUsd,300);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[foreign]);await assert.rejects(call('status'),/AI_ACCESS_DENIED/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);await db.query('update go_ai_private.test_budget set charged_micro_usd=3900000');
  await assert.rejects(call('reserve',{id:'55555555-5555-4555-8555-555555555555',maximum:200000}),/AI_BUDGET_EXHAUSTED/);
 }finally{await db.close();}
});
