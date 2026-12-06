import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {loadTs,fixture,customer,draft} from './helpers/pickup-fixture.mjs';
const require=createRequire(import.meta.url),express=require('express');
const permissions=loadTs(new URL('../src/lib/adminPermissions.ts',import.meta.url));
test('actual HTTP boundary: native JWT membership/permission gate, closed storage and injectable common adapter',async()=>{
 let mode='admin',authReads=0;
 const {requireAdmin,requireAdminPermission}=loadTs(new URL('../src/middleware/requireAdmin.ts',import.meta.url),{
  '../lib/adminPermissions':permissions,'../lib/supabase':{
   bearerHeader:authorization=>({Authorization:authorization}),
   supabaseRequest:async path=>{authReads++;if(path==='/auth/v1/user')return{ok:mode!=='expired',status:mode==='expired'?401:200,json:async()=>({id:customer.userId})};return{ok:true,json:async()=>mode==='ordinary'?[]:[{user_id:customer.userId,level:'technical',permissions:mode==='no-development'?['admin.access']:['admin.access','development'],active:true}]};},
  },
 });
 const {createPickupRouter}=loadTs(new URL('../src/routes/pickup.ts',import.meta.url),{
  '../lib/pickupRuntime':{createDevPickupRepositoryProvider:()=>async()=>undefined},
  '../middleware/requireAdmin':{requireAdmin,requireAdminPermission},'../lib/pickupService':loadTs(new URL('../src/lib/pickupService.ts',import.meta.url)),
 });
 const f=fixture(),app=express();app.use(express.json());app.use('/disabled',createPickupRouter());app.use('/enabled',createPickupRouter(f.repository));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const get=(route,token=true)=>fetch(base+route,{headers:token?{Authorization:'Bearer synthetic-test-jwt'}:{}});
 try{
  let response=await get('/disabled/capabilities',false);assert.equal(response.status,401);assert.equal(authReads,0);
  for(const [identity,status] of [['ordinary',403],['expired',401],['no-development',403]]){mode=identity;response=await get('/disabled/capabilities');assert.equal(response.status,status,identity);}
  mode='admin';response=await get('/disabled/capabilities');assert.equal(response.status,200);assert.equal((await response.json()).available,false);assert.equal(response.headers.get('cache-control'),'no-store');
  response=await fetch(base+'/disabled',{method:'POST',headers:{Authorization:'Bearer synthetic-test-jwt','Content-Type':'application/json'},body:JSON.stringify({type:'create'})});assert.equal(response.status,503);assert.equal(f.writes,0);
  response=await get('/enabled/capabilities');assert.equal((await response.json()).available,true);
  const next=new Date(Date.now()+7*86400000);while(next.getUTCDay()!==6)next.setUTCDate(next.getUTCDate()+1);const date=next.toISOString().slice(0,10),httpDraft={...draft(),window:{startsAt:date+'T10:00:00.000Z',endsAt:date+'T10:30:00.000Z'}};
  response=await fetch(base+'/enabled',{method:'POST',headers:{Authorization:'Bearer synthetic-test-jwt','Content-Type':'application/json'},body:JSON.stringify({type:'create',requestId:'http-request',orderId:'http-order',draft:httpDraft,confirmed:true})});assert.equal(response.status,200);assert.equal((await response.json()).id,'http-order');assert.equal(f.state.orders.length,1);
  response=await get('/enabled');assert.equal((await response.json()).orders[0].id,'http-order');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
