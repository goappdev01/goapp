import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { build } from 'esbuild';

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const OWNER='33333333-3333-4333-8333-333333333333',R='44444444-4444-4444-8444-444444444444',S='55555555-5555-4555-8555-555555555555';
const secret='local-test-only-secret-'.repeat(4);
const migrationSource = name => readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
const usageMigration = () => migrationSource('20261202060754_go_ai_usage_v1.sql');
async function dbFixture(applyUsage=true) {
  const db=new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);insert into auth.users values('${A}'),('${B}'),('${OWNER}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.admin_memberships(user_id uuid primary key,active boolean,level text);
    insert into public.admin_memberships values('${OWNER}',true,'owner');`);
  await db.exec(migrationSource('20261127120000_go_central_ai_test_budget.sql'));
  if(applyUsage) await db.exec(usageMigration());
  await db.query(`update go_ai_private.test_budget set secret_hash=sha256(convert_to($1,'UTF8'))`,[secret]);
  const act=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');};
  const rpc=(op,payload={},key=secret)=>db.query('select public.go_ai_usage_control($1,$2,$3::jsonb) result',[key,op,JSON.stringify(payload)]).then(result=>result.rows[0].result);
  return {db,act,rpc};
}
const filter={environment:'demo',from:new Date(Date.now()-86400000).toISOString(),until:new Date(Date.now()+86400000).toISOString()};
const call=(id,n=1,environment='demo')=>({environment,requestId:id,attempt:n,provider:'openai',model:'test-v1',module:'booking'});

test('AI usage records two different DEMO users, isolates reports, and reconciles exact original currencies',async()=>{
  const {db,act,rpc}=await dbFixture();
  try {
    await act(A);await assert.rejects(()=>rpc('report',filter),/AI_USAGE_DENIED/);
    await assert.rejects(()=>rpc('start',call(R)),/AI_USAGE_UNCONFIGURED/);
    await assert.rejects(()=>db.query('select * from go_ai_private.usage_attempts'),/permission denied/);
    await act(OWNER);assert.equal((await rpc('report',filter)).totals.inputTokens,null);await rpc('retention',{days:365});
    await rpc('tariff',{provider:'openai',model:'test-v1',effectiveFrom:'2025-01-01',currency:'USD',inputRate:10,outputRate:20,cachedRate:5,eurRate:.8,source:'Fixture',fxSource:'Fixture'});
    await act(A);await assert.rejects(()=>rpc('start',call(R),'wrong'),/AI_USAGE_DENIED/);
    await rpc('start',call(R));await assert.rejects(()=>rpc('start',call(R)),/duplicate key/);
    await rpc('finish',{...call(R),outcome:'success',input:100,output:50,cached:40});
    await rpc('finish',{...call(R),outcome:'success',input:0,output:0,cached:0});
    await rpc('start',call(R,2));await act(B);
    await assert.rejects(()=>rpc('finish',{...call(R,2),outcome:'success',input:0,output:0}),/AI_USAGE_DENIED/);
    await rpc('start',call(S));await rpc('finish',{...call(S),outcome:'success',input:400,output:200,cached:0});
    await rpc('start',call(S,1,'internal'));await act(OWNER);
    const report=await rpc('report',filter);
    assert.deepEqual(report.totals,{requests:2,attempts:3,users:2,inputTokens:500,outputTokens:250,audioSeconds:null,unknownTokens:1,
      estimatedEur:.00784,unknownCost:1,averageEurPerUser:null});
    assert.equal(report.users[0].user_id,B);assert.equal(report.estimates[0].amount,.0098);
    assert.equal((await rpc('report',{...filter,userId:A})).totals.attempts,2);
    assert.equal((await rpc('report',{...filter,environment:'internal'})).totals.attempts,1);
    assert.equal((await rpc('report',{...filter,environment:'production'})).totals.attempts,0);
    assert.equal(report.history.find(row=>row.attempt===2).input_tokens,null);
    await rpc('reconcile',{...call(S),amount:.009,currency:'USD',reference:'fixture-invoice'});
    assert.deepEqual((await rpc('report',filter)).reconciled,[{currency:'USD',amount:.009,attempts:1}]);
    await db.exec(`reset role;update go_ai_private.usage_attempts set started_at=now()-interval '400 days';`);
    await act(OWNER);await rpc('retention',{days:31});
    assert.equal((await rpc('report',filter)).totals.attempts,0);
    await db.exec('reset role');assert.equal((await db.query('select count(*)::int count from go_ai_private.usage_attempts')).rows[0].count,4,'visibility changes do not physically remove data');
  } finally { await db.close(); }
});

test('metering persists provider units and unknown failures without copying personal data or retrying calls',async()=>{
  const artifact=await build({entryPoints:['src/lib/aiUsage.ts'],bundle:true,format:'esm',platform:'node',write:false,external:['@replit/connectors-sdk']});
  const {fetchMeasuredAi}=await import('data:text/javascript;base64,'+Buffer.from(artifact.outputFiles[0].text).toString('base64'));
  const before=process.env,original=globalThis.fetch,ops=[];let calls=0,blocked=false;
  const url='https://api.openai.com/v1/responses';
  process.env={...before,GO_AI_USAGE_ENABLED:'true',GO_AI_USAGE_SCHEMA_VERSION:'20261202060754',GO_AI_USAGE_ENVIRONMENT:'demo',GO_CENTRAL_AI_LEDGER_SECRET:secret,SUPABASE_URL:'https://test-db.invalid',SUPABASE_PUBLISHABLE_KEY:'test'};
  globalThis.fetch=async (target,init)=>{
    if(target===url){calls++;if(calls===2)throw Error('timeout');return Response.json({status:'completed',output:['PRIVATE RESULT'],usage:{input_tokens:40,output_tokens:8,input_tokens_details:{cached_tokens:10}}});}
    assert.equal(init.headers.Authorization,'Bearer fixture');
    const {p_operation,p_payload}=JSON.parse(init.body);ops.push([p_operation,p_payload]);
    return Response.json(p_operation==='start'?{started:!blocked,suspended:blocked}:{ok:true});
  };
  try {
    const attempt={authorization:'Bearer fixture',module:'central',model:'test-v1',requestId:R};
    assert.equal((await (await fetchMeasuredAi(url,{body:JSON.stringify({input:'PRIVATE PROMPT',max_output_tokens:50})},attempt)).json()).output[0],'PRIVATE RESULT');
    await assert.rejects(()=>fetchMeasuredAi(url,{body:JSON.stringify({input:'PRIVATE AUDIO',max_output_tokens:50})},{...attempt,attempt:2}),/timeout/);
    assert.equal(calls,2);assert.equal(ops[1][1].cached,10);assert.equal(ops[3][1].input,null);
    assert.equal(ops[3][1].outcome,'unknown');assert.equal(ops[2][1].attempt,2);assert.equal(ops[0][1].environment,'demo');
    blocked=true;
    await assert.rejects(()=>fetchMeasuredAi(url,{body:JSON.stringify({input:'PRIVATE',max_output_tokens:50})},{...attempt,attempt:3}),/en pausa/);
    assert.equal(calls,2);assert.equal(ops.at(-1)[0],'start');
    assert.doesNotMatch(JSON.stringify(ops),/PRIVATE|fixture/);
  } finally { globalThis.fetch=original;process.env=before; }
});

test('DEMO reserves concurrent budgets atomically, records alerts, and permits reactivation without affecting production',async()=>{
  const {db,act,rpc}=await dbFixture();
  const third='66666666-6666-4666-8666-666666666666';
  const start=(id,n=1,environment='demo')=>({...call(id,n,environment),maxInput:100,maxOutput:100,fingerprint:'f'.repeat(64)});
  try {
    await act(OWNER);await rpc('retention',{days:365});
    await rpc('tariff',{provider:'openai',model:'test-v1',effectiveFrom:'2025-01-01',currency:'EUR',inputRate:10,outputRate:20,source:'Fixture'});
    await rpc('demoPolicy',{subject:'global',limits:{dailyEur:.004,maxConcurrent:1}});
    await act(A);
    const racing=await Promise.all([rpc('start',start(R)),rpc('start',start(S))]);
    assert.deepEqual(racing.map(row=>row.started),[true,false]);
    await act(B);assert.equal((await rpc('start',start(S))).started,false);
    await act(A);await rpc('finish',{...start(R),outcome:'success',input:10,output:0});
    await act(B);assert.equal((await rpc('start',start(S))).started,true);
    await rpc('finish',{...start(S),outcome:'unknown'});
    await act(A);assert.equal((await rpc('start',start(third))).started,false,'uncertain call keeps reservation');
    await act(OWNER);
    await rpc('demoPolicy',{subject:'global',limits:{}});
    await rpc('demoPolicy',{subject:A,limits:{maxRepeated:1,duplicateSeconds:120,maxWindowCalls:10,windowSeconds:120},suspendedUntil:new Date(Date.now()+86400000).toISOString()});
    await act(A);assert.deepEqual(await rpc('start',start(third)),{started:false,suspended:true});
    assert.equal((await rpc('start',start(third,1,'production'))).started,true);
    await act(OWNER);await rpc('demoPolicy',{subject:A,limits:{maxRepeated:1,duplicateSeconds:120,dailyTokens:2000}});
    await act(A);assert.equal((await rpc('start',start(third))).started,false,'repeat fingerprint is denied for this user');
    await act(OWNER);await rpc('demoPolicy',{subject:A,limits:{maxWindowCalls:1,windowSeconds:120}});
    await act(A);assert.equal((await rpc('start',start(third))).started,false,'request rate denies the call');
    await act(OWNER);await rpc('demoPolicy',{subject:A,limits:{dailyTokens:50}});
    await act(A);assert.equal((await rpc('start',start(third))).started,false,'token reservation is checked before invoking the provider');
    await act(OWNER);await rpc('demoPolicy',{subject:A,limits:{}});
    await act(A);assert.equal((await rpc('start',start(third))).started,true);
    await assert.rejects(()=>rpc('demoPolicies'),/AI_USAGE_DENIED/);
    await act(OWNER);const control=await rpc('demoPolicies');
    assert.ok(control.alerts.some(a=>a.reason==='repetition'));assert.ok(control.alerts.some(a=>a.reason==='budget'));
    assert.ok(control.alerts.some(a=>a.reason==='frequency'));assert.ok(control.alerts.some(a=>a.reason==='tokens'));
    assert.ok(control.audit.some(a=>a.actor===OWNER));
    assert.doesNotMatch(JSON.stringify(await rpc('report',filter)),/'f{64}'|fingerprint/);
  } finally { await db.close(); }
});

test('ADMIN consumption route verifies the live owner and never queries economics for ordinary or revoked accounts',async()=>{
  const {createRequire}=await import('node:module');const require=createRequire(import.meta.url),express=require('express');
  const asset=await build({entryPoints:['src/routes/adminAiUsage.ts'],bundle:true,format:'cjs',platform:'node',write:false,external:['express','@replit/connectors-sdk']});
  const module={exports:{}};new Function('require','module','exports',asset.outputFiles[0].text)(require,module,module.exports);
  const app=express();app.use(express.json());app.use('/supabase/admin/ai-usage',module.exports.default);
  const server=app.listen(0,'127.0.0.1');await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const before=process.env,original=globalThis.fetch;let active=true,reads=0;
  process.env={...before,GO_CENTRAL_AI_LEDGER_SECRET:secret,SUPABASE_URL:'https://test-db.invalid',SUPABASE_PUBLISHABLE_KEY:'test'};
  globalThis.fetch=async (target,init)=>{
    const path=new URL(target).pathname,owner=init.headers.Authorization==='Bearer owner';
    const user=owner?OWNER:A;
    if(path==='/auth/v1/user')return Response.json({id:user,user_metadata:{level:'owner'}});
    if(path.endsWith('/admin_memberships'))return Response.json(owner&&active?[{user_id:user,level:'owner',permissions:[],active:true}]:[]);
    assert.ok(path.endsWith('/rpc/go_ai_usage_control'));reads++;
    const sent=JSON.parse(init.body);assert.equal(sent.p_operation,'report');assert.equal(sent.p_payload.environment,'demo');
    return Response.json({totals:{requests:3}});
  };
  const path=`http://127.0.0.1:${server.address().port}/supabase/admin/ai-usage?environment=demo&from=2026-11-01&until=2026-12-01`;
  const get=token=>original(path,{headers:token?{Authorization:'Bearer '+token}:{}});
  try {
    assert.equal((await get()).status,401);assert.equal((await get('ordinary')).status,403);assert.equal(reads,0);
    const capabilities=await original(path.split('?')[0]+'/capabilities',{headers:{Authorization:'Bearer owner'}});
    assert.equal(capabilities.status,200);assert.equal((await capabilities.json()).available,false);
    assert.equal((await get('owner')).status,503);assert.equal(reads,0,'Pending migration never reaches SQL');
    const blockedWrite=await original(path.split('?')[0]+'/retention',{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({days:30})});
    assert.equal(blockedWrite.status,503);assert.equal(reads,0);
    process.env.GO_AI_USAGE_SCHEMA_VERSION='20261202060754';
    const report=await get('owner');assert.equal(report.status,200);assert.equal(report.headers.get('cache-control'),'no-store');
    assert.equal((await report.json()).totals.requests,3);assert.equal(reads,1);
    active=false;assert.equal((await get('owner')).status,403);assert.equal(reads,1);
  } finally {globalThis.fetch=original;process.env=before;await new Promise(resolve=>server.close(resolve));}
});

test('additive installation and rollback preserve existing rows, object definitions, permissions and pilot behavior',async()=>{
  const {db,act,rpc}=await dbFixture(false);
  const business='77777777-7777-4777-8777-777777777777',booking='88888888-8888-4888-8888-888888888888';
  const existingTables=['auth.users','public.admin_memberships','public.businesses','public.bookings',
    'go_ai_private.test_budget','go_ai_private.requests','go_ai_private.proposals'];
  const read=(query,args=[])=>db.query(query,args).then(result=>result.rows);
  const pilot=(op,payload={})=>read('select public.go_ai_test_control($1,$2,$3::jsonb) result',[secret,op,JSON.stringify(payload)]).then(rows=>rows[0].result);
  try {
    await db.exec(`create table public.businesses(id uuid primary key,name text);
      insert into public.businesses values('${business}','Peluquería piloto sintética');
      create table public.bookings(id uuid primary key,business_id uuid not null references public.businesses(id),user_id uuid not null,status text not null);
      insert into public.bookings values('${booking}','${business}','${A}','CONFIRMED');
      alter table public.bookings enable row level security;
      create policy fixture_booking_read on public.bookings for select to authenticated using(auth.uid()=user_id);
      grant select on public.bookings to authenticated;
      update go_ai_private.test_budget set enabled=true,authorized_users=array['${OWNER}'::uuid],authorized_businesses=array['${business}'::uuid];`);
    await act(OWNER);
    await pilot('reserve',{id:R,maximum:200000});
    await pilot('prepare',{id:S,requestId:R,command:{business_id:business},summary:{business:'Piloto sintético'}});
    await pilot('settle',{id:R,cost:300,input:100,output:50,calls:1,certain:true});
    const budgetBefore=await pilot('status');
    const proposalBefore=await pilot('current');
    await db.exec('reset role');
    const rowsBefore=await Promise.all(existingTables.map(table=>read(`select to_jsonb(t) row from ${table} t order by to_jsonb(t)::text`)));
    const relations=await read(`select c.oid,c.relname,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity from pg_class c
      where c.oid=any($1::regclass[]::oid[]) order by c.oid`,[existingTables]);
    const ids=relations.map(row=>row.oid);
    const schemaPermissions=()=>read(`select nspname,nspacl::text from pg_namespace where nspname in ('auth','public','go_ai_private') order by nspname`);
    const existingFunctions=()=>read(`select p.oid,p.proname,p.proacl::text,pg_get_functiondef(p.oid) definition from pg_proc p
      where p.oid in ('auth.uid()'::regprocedure,'public.go_ai_test_control(text,text,jsonb)'::regprocedure) order by p.oid`);
    const triggers=()=>read(`select tgrelid,tgname,pg_get_triggerdef(oid) definition from pg_trigger where tgrelid=any($1::oid[]) order by tgrelid,tgname`,[ids]);
    const policies=()=>read(`select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where tablename='bookings'`);
    const snapshot=await Promise.all([schemaPermissions(),existingFunctions(),triggers(),policies()]);
    await assert.rejects(db.transaction(async tx=>{await tx.exec(usageMigration());throw Error('controlled rollback');}),/controlled rollback/);
    assert.equal((await read("select to_regclass('go_ai_private.usage_attempts')::text name"))[0].name,null);
    await db.transaction(tx=>tx.exec(usageMigration()));
    assert.deepEqual(await Promise.all(existingTables.map(table=>read(`select to_jsonb(t) row from ${table} t order by to_jsonb(t)::text`))),rowsBefore);
    assert.deepEqual(await read(`select c.oid,c.relname,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity from pg_class c
      where c.oid=any($1::oid[]) order by c.oid`,[ids]),relations);
    assert.deepEqual(await Promise.all([schemaPermissions(),existingFunctions(),triggers(),policies()]),snapshot);
    await act(OWNER);assert.deepEqual(await pilot('status'),budgetBefore);assert.deepEqual(await pilot('current'),proposalBefore);
    assert.equal((await rpc('report',filter)).totals.attempts,0);
    await act(A);assert.deepEqual((await read('select id,status from public.bookings')),[{id:booking,status:'CONFIRMED'}]);
    await act(B);assert.deepEqual(await read('select id from public.bookings'),[]);
    await db.exec('reset role;set role anon');await assert.rejects(()=>rpc('report',filter),/permission denied/);
  } finally {await db.close();}
});


test('enabling metering without the independently approved schema leaves the existing provider path intact and never calls new SQL',async()=>{
 const artifact=await build({entryPoints:['src/lib/aiUsage.ts'],bundle:true,format:'esm',platform:'node',write:false,external:['@replit/connectors-sdk']});
 const api=await import('data:text/javascript;base64,'+Buffer.from(artifact.outputFiles[0].text).toString('base64'));
 const before=process.env,original=globalThis.fetch;let calls=0;
 try {
  process.env={...before,GO_AI_USAGE_ENABLED:'true'};delete process.env.GO_AI_USAGE_SCHEMA_VERSION;
  globalThis.fetch=async target=>{assert.equal(target,'https://provider.invalid');calls++;return Response.json({status:'completed'});};
  assert.equal(api.aiUsageAvailable(),false);assert.equal(api.aiUsageRecording('production'),false);
  await api.fetchMeasuredAi('https://provider.invalid',{}, {authorization:'Bearer isolated',module:'central',model:'isolated'});
  assert.equal(calls,1);await assert.rejects(api.aiUsageControl('Bearer isolated','report',{}),/pending authorization/);assert.equal(calls,1);
 } finally {process.env=before;globalThis.fetch=original;}
});
