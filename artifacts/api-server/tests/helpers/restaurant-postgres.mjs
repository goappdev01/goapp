import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,readdir,mkdir} from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import {tmpdir} from 'node:os';
import {openSync,closeSync,readFileSync} from 'node:fs';
const requireDatabase=createRequire(createRequire(import.meta.url).resolve('@workspace/db'));
export const {Client}=requireDatabase('pg');

/** Explicit native binary; fresh cluster, loopback only, no database/env fallback. */
export async function startRestaurantPostgres(binary){
 assert.ok(path.isAbsolute(binary),'Explicit local PostgreSQL bin directory required');
 assert.ok(!binary.startsWith('\\\\'),'No network executables');
 // Native Windows PostgreSQL requires an ASCII data/library path for UTF-8
 // initdb; this also keeps all disposable clusters out of the application.
 const owned=path.join(tmpdir(),'go-restaurant-table-tests');await mkdir(owned,{recursive:true});
 const dir=await mkdtemp(path.join(owned,'restaurant-postgres-')),data=path.join(dir,'data');
 const environment={...process.env,PATH:binary+path.delimiter+process.env.PATH};
 const run=(command,args)=>{const out=path.join(dir,command+'-stdout.log'),err=path.join(dir,command+'-stderr.log');
  const stdout=openSync(out,'w'),stderr=openSync(err,'w');let result;
  try{result=spawnSync(path.join(binary,command+(process.platform==='win32'?'.exe':'')),args,{windowsHide:true,env:environment,cwd:dir,timeout:45000,stdio:['ignore',stdout,stderr]});}
  finally{closeSync(stdout);closeSync(stderr);}
  if(result.error||result.status!==0)throw Error(command+': '+(result.error?.message??readFileSync(err,'utf8')));return readFileSync(out,'utf8');};
 run('initdb',['-D',data,'--username=go_table_test_owner','--auth=trust','--encoding=UTF8','--locale=C','--no-sync']);
 const listener=net.createServer();await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve);});
 const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 run('pg_ctl',['-D',data,'-l',path.join(dir,'postgres.log'),'-o',`-h 127.0.0.1 -p ${port} -c go.restaurant_table_test=isolated -c max_connections=12`,'-w','-t','20','start']);
 const options={host:'127.0.0.1',port,user:'go_table_test_owner',database:'go_restaurant_table_test',connectionTimeoutMillis:5000};
 const admin=new Client({...options,database:'postgres'});await admin.connect();try{await admin.query('create database go_restaurant_table_test');}finally{await admin.end();}
 const connect=async()=>{const db=new Client(options);await db.connect();await db.query("set timezone='UTC';set statement_timeout='15s'");
  const {rows:[guard]}=await db.query("select current_user actor,current_database() db,current_setting('listen_addresses') host,current_setting('go.restaurant_table_test') marker");
  assert.deepEqual(guard,{actor:'go_table_test_owner',db:'go_restaurant_table_test',host:'127.0.0.1',marker:'isolated'});return db;};
 return {dir,port,connect,stop:()=>run('pg_ctl',['-D',data,'-w','-t','20','stop','-m','fast'])};
}

export async function prepareRestaurantSchema(db,preimage,beforeApply=async()=>{}){
 await db.query("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;");
 for(const name of (await readdir('supabase/migrations')).filter(n=>n.endsWith('.sql')&&n<'202611').sort())await db.query(await readFile('supabase/migrations/'+name,'utf8'));
 for(const name of ['booking_multi_service_v2.sql','booking_negotiation_v1.sql','booking_verification_v1.sql','booking_timeline_v1.sql',
  'booking_phase_wait_v1.sql','booking_gap_policy_v1.sql','booking_calendar_exceptions_v1.sql','catalog_associations_v1.sql','catalog_voluntary_v1.sql','booking_discounts_v1.sql','admin_memberships.sql'])await db.query(await readFile('supabase/drafts/'+name,'utf8'));
 for(const name of ['20261126105540_go_restaurant_bookings_v1.sql','20261201121733_go_owner_business_documents.sql','20261201131559_restaurant_group_capacities.sql','20261126155047_go_booking_change_selection_v1.sql'])await db.query(await readFile('supabase/migrations/'+name,'utf8'));
 if(preimage){
  for(const entry of preimage.functions){assert.ok(['go_booking_timeline_private','go_restaurant_private','go_reservation_negotiation'].includes(entry.schema));assert.ok(entry.definition.startsWith('CREATE OR REPLACE FUNCTION '+entry.schema+'.'));await db.query(entry.definition);}
 }
 const name=(await readdir('supabase/migrations')).find(n=>n.endsWith('_restaurant_table_selection_v1.sql'));
 await beforeApply(db);
 assert.ok(name);await db.query(await readFile('supabase/migrations/'+name,'utf8'));
 return name;
}
