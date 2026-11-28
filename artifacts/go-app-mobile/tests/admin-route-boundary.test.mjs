import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const c={exports:{},URLSearchParams,require:n=>{if(n in imports)return imports[n];throw Error(n);}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,c);return c.exports;}

test('real ADMIN middleware protects direct HTTP paths and operations against missing/expired sessions, forged roles and revoked memberships',async()=>{
 const permissions=load('../api-server/src/lib/adminPermissions.ts');
 let user=null,membership=null,authStatus=200,writes=0,offline=false;
 const {requireAdmin}=load('../api-server/src/middleware/requireAdmin.ts',{
  '../lib/adminPermissions':permissions,'../lib/supabase':{bearerHeader:token=>({Authorization:token}),supabaseRequest:async path=>{
   if(offline)throw Error('network unavailable');
   if(path==='/auth/v1/user')return Response.json(user??{},{status:authStatus});
   const url=new URL('https://test.invalid'+path);assert.equal(url.pathname,'/rest/v1/admin_memberships');assert.equal(url.searchParams.get('user_id'),'eq.account-A');
   return Response.json(membership?[membership]:[]);
  }}});
 const server=createServer((req,res)=>{
  const wrapped={locals:{},setHeader:(...args)=>res.setHeader(...args),status(code){res.statusCode=code;return this;},json(body){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));}};
  res.locals={};void requireAdmin({header:name=>req.headers[name.toLowerCase()]},wrapped,()=>{
   if(req.method==='POST')writes++;wrapped.json({allowed:true});
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const call=(method='GET',token='test-only')=>fetch(`http://127.0.0.1:${server.address().port}/api/supabase/admin/direct-link`,{method,headers:token?{Authorization:'Bearer '+token}:{}});
 try{
  assert.equal((await call('GET',null)).status,401);
  for(const role of ['usuario','empresa','admin']){user={id:'account-A',user_metadata:{role}};membership=null;assert.equal((await call()).status,403);assert.equal((await call('POST')).status,403);}
  membership={user_id:'account-A',level:'owner',permissions:[],active:true};assert.equal((await call()).status,200);
  assert.equal((await call('POST')).status,200);assert.equal(writes,1);
  membership.active=false;assert.equal((await call('POST')).status,403);assert.equal(writes,1);
  membership.active=true;authStatus=401;assert.equal((await call()).status,401);assert.equal((await call('POST')).status,401);
  authStatus=200;membership.user_id='account-B';assert.equal((await call()).status,403);
  membership.user_id='account-A';offline=true;assert.equal((await call()).status,502);assert.equal(writes,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
