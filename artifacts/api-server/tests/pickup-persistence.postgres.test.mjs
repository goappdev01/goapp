import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openSync,closeSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {startRestaurantPostgres,prepareRestaurantSchema} from './helpers/restaurant-postgres.mjs';
import {loadTs,createPickupService} from './helpers/pickup-fixture.mjs';
const binary=process.env.GO_PICKUP_POSTGRES_BIN;
const migration='20261206044757_go_pickup_persistence_v1.sql';
const {createPostgresPickupRepository}=loadTs(new URL('../src/lib/pickupPostgresRepository.ts',import.meta.url));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const config=id=>({version:1,businessId:id,branchId:id,revision:0,enabled:true,categories:['restaurante'],timezone:'UTC',
 freeText:true,minimumLeadMinutes:30,windows:Array.from({length:7},(_,weekday)=>({weekday,from:'10:00',to:'20:00',capacity:1}))});

test('native PostgreSQL: common pickup engine, real persistence, RLS, concurrent writers and recovery',{skip:!binary},async t=>{
 const server=await startRestaurantPostgres(binary),closing=[];
 let db=await server.connect(),monitor=await server.connect(),running=true;
 const evidence={postgres:'native',migration,cases:[],centralApplied:false,realAccounts:false};
 const check=(name,work)=>t.test(name,async()=>{try{await work();evidence.cases.push({name,passed:true});}catch(error){evidence.cases.push({name,passed:false});throw error;}});
 const ids=Object.fromEntries(['owner','ownerB','client','clientB','outsider','business','businessB','product','productB','hair','hairService'].map(k=>[k,randomUUID()]));
 const clock=()=> '2090-01-01T08:00:00.000Z';let sequence=0,dateSequence=9;
 const date=()=>`2090-01-${String(++dateSequence).padStart(2,'0')}`;
 const draft=(day=date(),business=ids.business,product=ids.product)=>({version:1,businessId:business,branchId:business,
  lines:[{id:'line-1',productId:product,title:'UNTRUSTED CLIENT TITLE',quantity:'2',unit:'unit',approximate:false,preparation:'Synthetic only'}],
  window:{startsAt:day+'T12:00:00.000Z',endsAt:day+'T12:30:00.000Z'},notes:'SYNTHETIC ISOLATED TEST',maxBudgetMinor:2000,currency:'EUR'});
 const operation=d=>({type:'create',requestId:'request-'+(++sequence),orderId:'order-'+sequence,draft:d??draft(),confirmed:true});
 const pool={connect:async()=>{const c=await server.connect();return{query:(...args)=>c.query(...args),release(){closing.push(c.end());}};}};
 const tokens=new Map(Object.entries(ids).filter(([k])=>['owner','ownerB','client','clientB','outsider'].includes(k)).map(([k,id])=>['Bearer isolated-'+k,id]));
 const verifyBearer=async bearer=>{if(!tokens.has(bearer))throw Error('ISOLATED_AUTH_REJECTED');return{userId:tokens.get(bearer)};};
 // This resolver is explicitly TEST-ONLY. It queries actual SQL catalogue rows on
 // the supplied transaction connection; it is not an implemented production resolver.
 const resolveBusinesses=async(conn,actor,businessId)=>{
  const rows=(await conn.query('select go_pickup_test.sources($1) data',[businessId??null])).rows[0].data;
  return rows.map(b=>({...b,config:config(b.id)}));
 };
 const repository=()=>createPostgresPickupRepository({pool,verifyBearer,resolveBusinesses});
 const service=repo=>createPickupService(repo,clock);
 let repoA,repoB,apiA,apiB,customer,customerB,merchant,merchantB,legacyRow,legacySecurity;
 const execute=async(api,actor,op)=>structuredClone(await api.execute(actor,op));
 const act=(api,actor,order,command,key='action-'+(++sequence))=>execute(api,actor,{type:'action',requestId:key,orderId:order.id,expectedRevision:order.revision,command});
 const snapshot=async()=> (await db.query(`select jsonb_build_object('orders',(select coalesce(jsonb_agg(document order by id),'[]') from go_pickup_private.orders),
  'config',(select coalesce(jsonb_agg(document order by business_id),'[]') from go_pickup_private.configurations),
  'usuals',(select coalesce(jsonb_agg(document order by id),'[]') from go_pickup_private.usuals),
  'receipts',(select coalesce(jsonb_agg(to_jsonb(r) order by actor_id,request_id),'[]') from go_pickup_private.receipts r),
  'outbox',(select coalesce(jsonb_agg(to_jsonb(o) order by order_id,revision),'[]') from go_pickup_private.outbox o)) result`)).rows[0].result;
 const blocked=async count=>{for(let i=0;i<100;i++){const n=(await monitor.query("select count(*)::int n from pg_stat_activity where datname=current_database() and cardinality(pg_blocking_pids(pid))>0")).rows[0].n;if(n>=count)return;await pause(15);}assert.fail('Expected real blocked PostgreSQL connections');};
 try{
  await prepareRestaurantSchema(db,null);
  for(const key of ['owner','ownerB','client','clientB','outsider'])await db.query('insert into auth.users(id,email) values($1,$2)',[ids[key],key+'@example.invalid']);
  await db.query("set go.admin_change_reason='Synthetic isolated pickup tests'");
  for(const key of ['owner','ownerB','client','clientB'])await db.query("insert into public.admin_memberships(user_id,level,permissions) values($1,'technical',array['admin.access','development'])",[ids[key]]);
  for(const [b,o,category]of [['business','owner','restaurante'],['businessB','ownerB','alimentacion'],['hair','owner','peluqueria']]){
   await db.query('insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,$3,true,true,\'UTC\',$4)',[ids[b],ids[o],'SYNTHETIC '+b,{category}]);
   await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) select $1,d,'09:00','21:00','UTC' from generate_series(0,6) d",[ids[b]]);
   await db.query('insert into public.business_settings(business_id,payload) values($1,$2)',[ids[b],{syntheticPreserved:true}]);
  }
  for(const [p,b]of [['product','business'],['productB','businessB'],['hairService','hair']])await db.query(
   "insert into public.services(id,business_id,name,duration_minutes,price,currency,ui_metadata) values($1,$2,$3,$5,8.50,'EUR',$4)",[ids[p],ids[b],'SYNTHETIC '+p,{catalogKind:p==='hairService'?'service':'product'},p==='hairService'?30:0]);
  await db.query('begin;set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[ids.client]);
  await db.query('select public.go_create_timeline_booking($1,$2,$3,null,$4)',[ids.hair,[ids.hairService],'2090-01-10T10:00:00Z','legacy-hair']);await db.query('commit');
  legacyRow=(await db.query('select to_jsonb(b) doc from public.bookings b')).rows;
  const securitySql=`select jsonb_agg(jsonb_build_object('name',c.oid::regclass::text,'acl',c.relacl,'rls',c.relrowsecurity,
   'policies',(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where p.schemaname='public' and p.tablename=c.relname),
   'constraints',(select jsonb_agg(jsonb_build_object('name',conname,'definition',pg_get_constraintdef(oid)) order by conname) from pg_constraint where conrelid=c.oid)) order by c.oid) result
   from pg_class c where c.oid in ('public.bookings'::regclass,'public.businesses'::regclass,'public.business_settings'::regclass,'public.services'::regclass)`;
  legacySecurity=(await db.query(securitySql)).rows[0].result;
  const sql=await readFile('supabase/migrations/'+migration,'utf8');evidence.sha256=createHash('sha256').update(sql.replace(/\r\n/g,'\n')).digest('hex');
  await check('a failure before migration commit rolls back schema, role and grants without touching existing objects',async()=>{
   await assert.rejects(db.query(sql.replace(/commit;\s*$/,'select 1/0;commit;')),/division by zero/);await db.query('rollback');
   assert.equal((await db.query("select to_regnamespace('go_pickup_private') value")).rows[0].value,null);
   assert.equal((await db.query("select count(*)::int n from pg_roles where rolname='go_pickup_executor'")).rows[0].n,0);
   assert.deepEqual((await db.query(securitySql)).rows[0].result,legacySecurity);
  });
  await db.query(sql);
  // Fixture-only source function, never part of the migration or runtime.
  await db.query(`create schema go_pickup_test;create function go_pickup_test.sources(bid uuid) returns jsonb language sql security definer set search_path='' as $$
   select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'branchId',b.id,'name',b.name,'location',b.address,
    'openingHours',(select coalesce(jsonb_agg(jsonb_build_object('weekday',a.weekday,'from',to_char(a.start_time,'HH24:MI'),'to',to_char(a.end_time,'HH24:MI'))),'[]') from public.availability a where a.business_id=b.id and a.staff_id is null and a.active),
    'products',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'businessId',b.id,'title',s.name,'active',s.active,'unit','unit','priceMinor',round(s.price*100))),'[]') from public.services s where s.business_id=b.id and s.ui_metadata->>'catalogKind'='product')) order by b.id),'[]')
    from public.businesses b where (bid is null or bid=b.id) and go_pickup_private.business_visible(b.id);
   $$;revoke all on function go_pickup_test.sources(uuid) from public;grant usage on schema go_pickup_test to go_pickup_executor;grant execute on function go_pickup_test.sources(uuid) to go_pickup_executor;`);
  repoA=repository();repoB=repository();apiA=service(repoA);apiB=service(repoB);
  customer=await repoA.actor('Bearer isolated-client');customerB=await repoB.actor('Bearer isolated-clientB');
  merchant=await repoA.actor('Bearer isolated-owner');merchantB=await repoB.actor('Bearer isolated-ownerB');
  for(const [actor,id,api]of [[merchant,ids.business,apiA],[merchantB,ids.businessB,apiB]])await execute(api,actor,{type:'config',requestId:'initial-config-'+id,expectedRevision:0,config:config(id)});

  await check('fresh native connections recover orders/configuration; server SQL catalogue overrides client price/title',async()=>{
   const op=operation();op.draft.lines[0].estimateMinor=1;const saved=await execute(apiA,customer,op);
   assert.equal(saved.lines[0].estimateMinor,1700);assert.equal(saved.lines[0].title,'SYNTHETIC product');assert.equal(saved.totalMinor,null);
   const reopened=repository(),actor=await reopened.actor('Bearer isolated-client'),state=await service(reopened).read(actor);
   assert.equal(state.orders.find(o=>o.id===saved.id).lines[0].estimateMinor,1700);assert.equal(state.businesses.find(b=>b.id===ids.business).config.revision,1);
  });
  await check('two independent writers competing for the final capacity produce exactly one order',async()=>{
   const d=draft();await db.query('begin');await db.query("select pg_advisory_xact_lock(hashtextextended('go-pickup-business:'||$1,0))",[ids.business]);
   const jobs=[execute(apiA,customer,operation(d)),execute(apiB,customerB,operation(d))].map(p=>p.then(value=>({value}),error=>({error})));
   await blocked(2);await db.query('commit');const results=await Promise.all(jobs);
   assert.equal(results.filter(r=>r.value).length,1);assert.equal(results.find(r=>r.error).error.code,'CAPACITY_FULL');
   const rows=(await db.query('select count(*)::int n from go_pickup_private.orders where starts_at=$1',[d.window.startsAt])).rows[0].n;assert.equal(rows,1);
  });
  await check('duplicate concurrent confirmation and a restarted repository replay one durable receipt/outbox',async()=>{
   const op=operation(),actorB=await repoB.actor('Bearer isolated-client');
   const [a,b]=await Promise.all([execute(apiA,customer,op),execute(apiB,actorB,op)]);assert.deepEqual(a,b);
   const restarted=repository(),actor=await restarted.actor('Bearer isolated-client');assert.deepEqual(await execute(service(restarted),actor,op),a);
   await assert.rejects(execute(apiA,customer,{...op,draft:{...op.draft,notes:'Changed terms'}}),e=>e.code==='IDEMPOTENCY_CONFLICT');
   assert.equal((await db.query('select count(*)::int n from go_pickup_private.outbox where order_id=$1',[a.id])).rows[0].n,1);
  });
  await check('RLS segregates customers and business owners; capacity reveals no private order fields',async()=>{
   const foreign=(await apiA.read(customer)).orders[0];assert.ok(foreign);
   assert.equal((await apiB.read(customerB)).orders.some(o=>o.id===foreign.id),false);
   assert.equal((await apiB.read(merchantB)).orders.some(o=>o.id===foreign.id),false);
   await assert.rejects(act(apiB,merchantB,foreign,{type:'status',status:'confirmed'}),e=>e.code==='FORBIDDEN');
   await assert.rejects(repoA.read({...customer},tx=>tx.orders()),e=>e.code==='FORBIDDEN');
   const c=await server.connect();try{await c.query('begin;set local role go_pickup_executor');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[ids.clientB]);
    assert.equal((await c.query('select document from go_pickup_private.orders where id=$1',[foreign.id])).rows.length,0);
    assert.equal((await c.query('update go_pickup_private.orders set revision=revision where id=$1',[foreign.id])).rowCount,0);
    const claims=(await c.query('select go_pickup_private.capacity_claims($1) data',[ids.business])).rows[0].data;
    assert.ok(claims.length);for(const claim of claims)assert.deepEqual(Object.keys(claim).sort(),['branchId','businessId','id','status','window']);
    const forged={...foreign,id:'forged-rls'};
    await assert.rejects(c.query(`insert into go_pickup_private.orders(id,business_id,branch_id,customer_id,revision,document,status,starts_at,ends_at)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[forged.id,forged.businessId,forged.branchId,forged.customerId,forged.revision,forged,forged.status,forged.window.startsAt,forged.window.endsAt]),/row-level security/);
    await c.query('rollback');
   }finally{await c.end();}
  });
  await check('untrusted JWT, absent/revoked live pilot grant and public database roles cannot access private storage',async()=>{
   await assert.rejects(repoA.actor('Bearer not-authorized'));await assert.rejects(repoA.actor('Bearer isolated-outsider'),e=>e.code==='FORBIDDEN');
   for(const role of ['anon','authenticated','service_role']){await db.query('begin;set local role '+role);
    await assert.rejects(db.query('select * from go_pickup_private.orders'),/permission denied/);await db.query('rollback');}
   await db.query('update public.admin_memberships set active=false where user_id=$1',[ids.clientB]);
   await assert.rejects(apiB.read(customerB),e=>e.code==='FORBIDDEN');
   await db.query('update public.admin_memberships set active=true where user_id=$1',[ids.clientB]);
  });
  await check('changed business ownership invalidates an already minted scope and its old configuration receipt',async()=>{
   await db.query('update public.businesses set owner_id=$1 where id=$2',[ids.ownerB,ids.business]);
   try{await assert.rejects(apiA.read(merchant),e=>e.code==='FORBIDDEN');
    const refreshed=await repoA.actor('Bearer isolated-owner');
    await assert.rejects(execute(apiA,refreshed,{type:'config',requestId:'initial-config-'+ids.business,expectedRevision:0,config:config(ids.business)}),e=>e.code==='FORBIDDEN');
   }finally{await db.query('update public.businesses set owner_id=$1 where id=$2',[ids.owner,ids.business]);}
  });
  await check('latest catalogue price wins after a concurrent SQL update; inactive and foreign products cannot be ordered',async()=>{
   await db.query('begin');await db.query('update public.services set price=12 where id=$1',[ids.product]);
   const pending=execute(apiA,customer,operation()).then(value=>({value}),error=>({error}));await blocked(1);await db.query('commit');
   assert.equal((await pending).value.lines[0].estimateMinor,2400);
   const foreign=operation();foreign.draft.lines[0].productId=ids.productB;
   await assert.rejects(execute(apiA,customer,foreign),e=>e.code==='PRODUCT_UNAVAILABLE');
   await db.query('update public.services set active=false where id=$1',[ids.product]);
   try{await assert.rejects(execute(apiA,customer,operation()),e=>e.code==='PRODUCT_UNAVAILABLE');}
   finally{await db.query('update public.services set active=true,price=8.50 where id=$1',[ids.product]);}
  });
  await check('a cancelled order releases capacity without losing its history or reusing its identity',async()=>{
   const op=operation(),saved=await execute(apiA,customer,op);
   await assert.rejects(execute(apiA,customer,{...op,requestId:'other-'+(++sequence)}),e=>e.code==='ORDER_EXISTS');
   const cancelled=await act(apiA,customer,saved,{type:'status',status:'cancelled'});assert.equal(cancelled.history.length,2);
   const next=await execute(apiB,customerB,operation(op.draft));assert.notEqual(next.id,saved.id);
   assert.equal((await apiA.read(customer)).orders.find(o=>o.id===saved.id).status,'cancelled');
  });
  await check('concurrent revision edits cannot lose history; rejected proposal changes no agreed terms',async()=>{
   const saved=await execute(apiA,customer,operation()),otherActor=await repoB.actor('Bearer isolated-owner');
   const outcomes=await Promise.allSettled([act(apiA,merchant,saved,{type:'message',message:'One'}),act(apiB,otherActor,saved,{type:'message',message:'Two'})]);
   assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(outcomes.find(r=>r.status==='rejected').reason.code,'REVISION_CONFLICT');
   const current=(await apiA.read(customer)).orders.find(o=>o.id===saved.id);
   const proposal=await act(apiA,merchant,current,{type:'propose',proposalId:'proposal-'+(++sequence),lines:saved.lines.map(({estimateMinor,...line})=>line),window:saved.window,totalMinor:2200,message:'Requires explicit budget acceptance'});
   assert.equal(proposal.totalMinor,null);assert.equal(proposal.maxBudgetMinor,2000);
   const rejected=await act(apiA,customer,proposal,{type:'reject_proposal',proposalId:proposal.proposal.id});assert.equal(rejected.totalMinor,null);assert.deepEqual(rejected.window,saved.window);
   const second=await act(apiA,merchant,rejected,{type:'propose',proposalId:'proposal-'+(++sequence),lines:saved.lines.map(({estimateMinor,...line})=>line),window:saved.window,totalMinor:2200,message:'Requires explicit budget acceptance'});
   const accepted=await act(apiA,customer,second,{type:'accept_proposal',proposalId:second.proposal.id});
   assert.equal(accepted.totalMinor,2200);assert.equal(accepted.approvedOverBudgetMinor,2200);assert.equal(accepted.history.length,6);
   const confirmed=await act(apiA,merchant,accepted,{type:'status',status:'confirmed'});
   const preparing=await act(apiA,merchant,confirmed,{type:'status',status:'preparing'});
   const ready=await act(apiA,merchant,preparing,{type:'status',status:'ready'});
   const delivered=await act(apiA,merchant,ready,{type:'status',status:'delivered'});assert.equal(delivered.status,'delivered');
   await assert.rejects(act(apiA,merchant,delivered,{type:'status',status:'confirmed'}),e=>e.code==='TERMINAL_ORDER');
  });
  await check('configuration disabling serializes with a waiting create and preserves existing orders',async()=>{
   await db.query('begin');await db.query("select pg_advisory_xact_lock(hashtextextended('go-pickup-business:'||$1,0))",[ids.business]);
   const next={...config(ids.business),revision:2,enabled:false};await db.query('update go_pickup_private.configurations set revision=2,document=$1 where business_id=$2',[next,ids.business]);
   const pending=execute(apiA,customer,operation()).then(value=>({value}),error=>({error}));await blocked(1);await db.query('commit');
   assert.equal((await pending).error.code,'PICKUP_DISABLED');assert.ok((await apiA.read(customer)).orders.length>0);
   await execute(apiA,merchant,{type:'config',requestId:'enable-again',expectedRevision:2,config:{...next,enabled:true}});
  });
  await check('rollback after a real insert leaves neither order, receipt nor outbox; explicit retry is safe',async()=>{
   let fail=true;const failingPool={connect:async()=>{const c=await pool.connect();return{release:()=>c.release(),query:(sql,args)=>{
    if(fail&&sql.startsWith('insert into go_pickup_private.outbox')){fail=false;throw Error('Injected after real order insert');}return c.query(sql,args);
   }};}};
   const repo=createPostgresPickupRepository({pool:failingPool,verifyBearer,resolveBusinesses}),actor=await repo.actor('Bearer isolated-client');
   const api=service(repo),op=operation(),baseline=await snapshot();await assert.rejects(execute(api,actor,op));
   assert.deepEqual(await snapshot(),baseline);
   assert.ok((await execute(api,actor,op)).id);
   const usualSource=(await apiA.read(customer)).orders[0];const usual=await execute(apiA,customer,{type:'usual',requestId:'save-usual',id:'usual-1',title:'Synthetic usual',orderId:usualSource.id});
   const reopened=repository(),a=await reopened.actor('Bearer isolated-client');assert.deepEqual((await service(reopened).read(a)).usuals,[usual]);
  });
  await check('containment preserves all persisted data and reads; exact forward recovery re-enables writes',async()=>{
   const before=await snapshot(),aclSql="select relname,relacl from pg_class where relnamespace='go_pickup_private'::regnamespace and relkind='r' order by relname",grants=(await db.query(aclSql)).rows;
   await db.query(await readFile('supabase/recovery/go_pickup_persistence_v1_contain.sql','utf8'));
   assert.ok((await apiA.read(customer)).orders.length>0);await assert.rejects(execute(apiA,customer,operation()));assert.deepEqual(await snapshot(),before);
   await db.query(await readFile('supabase/recovery/go_pickup_persistence_v1_resume.sql','utf8'));assert.deepEqual((await db.query(aclSql)).rows,grants);assert.ok((await execute(apiA,customer,operation())).id);
  });
  await check('a real PostgreSQL stop/start retains receipts and exact replay without recreating an order',async()=>{
   const op=operation(),saved=await execute(apiA,customer,op),before=await snapshot();
   await Promise.allSettled(closing);await db.end();await monitor.end();server.stop();running=false;
   const out=openSync(path.join(server.dir,'restart-stdout.log'),'w'),errFile=path.join(server.dir,'restart-stderr.log'),err=openSync(errFile,'w');let started;
   running=true;try{started=spawnSync(path.join(binary,'pg_ctl'+(process.platform==='win32'?'.exe':'')),['-D',path.join(server.dir,'data'),'-l',path.join(server.dir,'restart.log'),
    '-o',`-h 127.0.0.1 -p ${server.port} -c go.restaurant_table_test=isolated -c max_connections=12`,'-w','-t','20','start'],
    {windowsHide:true,timeout:30000,env:{...process.env,PATH:binary+path.delimiter+process.env.PATH},stdio:['ignore',out,err]});
   }finally{closeSync(out);closeSync(err);}
   if(started.error||started.status!==0)throw Error('Isolated restart failed: '+(started.error?.message??readFileSync(errFile,'utf8')));
   db=await server.connect();monitor=await server.connect();assert.deepEqual(await snapshot(),before);
   const reopened=repository(),actor=await reopened.actor('Bearer isolated-client');assert.deepEqual(await execute(service(reopened),actor,op),saved);
   assert.deepEqual(await snapshot(),before);evidence.databaseRestartVerified=true;
  });
  await check('targeted logical backup restores the five complete tables into a separate isolated cluster',async()=>{
   const tables=['configurations','orders','usuals','receipts','outbox'],backup={version:1,migrationHash:evidence.sha256,tables:{}};
   for(const table of tables)backup.tables[table]=(await db.query('select to_jsonb(x) doc from go_pickup_private.'+table+' x order by to_jsonb(x)::text')).rows.map(r=>r.doc);
   const payload=JSON.stringify(backup),hash=createHash('sha256').update(payload).digest('hex'),file=path.join(server.dir,'pickup-recovery.json');
   await writeFile(file,JSON.stringify({sha256:hash,payload}));const envelope=JSON.parse(await readFile(file,'utf8'));
   assert.equal(createHash('sha256').update(envelope.payload).digest('hex'),envelope.sha256);
   const recovered=JSON.parse(envelope.payload);assert.equal(recovered.migrationHash,evidence.sha256);
   const target=await startRestaurantPostgres(binary),restored=await target.connect();
   try{
    await prepareRestaurantSchema(restored,null);await restored.query(sql);
    // Independent synthetic dependencies: no real users or central data are copied.
    for(const r of (await db.query('select id,email from auth.users')).rows)await restored.query('insert into auth.users(id,email) values($1,$2)',[r.id,r.email]);
    for(const table of ['businesses','services','availability','business_settings'])for(const r of (await db.query('select to_jsonb(x) doc from public.'+table+' x')).rows)
     await restored.query('insert into public.'+table+' select (jsonb_populate_record(null::public.'+table+',$1)).*',[r.doc]);
    await restored.query('begin');
    for(const table of tables){assert.equal((await restored.query('select count(*)::int n from go_pickup_private.'+table)).rows[0].n,0);
     for(const row of recovered.tables[table])await restored.query('insert into go_pickup_private.'+table+' select (jsonb_populate_record(null::go_pickup_private.'+table+',$1)).*',[row]);
    }await restored.query('commit');
    for(const table of tables)assert.deepEqual((await restored.query('select to_jsonb(x) doc from go_pickup_private.'+table+' x order by to_jsonb(x)::text')).rows.map(r=>r.doc),backup.tables[table]);
   }finally{await restored.end();target.stop();}
   evidence.backupRestored=true;
  });
  await check('pre-existing hair reservation, settings, tables, ACLs, RLS and constraints are preserved',async()=>{
   assert.deepEqual((await db.query('select to_jsonb(b) doc from public.bookings b')).rows,legacyRow);
   assert.deepEqual((await db.query(securitySql)).rows[0].result,legacySecurity);
   assert.equal((await db.query("select count(*)::int n from public.business_settings where payload=' {\"syntheticPreserved\":true}'::jsonb")).rows[0].n,3);
   const role=(await db.query("select rolcanlogin,rolsuper,rolcreaterole,rolbypassrls from pg_roles where rolname='go_pickup_executor'")).rows[0];assert.deepEqual(role,{rolcanlogin:false,rolsuper:false,rolcreaterole:false,rolbypassrls:false});
   assert.equal((await db.query("select count(*)::int n from pg_auth_members where roleid='go_pickup_executor'::regrole")).rows[0].n,0);
  });
  evidence.passed=evidence.cases.every(c=>c.passed);evidence.version=(await db.query('show server_version')).rows[0].server_version;
  await mkdir('../../.local/pickup-persistence-evidence',{recursive:true});await writeFile('../../.local/pickup-persistence-evidence/results.json',JSON.stringify(evidence,null,2));
  assert.ok(evidence.passed,'All native PostgreSQL cases must pass');
 }finally{await Promise.allSettled(closing);await db.end();await monitor.end();if(running)server.stop();}
});
