import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const uid='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222', stranger='33333333-3333-4333-8333-333333333333';
const id=n=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const migration=readFileSync('supabase/migrations/20261129030000_go_boards_official_v1.sql','utf8');
async function setup(){const db=new PGlite();await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin;
 create schema auth; create table auth.users(id uuid primary key);grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 insert into auth.users values('${uid}'),('${other}'),('${stranger}');
 create table public.admin_memberships(user_id uuid primary key,level text,permissions text[],active boolean);
 alter table public.admin_memberships enable row level security;grant select on public.admin_memberships to authenticated;
 create policy own on public.admin_memberships for select to authenticated using(user_id=(select auth.uid()));
 insert into public.admin_memberships values('${uid}','owner','{}',true),('${other}','technical','{admin.access}',true);
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 await db.exec(migration);return db;}
async function as(db,user,fn){await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);await db.exec('set role authenticated');try{return await fn();}finally{await db.exec('reset role');}}
const board=(n=1,owner=uid)=>({id:id(n),ownerUserId:owner,profile:'ADMIN',version:0,name:'Proyecto '+n,description:'',cover:null,archived:false,position:n,columns:[{id:id(n+100),title:'Por hacer',archived:false}],cards:[],view:'columns',anchorDate:'2026-11-29'});
const card=(b,n=1)=>({entry:{id:'go_board_task_'+n,ownerUserId:b.ownerUserId,taskContext:'ADMIN',actionContext:'ADMIN',kind:'sent',type:'TAREA',notes:'Idea '+n,intentKey:'tarea',intentLabel:'Tarea',color:'#a78bfa',place:'',date:'',duration:'',contactName:'',phone:'',dateISO:'',time:'',estado:'pendiente'},columnId:b.columns[0].id,calendarLinked:false,archived:false});
const save=async(db,d,version=d.version)=>(await db.query('select public.go_board_save($1::jsonb,$2) as d',[JSON.stringify(d),version])).rows[0].d;

test('official storage persists 50 boards, pages, exact revisions, lost-ack retries and immutable recovery history',async()=>{
 const db=await setup();try{await as(db,uid,async()=>{
  for(let n=1;n<=50;n++){const d=board(n);const saved=await save(db,d);assert.equal(saved.version,1);assert.deepEqual(await save(db,d),saved);}
  assert.equal((await db.query('select * from public.go_board_documents')).rows.length,50);
  assert.equal((await db.query('select * from public.go_board_calendar(0)')).rows.length,30);
  assert.equal((await db.query('select * from public.go_board_calendar(30)')).rows.length,20);
  let d=(await db.query('select document from public.go_board_documents where id=$1',[id(1)])).rows[0].document;
  await assert.rejects(save(db,{...d,name:'Stale',version:0}),/Board changed/);
  const saved=await save(db,{...d,name:'Edited'});assert.equal(saved.version,2);
  await assert.rejects(db.exec("update public.go_board_documents set deleted=true"),/permission denied/);
  await assert.rejects(db.exec("delete from public.go_board_history"),/permission denied/);
  assert.equal((await db.query('select * from public.go_board_history where board_id=$1',[d.id])).rows.length,2);
  const removed=(await db.query('select public.go_board_delete($1,$2) as d',[d.id,2])).rows[0].d;assert.equal(removed.removed,true);
  const restored=await save(db,{...d,version:3,removed:false});assert.equal(restored.name,'Proyecto 1');assert.equal(restored.version,4);
 });}finally{await db.close();}
});
test('owners, unauthenticated users, conventional users and revoked administrators are isolated in direct SQL and RPC',async()=>{
 const db=await setup();try{await as(db,uid,()=>save(db,board()));
  for(const user of [other,stranger,null])await as(db,user,async()=>{assert.equal((await db.query('select * from public.go_board_documents')).rows.length,0);
   assert.equal((await db.query('select * from public.go_board_history')).rows.length,0);
   await assert.rejects(save(db,board(1,user||stranger)));});
  await db.exec(`update public.admin_memberships set active=false where user_id='${uid}'`);
  await as(db,uid,async()=>{assert.equal((await db.query('select * from public.go_board_documents')).rows.length,0);await assert.rejects(save(db,board(2)),/Administrator required/);});
 }finally{await db.close();}
});
test('date-only tasks never become midnight, duplicate IDs are rejected, exact cross-board positions preserve content and roll back on failure',async()=>{
 const db=await setup();try{await as(db,uid,async()=>{
  const a=board(),b=board(2);a.cards=[card(a,1)];a.cards[0].entry.dateISO='2026-12-10';b.cards=[card(b,2),card(b,3)];
  await save(db,a);await save(db,b);
  await assert.rejects(db.query('select public.go_board_move_task($1,$2,$3,$4,1,1,99)',[a.id,b.id,a.cards[0].entry.id,b.columns[0].id]),/position/);
  assert.equal((await db.query('select document from public.go_board_documents where id=$1',[a.id])).rows[0].document.version,1);
  const moved=(await db.query('select public.go_board_move_task($1,$2,$3,$4,1,1,1) as d',[a.id,b.id,a.cards[0].entry.id,b.columns[0].id])).rows[0].d;
  assert.equal(moved.source.cards.length,0);assert.deepEqual(moved.target.cards.map(c=>c.entry.id),['go_board_task_2','go_board_task_1','go_board_task_3']);
  assert.equal(moved.target.cards[1].entry.time,'');assert.equal(moved.target.cards[1].entry.dateISO,'2026-12-10');
  await assert.rejects(save(db,{...moved.source,cards:a.cards}),/another board/);
  const invalid=board(3);invalid.cards=[card(invalid,4)];invalid.cards[0].entry.time='12:30';await assert.rejects(save(db,invalid),/date/);
 });}finally{await db.close();}
});
test('canonical roadmap preview creates 161 empty containers idempotently without replacing custom names, photos or states',async()=>{
 const db=await setup();try{await as(db,uid,async()=>{
  const origins=(await db.query('select * from public.go_board_roadmap_origins')).rows;assert.equal(origins.length,161);assert.ok(origins.some(r=>r.id==='humanity/vecinos'));
  const ids=JSON.stringify(origins.map(r=>r.id));let result=(await db.query('select public.go_board_roadmap_create($1::jsonb) as d',[ids])).rows[0].d;assert.equal(result.filter(r=>r.created).length,161);
  let d=(await db.query('select document from public.go_board_documents where id=$1',[result[0].id])).rows[0].document;await save(db,{...d,name:'Personalized',background:{theme:'spaces',photo:null}});
  result=(await db.query('select public.go_board_roadmap_create($1::jsonb) as d',[ids])).rows[0].d;assert.equal(result.filter(r=>r.created).length,0);
  d=(await db.query('select document from public.go_board_documents where id=$1',[d.id])).rows[0].document;assert.equal(d.name,'Personalized');assert.equal(d.background.theme,'spaces');
  assert.equal((await db.query("select count(*)::int n from public.go_board_documents where document->'cards'<>'[]'")).rows[0].n,0);
  await assert.rejects(db.query('select public.go_board_roadmap_create($1::jsonb)',[JSON.stringify(['invented/module'])]),/canonical/);
 });}finally{await db.close();}
});
test('private images, preferences and atomic imports remain account scoped and direct writes are denied',async()=>{
 const db=await setup();try{await as(db,uid,async()=>{
  const p=(await db.query('select public.go_board_preferences_set(0,$1::jsonb) as d',[JSON.stringify({grid:true,archive:'all'})])).rows[0].d;assert.equal(p.revision,1);
  await assert.rejects(db.query('select public.go_board_preferences_set(0,$1::jsonb)',[JSON.stringify({grid:false,archive:'all'})]),/changed/);
  await db.query('insert into storage.objects values($1,$2)',['go-board-media',`${uid}/${id(1)}/${id(2)}.jpeg`]);
  await assert.rejects(db.query('insert into storage.objects values($1,$2)',['go-board-media',`${other}/${id(1)}/${id(2)}.jpeg`]),/row-level security/);
  const d=board();d.cover=`go-board-media:${other}/${d.id}/${id(2)}.jpeg`;await assert.rejects(save(db,d),/private image/);
  const invalid=board(2);invalid.cards=[card(invalid)];invalid.cards[0].entry.ownerUserId=other;
  await assert.rejects(db.query('select public.go_board_batch($1::jsonb)',[JSON.stringify([board(),invalid])]),/identity/);
  assert.equal((await db.query('select * from public.go_board_documents')).rows.length,0);
 });await as(db,other,async()=>{assert.equal((await db.query('select * from storage.objects')).rows.length,0);assert.equal((await db.query('select * from public.go_board_preferences')).rows.length,0);});
 }finally{await db.close();}
});
test('durable board proposals require an exact human confirmation, expire/invalidate, revalidate versions and never duplicate writes',async()=>{
 const db=await setup();try{
  let d=await as(db,uid,()=>save(db,board()));const call=async(op,payload)=>(await db.query('select public.go_board_proposal($1,$2::jsonb) as d',[op,JSON.stringify(payload)])).rows[0].d;
  let p=await as(db,uid,()=>call('prepare',{contextId:d.id,documents:[{...d,name:'Confirmado'}],summary:'Cambiar nombre a Confirmado'}));
  assert.equal((await db.query('select document from public.go_board_documents')).rows[0].document.name,'Proyecto 1');
  await assert.rejects(as(db,uid,()=>call('confirm',{id:p.id,confirmed:false})),/Explicit confirmation/);
  await assert.rejects(as(db,other,()=>call('confirm',{id:p.id,confirmed:true})),/unavailable/);
  const result=await as(db,uid,()=>call('confirm',{id:p.id,confirmed:true}));assert.equal(result[0].version,2);
  assert.deepEqual(await as(db,uid,()=>call('confirm',{id:p.id,confirmed:true})),result);
  assert.equal((await db.query('select count(*)::int n from public.go_board_history')).rows[0].n,2);
  d=(await db.query('select document from public.go_board_documents')).rows[0].document;
  p=await as(db,uid,()=>call('prepare',{contextId:d.id,documents:[{...d,name:'No guardar'}],summary:'Cambio cancelado'}));
  await as(db,uid,()=>call('cancel',{}));await assert.rejects(as(db,uid,()=>call('confirm',{id:p.id,confirmed:true})),/cancelled/);
  p=await as(db,uid,()=>call('prepare',{contextId:d.id,documents:[{...d,name:'Conflicto'}],summary:'Cambio con versión anterior'}));
  await as(db,uid,()=>save(db,{...d,name:'Otro dispositivo'}));await assert.rejects(as(db,uid,()=>call('confirm',{id:p.id,confirmed:true})),/Board changed/);
  assert.equal((await db.query('select document from public.go_board_documents')).rows[0].document.name,'Otro dispositivo');
  await db.exec(`update public.admin_memberships set active=false where user_id='${uid}'`);await assert.rejects(as(db,uid,()=>call('confirm',{id:p.id,confirmed:true})),/Administrator required/);
 }finally{await db.close();}
});
