import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const {transformSync}=createRequire(new URL('../../api-server/package.json',import.meta.url))('esbuild');
const id='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222';
function fixture(){
 const routes=new Map(),calls=[],state={timezone:'Europe/Madrid',verified:true,offline:false,status:200,result:null};
 const router={use(){}};for(const method of ['get','post','patch','put','delete'])router[method]=(path,handler)=>routes.set(method+':'+path,handler);
 const imports={'node:crypto':{randomUUID:()=>id},express:{Router:()=>router},'../lib/supabase':{bearerHeader:auth=>({Authorization:auth}),supabaseRequest:async(path,init)=>{calls.push({path,init});if(state.offline)throw Error('Backend unavailable');if(path.startsWith('/rest/v1/businesses?')&&init.method==='GET')return Response.json([{id,timezone:state.timezone,verified:state.verified}]);if(path.includes('/rpc/'))return Response.json(state.result,{status:state.status});return Response.json([{id}],{status:200});}}};
 const runFile=file=>{const module={exports:{}};vm.runInNewContext(transformSync(readFileSync(file,'utf8'),{loader:'ts',format:'cjs'}).code,{module,exports:module.exports,require:key=>imports[key],Date,Intl,URLSearchParams,process:{env:{}}});};
 runFile('../api-server/src/routes/management.ts');runFile('../api-server/src/routes/bookingCalendar.ts');
 const run=async(path,body,authorization='Bearer test-owner')=>{const response={locals:{userId:owner},statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;},setHeader(){}};await routes.get(path)({body,params:{businessId:id},header:()=>authorization},response);return response;};
 return {state,calls,run};
}
test('general management PATCH cannot change a business zone or accidentally restore a stale value',async()=>{
 const f=fixture();let result=await f.run('patch:/businesses/:businessId',{name:'Test',timezone:'Atlantic/Canary'});assert.equal(result.statusCode,409);assert.equal(result.body.code,'BUSINESS_TIMEZONE_CORRECTION_REQUIRED');assert.equal(f.calls.length,1);
 result=await f.run('patch:/businesses/:businessId',{name:'Test',timezone:'Europe/Madrid'});assert.equal(result.statusCode,200);const write=f.calls.find(c=>c.init.method==='PATCH');assert.deepEqual(JSON.parse(write.init.body),{name:'Test'});assert.ok(write.path.includes('owner_id=eq.'+owner));
 const count=f.calls.filter(c=>c.init.method==='PATCH').length;result=await f.run('patch:/businesses/:businessId',{timezone:'Europe/Madrid'});assert.equal(result.statusCode,200);assert.equal(f.calls.filter(c=>c.init.method==='PATCH').length,count);
});
test('the dedicated writer keeps its exact business CAS and reports unavailable backend and existing commitments',async()=>{
 const f=fixture(),command={business_id:id,timezone:'Atlantic/Canary',expectedTimezone:'Europe/Madrid'};
 f.state.result={businessId:id,timezone:'Atlantic/Canary'};let result=await f.run('put:/booking-calendar-timezone',command);assert.equal(result.statusCode,200);assert.deepEqual(JSON.parse(f.calls[0].init.body),{p_business_id:id,p_timezone:'Atlantic/Canary',p_expected_timezone:'Europe/Madrid'});
 f.state.status=409;f.state.result={code:'PT409',message:'BOOKING_TIMEZONE_HAS_COMMITMENTS'};result=await f.run('put:/booking-calendar-timezone',command);assert.equal(result.statusCode,409);assert.match(result.body.error,/reservas.*se conserva/);
 f.state.status=404;f.state.result={code:'PGRST202'};result=await f.run('put:/booking-calendar-timezone',command);assert.equal(result.statusCode,501);assert.match(result.body.error,/No se ha cambiado/);
 f.state.offline=true;result=await f.run('put:/booking-calendar-timezone',command);assert.equal(result.statusCode,503);
});
