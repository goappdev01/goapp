import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(path.join(process.cwd(),'package.json')),{React,createRoot,document,ts}=require('./tests/helpers/react-lifecycle.cjs');
const compile=source=>ts.transpileModule(source,{compilerOptions:{ esModuleInterop: false, alwaysStrict: false,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const projection={exports:{}};vm.runInNewContext(compile(fs.readFileSync('data/customerBookingProjection.ts','utf8')),projection);
const presentation={exports:{}};vm.runInNewContext(compile(fs.readFileSync('data/goEntryPresentation.ts','utf8')),presentation);
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const booking={id:'reservation',businessId:'company',bookableItemId:'cut',customerId:owner,startDatetime:'2030-01-07T10:00:00',endDatetime:'2030-01-07T10:30:00',status:'CONFIRMED',paymentStatus:'none'};
async function fixture({demo=true,error=false,missingBusiness=false,demoReadError=false,table=false}={}){
 let user=owner,enabled=true,model,sessionListener,updates,repoListener,revision=0,change;
 const calls=[],nativeListeners=new Set(),rows=[table?{...booking,bookableItemId:'',restaurantTableId:'table-1',restaurantPartySize:2,peopleCount:2,timingSnapshot:{kind:'restaurant-table',tableId:'table-1',partySize:2,timezone:'Europe/Madrid',serviceIds:[]},receipt:{serviceName:'Reserva de mesa'}}:{...booking}],repo={ownerUserId:owner,store:{subscribe:fn=>{repoListener=fn;return()=>repoListener=undefined;}},getPersistedBookings:()=>rows,getMyBookings:async()=>{if(demoReadError)throw Error("Unrelated company offline fixture");return rows;},getCustomerEntries:()=>rows.map(b=>({...projection.exports.customerBookingEntry(b,{name:'GO PELUQUERÍA',phone:'',location:'Murcia',timezone:'Europe/Madrid'},{title:'Corte'}),id:'demo_customer_'+b.id})),cancelBooking:async id=>{calls.push(['demo-cancel',id]);rows[0]={...rows[0],status:'CANCELLED'};repoListener?.();},changeBooking:async(...args)=>calls.push(['demo-change',...args])};
 const api={getAuthenticatedUserId:async()=>user,getLiveCustomerBookings:async()=>{calls.push(['live-read']);if(error)throw Error('Network unavailable');return rows;},getBusinesses:async()=>missingBusiness?[]:[{id:'company',name:'GO PELUQUERÍA',phone:'',location:'Murcia',timezone:'Europe/Madrid'}],getBookableItems:async()=>table?[]:[{id:'cut',title:'Corte'}],getStaff:async()=>[],cancelBooking:async id=>calls.push(['live-cancel',id]),changeBookingRequest:async(...args)=>calls.push(['live-change',...args]),subscribeBookingUpdates:fn=>{updates=fn;return()=>updates=undefined;}};
 const context={exports:{},Error,console,setInterval:()=>1,clearInterval(){},require:key=>key==='react'?React:key==='react-native'?{AppState:{addEventListener:(_event,fn)=>{nativeListeners.add(fn);return{remove:()=>nativeListeners.delete(fn)};}}}:key==='@/data/booking'?api:key==='@/data/customerBookingProjection'?projection.exports:key==='@/lib/sessionEvents'?{onSessionChanged:fn=>{sessionListener=fn;return()=>sessionListener=undefined;}}:undefined};
 vm.runInNewContext(compile(fs.readFileSync('hooks/useCustomerBookings.ts','utf8')),context);
 const settle=async run=>React.act(async()=>{await run?.();for(let i=0;i<20;i++)await new Promise(resolve=>setImmediate(resolve));});
 function Fixture(){const [version,set]=React.useState(revision);change=set;model=context.exports.useCustomerBookings(demo?repo:undefined,enabled);return React.createElement('div',null,version);}
 const root=createRoot(document.createElement('div'));await settle(()=>root.render(React.createElement(Fixture)));
 return {get model(){return model},calls,rows,repo,async switchUser(id){user=id;await settle(()=>sessionListener?.());},async disable(){enabled=false;await settle(()=>change(++revision));},async refresh(){await settle(()=>updates?.());},async close(){await settle(()=>root.unmount());assert.equal(nativeListeners.size,0);},settle};
}
test('DEMO client views use the original repository and update after cancellation without touching live APIs',async()=>{
 const f=await fixture();try{assert.equal(f.model.entries.length,1);assert.equal(f.model.entries[0].bookingId,booking.id);assert.equal(f.model.entries[0].contactName,'GO PELUQUERÍA');await f.settle(()=>f.model.mutate(f.model.entries[0],'cancel'));assert.equal(f.model.entries[0].bookingStatus,'cancelada');assert.deepEqual(f.calls,[['demo-cancel',booking.id]]);}finally{await f.close();}
});
test('account/context changes clear the projection and reject an old retained button callback',async()=>{
 const f=await fixture();try{const retained=f.model,entry=f.model.entries[0];await f.switchUser(other);assert.equal(f.model.entries.length,0);await assert.rejects(retained.mutate(entry,'cancel'),/identidad|contexto/);assert.equal(f.calls.length,0);}finally{await f.close();}
 const g=await fixture();try{const retained=g.model,entry=g.model.entries[0];await g.disable();assert.equal(g.model.entries.length,0);await assert.rejects(retained.mutate(entry,'cancel'),/identidad|contexto/);assert.equal(g.calls.length,0);}finally{await g.close();}
});
test('live reads fail visibly instead of adopting a local/demo booking cache',async()=>{
 const f=await fixture({demo:false,error:true});try{assert.equal(f.model.entries.length,0);assert.equal(f.model.error,'Network unavailable');assert.equal(f.calls.filter(c=>c[0]==='demo-cancel').length,0);}finally{await f.close();}
});

test('live reservations keep their canonical ID/card type and do not disappear if the business is no longer public',async()=>{
 for(const missingBusiness of [false,true]){const f=await fixture({demo:false,missingBusiness});try{assert.equal(f.model.entries.length,1);const entry=f.model.entries[0];assert.equal(entry.bookingId,booking.id);assert.equal(entry.type,'GO_BOOKING');assert.equal(entry.kind,'received');assert.equal(entry.contactName,missingBusiness?'Establecimiento no disponible':'GO PELUQUERÍA');await f.settle(()=>f.model.mutate(entry,'cancel'));assert.equal(f.calls.filter(c=>c[0]==='live-change'&&c[2]==='cancel').length,1);assert.equal(f.calls.find(c=>c[0]==='live-change')[3].expectedRevision,0);assert.equal(f.calls.filter(c=>c[0]==='demo-cancel').length,0);}finally{await f.close();}}
});


test('service-free table reservations carry their resource and party size into Próxima visita without exposing its internal ID',async()=>{
 const f=await fixture({demo:false,table:true});try{
  assert.equal(f.model.entries.length,1);const entry=f.model.entries[0];assert.equal(entry.bookingId,booking.id);assert.equal(entry.serviceId,'');
  assert.match(JSON.stringify(entry),/Reserva de mesa/);assert.equal(entry.reservationId,booking.id);
  assert.equal(entry.bookingRestaurantTableId,'table-1');assert.equal(entry.bookingPartySize,2);
  assert.equal(presentation.exports.entryRestaurantBookingSummary(entry,'es'),'Mesa · 2 comensales');
  assert.equal(presentation.exports.entryRestaurantBookingSummary(entry,'en'),'Table · 2 diners');
  assert.equal(presentation.exports.entryRestaurantBookingSummary({...entry,bookingRestaurantTableId:undefined,bookingTimeline:undefined},'es'),null);
  const landing=fs.readFileSync('app/index.tsx','utf8');assert.match(landing,/testID="landing-restaurant-booking-summary"[\s\S]{0,240}\{restaurantBookingSummary\}/);
 }finally{await f.close();}
});

test('persisted confirmed reservation stays in the shared Calendar/Landing projection when another catalog company fails refresh',async()=>{
 const f=await fixture({demoReadError:true});try{assert.equal(f.model.entries.length,1);assert.equal(f.model.bookings.length,1);assert.equal(f.model.entries[0].bookingId,booking.id);assert.equal(f.model.entries[0].bookingStatus,'confirmada');assert.match(f.model.error,/offline/);assert.equal(f.model.loading,false);await f.refresh();assert.equal(f.model.entries.length,1);await f.switchUser(other);assert.equal(f.model.entries.length,0);}finally{await f.close();}
});
