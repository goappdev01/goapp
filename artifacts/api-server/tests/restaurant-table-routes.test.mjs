import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import express from 'express';
const require=createRequire(import.meta.url),id='11111111-1111-4111-8111-111111111111';
const compile=file=>transformSync(readFileSync(file,'utf8'),{loader:'ts',format:'cjs',target:'node22'}).code;
function load(file,imports){const scope={module:{exports:{}},console,URLSearchParams,require:name=>{if(name in imports)return imports[name];throw Error('Unexpected import '+name);}};scope.exports=scope.module.exports;vm.runInNewContext(compile(file),scope);return scope.module.exports;}
test('real HTTP routes revalidate trusted ADMIN membership and forward one scoped booking command',async()=>{
 const state={active:true,error:null},calls=[];
 const upstream={bearerHeader:auth=>({Authorization:auth}),supabaseRequest:async(path,init)=>{
  calls.push({path,init});if(path==='/auth/v1/user')return Response.json({id});
  if(path.startsWith('/rest/v1/admin_memberships'))return Response.json([{user_id:id,level:'technical',permissions:['admin.access','development'],active:state.active}]);
  if(path.endsWith('go_booking_gap_policy_version')||path.endsWith('go_booking_phase_policy_version'))return Response.json(1);
  if(state.error)return Response.json(state.error,{status:409});
  return Response.json({id,service_id:null,restaurant_table_id:'chosen',status:'CONFIRMED'});
 }};
 const permissions=load('src/lib/adminPermissions.ts',{});
 const admin=load('src/middleware/requireAdmin.ts',{'../lib/supabase':upstream,'../lib/adminPermissions':permissions});
 const gap=load('src/lib/bookingGapPolicy.ts',{'./supabase':upstream});
 const router=load('src/routes/bookingTimeline.ts',{express, '../lib/supabase':upstream,'../middleware/requireAdmin':admin,
  '../lib/bookingGapPolicy':gap,'../lib/bookingDesignSelections':{prepareBookingDesignNotes:async()=>({ok:true})}}).default;
 const app=express();app.use(express.json());app.use('/api/supabase',router);
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const base='http://127.0.0.1:'+server.address().port+'/api/supabase';
 const query='/restaurant-tables?'+new URLSearchParams({business_id:id,dateISO:'2035-01-10',party_size:'2',starts_at:'2035-01-10T14:00:00Z'});
 const body={business_id:id,party_size:2,table_id:'chosen',starts_at:'2035-01-10T14:00:00Z',request_key:'retry-stable',
  expected_plan:{kind:'restaurant-table',tableId:'chosen',partySize:2}};
 const send=(b=body,auth=true)=>fetch(base+'/bookings/restaurant-table',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer synthetic'}:{})},body:JSON.stringify(b)});
 try{
  assert.equal((await fetch(base+query)).status,401);state.active=false;assert.equal((await send()).status,403);
  assert.equal(calls.filter(c=>c.path.endsWith('go_create_restaurant_table_booking')).length,0);
  state.active=true;assert.equal((await fetch(base+query,{headers:{Authorization:'Bearer synthetic'}})).status,200);
  const availability=calls.find(c=>c.path.endsWith('go_restaurant_tables'));assert.equal(JSON.parse(availability.init.body).p_starts_at,body.starts_at);
  for(const extra of [{service_id:id},{staff_id:id},{customer_id:id},{table_ids:['chosen']},{party_size:0},{table_id:'different'}])assert.equal((await send({...body,...extra})).status,400);
  const response=await send();assert.equal(response.status,201);assert.equal((await response.json())[0].restaurant_table_id,'chosen');
  const writes=calls.filter(c=>c.path.endsWith('go_create_restaurant_table_booking'));assert.equal(writes.length,1);
  const command=JSON.parse(writes[0].init.body);assert.equal(command.p_request_key,'retry-stable');assert.equal(command.p_table_id,'chosen');assert.equal(writes[0].init.headers.Authorization,'Bearer synthetic');assert.ok(!('p_service_ids' in command));
  state.active=false;assert.equal((await send()).status,403,'revocation checked again at confirmation');
  state.active=true;state.error={code:'PT409',message:'RESTAURANT_TABLE_UNAVAILABLE'};const busy=await send();assert.equal(busy.status,409);assert.match((await busy.json()).error,/mesa.*disponible/i);
  state.error={code:'PGRST202',message:'missing SQL function'};const unavailable=await fetch(base+query,{headers:{Authorization:'Bearer synthetic'}});
  assert.equal(unavailable.status,501);assert.match((await unavailable.json()).error,/reservas por mesa.*no.*habilitadas/i);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
