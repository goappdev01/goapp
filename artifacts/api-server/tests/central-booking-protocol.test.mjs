import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url),mobileRequire=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url)),ts=mobileRequire('typescript');
const express=require('express');
const id='11111111-1111-4111-8111-111111111111';
const load=(file,imports)=>{const context={exports:{},Buffer,Date,Map,AbortController,setTimeout,clearTimeout,process:{env:{}},require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};
 vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);return context.exports;};

test('real HTTP: rolling client versions, pending proposals without inference budget, and separate action contexts',async()=>{
 const contract=load('lib/api-zod/src/central-assistant.ts',{zod:mobileRequire('zod')});
 const proposal={id,summary:{business:'Establecimiento sintético',services:['Corte'],startsAt:'2026-12-02T09:00:00Z',endsAt:'2026-12-02T09:30:00Z',total:12,currency:'EUR',timezone:'Europe/Madrid',conditions:['Condición verificada de prueba']}};
 class CentralAiError extends Error{}
 let turns=0;
 const router=express.Router();
 load('artifacts/api-server/src/routes/central-assistant.ts',{
  '../lib/aiUsage':{AiUsageBlocked:class extends Error{},aiUsageRecording:()=>false},express:{Router:()=>router},'@workspace/api-zod':contract,
  '../middleware/requireAdmin':{requireAdmin:(_req,res,next)=>{res.locals.adminUserId=id;next();}},'../lib/supabase':{},
  '../lib/centralAiBudget':{CentralAiError,centralSettings:()=>({enabled:true}),centralBookingsEnabled:()=>true,
   centralControl:async(_auth,op)=>op==='current'?proposal:{enabled:true,authorizedBusinesses:[id],remainingMicroUsd:0,limitMicroUsd:4000000,chargedMicroUsd:3900000}},
  '../lib/centralAiResponse':{respondCentral:async()=>{turns++;return{answer:'Revisa los términos',proposal,metrics:{calls:0}};}},
  '../lib/centralAiBookingTools':{},'../lib/centralAiTemporal':{centralAiTimeZone:value=>value==='Europe/Madrid'?value:null},
 });
 const app=express();app.use(express.json(),router);const server=await new Promise(resolve=>{const running=app.listen(0,'127.0.0.1',()=>resolve(running));});
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const capabilities=await (await fetch(base+'/capabilities')).json();assert.equal(capabilities.conversation,false);assert.equal(capabilities.actions,true);assert.equal(capabilities.bookingContextVersion,1);
  const old=await (await fetch(base+'/proposal/current')).json();assert.equal(old.proposal.summary.conditions,undefined);
  const current=await (await fetch(base+'/proposal/current?bookingContextVersion=1')).json();assert.equal(current.proposal.summary.conditions[0],proposal.summary.conditions[0]);
  for(const version of [undefined,1]){
   const response=await fetch(base+'/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,messages:[{role:'user',text:'Corte'}],bookingContextVersion:version})});
   assert.equal(response.status,200);const body=await response.json();assert.equal(!!body.proposal.summary.conditions,version===1);
  }
  const before=turns;const rejected=await fetch(base+'/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,spaceIncidentId:'incident',bookingContext:{intent:'reserve',requested:{date:null,timeFrom:null,timeTo:null}},messages:[{role:'user',text:'Lee'}]})});
  assert.equal(rejected.status,400);assert.equal(turns,before);
  const mixed=await fetch(base+'/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,spaceWorkspace:true,bookingContext:{intent:'reserve',requested:{date:null,timeFrom:null,timeTo:null}},messages:[{role:'user',text:'Lee'}]})});assert.equal(mixed.status,400);assert.equal(turns,before);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
