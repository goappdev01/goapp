import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json')),ts=require('typescript');
const source=ts.transpileModule(readFileSync('src/routes/bookingNegotiation.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id='11111111-1111-4111-8111-111111111111',messageId='22222222-2222-4222-8222-222222222222';
function fixture(){
 const handlers=new Map(),calls=[],authCalls=[];let upstream=Response.json([]),authStatus=200,memberships=[],businessRows=[{id}],bookingRows=[{id}];
 const router={get:(p,...h)=>handlers.set('GET '+p,h),post:(p,...h)=>handlers.set('POST '+p,h)};
 const supabase={bearerHeader:v=>v?.startsWith('Bearer ')?{Authorization:v}:{},supabaseRequest:async(...args)=>{
  if(args[0]==='/auth/v1/user'){authCalls.push(args);return Response.json({id},{status:authStatus});}
  if(args[0].startsWith('/rest/v1/admin_memberships?'))return Response.json(memberships);
  calls.push(args);if(args[0].startsWith('/rest/v1/businesses?'))return Response.json(businessRows);
  if(args[0].startsWith('/rest/v1/bookings?'))return Response.json(bookingRows);
  if(upstream instanceof Error)throw upstream;return upstream;}};
 const policy={};vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/bookingGapPolicy.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:policy,require:name=>name==='./supabase'?supabase:require(name)});
 const admin={};
 const compile=file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const permissions={};
 vm.runInNewContext(compile('src/lib/adminPermissions.ts'),{exports:permissions});
 vm.runInNewContext(compile('src/middleware/requireAdmin.ts'),{exports:admin,URLSearchParams,require:name=>name==='../lib/supabase'?supabase:permissions});
 vm.runInNewContext(source,{exports:{},URLSearchParams,require(name){if(name==='express')return{Router:()=>router};if(name==='../lib/supabase')return supabase;if(name==='../lib/bookingGapPolicy')return policy;if(name==='../middleware/requireAdmin')return admin;return require(name);}});
 return{calls,authCalls,admin:()=>{memberships=[{user_id:id,active:true,level:'owner',permissions:[]}];},authStatus:n=>{authStatus=n;},businessRows:rows=>{businessRows=rows;},bookingRows:rows=>{bookingRows=rows;},reply:r=>{upstream=r;},async request(method,{auth='Bearer fictional',body,query={},bookingId=id,goAi,path}={}){
  const result={status:200};const res={locals:{},setHeader(){},status:n=>{result.status=n;return res;},type:()=>res,send:v=>{result.body=JSON.parse(v);return res;},json:v=>{result.body=JSON.parse(JSON.stringify(v));return res;}};
  const phases=handlers.get(path?method+' '+path:method==='GET'?'GET /booking-conversations':'POST /bookings/:bookingId/messages');
  const req={header:key=>key==='x-go-ai-communication'?goAi:auth,query,params:{bookingId},body};
  let work;await phases[0](req,res,()=>{work=phases[1](req,res);});await work;return result;
 }};
}
test('message routes require authentication and forward only caller JWT and canonical booking context',async()=>{
 const g=fixture();assert.equal((await g.request('GET',{auth:''})).status,401);assert.equal(g.calls.length,0);
 await g.request('GET',{query:{booking_id:id}});assert.equal(g.calls.length,1);assert.equal(g.calls[0][0],'/rest/v1/rpc/go_booking_conversations');assert.equal(g.calls[0][1].headers.Authorization,'Bearer fictional');assert.deepEqual(JSON.parse(g.calls[0][1].body),{p_booking_id:id});
});
test('POST rejects forged authors, recipients and malformed messages before the data layer',async()=>{
 for(const body of [{messageId,text:'Hello',senderId:'another-user'},{messageId,text:'Hello',recipientId:'another-company'},{messageId,text:''},{messageId:'not-an-id',text:'Hello'}]){const f=fixture();assert.equal((await f.request('POST',{body})).status,400);assert.equal(f.calls.length,0);}
 const f=fixture();f.reply(Response.json({id:'booking:'+id}));assert.equal((await f.request('POST',{body:{messageId,text:'Hello'}})).status,200);assert.deepEqual(JSON.parse(f.calls[0][1].body),{p_booking_id:id,p_message_id:messageId,p_text:'Hello'});
});
test('unavailable persistence and network failures report failure rather than simulated success',async()=>{
 const f=fixture();f.reply(Response.json({code:'PGRST202'},{status:404}));const missing=await f.request('GET');assert.equal(missing.status,501);assert.equal(missing.body.code,'GO_MESSAGES_UNAVAILABLE');
 f.reply(new Error('Do not expose private connection detail'));const unavailable=await f.request('POST',{body:{messageId,text:'Retain draft'}});assert.equal(unavailable.status,503);assert.ok(unavailable.body.error.includes('texto se conserva'));assert.ok(!JSON.stringify(unavailable).includes('private connection'));
});

test('message endpoints reject expired sessions before RPC and isolate selected personal/company inboxes',async()=>{
 const expired=fixture();expired.authStatus(401);
 assert.equal((await expired.request('POST',{body:{messageId,text:'Private'}})).status,401);assert.equal(expired.calls.length,0);
 const rows=[{id:'booking:'+id,bookingId:id,businessId:id},{id:'booking:'+messageId,bookingId:messageId,businessId:messageId}];
 const company=fixture();company.reply(Response.json(rows));
 const selected=await company.request('GET',{query:{scope:'business',business_id:id}});
 assert.equal(selected.status,200);assert.deepEqual(selected.body,[{...rows[0],inboxScope:'business:'+id}]);
 assert.equal(company.calls[0][0],'/rest/v1/rpc/go_booking_conversations');
 const denied=fixture();denied.reply(Response.json([]));
 assert.deepEqual((await denied.request('GET',{query:{scope:'business',business_id:id}})).body,[]);
 const personal=fixture();personal.reply(Response.json(rows));personal.bookingRows([{id:messageId}]);
 const own=await personal.request('GET',{query:{scope:'personal'}});assert.deepEqual(own.body,[{...rows[1],inboxScope:'personal'}]);
 assert.ok(personal.calls.at(-1)[0].includes('customer_id=eq.'+id));
 for(const query of [{scope:'business'},{business_id:id},{scope:'personal',business_id:id},{scope:['personal']}]){
  const invalid=fixture();assert.equal((await invalid.request('GET',{query})).status,400);assert.equal(invalid.calls.length,0);
 }
});

test('the GO IA request checks active ADMIN and still requires the personal customer inbox',async()=>{
 const f=fixture();
 const body={messageId,text:'Synthetic draft'};
 assert.equal((await f.request('GET',{goAi:'1',query:{scope:'personal'}})).status,403);
 assert.equal((await f.request('POST',{goAi:'1',body})).status,403);
 assert.equal(f.calls.length,0);
 f.admin();
 assert.equal((await f.request('GET',{goAi:'1',query:{scope:'business',business_id:id}})).status,403);
 f.bookingRows([]);
 assert.equal((await f.request('POST',{goAi:'1',body})).status,403);
 assert.equal(f.calls.some(args=>args[0].includes('go_send_booking_message')),false);
 f.bookingRows([{id}]);f.reply(Response.json({id:'booking:'+id}));
 assert.equal((await f.request('POST',{goAi:'1',body})).status,200);
 assert.equal(f.calls.at(-1)[0],'/rest/v1/rpc/go_send_booking_message');
 f.reply(Response.json([{id,customer_id:id},{id:messageId,customer_id:messageId}]));
 const receipts=await f.request('GET',{goAi:'1',path:'/bookings',query:{negotiation:'1'}});
 assert.deepEqual(receipts.body,[{id,customer_id:id}]);
 const approval=await f.request('POST',{goAi:'1',path:'/bookings/:bookingId/change',
  body:{operation:'accept',proposalId:messageId,expectedRevision:2,acceptFinancialTerms:true}});
 assert.equal(approval.status,400);
 assert.equal(f.calls.some(args=>args[0].includes('go_negotiate_booking_selection')),false);
});
