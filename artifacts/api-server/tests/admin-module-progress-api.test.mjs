import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import {createServer} from 'node:http';
const require=createRequire(import.meta.url),ts=require('../node_modules/../../go-app-mobile/node_modules/typescript');
function compiled(file,modules){const context={exports:{},URLSearchParams,process,AbortSignal,fetch:(...args)=>globalThis.fetch(...args),require:modules};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,context);return context.exports;}

test('published route contract requires live ADMIN and development permission; validates all writes and reports failures without false success',async()=>{
 const shared={};const sharedLoad=name=>shared[name]??=compiled('../../lib/api-zod/src/'+name+'.ts',n=>n==='zod'?require('zod'):sharedLoad(n.slice(2)));
 const contract={...sharedLoad('admin-module-catalogue'),...sharedLoad('admin-module-progress')};
 const loaded={};const sourceLoad=file=>loaded[file]??=compiled(file,n=>n==='@workspace/api-zod'?contract:n.startsWith('.')?sourceLoad(path.resolve(path.dirname(file),n+'.ts')):require(n));
 const {requireAdmin}=sourceLoad(path.resolve('src/middleware/requireAdmin.ts')),{registerAdminModuleProgress}=sourceLoad(path.resolve('src/routes/adminModuleProgress.ts'));
 // Native loopback dispatch exercises the actual route handlers/middleware without installing a second server stack.
 const routes=[],router={get:(pattern,...handlers)=>routes.push({method:'GET',pattern,handlers}),put:(pattern,...handlers)=>routes.push({method:'PUT',pattern,handlers})};registerAdminModuleProgress(router);
 const server=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;const url=new URL(req.url,'http://local');
  const suffix=url.pathname.replace('/api/supabase/admin',''),parts=suffix.split('/');const route=routes.find(route=>route.method===req.method&&route.pattern.split('/').length===parts.length&&route.pattern.split('/').every((part,i)=>part.startsWith(':')||part===parts[i]));
  if(!route){res.statusCode=404;res.end();return;}const params={};route.pattern.split('/').forEach((part,i)=>{if(part.startsWith(':'))params[part.slice(1)]=parts[i];});
  const request={header:name=>req.headers[name.toLowerCase()],params,body:body?JSON.parse(body):undefined};const response={locals:{},setHeader:(...args)=>res.setHeader(...args),status(code){res.statusCode=code;return this;},json(value){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));}};
  const handlers=[requireAdmin,...route.handlers];let index=0;const next=()=>{const handler=handlers[index++];if(handler)void handler(request,response,next);};next();
 });server.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const originalFetch=globalThis.fetch,oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_PUBLISHABLE_KEY;
 process.env.SUPABASE_URL='https://module-progress-test.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='test-only';
 const user='11111111-1111-4111-8111-111111111111';let member=null,authStatus=200,rpcError=null,rpcCalls=0;
 const inventory=JSON.parse(await readFile('../../docs/development/admin-modules/inventory.v1.json','utf8'));
 let record={module_key:'reservas',assessment:inventory.find(m=>m.key==='reservas').assessment,revision:0,updated_at:new Date().toISOString(),updated_by:null};
 globalThis.fetch=async(url,init={})=>{
  if(!String(url).startsWith('https://module-progress-test.invalid'))return originalFetch(url,init);
  assert.equal(init.headers.Authorization,'Bearer test-only');const u=new URL(url);
  if(u.pathname==='/auth/v1/user')return Response.json({id:user,user_metadata:{role:'admin'}},{status:authStatus});
  if(u.pathname==='/rest/v1/admin_memberships')return Response.json(member?[member]:[]);
  if(u.pathname==='/rest/v1/admin_module_progress')return Response.json([record]);
  if(u.pathname==='/rest/v1/admin_module_progress_history')return Response.json([]);
  if(u.pathname==='/rest/v1/rpc/go_admin_module_progress_set'){
   rpcCalls++;if(rpcError)return Response.json({code:rpcError,message:'private upstream detail'},{status:400});const body=JSON.parse(init.body);
   assert.equal(body.p_module_key,'reservas');assert.equal(body.p_expected_revision,record.revision);assert.ok(body.p_request_id);
   record={...record,assessment:body.p_assessment,revision:record.revision+1,updated_by:user};return Response.json(record);
  }
  throw Error('Unexpected source '+u.pathname);
 };
 const call=(suffix='',method='GET',body,token='test-only')=>originalFetch(`http://127.0.0.1:${server.address().port}/api/supabase/admin/module-progress${suffix}`,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const body=()=>({assessment:{...structuredClone(record.assessment),percent:7,basis:'estimated'},expectedRevision:record.revision,requestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
 try{
  assert.equal((await call('', 'GET',null,null)).status,401);assert.equal((await call()).status,403);
  member={user_id:user,level:'owner',permissions:[],active:true};let response=await call();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.json()).records[0].assessment.percent,null);
  assert.equal((await call('/unknown/history')).status,404);assert.equal((await call('/reservas/history')).status,200);
  for(const bad of [{...body(),extra:'unsafe'}, {...body(),assessment:{...body().assessment,percent:101}}, {...body(),assessment:{...body().assessment,percent:7,commerciallyVisible:true}}])assert.equal((await call('/reservas','PUT',bad)).status,400);
  assert.equal(rpcCalls,0);response=await call('/reservas','PUT',body());assert.equal(response.status,200);assert.equal((await response.json()).record.assessment.percent,7);assert.equal(rpcCalls,1);
  member={user_id:user,level:'technical',permissions:['admin.access'],active:true};assert.equal((await call()).status,200);assert.equal((await call('/reservas','PUT',body())).status,403);assert.equal(rpcCalls,1);
  member.permissions.push('development');rpcError='40001';response=await call('/reservas','PUT',body());assert.equal(response.status,409);assert.ok(!(await response.text()).includes('private upstream'));
  rpcError='42501';assert.equal((await call('/reservas','PUT',body())).status,403);rpcError='XX000';assert.equal((await call('/reservas','PUT',body())).status,503);
  member.active=false;assert.equal((await call()).status,403);member.active=true;authStatus=401;assert.equal((await call()).status,401);
 }finally{globalThis.fetch=originalFetch;if(oldUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=oldKey;await new Promise(resolve=>server.close(resolve));}
});
