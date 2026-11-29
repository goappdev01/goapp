import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const req=createRequire(path.join(process.cwd(),'package.json')), ts=req('typescript');
const zod=createRequire(path.resolve('../../lib/api-zod/package.json'))('zod');
function load(file,imports){const scope={exports:{},console,URLSearchParams,Error,Buffer,structuredClone,process:{env:{SUPABASE_URL:"https://supabase.invalid"}},require:name=>{if(name in imports)return imports[name];throw Error(name)}};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,scope);return scope.exports;}
const contract={...load('../../lib/api-zod/src/go-boards.ts',{zod}),...load('../../lib/api-zod/src/go-board-actions.ts',{zod})};
const commands=load('src/lib/boardCommands.ts',{'node:crypto':req('node:crypto'),'@workspace/api-zod':contract});
const owner='11111111-1111-4111-8111-111111111111',board='22222222-2222-4222-8222-222222222222';
function fixture(){
  const common=[],routes=[],calls=[];let member=true,upstreamStatus=200,upstreamCode='';
  const router={use:(...handlers)=>common.push(...handlers),...Object.fromEntries(['get','put','post','delete'].map(method=>[method,(path,...handlers)=>routes.push({method,path,handlers})]))};
  const provider={bearerHeader:a=>({Authorization:a}),supabaseRequest:async(path,init)=>{
    calls.push({path,init});if(path==='/auth/v1/user')return Response.json({id:owner,user_metadata:{role:'admin'}});
    if(path.startsWith('/rest/v1/admin_memberships'))return Response.json(member?[{user_id:owner,level:'owner',permissions:[],active:true}]:[]);
    if(upstreamStatus!==200)return Response.json({code:upstreamCode},{status:upstreamStatus});
    if(path.includes('/rpc/go_board_save')){const body=JSON.parse(init.body);return Response.json({...body.p_document,version:body.p_expected+1});}
    return Response.json([]);
  },supabaseStorageRequest:async(path,authorization,init={})=>{calls.push({path,authorization,init,storage:true});return Response.json(path.includes('/object/sign/')?{signedURL:path.replace('/storage/v1','')+'?token=short-lived-fixture'}:{Key:path});}};
  const permissions=load('src/lib/adminPermissions.ts',{});
  const admin=load('src/middleware/requireAdmin.ts',{'../lib/supabase':provider,'../lib/adminPermissions':permissions});
  load('src/routes/boards.ts',{'node:crypto':req('node:crypto'),'../lib/boardCommands':commands,'express':{Router:()=>router},'@workspace/api-zod':contract,'../middleware/requireAdmin':admin,'../lib/supabase':provider});
  async function call(method,path,{headers={},body,query={},params={id:board}}={}){
    const request={header:name=>headers[name.toLowerCase()],body,query,params};
    const response={locals:{},statusCode:200,setHeader(){},status(code){this.statusCode=code;return this;},json(value){this.body=value;this.done=true;return this;}};
    const route=routes.find(r=>r.method===method&&r.path===path);assert.ok(route);
    for(const fn of [...common,...route.handlers]){let next=false;await fn(request,response,()=>{next=true;});if(!next)break;}
    return response;
  }
  return{call,calls,setMember:v=>{member=v},fail:(status,code)=>{upstreamStatus=status;upstreamCode=code}};
}
const headers={authorization:'Bearer fictional-token','x-go-context':'ADMIN'};
test('every board operation requires live ADMIN membership and explicit ADMIN context',async()=>{
  for(const [method,path] of [['get','/'],['get','/calendar'],['get','/:id'],['put','/:id'],['post','/transfer'],['delete','/:id'],['post','/sync'],['get','/preferences'],['put','/preferences'],['get','/trash'],['get','/roadmap'],['post','/roadmap'],['post','/import'],['get','/media'],['post','/media'],['get','/:id/history'],['post','/actions/prepare'],['post','/actions/:operation']]){
    const f=fixture();assert.equal((await f.call(method,path)).statusCode,401);
    f.setMember(false);assert.equal((await f.call(method,path,{headers})).statusCode,403);
    assert.equal(f.calls.some(c=>c.path.includes('go_board')),false);
  }
  for(const context of ['USER','BUSINESS','']){const f=fixture();assert.equal((await f.call('get','/',{headers:{...headers,'x-go-context':context}})).statusCode,403);}
});
test('list pagination is bounded and all data queries retain caller identity',async()=>{
  const f=fixture();assert.equal((await f.call('get','/',{headers,query:{offset:30,archived:'all',search:'Proyecto'}})).statusCode,200);
  const call=f.calls.at(-1),url=new URL('http://test.invalid'+call.path);assert.equal(url.searchParams.get('limit'),'30');
  assert.equal(url.searchParams.get('offset'),'30');assert.equal(url.searchParams.get('owner_user_id'),'eq.'+owner);assert.equal(call.init.headers.Authorization,'Bearer fictional-token');
});
test('save rejects foreign ownership and preserves CAS revisions',async()=>{
  const f=fixture(),body={id:board,ownerUserId:owner,profile:'ADMIN',name:'Trabajo',description:'',cover:null,archived:false,position:1,version:0,columns:[],cards:[],view:'columns',anchorDate:'2026-10-24'};
  assert.equal((await f.call('put','/:id',{headers,body:{...body,ownerUserId:board}})).statusCode,400);
  const response=await f.call('put','/:id',{headers,body});assert.equal(response.statusCode,200);assert.equal(response.body.version,1);
  const sent=JSON.parse(f.calls.at(-1).init.body);assert.equal(sent.p_expected,0);assert.equal(sent.p_document.ownerUserId,owner);
});
test('version conflicts remain 409; provider outage is 503 and deletes require confirmation',async()=>{
  const f=fixture();f.fail(409,'PT409');assert.equal((await f.call('get','/',{headers})).statusCode,409);
  f.fail(500,'XX000');assert.equal((await f.call('get','/',{headers})).statusCode,503);
  assert.equal((await f.call('delete','/:id',{headers,query:{version:1}})).statusCode,400);
});
test('sync validates version inventories; transfer carries the exact column position and privileged routes need explicit review',async()=>{
 const f=fixture();assert.equal((await f.call('post','/sync',{headers,body:{known:{[board]:1}}})).statusCode,200);
 assert.deepEqual(JSON.parse(f.calls.at(-1).init.body),{p_known:{[board]:1}});
 assert.equal((await f.call('post','/sync',{headers,body:{known:{'bad-id':1}}})).statusCode,400);
 const target='33333333-3333-4333-8333-333333333333';
 assert.equal((await f.call('post','/transfer',{headers,body:{source:board,target,task:'stable-task',column:target,sourceVersion:3,targetVersion:8,position:2}})).statusCode,200);
 assert.equal(JSON.parse(f.calls.at(-1).init.body).p_position,2);
 for(const path of ['/roadmap','/import','/actions/prepare','/actions/:operation'])assert.equal((await f.call('post',path,{headers,body:{}})).statusCode,400);
});
test('gallery uploads use verified image bytes and a stable private reference; other users paths and fake image formats are rejected',async()=>{
 const f=fixture(),image='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0,0,0]).toString('base64');
 const first=await f.call('post','/media',{headers,body:{boardId:board,image}}),second=await f.call('post','/media',{headers,body:{boardId:board,image}});
 assert.equal(first.statusCode,200);assert.equal(second.body.reference,first.body.reference);assert.match(first.body.reference,new RegExp('^go-board-media:'+owner+'/'+board+'/'));
 assert.equal((await f.call('post','/media',{headers,body:{boardId:board,image:'data:image/jpeg;base64,YQ=='}})).statusCode,400);
 assert.equal((await f.call('get','/media',{headers,query:{path:`${board}/${board}/${board}.png`}})).statusCode,400);
 const resolved=await f.call('get','/media',{headers,query:{path:first.body.reference.slice(15)}});assert.equal(resolved.statusCode,200);assert.match(resolved.body.url,/^https:\/\/supabase.invalid\/storage\/v1\/object\/sign\/go-board-media\//);
 assert.equal(f.calls.filter(c=>c.storage).every(c=>c.authorization===headers.authorization),true);
});
