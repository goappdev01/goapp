import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {build} from 'esbuild';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',company='33333333-3333-4333-8333-333333333333';
const payload={version:1,ownerUserId:owner,config:{businessId:'demo_business_'+owner+'_'+company,businessName:'Isolated test',services:[],plantillaItems:[],completedSteps:[0,1,2,3,4,5,6,7]},plan:null,reservations:[],bookings:[],entries:[]};
test('real PostgreSQL semantics: private owner documents, eight steps, durable CAS, retry, company identity and revoked access',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role authenticated;create role anon;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create table public.admin_memberships(user_id uuid,level text,active boolean);grant select on public.admin_memberships to authenticated;insert into auth.users values('${owner}'),('${other}');insert into public.admin_memberships values('${owner}','owner',true),('${other}','technical',true);`);
  await db.exec(await readFile('supabase/migrations/20261201121733_go_owner_business_documents.sql','utf8'));
  const actor=async(id,fn)=>{await db.exec('begin;set local role authenticated;');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);try{const result=await fn();await db.exec('commit');return result}catch(error){await db.exec('rollback');throw error}};
  const save=(value,expected)=>db.query('select public.go_owner_business_save($1,$2,$3) revision',[company,expected,value]);
  assert.equal((await actor(owner,()=>save(payload,0))).rows[0].revision,1);
  assert.equal((await actor(owner,()=>save(payload,0))).rows[0].revision,1,'Retry is idempotent');
  const second=await actor(owner,()=>db.query('select payload,revision from public.go_owner_business_documents'));
  assert.deepEqual(second.rows[0].payload,payload,'Separate identity-bound transaction reads the full persisted document');
  const changed=structuredClone(payload);changed.config.businessName='Latest';
  assert.equal((await actor(owner,()=>save(changed,1))).rows[0].revision,2);
  await assert.rejects(actor(owner,()=>save(payload,1)),e=>e.code==='40001');
  assert.deepEqual((await actor(owner,()=>db.query('select previous_payload from public.go_owner_business_documents'))).rows[0].previous_payload,payload);
  assert.equal((await actor(other,()=>db.query('select * from public.go_owner_business_documents'))).rows.length,0);
  await assert.rejects(actor(other,()=>save({...payload,ownerUserId:other},0)),e=>e.code==='42501');
  await assert.rejects(actor(owner,()=>save({...payload,config:{...payload.config,businessId:'foreign'}},2)),e=>e.code==='22023');
  await db.query('update public.admin_memberships set active=false where user_id=$1',[owner]);
  assert.equal((await actor(owner,()=>db.query('select * from public.go_owner_business_documents'))).rows.length,0);
  await assert.rejects(actor(owner,()=>save(payload,2)),e=>e.code==='42501');
 }finally{await db.close()}
});

test('HTTP boundary revalidates owner, forwards caller JWT, maps stale writes and never accepts a client role',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'business-documents-')),outfile=path.join(dir,'route.mjs'),original={fetch:globalThis.fetch,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY};let server;
 try{
  await build({entryPoints:['src/routes/adminBusinessDocuments.ts'],outfile,bundle:true,platform:'node',format:'esm',banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
  const middlewareFile=path.join(dir,'middleware.mjs');await build({entryPoints:['src/middleware/requireAdmin.ts'],outfile:middlewareFile,bundle:true,platform:'node',format:'esm',banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
  const {registerAdminBusinessDocuments}=await import(pathToFileURL(outfile)),{requireAdmin}=await import(pathToFileURL(middlewareFile)),{default:express}=await import('express');const app=express(),router=express.Router();app.use(express.json());router.use(requireAdmin);registerAdminBusinessDocuments(router);app.use(router);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/business-documents/';
  process.env.SUPABASE_URL='https://supabase.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='public-test';let membership='owner',active=true,expired=false,stale=false;const calls=[];
  globalThis.fetch=async(url,init)=>{const u=new URL(url);calls.push({u,init});assert.equal(init.headers.Authorization,'Bearer isolated');
   if(u.pathname==='/auth/v1/user')return expired?Response.json({}, {status:401}):Response.json({id:owner});
   if(u.pathname.endsWith('/admin_memberships'))return Response.json(membership?[{user_id:owner,level:membership,active,permissions:membership==='technical'?['admin.access']:[]}]:[]);
   if(u.pathname.endsWith('/go_owner_business_documents')){assert.equal(u.searchParams.get('owner_id'),'eq.'+owner);return Response.json([{revision:2,payload}]);}
   if(u.pathname.endsWith('/go_owner_business_save'))return stale?Response.json({code:'40001'},{status:400}):Response.json(3);throw Error('Unexpected request');};
  const auth={Authorization:'Bearer isolated','Content-Type':'application/json'},read=()=>original.fetch(base+company,{headers:auth}),put=()=>original.fetch(base+company,{method:'PUT',headers:auth,body:JSON.stringify({payload,expectedRevision:2,role:'owner'})});
  assert.equal((await original.fetch(base+company)).status,401);assert.equal((await read()).status,200);assert.equal((await put()).status,200);
  const rpc=calls.find(c=>c.u.pathname.endsWith('/go_owner_business_save'));assert.equal(JSON.parse(rpc.init.body).p_document,company);
  stale=true;assert.equal((await put()).status,409);membership='technical';assert.equal((await read()).status,403);assert.equal((await put()).status,403);
  membership=null;assert.equal((await read()).status,403);membership='owner';active=false;assert.equal((await read()).status,403);active=true;expired=true;assert.equal((await read()).status,401);
 }finally{globalThis.fetch=original.fetch;if(server)await new Promise(r=>server.close(r));for(const [key,value]of [['SUPABASE_URL',original.url],['SUPABASE_PUBLISHABLE_KEY',original.key]])if(value===undefined)delete process.env[key];else process.env[key]=value;await rm(dir,{recursive:true,force:true})}
});
