import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const dir=await mkdtemp(path.join(root,'.cache/go-print-accounts-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({entryPoints:[path.join(root,'artifacts/api-server/src/go-print/accounts-router.ts')],outfile:path.join(dir,'account.mjs'),bundle:true,platform:'node',format:'esm',packages:'external',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')}});
const {createPrintAccountsRouter}=await import(pathToFileURL(path.join(dir,'account.mjs')));
const alice='11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',bob='22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb',business='33333333-cccc-4ccc-8ccc-cccccccccccc';
async function fixture(t,options={}) {
 const calls=[],db=[];
 const transport=async(p,init={})=>{
  calls.push({p,...init});
  const body=init.body?JSON.parse(init.body):{};
  if(p==='/auth/v1/settings')return Response.json({disable_signup:false,mailer_autoconfirm:options.autoconfirm??false});
  if(p.startsWith('/auth/v1/signup'))return body.email==='existing@example.invalid'?Response.json({code:'user_already_exists'},{status:422}):Response.json({id:alice,email_confirmed_at:null});
  if(p.includes('grant_type=password'))return body.password==='correct-password'?Response.json({access_token:options.loginToken??'alice',refresh_token:'refresh-alice'}):Response.json({error:'secret: user does not exist'},{status:400});
  if(p.includes('grant_type=refresh_token'))return Response.json({access_token:options.refreshToken??'bob',refresh_token:'refresh-bob'});
  if(p==='/auth/v1/user' && init.method!=='PUT'){
   const who=init.headers?.Authorization;
   if(!['Bearer alice','Bearer bob','Bearer unverified','Bearer anonymous'].includes(who))return Response.json({}, {status:401});
   return Response.json({id:who==='Bearer bob'?bob:alice,email:'private@example.invalid',email_confirmed_at:who==='Bearer unverified'?null:'2026-10-18T00:00:00Z',is_anonymous:who==='Bearer anonymous',user_metadata:{role:'admin'}});
  }
  if(p.startsWith('/auth/v1/recover'))return Response.json({}, {status:body.email==='existing@example.invalid'?200:400});
  if(p.startsWith('/auth/v1/logout'))return new Response(null,{status:204});
  if(p==='/auth/v1/user' && init.method==='PUT')return Response.json({id:alice});
  if(p==='/rest/v1/rpc/submit_business_verification')return Response.json([{id:business,owner_id:alice,verified:false,name:'Fictional test business'}]);
  if(p.startsWith('/rest/v1/businesses?'))return Response.json([{id:business,owner_id:options.foreignBusiness?bob:alice,name:'Test',verified:false}]);
  throw Error('Unexpected provider path '+p);
 };
 const store={accountHistory:async(identity,offset)=>{db.push({identity,offset});return {orders:[{id:identity.id}],next_offset:null};},enrollShop:async(identity,id,slug)=>{db.push({identity,id,slug});throw Error('Company is not authorised');}};
 const app=express();app.use(express.json());app.use('/accounts',createPrintAccountsRouter(()=>store,{enabled:options.enabled??true,redirectUrl:'https://print.example.invalid/imprimir/cuenta',transport}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const send=async(p,body,token)=>{
  const r=await fetch(`http://127.0.0.1:${server.address().port}/accounts${p}`,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,body:await r.json().catch(()=>null),headers:r.headers};
 };
 return {send,calls,db};
}
test('unconfigured account services fail closed without contacting Auth or faking email verification',async t=>{
 const f=await fixture(t,{enabled:false});assert.deepEqual((await f.send('/capabilities')).body,{accounts:false,registration:false,recovery:false,email_delivery_verified:false});
 assert.equal((await f.send('/register',{email:'test@example.invalid'})).status,503);assert.equal(f.calls.length,0);
});
test('register uses existing Auth, requires confirmation, and never accepts privileged roles',async t=>{
 const f=await fixture(t);const data={email:'new@example.invalid',password:'correct-password',full_name:'Synthetic test',kind:'professional'};
 assert.equal((await f.send('/register',{...data,role:'admin'})).status,400);
 const r=await f.send('/register',data);assert.equal(r.status,202);assert.deepEqual(r.body,{status:'check_email'});
 const signup=f.calls.find(c=>c.p.includes('/signup'));assert.equal(JSON.parse(signup.body).data.role,'usuario');assert.equal(new URL(new URL(signup.p,'https://auth.example.invalid').searchParams.get('redirect_to')).searchParams.get('empresa'),'1');assert.equal(f.db.length,0);assert.doesNotMatch(JSON.stringify(r.body),/token|id|admin/);
});
test('new and existing registrations receive the same neutral response',async t=>{
 const f=await fixture(t);const data={password:'correct-password',full_name:'Test',kind:'customer'};
 assert.deepEqual(await f.send('/register',{...data,email:'new@example.invalid'}).then(r=>[r.status,r.body]),await f.send('/register',{...data,email:'existing@example.invalid'}).then(r=>[r.status,r.body]));
});
test('disabled email confirmation cannot yield a successful registration',async t=>{
 const f=await fixture(t,{autoconfirm:true});assert.equal((await f.send('/register',{email:'new@example.invalid',password:'correct-password',full_name:'Test',kind:'customer'})).status,503);assert.equal(f.calls.some(c=>c.p.includes('/signup')),false);
});
test('unverified email, anonymous identities and expired tokens cannot read personal history',async t=>{
 const f=await fixture(t);for(const token of [undefined,'unverified','anonymous','expired'])assert.equal((await f.send('/orders',undefined,token)).status,401);assert.equal(f.db.length,0);
});
test('history uses only the server-verified identity, including a user change and forged filters',async t=>{
 const f=await fixture(t);assert.deepEqual((await f.send('/orders?customer_id='+bob,undefined,'alice')).body.orders,[{id:alice}]);assert.deepEqual((await f.send('/orders',undefined,'bob')).body.orders,[{id:bob}]);assert.equal(f.db[0].identity.id,alice);
 assert.equal((await f.send('/orders?offset=-1',undefined,'alice')).status,400);
});
test('login errors are neutral, and verification is checked before returning any session',async t=>{
 const f=await fixture(t);const fail=await f.send('/login',{email:'unknown@example.invalid',password:'incorrect'});assert.equal(fail.status,401);assert.deepEqual(fail.body,{code:'ACCOUNT_ACCESS_FAILED'});
 const success=await f.send('/login',{email:'test@example.invalid',password:'correct-password'});assert.equal(success.status,200);assert.equal(success.body.user.id,alice);assert.doesNotMatch(JSON.stringify(success.body),/user_metadata|admin|business/);
});
test('business enrollment uses the existing RPC and leaves the company unverified',async t=>{
 const f=await fixture(t);const data={legal_name:'Test company',tax_id:'SYNTHETIC-ONLY',address:'Test location',trading_name:'Test'};
 assert.equal((await f.send('/businesses',{...data,verified:true,owner_id:bob},'alice')).status,400);
 const r=await f.send('/businesses',data,'alice');assert.equal(r.status,201);assert.equal(r.body.status,'pending_verification');assert.equal(f.db.length,0);
 assert.equal((await f.send('/shops',{business_id:business,slug:'synthetic-shop'},'alice')).status,503);
});
test('password recovery cannot enumerate registered addresses and logout calls the same provider',async t=>{
 const f=await fixture(t);const state='a'.repeat(43);assert.deepEqual((await f.send('/recover',{email:'existing@example.invalid',state})).body,(await f.send('/recover',{email:'absent@example.invalid',state})).body);
 assert.equal((await f.send('/recover',{email:'absent@example.invalid'})).status,400);
 const recovery=f.calls.find(c=>c.p.startsWith('/auth/v1/recover'));const redirect=new URL(new URL(recovery.p,'https://auth.example.invalid').searchParams.get('redirect_to'));
 assert.equal(redirect.origin,'https://print.example.invalid');assert.equal(redirect.searchParams.get('recovery_state'),state);assert.deepEqual(JSON.parse(recovery.body),{email:'existing@example.invalid'});
 assert.equal((await f.send('/logout',{},'alice')).status,204);assert.ok(f.calls.some(c=>c.p==='/auth/v1/logout?scope=local'));
});

test('login and refresh never publish an unverified, anonymous or expired provider session',async t=>{
 for(const token of ['unverified','anonymous','expired']){
  const f=await fixture(t,{loginToken:token,refreshToken:token});
  const login=await f.send('/login',{email:'test@example.invalid',password:'correct-password'});
  const refresh=await f.send('/refresh',{refresh_token:'synthetic-refresh'});
  for(const response of [login,refresh]){assert.equal(response.status,401);assert.deepEqual(response.body,{code:'ACCOUNT_ACCESS_FAILED'});}
 }
 const f=await fixture(t);const refreshed=await f.send('/refresh',{refresh_token:'synthetic-refresh'});assert.equal(refreshed.status,200);assert.equal(refreshed.body.user.id,bob);
});

test('password update requires a verified caller and validates the password without accepting another user',async t=>{
 const f=await fixture(t);
 for(const token of [undefined,'unverified','anonymous','expired'])assert.equal((await f.send('/password',{password:'synthetic-new-password'},token)).status,401);
 assert.equal((await f.send('/password',{password:'short'},'alice')).status,400);
 assert.equal((await f.send('/password',{password:'synthetic-new-password',user_id:bob},'alice')).status,400);
 assert.equal(f.calls.some(c=>c.method==='PUT'),false);
 assert.equal((await f.send('/password',{password:'synthetic-new-password'},'alice')).status,200);
 const change=f.calls.find(c=>c.method==='PUT');assert.equal(change.headers.Authorization,'Bearer alice');assert.deepEqual(JSON.parse(change.body),{password:'synthetic-new-password'});
});

test('business discovery is restricted to the verified owner and rejects foreign rows even if the provider returned them',async t=>{
 const f=await fixture(t);const listed=await f.send('/businesses',undefined,'alice');assert.equal(listed.status,200);assert.equal(listed.body[0].verified,false);
 const query=new URL(f.calls.find(c=>c.p.startsWith('/rest/v1/businesses?')).p,'https://auth.example.invalid');assert.equal(query.searchParams.get('owner_id'),'eq.'+alice);
 assert.doesNotMatch(JSON.stringify(listed.body),/owner_id|token|role/);
 const foreign=await fixture(t,{foreignBusiness:true});assert.equal((await foreign.send('/businesses',undefined,'alice')).status,503);
});
test('authentication attempts are rate-limited without echoing credentials',async t=>{
 const f=await fixture(t);let r;for(let i=0;i<22;i++)r=await f.send('/login',{email:'target@example.invalid',password:'incorrect'});
 assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'600');assert.doesNotMatch(JSON.stringify(r.body),/target|incorrect/);
});
