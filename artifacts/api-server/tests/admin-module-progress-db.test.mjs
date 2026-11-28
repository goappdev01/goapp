import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const owner='11111111-1111-4111-8111-111111111111',developer='22222222-2222-4222-8222-222222222222',viewer='33333333-3333-4333-8333-333333333333',outsider='44444444-4444-4444-8444-444444444444';
const migrations='supabase/migrations';const files=existsSync(migrations)?readdirSync(migrations).filter(f=>f.endsWith('_go_admin_module_progress_v1.sql')):[];
const sql=readFileSync(files.length?migrations+'/'+files[0]:'supabase/drafts/go_admin_module_progress_v1.sql','utf8');
const request=(n=1)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
async function setup(){const db=new PGlite();await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin;
 create schema auth;create table auth.users(id uuid primary key);grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant execute on function auth.uid() to authenticated;
 insert into auth.users values('${owner}'),('${developer}'),('${viewer}'),('${outsider}');
 create table public.admin_memberships(user_id uuid primary key,level text,permissions text[],active boolean);alter table public.admin_memberships enable row level security;
 grant select on public.admin_memberships to authenticated;create policy own on public.admin_memberships for select to authenticated using(user_id=(select auth.uid()));
 insert into public.admin_memberships values('${owner}','owner','{}',true),('${developer}','technical','{admin.access,development}',true),('${viewer}','technical','{admin.access}',true);`);
 await db.exec(sql);return db;}
async function as(db,who,fn){await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[who??'']);await db.exec('set role authenticated');try{return await fn();}finally{await db.exec('reset role');}}
const read=async(db,key='reservas')=>(await db.query('select * from public.admin_module_progress where module_key=$1',[key])).rows[0];
const write=async(db,assessment,revision=0,id=request(),key='reservas')=>(await db.query('select public.go_admin_module_progress_set($1,$2,$3,$4::jsonb) as saved',[key,revision,id,JSON.stringify(assessment)])).rows[0].saved;
const assessment=(base,percent,basis='estimated')=>({...structuredClone(base),percent,basis,rationale:'Estimación de prueba local con alcance y evidencia explícitos, sin habilitar servicios.'});

test('additive migration preserves 24 catalogue entries with unknown percentages, read isolation and no direct writes',async()=>{
 const db=await setup();try{
  assert.equal((await db.query('select count(*)::int as n from public.admin_module_progress')).rows[0].n,24);
  assert.equal((await db.query("select count(*)::int as n from public.admin_module_progress where assessment->'percent'='null'::jsonb and assessment->>'basis'='pending'")).rows[0].n,24);
  assert.equal((await db.query('select count(*)::int as n from public.admin_module_progress_history')).rows[0].n,0);
  for(const who of [null,outsider])await as(db,who,async()=>{assert.equal((await db.query('select * from public.admin_module_progress')).rows.length,0);assert.equal((await db.query('select * from public.admin_module_progress_history')).rows.length,0);await assert.rejects(write(db,(await read(db))?.assessment??{}));});
  for(const who of [owner,developer,viewer])await as(db,who,async()=>{
   assert.equal((await db.query('select * from public.admin_module_progress')).rows.length,24);
   await assert.rejects(db.exec("update public.admin_module_progress set revision=99"),/permission denied/);
   await assert.rejects(db.exec("delete from public.admin_module_progress_history"),/permission denied/);
  });
 }finally{await db.close();}
});
test('0, 7, 50 and 100 persist with evidence, exact revisions, durable idempotency and complete history',async()=>{
 const db=await setup();try{const original=(await read(db)).assessment;let revision=0;
  for(const percent of [0,7,50,100]){
   const a=assessment(original,percent),id=request(revision+1);
   const saved=await as(db,owner,()=>write(db,a,revision,id));assert.equal(saved.assessment.percent,percent);assert.equal(saved.revision,revision+1);
   assert.equal((await read(db)).assessment.percent,percent);const again=await as(db,owner,()=>write(db,a,revision,id));assert.deepEqual(again,saved);revision++;
  }
  const history=(await db.query('select * from public.admin_module_progress_history order by revision')).rows;assert.equal(history.length,4);
  assert.equal(history[0].previous_value.assessment.percent,null);assert.equal(history[3].new_value.assessment.percent,100);assert.ok(history.every(h=>h.actor_user_id===owner));
  await assert.rejects(as(db,owner,()=>write(db,assessment(original,8),0,request(100))),/Another administrator/);
  await assert.rejects(as(db,owner,()=>write(db,assessment(original,8),0,request(1))),/already used/);
  assert.equal((await db.query('select count(*)::int as n from public.admin_module_progress_history')).rows[0].n,4);
 }finally{await db.close();}
});
test('validation, development permission and revocation fail closed without changing any commercial flag or foreign data',async()=>{
 const db=await setup();try{const base=(await read(db)).assessment;
  for(const a of [assessment(base,-1),assessment(base,101),assessment(base,7.77),assessment(base,7,'pending'),assessment(base,null,'estimated'),{...assessment(base,7),evidence:[]},{...assessment(base,7),rationale:''},assessment(base,100,'verified'),{...assessment(base,7),commerciallyVisible:true}])await assert.rejects(as(db,owner,()=>write(db,a)));
  await assert.rejects(as(db,viewer,()=>write(db,assessment(base,7))),/Development permission/);
  const valid=assessment(base,7);await as(db,developer,()=>write(db,valid));
  await db.exec(`update public.admin_memberships set active=false where user_id='${developer}'`);
  await assert.rejects(as(db,developer,()=>write(db,assessment(base,8),1,request(2))),/Development permission/);
  assert.equal((await as(db,developer,()=>db.query('select * from public.admin_module_progress'))).rows.length,0);
  const verified=assessment(base,100,'verified');for(const key of Object.keys(verified.criteria))verified.criteria[key]={status:'pass',source:'local regression test',detail:'Criterio superado con datos sintéticos en PostgreSQL local.'};
  await as(db,owner,()=>write(db,verified,1,request(3)));assert.equal((await read(db)).assessment.percent,100);
  await assert.rejects(as(db,owner,()=>write(db,assessment(base,1),0,request(4),'not-a-module')),/Unknown catalogue/);
  assert.equal((await db.query("select count(*)::int as n from information_schema.columns where table_name='admin_module_progress' and column_name like '%commercial%'")).rows[0].n,0);
 }finally{await db.close();}
});
