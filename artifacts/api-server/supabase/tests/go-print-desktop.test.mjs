import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,readdir,writeFile,rm,mkdir,copyFile} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import express from 'express';
import {localPrintPostgres} from '../../tests/helpers/go-print-native.mjs';
import * as f from '../../tests/helpers/go-print-fixture.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url)),hash=b=>createHash('sha256').update(b).digest('hex');
test('Windows DEMO installation, pairing and jobs use real temporary PostgreSQL and authenticated HTTP; no physical printing',async t=>{
 const folder=await mkdtemp(path.join(root,'.cache/go-print-desktop-sql-')),local=await localPrintPostgres(root),pool=local.pool;let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await local.stop();await rm(folder,{recursive:true,force:true});});
 await build({stdin:{contents:'export * from "./artifacts/api-server/src/go-print/index";',resolveDir:root,loader:'ts'},outfile:path.join(folder,'runtime.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'}});
 const m=await import(pathToFileURL(path.join(folder,'runtime.mjs')));
 await pool.query(await readFile(new URL('./go-print-bootstrap.sql',import.meta.url),'utf8'));
 for(const name of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>/^\d+_go_print_.*\.sql$/.test(n)).sort())await pool.query(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
 await pool.query('insert into auth.users(id) values($1),($2)',[f.ids.owner,f.ids.otherCustomer]);await pool.query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)',[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
 await pool.query("insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'desktop-a',true,'Europe/Madrid',30,7,100),($2,'desktop-b',true,'Europe/Madrid',30,7,100)",[f.ids.business,f.ids.otherBusiness]);
 const installer=path.join(folder,'setup.exe');await writeFile(installer,'MZ_SYNTHETIC_INSTALLER_BYTES');
 const store=new m.PrintDesktopStore(pool),owner={id:f.ids.owner,anonymous:false},desktop={store,origin:'http://127.0.0.1:5190',shopOrigin:'http://100.105.48.111:5185',installer};
 for(const name of ['redeem','createDemoJob','nextDemo','demoReport']){const original=store[name].bind(store);store[name]=async(...args)=>{try{return await original(...args);}catch(error){if(error.name!=='PrintRuleError'&&error.name!=='ZodError')console.error('Unexpected desktop test failure',name,error.code,error.message);throw error;}};}
 const app=express();app.use(express.json());app.use('/api/go-print',m.createPrintRouter({store,desktop,analyzer:m.unavailablePrintAnalyzer,storage:{async get(){assert.fail('DEMO must not fetch a customer file');}},resolveIdentity:async a=>a==='Bearer owner'?owner:a==='Bearer other'?{id:f.ids.otherCustomer,anonymous:false}:null}));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/go-print`,business=f.ids.business,prefix=`/businesses/${business}/desktop`;
 async function http(route,body,auth='owner',extra={}){const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),'Content-Type':'application/json',...extra.headers},...(body===undefined?{}:{body:JSON.stringify(body)}),...extra});const bytes=Buffer.from(await response.arrayBuffer());let value;try{value=JSON.parse(bytes.toString());}catch{value=bytes;}return {status:response.status,body:value,bytes};}
 let bootstrap,credential,agent,job,enrollmentDevice,firstCredential;
 await t.test('only company staff can download a single executable with a short-lived pairing grant',async()=>{
  assert.equal((await http(prefix+'/installer',{},null)).status,403);assert.equal((await http(prefix+'/installer',{},'other')).status,403);
  assert.equal((await http(prefix+'/installer',{},'owner',{headers:{Authorization:'Bearer owner','Content-Type':'application/json',Origin:'http://untrusted.invalid'}})).status,409);
  const response=await http(prefix+'/installer',{});assert.equal(response.status,200);assert.equal(response.bytes.subarray(0,2).toString(),'MZ');const magic=Buffer.from('GOPRINTBOOT1'),footerSize=4+magic.length;assert.equal(response.bytes.subarray(-magic.length).toString(),magic.toString());
  const length=response.bytes.readUInt32LE(response.bytes.length-footerSize);bootstrap=JSON.parse(response.bytes.subarray(-footerSize-length,-footerSize));assert.equal(bootstrap.business,business);assert.equal(bootstrap.shop_slug,'desktop-a');assert.ok(Date.parse(bootstrap.expires_at)>Date.now());assert.equal('token' in bootstrap,false);
 });
 await t.test('redemption creates one DEMO-only agent, is idempotent for the same device and rejects replay by another device',async()=>{
  credential=randomBytes(32).toString('base64url');firstCredential=credential;enrollmentDevice=randomUUID();const command={business,enrollment:bootstrap.enrollment,ticket:bootstrap.ticket,device:enrollmentDevice,token_hash:hash(credential),name:'SYNTHETIC WORKSTATION'};
  const redeemed=await http('/desktop/redeem',command,null);assert.equal(redeemed.status,200);agent=redeemed.body.id;assert.equal(redeemed.body.demo_only,true);assert.equal((await http('/desktop/redeem',command,null)).body.id,agent);
  assert.equal((await http('/desktop/redeem',{...command,device:randomUUID()},null)).status,403);
  const row=(await pool.query('select * from go_print_private.local_agents where id=$1',[agent])).rows[0];assert.equal(row.token_hash,hash(credential));assert.equal(row.demo_only,true);assert.equal(JSON.stringify(row).includes(credential),false);
 });
 const agentPrefix=`/businesses/${business}/agents/${agent}`;
 const agentHttp=(part,body)=>http(agentPrefix+part,body,null,{headers:{'Content-Type':'application/json','x-go-print-agent-token':credential}});
 const device={queue:'EXACT PHYSICAL TEST QUEUE',name:'SYNTHETIC PRINTER',model:'SYNTHETIC DRIVER',connection:'USB001',connection_kind:'usb',status:'None',online:null,formats:[{driver_id:'ISOA4',width_mm:210,height_mm:297}],colors:['Monochrome'],sides:['OneSided'],orientations:['Portrait'],media:['Plain'],bins:[],max_copies:1,error:null};
 await t.test('inventory is scoped; no printer is selected and DEMO starts disabled',async()=>{
  assert.equal((await agentHttp('/inventory',{devices:[device]})).status,200);const status=await http(prefix);assert.equal(status.status,200);assert.equal(status.body.agents.length,1);assert.deepEqual(status.body.agents[0].queues,[]);assert.equal(status.body.agents[0].demo_enabled,false);
  assert.equal((await http(`/businesses/${f.ids.otherBusiness}/agents/${agent}/inventory`,{devices:[device]},null,{headers:{'Content-Type':'application/json','x-go-print-agent-token':credential}})).status,401);
 });
 const command=()=>({agent_id:agent,queue:device.queue,kind:'test_page',request_key:randomUUID(),consent:true});
 await t.test('selection persists with optimistic version checks and enabling DEMO requires a known queue',async()=>{
  assert.equal((await http(prefix+'/jobs',command())).status,409);
  assert.equal((await http(prefix+'/agents/'+agent,{version:0,queues:['UNKNOWN'],demo_enabled:true},'owner',{method:'PUT'})).status,409);
  assert.equal((await http(prefix+'/agents/'+agent,{version:0,queues:[device.queue],demo_enabled:true},'owner',{method:'PUT'})).status,200);
  assert.equal((await http(prefix+'/agents/'+agent,{version:0,queues:[],demo_enabled:false},'owner',{method:'PUT'})).status,409);
  const restarted=new m.PrintDesktopStore(pool),status=await restarted.desktopStatus(business,owner);assert.equal(status.agents[0].demo_enabled,true);assert.deepEqual(status.agents[0].queues,[device.queue]);
 });
 await t.test('explicit consent and server-controlled fixtures prevent arbitrary documents and duplicate commands',async()=>{
  assert.equal((await http(prefix+'/jobs',{...command(),consent:false})).status,400);assert.equal((await http(prefix+'/jobs',{...command(),document_url:'file:///unknown.pdf'})).status,400);
  const c=command(),results=await Promise.all([http(prefix+'/jobs',c),http(prefix+'/jobs',c)]);assert.ok(results.every(r=>r.status===200));assert.equal(results[0].body.id,results[1].body.id);job=results[0].body.id;
  assert.equal((await http(prefix+'/jobs',command())).body.id,job);
 });
 let claimed;
 await t.test('claim is exclusive and customer document endpoints reject the DEMO credential',async()=>{
  const results=await Promise.all([agentHttp('/demo/next',{}),agentHttp('/demo/next',{})]);assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>r.body!==null).length,1);claimed=results.find(r=>r.body!==null).body;assert.equal(claimed.manifest.id,job);assert.equal(claimed.manifest.queue,device.queue);assert.equal((await agentHttp('/next',{})).body.code,'DEMO_CLIENT_DOCUMENTS_BLOCKED');
  assert.equal((await http(agentPrefix+'/jobs/'+randomUUID()+'/document',undefined,null,{headers:{'x-go-print-agent-token':credential,'x-go-print-lease':'a'.repeat(43)}})).body.code,'DEMO_CLIENT_DOCUMENTS_BLOCKED');
 });
 await t.test('queue acceptance is not completion; reports require a queue receipt and completion evidence',async()=>{
  assert.equal((await agentHttp('/demo/report',{id:job,state:'completed',spool_id:null,code:'WINDOWS_QUEUE_COMPLETED'})).status,400);
  assert.equal((await agentHttp('/demo/report',{id:job,state:'enqueued',spool_id:'17',code:null})).status,200);
  const invalidEvidence=await agentHttp('/demo/report',{id:job,state:'completed',spool_id:'17',code:'DIALOG_OPENED'});assert.equal(invalidEvidence.status,422);assert.equal(invalidEvidence.body.code,'INVALID_COMPLETION_EVIDENCE');
  assert.equal((await agentHttp('/demo/report',{id:job,state:'completed',spool_id:'17',code:'WINDOWS_QUEUE_COMPLETED'})).status,200);
  assert.equal((await agentHttp('/demo/report',{id:job,state:'completed',spool_id:'17',code:'WINDOWS_QUEUE_COMPLETED'})).status,200);
  assert.equal((await http(prefix)).body.jobs[0].state,'completed');
 });
 await t.test('the shop QR preserves its public link and PDF fixtures use a separate generated endpoint',async()=>{
  const qr=await http(prefix+'/jobs',{...command(),kind:'shop_qr'});assert.equal(qr.status,200);const next=await agentHttp('/demo/next',{});assert.equal(next.body.manifest.shop_url,'http://100.105.48.111:5185/imprimir/desktop-a');
  await agentHttp('/demo/report',{id:qr.body.id,state:'error',spool_id:null,code:'TEST_ONLY_NO_PHYSICAL_PRINT'});
  const pdf=await http(prefix+'/fixture.pdf');assert.equal(pdf.status,200);assert.equal(pdf.bytes.subarray(0,8).toString(),'%PDF-1.4');assert.equal((await http(prefix+'/fixture.pdf',undefined,'other')).status,403);
 });
 await t.test('cross-company listing and direct table access remain blocked',async()=>{
  assert.equal((await http(prefix,undefined,'other')).status,403);assert.equal((await http(prefix,undefined,null)).status,403);
  const client=await pool.connect();try{await client.query('begin');await client.query('set local role authenticated');await assert.rejects(client.query('select * from go_print_private.demo_print_jobs'));}finally{await client.query('rollback');client.release();}
 });
 await t.test('reinstallation keeps the same workstation and selections, rotates its credential and invalidates old grants',async()=>{
  const before=(await http(prefix)).body.agents[0],grant=await store.enrollment(business,owner,desktop.origin),nextCredential=randomBytes(32).toString('base64url');
  const response=await http('/desktop/redeem',{business,enrollment:grant.enrollment,ticket:grant.ticket,device:enrollmentDevice,token_hash:hash(nextCredential),name:'SYNTHETIC WORKSTATION'},null);assert.equal(response.status,200);assert.equal(response.body.id,agent);
  assert.equal((await agentHttp('/demo/next',{})).status,401);credential=nextCredential;assert.equal((await agentHttp('/demo/next',{})).status,200);
  const after=(await http(prefix)).body.agents;assert.equal(after.length,1);assert.deepEqual(after[0].queues,before.queues);assert.equal(after[0].demo_enabled,before.demo_enabled);
  assert.equal((await http('/desktop/redeem',{business,enrollment:bootstrap.enrollment,ticket:bootstrap.ticket,device:enrollmentDevice,token_hash:hash(firstCredential),name:'STALE INSTALLER'},null)).status,403);
 });
 await t.test('a pairing grant cannot outlive the original company permission',async()=>{
  const grant=await store.enrollment(business,owner,desktop.origin);await pool.query('update public.businesses set owner_id=$2 where id=$1',[business,f.ids.otherCustomer]);
  try{assert.equal((await http('/desktop/redeem',{business,enrollment:grant.enrollment,ticket:grant.ticket,device:randomUUID(),token_hash:hash('fixture'),name:'NOT AUTHORISED'},null)).status,403);}finally{await pool.query('update public.businesses set owner_id=$2 where id=$1',[business,f.ids.owner]);}
 });
 await t.test('lost contact and revocation never claim success or leave a queued test impossible to review',async()=>{
  const sent=await http(prefix+'/jobs',command());assert.equal(sent.status,200);await agentHttp('/demo/next',{});assert.equal((await agentHttp('/demo/report',{id:sent.body.id,state:'enqueued',spool_id:'18',code:null})).status,200);
  await pool.query("update go_print_private.local_agents set last_seen_at=now()-interval '2 minutes' where id=$1",[agent]);assert.equal((await http(prefix)).body.jobs.find(j=>j.id===sent.body.id).state,'uncertain');
  assert.equal((await http(prefix+'/agents/'+agent,{},'owner',{method:'DELETE'})).status,200);assert.equal((await agentHttp('/demo/report',{id:sent.body.id,state:'completed',spool_id:'18',code:'WINDOWS_QUEUE_COMPLETED'})).status,401);
  assert.equal((await http(prefix+'/jobs/'+sent.body.id+'/review',{confirmed:false})).status,422);assert.equal((await http(prefix+'/jobs/'+sent.body.id+'/review',{confirmed:true})).status,200);assert.equal((await http(prefix)).body.jobs.find(j=>j.id===sent.body.id).error_code,'OPERATOR_REVIEWED');
 });
 await t.test('expired installer grants fail and revocation stops agent access without altering orders',async()=>{
  const expired=await store.enrollment(business,owner,desktop.origin);await pool.query('update go_print_private.agent_enrollments set expires_at=now()-interval \'1 minute\' where id=$1',[expired.enrollment]);assert.equal((await http('/desktop/redeem',{business,enrollment:expired.enrollment,ticket:expired.ticket,device:randomUUID(),token_hash:hash('test'),name:'TEST'},null)).status,409);
  assert.equal((await http(prefix+'/agents/'+agent,{},'owner',{method:'DELETE'})).status,200);assert.equal((await agentHttp('/demo/next',{})).status,401);assert.equal(Number((await pool.query('select count(*) from public.print_orders')).rows[0].count),0);
 });
 let packageInfo;try{packageInfo=JSON.parse(await readFile(path.join(root,'artifacts/go-print-agent/dist/windows/installer-manifest.json'),'utf8'));}catch{}
 await t.test('the compiled Windows agent really pairs, reports installed queues and reconnects with the same protected identity after restart; no spool call',{skip:process.platform!=='win32'||!packageInfo?.payload_directory},async()=>{
  const home=path.join(folder,'installed-agent');await mkdir(path.join(home,'app'),{recursive:true});await mkdir(path.join(home,'runtime'));
  for(const name of ['GOImprimir.exe','app/agent.mjs','runtime/node.exe'])await copyFile(path.join(packageInfo.payload_directory,name),path.join(home,name));
  const host=path.join(home,'GOImprimir.exe'),origin=new URL(base).origin,grant=await store.enrollment(business,owner,origin),deviceId=randomUUID();
  const native=(operation,value)=>{const r=spawnSync(host,[operation],{input:JSON.stringify(value??{}),encoding:'utf8',windowsHide:true,timeout:15000});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  native('--credential-save',{bootstrap:grant,device:deviceId});let worker;
  const stop=async()=>{if(worker&&worker.exitCode===null){const closed=new Promise(r=>worker.once('exit',r));worker.kill();await closed;}};
  const start=()=>{worker=spawn(path.join(home,'runtime/node.exe'),[path.join(home,'app/agent.mjs'),'--installed'],{cwd:home,windowsHide:true,stdio:'ignore'});};
  const waitFor=async predicate=>{const deadline=Date.now()+15000;while(Date.now()<deadline){const value=await predicate();if(value)return value;assert.equal(worker.exitCode,null,'Installed agent exited before connecting');await new Promise(r=>setTimeout(r,250));}assert.fail('Installed agent did not reconnect to the real temporary API');};
  try{
   start();const connected=await waitFor(async()=>{const rows=(await store.desktopStatus(business,owner)).agents;return rows.find(a=>a.enabled&&a.inventory_at);});assert.ok(Array.isArray(connected.inventory));assert.equal(connected.demo_enabled,false);assert.deepEqual(connected.queues,[]);
   const protectedIdentity=native('--credential-read');assert.equal(protectedIdentity.credential.id,connected.id);assert.equal('bootstrap' in protectedIdentity,false);const firstSeen=new Date(connected.last_seen_at).getTime();await stop();
   start();const reconnected=await waitFor(async()=>{const a=(await store.desktopStatus(business,owner)).agents.find(a=>a.id===connected.id);return new Date(a.last_seen_at).getTime()>firstSeen?a:null;});assert.equal(reconnected.id,connected.id);assert.deepEqual(native('--credential-read'),protectedIdentity);assert.equal(Number((await pool.query('select count(*) from go_print_private.demo_print_jobs where agent_id=$1',[connected.id])).rows[0].count),0);
  }finally{await stop();}
 });
});
