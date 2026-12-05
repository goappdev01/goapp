import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import path from 'node:path';
const req=createRequire(path.join(process.cwd(),'package.json')),ts=req('typescript');
const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',company='33333333-3333-4333-8333-333333333333';
const source='demo_business_'+user+'_'+company;
const json=(value,status=200)=>({ok:status>=200&&status<300,status,json:async()=>value});
function fixture({ownerDocument=true,verifiedBusiness=false,documentFailure=0,unexpectedDocument=false,rpcReply}={}){
 const routes=new Map(),calls=[];const router={};for(const method of ['get','put','post','patch','delete'])router[method]=(route,...handlers)=>routes.set(method+':'+route,handlers.at(-1));
 const transport=async(route,init={})=>{
  calls.push({route,init});
  if(route==='/rest/v1/rpc/go_booking_calendar_business')return rpcReply??json({code:'PGRST202'},404);
  if(route==='/auth/v1/user')return json({id:user});
  if(route.startsWith('/rest/v1/businesses?'))return json(verifiedBusiness?[{id:company,name:'Synthetic business',timezone:'Europe/Madrid'}]:[]);
  if(route.startsWith('/rest/v1/business_settings?'))return json([]);
  if(route.startsWith('/rest/v1/go_owner_business_documents?')){
   if(documentFailure)return json({code:'Unavailable'},documentFailure);
   return json(ownerDocument?[{document_key:unexpectedDocument?other:new URLSearchParams(route.split('?')[1]).get('document_key').slice(3)}]:[]);
  }
  if(route.startsWith('/rest/v1/services?')||route.startsWith('/rest/v1/staff?'))return json([]);
  throw Error('Forbidden network route '+route);
 };
 const output={status:200,body:null,headers:{}};
 const res={setHeader:(k,v)=>output.headers[k]=v,status:s=>{output.status=s;return res;},json:b=>{output.body=b;return res;}};
 const exports={};const code=ts.transpileModule(fs.readFileSync('artifacts/api-server/src/routes/bookingCalendar.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{exports,URLSearchParams,Intl,Date,console,require:key=>{
  if(key==='express')return{Router:()=>router};
  if(key==='../lib/supabase')return{bearerHeader:header=>({Authorization:header??''}),supabaseRequest:transport};
  throw Error('Forbidden dependency '+key);
 }});
 return{calls,output,request:async(value=source,authorization='Bearer synthetic-test-token')=>{
  await routes.get('get:/booking-calendar-business')({query:{source_id:value},header:()=>authorization},res);return output;
 }};
}
test('owned, unlinked durable document is classified as historical read, not backend incompatibility',async()=>{
 const f=fixture(),result=await f.request();assert.equal(result.status,404);assert.equal(result.body.code,'BOOKING_CALENDAR_BUSINESS_NOT_LINKED');
 const document=f.calls.find(c=>c.route.startsWith('/rest/v1/go_owner_business_documents?')),query=new URLSearchParams(document.route.split('?')[1]);
 assert.equal(query.get('owner_id'),'eq.'+user);assert.equal(query.get('document_key'),'eq.'+company);assert.equal(query.get('select'),'document_key');
 assert.ok(f.calls.every(c=>!c.init.method||c.init.method==='GET'||c.route==='/rest/v1/rpc/go_booking_calendar_business'));
 assert.equal(result.body.bookingAuthority,undefined);assert.equal(result.headers['Cache-Control'],'no-store');
});
test('legacy owner document receives the same safe classification',async()=>{
 const f=fixture(),result=await f.request('demo_business_'+user);assert.equal(result.status,404);
 assert.ok(f.calls.some(c=>c.route.includes('document_key=eq.legacy')));
});
test('another owner source never reads the private document and stays unavailable',async()=>{
 const f=fixture(),result=await f.request('demo_business_'+other+'_'+company);assert.equal(result.status,501);
 assert.equal(f.calls.some(c=>c.route.includes('go_owner_business_documents')),false);
});
test('a missing owner document remains an explicit failure, never invented as saved history',async()=>{
 const f=fixture({ownerDocument:false}),result=await f.request();assert.equal(result.status,501);assert.equal(result.body.code,'BOOKING_CALENDAR_LINK_UNAVAILABLE');
});
test('storage/permission errors and malformed acknowledgements are not hidden by historical fallback',async()=>{
 for(const patch of [{documentFailure:503},{documentFailure:403},{unexpectedDocument:true}]){
  const f=fixture(patch),result=await f.request();assert.ok([403,503].includes(result.status));assert.notEqual(result.body.code,'BOOKING_CALENDAR_BUSINESS_NOT_LINKED');
 }
});
test('missing authentication returns 401 without requesting database data',async()=>{
 const f=fixture(),result=await f.request(source,'');assert.equal(result.status,401);assert.equal(f.calls.length,0);
});
test('the existing canonical owned-business read still returns its source and no booking write authority',async()=>{
 const f=fixture({verifiedBusiness:true}),result=await f.request(company);assert.equal(result.status,200);assert.equal(result.body.businessId,company);assert.equal(result.body.bookingAuthority,false);assert.equal(f.calls.some(c=>c.route.includes('go_owner_business_documents')),false);
});
test('a valid active RPC response is preserved without consulting fallback storage',async()=>{
 const body={businessId:company,sourceId:source,name:'Synthetic',timezone:'Europe/Madrid',serviceLinks:[],staffLinks:[],bookingLinks:[],bookingLinksComplete:true};
 const f=fixture({rpcReply:json(body)}),result=await f.request();assert.equal(result.status,200);assert.equal(result.body,body);assert.equal(f.calls.length,1);
});
