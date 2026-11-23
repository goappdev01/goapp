import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('../../go-app-mobile/node_modules/typescript');
const load=(path,imports={},globals={})=>{const ctx={exports:{},Response,FormData,Blob,Buffer,AbortSignal,...globals,require:name=>{if(name in imports)return imports[name];throw Error('Unexpected import '+name);}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,ctx);return ctx.exports;};
test('booking planner sends no incidental private context; voice requires explicit per-operation consent',async()=>{
 const privacy=load('src/lib/openAiPrivacy.ts'),routes=new Map(),provider=[];
 const router={use(){},get(path,handler){routes.set('GET '+path,handler);},post(path,handler){routes.set('POST '+path,handler);}};
 const schema={safeParse:value=>({success:true,data:value}),shape:{date:{safeParse:()=>({success:true})}}};
 const api={'goContextSchema':schema,'goPlanSchema':schema,'goPlanJsonSchema':{},'parseGoPlan':()=>({actions:[{kind:'task',title:'synthetic task'}]}),
  'bookingRequestSchema':schema,'emptyBookingRequest':()=>({serviceQuery:null}),'parseBookingRequest':()=>({serviceQuery:'haircut'} )};
 load('src/routes/booking-assistant.ts',{'express':{Router:()=>router},'@workspace/api-zod':api,'../lib/supabase':{bearerHeader:()=>({}),supabaseRequest:async()=>Response.json({id:'synthetic-user'})},'../lib/openAiPrivacy':privacy},
  {process:{env:{OPENAI_API_KEY:'synthetic-key'}},URL,URLSearchParams,Date,fetch:async(url)=>{provider.push(String(url));return Response.json({text:'synthetic words'});}});
 const post=async(path,body)=>{const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(value){this.body=value;return this;}};
  await routes.get('POST '+path)({body,path,header:()=> 'Bearer synthetic-token',ip:'synthetic-ip'},res);return res;};
 const privateText='Find a haircut. I am away from home at synthetic address.';
 for(const path of ['/interpret','/plan']){
  const result=await post(path,{text:privateText,today:'2026-11-23',context:{privateFamilyNote:'synthetic'},openAiConsent:true});
  assert.equal(result.statusCode,200);assert.equal(result.body.mode,'rules');
 }
 assert.equal(provider.length,0);
 assert.equal((await post('/transcribe',{audio:'A'.repeat(140),mime:'audio/m4a'})).statusCode,403);
 assert.equal(provider.length,0);
 const voice=await post('/transcribe',{audio:'A'.repeat(140),mime:'audio/m4a',openAiConsent:true});
 assert.equal(voice.statusCode,200);assert.equal(voice.body.text,'synthetic words');
 assert.equal(provider.length,1);
});
