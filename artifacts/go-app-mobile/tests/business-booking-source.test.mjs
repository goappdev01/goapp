import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(path.join(process.cwd(),'package.json')),{React,createRoot,document,ts}=require('./tests/helpers/react-lifecycle.cjs');
const compile=source=>ts.transpileModule(source,{compilerOptions:{ esModuleInterop: false, alwaysStrict: false,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const projection={exports:{}};vm.runInNewContext(compile(fs.readFileSync('data/customerBookingProjection.ts','utf8')),projection);
const presentation={exports:{}};vm.runInNewContext(compile(fs.readFileSync('data/goEntryPresentation.ts','utf8')),presentation);
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',company='33333333-3333-4333-8333-333333333333',secondCompany='44444444-4444-4444-8444-444444444444',bookingId='55555555-5555-4555-8555-555555555555';
const booking={id:bookingId,businessId:company,bookableItemId:'cut',customerId:other,startDatetime:'2035-01-07T10:00:00',endDatetime:'2035-01-07T11:00:00',status:'CONFIRMED',paymentStatus:'none',changeRevision:3,changeProposal:{id:'proposal',proposedBy:'customer',dateISO:'2035-01-07',time:'12:00'},receipt:{serviceName:'Corte',staffName:'Ana'}};
async function fixture(options={}){
 let user=owner,business=company,model,session,update,revision=0,setVersion;
 const calls=[],listeners=new Set(),businesses=[company,secondCompany].map(id=>({id,name:'Test company',timezone:'UTC',location:'Test street',phone:''}));
 const api={getAuthenticatedUserId:async()=>user,getOwnedBusinesses:async()=>user===owner?businesses:[],getLiveBusinessBookings:async id=>options.readBookings?options.readBookings(id):[{...booking,businessId:id}],changeBookingRequest:async(...args)=>{calls.push(args);},subscribeBookingUpdates:fn=>{update=fn;return()=>update=undefined;}};
 const scope={exports:{},Error,console,setInterval:()=>1,clearInterval(){},require:key=>key==='@/data/goEntryPresentation'?presentation.exports:key==='react'?React:key==='react-native'?{AppState:{addEventListener:(_event,fn)=>{listeners.add(fn);return{remove:()=>listeners.delete(fn)};}}}:key==='@/data/booking'?api:key==='@/data/customerBookingProjection'?projection.exports:key==='@/lib/sessionEvents'?{onSessionChanged:fn=>{session=fn;return()=>session=undefined;}}:undefined};
 vm.runInNewContext(compile(fs.readFileSync('hooks/useBusinessBookings.ts','utf8')),scope);
 const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));});
 function Fixture(){const [v,set]=React.useState(revision);setVersion=set;model=scope.exports.useBusinessBookings(business,true);return React.createElement('div',null,v);}
 const root=createRoot(document.createElement('div'));await settle(()=>root.render(React.createElement(Fixture)));
 return {get model(){return model},calls,module:scope.exports,settle,async switchCompany(id){business=id;await settle(()=>setVersion(++revision));},async switchUser(id){user=id;await settle(()=>session?.());},async close(){await settle(()=>root.unmount());assert.equal(listeners.size,0);},async update(){await settle(()=>update?.());}};
}
test('business calendar uses the one canonical ID, incoming proposal, current revision and existing server command',async()=>{
 const f=await fixture();try{const entry=f.model.entries[0];assert.equal(entry.reservationId,bookingId);assert.equal(entry.customerBooking,false);assert.equal(entry.businessBooking,true);assert.equal(entry.estado,'propuesto');assert.equal(entry.professionalName,'Ana');assert.equal(entry.bookingChangeRevision,3);
 await f.settle(()=>f.model.mutate(entry,'accept',{acceptFinancialTerms:true}));assert.equal(f.calls.length,1);const [id,op,input,user]=f.calls[0];assert.equal(id,bookingId);assert.equal(op,'accept');assert.equal(input.expectedRevision,3);assert.equal(input.proposalId,'proposal');assert.equal(user,owner);
 }finally{await f.close();}
});
test('business/account changes reject retained callbacks without a write and remove the prior scope',async()=>{
 const f=await fixture();try{const previous=f.model,entry=previous.entries[0];assert.equal(previous.bookings[0].businessId,company);await f.switchCompany(secondCompany);assert.ok(f.model.entries.every(e=>e.businessId===secondCompany));assert.ok(f.model.bookings.every(e=>e.businessId===secondCompany));await assert.rejects(previous.mutate(entry,'cancel'),/identidad|empresa/);assert.equal(f.calls.length,0);
 const old=f.model,otherEntry=old.entries[0];await f.switchUser(other);assert.equal(f.model.entries.length,0);assert.equal(f.model.bookings.length,0);await assert.rejects(old.mutate(otherEntry,'cancel'),/identidad|empresa/);assert.equal(f.calls.length,0);
 }finally{await f.close();}
});
test('business canonical merge drops stale cloud mirrors but keeps unrelated GO actions; it writes no local booking copy',async()=>{
 const f=await fixture();try{const canonical=f.model.entries[0],task={id:'task',type:'TAREA'},legacy={id:'go_booking_old',type:'GO_BOOKING',reservationId:bookingId},foreign={...legacy,id:'foreign',reservationId:'66666666-6666-4666-8666-666666666666'};
 const merged=f.module.mergeBusinessBookingEntries([task,legacy,foreign],f.model.entries);assert.equal(merged.length,2);assert.equal(merged[0].id,'task');assert.equal(merged[1].id,canonical.id);assert.equal(f.calls.length,0);
 }finally{await f.close();}
});

test('canonical duration uses elapsed instants across DST, rather than subtracting equal local clock labels',()=>{
 const entry=projection.exports.customerBookingEntry({...booking,startDatetime:'2027-10-31T02:30:00',endDatetime:'2027-10-31T02:30:00',startInstant:'2027-10-31T00:30:00Z',endInstant:'2027-10-31T01:30:00Z'},{id:company,name:'Test',timezone:'Europe/Madrid',location:'',phone:''},{title:'Corte'});
 assert.equal(entry.time,'02:30');assert.equal(entry.endTime,'02:30');assert.equal(entry.duration,'60min');
});

test('a temporary booking read failure keeps the last confirmed reservations and retry restores the same IDs',async()=>{
 let offline=false;const f=await fixture({readBookings:async id=>{if(offline)throw Error('Offline');return[{...booking,businessId:id}];}});
 try{offline=true;await f.update();assert.equal(f.model.entries[0].reservationId,bookingId);assert.equal(f.model.error,'Offline');assert.equal(f.model.loading,false);
 offline=false;await f.update();assert.equal(f.model.error,'');assert.equal(f.model.entries.length,1);assert.equal(f.model.entries[0].reservationId,bookingId);assert.equal(f.calls.length,0);
 }finally{await f.close();}
});

test('a new session of the same account invalidates previously retained reservation commands',async()=>{
 const f=await fixture();try{const previous=f.model,entry=previous.entries[0];await f.switchUser(owner);await assert.rejects(previous.mutate(entry,'cancel'),/identidad|empresa/);assert.equal(f.calls.length,0);assert.equal(f.model.entries.length,1);}finally{await f.close();}
});

test('foreign booking rows cannot be projected into the current business or replace confirmed rows',async()=>{
 let foreign=false;const f=await fixture({readBookings:async id=>[{...booking,businessId:foreign?secondCompany:id}]});
 try{foreign=true;await f.update();assert.match(f.model.error,/no corresponden/);assert.equal(f.model.entries[0].businessId,company);assert.equal(f.calls.length,0);}finally{await f.close();}
});

const plain=value=>JSON.parse(JSON.stringify(value));
function serverFixture(file,transport){
 const routes=new Map(),middleware=[],calls=[];
 const router={use:fn=>middleware.push(fn)};for(const method of ['get','post','put','patch','delete'])router[method]=(route,fn)=>routes.set(method+':'+route,fn);
 const exports={};vm.runInNewContext(compile(fs.readFileSync('../api-server/src/routes/'+file+'.ts','utf8')),{exports,Error,Intl,Date,URLSearchParams,console,require:key=>key==='express'?{Router:()=>router}:key==='../lib/supabase'?{
  bearerHeader:value=>value?.startsWith('Bearer ')?{Authorization:value}:{},
  supabaseRequest:async(url,init={})=>{calls.push({url,init});return transport(url,init);},
 }:undefined});
 return{calls,async run(route,query={},authorization='Bearer test-owner'){
  const req={query,body:{},header:()=>authorization},res={locals:{userId:owner},statusCode:200,value:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(value){this.value=plain(value);return this;}};
  for(const fn of middleware){let next=false;await fn(req,res,()=>{next=true;});if(!next)return res;}
  await routes.get(route)(req,res);return res;
 }};
}
const sourceId='local-explicit-company';
function sourceServer(options={}){
 return serverFixture('bookingCalendar',async url=>{
  const parsed=new URL('http://local.test'+url),q=parsed.searchParams;
  if(url.startsWith('/rest/v1/rpc/'))return Response.json(options.rpc??{code:'PGRST202'},{status:options.rpcStatus??404});
  if(url==='/auth/v1/user')return Response.json(options.user??{id:owner},{status:options.authStatus??200});
  if(options.offline)throw Error('Offline');
  if(parsed.pathname==='/rest/v1/businesses'){
   assert.equal(q.get('owner_id'),'eq.'+owner);assert.equal(q.get('verified'),'eq.true');
   return Response.json(q.has('id')&&q.get('id')!=='eq.'+company?[]:[{id:company,name:'Existing',timezone:'Atlantic/Canary'}]);
  }
  if(parsed.pathname==='/rest/v1/business_settings'){
   assert.equal(q.get('business_id'),'in.('+company+')');assert.equal(q.get('payload->>businessId'),'eq.'+sourceId);
   return Response.json(options.settings??[]);
  }
  if(['services','staff'].some(table=>parsed.pathname==='/rest/v1/'+table)){
   assert.equal(q.get('business_id'),'eq.'+company);
   return Response.json([{id:bookingId,business_id:company,ui_metadata:{calendarSourceServiceId:'local-service',calendarSourceStaffId:'local-staff'}}]);
  }
  throw Error('Unexpected request '+url);
 });
}

test('missing source SQL still reads the exact canonical business and stored IANA zone through authenticated owner records',async()=>{
 const f=sourceServer(),result=await f.run('get:/booking-calendar-business',{source_id:company});
 assert.equal(result.statusCode,200);assert.equal(result.value.businessId,company);assert.equal(result.value.timezone,'Atlantic/Canary');assert.equal(result.value.sourceId,company);
 assert.equal(result.value.serviceLinks[0].sourceId,'local-service');assert.equal(result.value.staffLinks[0].sourceId,'local-staff');assert.equal(result.value.bookingAuthority,false);
 assert.equal(result.headers['Cache-Control'],'no-store');assert.ok(f.calls.every(call=>call.init.headers.Authorization==='Bearer test-owner'));
 assert.ok(f.calls.every(call=>!call.init.method||call.url.startsWith('/rest/v1/rpc/')&&call.init.method==='POST'),'Fallback only reads records');
});

test('a legacy business resolves only through its exact persisted settings link, never by name or first owned company',async()=>{
 const f=sourceServer({settings:[{business_id:company,payload:{businessId:sourceId}}]}),r=await f.run('get:/booking-calendar-business',{source_id:sourceId});
 assert.equal(r.statusCode,200);assert.equal(r.value.sourceId,sourceId);assert.equal(r.value.businessId,company);
 const missing=await sourceServer().run('get:/booking-calendar-business',{source_id:sourceId});assert.equal(missing.statusCode,501);assert.equal(missing.value.code,'BOOKING_CALENDAR_LINK_UNAVAILABLE');
 const forged=await sourceServer({settings:[{business_id:secondCompany,payload:{businessId:sourceId}}]}).run('get:/booking-calendar-business',{source_id:sourceId});assert.equal(forged.statusCode,501);
 const ambiguous=await sourceServer({settings:[{business_id:company,payload:{businessId:sourceId}},{business_id:company,payload:{businessId:sourceId}}]}).run('get:/booking-calendar-business',{source_id:sourceId});assert.equal(ambiguous.statusCode,503);
});

test('source resolution preserves working RPC links and distinguishes forbidden, missing membership and temporary failures',async()=>{
 const response={businessId:company,sourceId,name:'Existing',timezone:'Europe/Madrid',serviceLinks:[],staffLinks:[],bookingLinks:[{id:bookingId,sourceId:'historical'}]};
 const existing=sourceServer({rpc:response,rpcStatus:200});assert.deepEqual((await existing.run('get:/booking-calendar-business',{source_id:sourceId})).value,response);assert.equal(existing.calls.length,1);
 const denied=sourceServer({rpc:{code:'42501'},rpcStatus:403});assert.equal((await denied.run('get:/booking-calendar-business',{source_id:company})).statusCode,403);assert.equal(denied.calls.length,1);
 assert.equal((await sourceServer().run('get:/booking-calendar-business',{source_id:secondCompany})).statusCode,404);
 assert.equal((await sourceServer({offline:true}).run('get:/booking-calendar-business',{source_id:company})).statusCode,503);
 assert.equal((await sourceServer({user:{},authStatus:401}).run('get:/booking-calendar-business',{source_id:company})).statusCode,401);
 const anonymous=sourceServer();assert.equal((await anonymous.run('get:/booking-calendar-business',{source_id:company},'')).statusCode,401);assert.equal(anonymous.calls.length,0);
});

test('configuration API scopes settings to the selected verified owner business while preserving the legacy unfiltered contract',async()=>{
 const f=serverFixture('management',async url=>{
  const parsed=new URL('http://local.test'+url),q=parsed.searchParams;
  if(url==='/auth/v1/user')return Response.json({id:owner});
  if(parsed.pathname==='/rest/v1/businesses'){
   assert.equal(q.get('owner_id'),'eq.'+owner);assert.equal(q.get('verified'),'eq.true');
   return Response.json(q.get('id')==='eq.'+other?[]:q.has('id')?[{id:company}]:[{id:company},{id:secondCompany}]);
  }
  if(parsed.pathname==='/rest/v1/business_settings')return Response.json([{business_id:company,payload:{businessName:'Selected'}}]);
  throw Error('Unexpected '+url);
 });
 let r=await f.run('get:/configuration',{business_id:company});assert.equal(r.statusCode,200);assert.equal(r.headers['Cache-Control'],'no-store');
 let settings=f.calls.find(call=>call.url.startsWith('/rest/v1/business_settings'));assert.equal(new URL('http://local.test'+settings.url).searchParams.get('business_id'),'in.('+company+')');
 r=await f.run('get:/configuration',{business_id:other});assert.equal(r.statusCode,404);
 r=await f.run('get:/configuration',{business_id:'local'});assert.equal(r.statusCode,400);
 r=await f.run('get:/configuration');assert.equal(r.statusCode,200);
});

test('cloud configuration client requests the selected UUID and rejects a foreign or malformed acknowledgement',async()=>{
 const source=fs.readFileSync('data/booking.ts','utf8'),ast=ts.createSourceFile('booking.ts',source,ts.ScriptTarget.Latest,true);
 const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='getCloudConfiguration').getText(ast);
 let rows=[{business_id:company,payload:{businessId:'stale-local',businessName:'Selected'}}];const calls=[],scope={exports:{},URLSearchParams,isCloudId:value=>/^[0-9a-f-]{36}$/.test(value),management:'/supabase/manage',BookingApiError:Error,supabaseApiRequest:async(...args)=>{calls.push(args);return rows;}};
 vm.runInNewContext(compile('export '+fn.replace(/^export /,'')),scope);
 const value=await scope.exports.getCloudConfiguration(company,owner);assert.equal(value.businessId,company);assert.equal(calls[0][0],'/supabase/manage/configuration?business_id='+company);assert.equal(calls[0][3],owner);
 rows=[{business_id:secondCompany,payload:{}}];await assert.rejects(scope.exports.getCloudConfiguration(company,owner));
 for(const malformed of [null,{},[{business_id:company,payload:[]}],[{business_id:'local',payload:{}}]]){rows=malformed;await assert.rejects(scope.exports.getCloudConfiguration(company,owner));}
 rows=[];assert.equal(await scope.exports.getCloudConfiguration(company,owner),null);
});

function configSource(options={}){
 const calls=[],defaults={businessName:'',address:'',services:[],plantillaItems:[],activeDays:[0,1,2,3,4],daySchedules:{},staffSchedules:{},completedSteps:[],openFrom:'09:00',openTo:'20:00'};
 const business={id:company,name:'Existing',category:'peluqueria',location:'Existing street',timezone:'Atlantic/Canary',phone:'',bookingActive:false};
 const api={getAuthenticatedUserId:async()=>options.user??owner,getOwnedBusinesses:async user=>{calls.push(['businesses',user]);return options.businesses??[business];},getCloudConfiguration:async(id,user)=>{calls.push(['settings',id,user]);if(options.failure)throw Error('Temporary failure');return options.saved??null;},
 getOwnedBookableItems:async(id,user)=>{calls.push(['services',id,user]);return[{id:'service',businessId:company,title:'Corte',durationMinutes:30,price:20,customerCapacity:1}];},
 getOwnedStaff:async(id,user)=>{calls.push(['staff',id,user]);return[{id:'staff',businessId:company,name:'Ana',active:true,serviceIds:['service']}];},
 getOwnedAvailabilityWindows:async(id,user)=>{calls.push(['hours',id,user]);return options.windows??[{id:'hours',businessId:company,weekday:1,shiftIndex:0,visibleStartHour:10,visibleStartMinute:15,visibleEndHour:14,visibleEndMinute:30,active:true}];}};
 const scope={exports:{},Error,require:key=>key==='./booking'?api:key==='./serviceTiming'?{validateBusinessTimezone:value=>{new Intl.DateTimeFormat('en',{timeZone:value});return value;}}:key==='@/data/goSectorData'?{SECTORS:[{id:'belleza',subs:[{id:'peluqueria'}]}]}:undefined};
 vm.runInNewContext(compile(fs.readFileSync('data/synchronizedBusinessConfig.ts','utf8')),scope);
 return{load:()=>scope.exports.loadSynchronizedBusinessConfig(company,owner,defaults),api:scope.exports,calls,defaults};
}

test('all wizard fields rehydrate the selected business, saved settings and actual server zone without writes',async()=>{
 const saved={businessId:company,businessName:'Custom name',timezone:'Europe/Madrid',daySchedules:{'0':{shift1:{from:'11:00',to:'18:00',active:true}}},activeDays:[0],services:[{name:'Existing service'}],plantillaItems:[],completedSteps:[0,1,2,3,4,5,6,7]};
 const f=configSource({saved}),loaded=await f.load();assert.equal(loaded.businessId,company);assert.equal(loaded.timezone,'Atlantic/Canary');assert.deepEqual(plain(loaded.daySchedules),saved.daySchedules);assert.deepEqual(plain(loaded.services),saved.services);assert.equal(loaded.completedSteps.length,8);assert.equal(f.calls.length,2);
 const reloaded=await f.load();assert.deepEqual(plain(reloaded),plain(loaded));assert.ok(f.calls.every(call=>call[0]==='businesses'?call[1]===owner:call[1]===company&&call[2]===owner));
});

test('an existing business without a settings document reads its real company, staff, services and weekly hours rather than seeding defaults',async()=>{
 const f=configSource(),value=await f.load();assert.equal(value.businessId,company);assert.equal(value.businessName,'Existing');assert.equal(value.timezone,'Atlantic/Canary');assert.deepEqual(plain(value.activeDays),[0]);
 assert.equal(value.daySchedules['0'].shift1.from,'10:15');assert.equal(value.daySchedules['0'].shift1.to,'14:30');assert.equal(value.services[0].name,'Corte');assert.deepEqual(plain(value.plantillaItems[0].staffIds),['staff']);assert.equal(value.staffSchedules.staff.useCompanySchedule,true);
 const closed=await configSource({windows:[]}).load();assert.deepEqual(plain(closed.activeDays),[]);assert.deepEqual(plain(closed.daySchedules),{});
});

test('temporary failures, changed identity, unowned companies and unsupported/foreign hours never produce an editable default configuration',async()=>{
 await assert.rejects(configSource({failure:true}).load(),/Temporary/);await assert.rejects(configSource({businesses:[]}).load(),/no está disponible/);await assert.rejects(configSource({user:other}).load(),/cuenta ha cambiado/);
 await assert.rejects(configSource({windows:[{businessId:secondCompany}]}).load(),/otra empresa/);
 await assert.rejects(configSource({windows:[{businessId:company,weekday:1,shiftIndex:2,active:true}]}).load(),/conservan/);
 await assert.rejects(configSource({saved:{businessName:'Incomplete'}}).load(),/incompleta/);
});

const gate=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function providerFixture(read=async id=>({businessId:id,businessName:id===company?'Selected':'Second',timezone:'Atlantic/Canary',activeDays:[0],daySchedules:{'0':{shift1:{from:'10:15',to:'14:30',active:true},shift2:{from:'16:00',to:'20:00',active:false}}},completedSteps:[0,1,2,3,4,5,6,7]}),storage=new Map()){
 let access={allowed:true,snapshot:{userId:owner,business:{id:company}}},model,setVersion,version=0;
 const calls=[],writes=[],listeners=new Set(),scope={exports:{},Error,console,setTimeout:()=>1,clearTimeout(){},require:key=>{
  if(key==='react')return{default:React,...React};
  if(key==='react-native')return{Alert:{alert(){}},AppState:{}};
  if(key==='@/lib/sessionEvents')return{onSessionChanged:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
  if(key==='./GoBusinessAccessContext')return{useBusinessAccess:()=>access};
  if(key==='./GoViewContext')return{useGoView:()=>({})};
  if(key==='./GoAdminAccessContext')return{useAdminAccess:()=>({})};
  if(key==='./OwnerBusinessDemoContext')return{useOwnerBusinessDemo:()=>({})};
  if(key==='@react-native-async-storage/async-storage')return{default:{getItem:async key=>storage.get(key)??null,setItem:async(...args)=>writes.push(args),removeItem:async()=>{}}};
  if(key==='@/data/businessCalendarWorkHours')return{BUSINESS_WORK_HOURS_PREFERENCE:'hours',businessWorkHoursKey:(user,business)=>user+':'+business};
  if(key==='@/data/goSectorData')return{SECTORS:[],SUGGESTED_SERVICES:{},initPlantillaItems:()=>[]};
  if(key==='@/data/serviceTiming')return{};
  if(key==='@/data/booking')return{getAuthenticatedUserId:async()=>access.snapshot?.userId??null,getCloudConfiguration:async(id,user)=>{calls.push({id,user});return read(id,user);}};
  if(key==='@/data/synchronizedBusinessConfig')return{loadSynchronizedBusinessConfig:async(id,user,defaults,saved)=>({...defaults,...saved,businessId:id})};
  throw Error('Unexpected provider import '+key);
 }};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('contexts/GoBusinessConfigContext.tsx','utf8'),{compilerOptions:{esModuleInterop:false,alwaysStrict:false,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText,scope);
 const settle=async action=>React.act(async()=>{await action?.();for(let i=0;i<12;i++)await new Promise(setImmediate);});
 function Probe(){model=scope.exports.useBusinessConfig();return React.createElement('div',null,model.config.businessName);}
 function Fixture(){const[v,set]=React.useState(0);setVersion=set;return React.createElement(scope.exports.GoBusinessConfigProvider,null,React.createElement(Probe,{v}));}
 const root=createRoot(document.createElement('div'));await settle(()=>root.render(React.createElement(Fixture)));
 return{get model(){return model;},calls,writes,settle,async select(id){access={...access,snapshot:{...access.snapshot,business:{id}}};await settle(()=>setVersion(++version));},async permission(allowed){access={...access,allowed};await settle(()=>setVersion(++version));},async session(userId){access={...access,snapshot:{...access.snapshot,userId}};await settle(()=>{for(const listener of listeners)listener();setVersion(++version);});},async close(){await settle(()=>root.unmount());assert.equal(listeners.size,0);}};
}

test('the shared wizard provider loads the selected business once, survives retry/reload and never writes while hydrating',async()=>{
 let failed=true;const f=await providerFixture(async id=>{if(failed)throw Error('Temporary failure');return{businessId:id,businessName:'Recovered',timezone:'Europe/Madrid',activeDays:[0],daySchedules:{},completedSteps:[0,1,2,3,4,5,6,7]};});
 try{assert.equal(f.model.loaded,false);assert.match(f.model.loadError,/Temporary/);assert.equal(f.model.config.businessId,undefined);assert.equal(f.writes.length,0);
 f.model.updateConfig({businessName:'Must not upload defaults'});assert.equal(f.writes.length,0);
 failed=false;await f.settle(()=>f.model.reloadConfig());assert.equal(f.model.loaded,true);assert.equal(f.model.config.businessId,company);assert.equal(f.model.config.timezone,'Europe/Madrid');assert.equal(f.model.config.completedSteps.length,8);assert.equal(f.writes.length,0);
 await f.settle(()=>f.model.reloadConfig());assert.equal(f.model.config.businessName,'Recovered');assert.ok(f.calls.every(call=>call.id===company&&call.user===owner));assert.equal(f.writes.length,0);
 }finally{await f.close();}
});

test('late company and session responses cannot hydrate another wizard; permission loss clears private configuration',async()=>{
 const pending=gate();const f=await providerFixture(async(id,user)=>id===company?pending.promise:{businessId:id,businessName:user===owner?'Second':'Other account',timezone:'UTC'});
 try{assert.equal(f.model.loaded,false);await f.select(secondCompany);assert.equal(f.model.config.businessId,secondCompany);
 pending.resolve({businessId:company,businessName:'Late first business'});await f.settle();assert.equal(f.model.config.businessId,secondCompany);assert.equal(f.model.config.businessName,'Second');
 await f.session(other);assert.equal(f.model.config.businessName,'Other account');assert.equal(f.calls.at(-1).user,other);assert.equal(f.writes.length,0);
 await f.permission(false);assert.equal(f.model.config.businessId,undefined);assert.equal(f.model.config.businessName,'');f.model.updateConfig({businessName:'Denied'});assert.equal(f.writes.length,0);
 }finally{await f.close();}
});

test('a pre-existing account draft is recovered only for its exact owned company and is never silently uploaded',async()=>{
 const key='go_business_config_v1:'+owner,storage=new Map([[key,JSON.stringify({businessId:company,businessName:'Unsynchronized edits',activeDays:[0],services:[],plantillaItems:[]})]]),f=await providerFixture(async()=>null,storage);
 try{assert.equal(f.model.config.businessName,'Unsynchronized edits');assert.equal(f.model.config.businessId,company);assert.equal(f.writes.length,0);
 await f.select(secondCompany);assert.equal(f.model.config.businessId,secondCompany);assert.notEqual(f.model.config.businessName,'Unsynchronized edits');assert.equal(f.writes.length,0);assert.ok(storage.has(key));
 }finally{await f.close();}
});

async function wizardFixture(){
 // Reuse the existing eight-step UI harness without registering its unrelated
 // suites. Supply its missing discount-component mock in this focused suite.
 const file=fs.readFileSync('tests/business-demo.test.mjs','utf8'),ast=ts.createSourceFile('fixture.mjs',file,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 let declarations=ast.statements.filter(node=>ts.isVariableStatement(node)||ts.isFunctionDeclaration(node)||ts.isClassDeclaration(node)).map(node=>node.getText(ast)).join('\n');
 declarations=declarations.replace('if (key === "./CalendarExceptionsSection")','if (key === "./BookingDiscountSection") return { BookingDiscountSection: () => null };\n        if (key === "./CalendarExceptionsSection")');
 const publication=await import('./helpers/module-publication-fixture.mjs');
 const scope={console,Date,Set,Map,Promise,Error,process,setImmediate,createRequire,path,vm,readFileSync:fs.readFileSync,...publication};
 vm.runInNewContext(declarations+'\nglobalThis.fixture = {dataFixture,uiFixture,button,component,nodes,text,turn,floor,loadPure,storeModule,initial};',scope);
 return scope.fixture;
}

test('the existing business wizard completes all eight steps and reopens with the same company, hours and timezone',async()=>{
 const h=await wizardFixture(),f=h.dataFixture();await f.store.updateConfig({businessName:'Existing company',address:'Existing address',phone:'912345678',sectorId:'belleza',subId:'peluqueria',timezone:'Atlantic/Canary',activeDays:[0],daySchedules:{'0':{shift1:{from:'10:15',to:'14:30',active:true},shift2:{from:'16:00',to:'20:00',active:false}}},services:[{name:'Corte',duration:30,price:20,capacity:1}],plantillaItems:[{id:'pro',label:'Puesto',emoji:'',count:1,staffNames:['Profesional']}]});
 await f.store.saveFloorPlan(h.floor(f.store));const before=plain(f.store.getSnapshot().config),ui=h.uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;let finished=0,closed=0;
 for(let step=0;step<8;step++){const tree=ui.render(Screen,{onBack(){},startAtSteps:true,contextNavigation:'Cambiar contexto',onFinalizarConfig:()=>finished++});assert.equal(h.text(tree).includes('Cambiar contexto'),false);assert.equal(h.text(tree).includes('Un formato válido no confirma'),false);const next=h.button(tree,step===7?'biz_finish_config':'biz_next');assert.ok(next,'Navigation for step '+step);next.props.onPress();await h.turn();}
 assert.equal(finished,0);let preview=ui.render(Screen,{onBack:()=>closed++,startAtSteps:true,onFinalizarConfig:()=>finished++});assert.ok(byTestId(h,preview,'business-payment-preview-methods'));
 assert.equal(h.text(preview).includes('Configuración de pagos pendiente'),true);assert.equal(h.nodes(preview).some(node=>node.type==='TextInput'),false);
 byTestId(h,preview,'payment-preview-close').props.onPress();assert.equal(closed,1);assert.equal(finished,0);
 ui.setLanguage('en');preview=ui.render(Screen,{onBack:()=>closed++,startAtSteps:true,onFinalizarConfig:()=>finished++});assert.ok(h.text(preview).includes('Payment methods'));ui.setLanguage('es');
 byTestId(h,preview,'payment-preview-next').props.onPress();preview=ui.render(Screen,{onBack(){},startAtSteps:true,onFinalizarConfig:()=>finished++});assert.ok(byTestId(h,preview,'business-payment-preview-bank'));
 byTestId(h,preview,'payment-preview-back').props.onPress();preview=ui.render(Screen,{onBack(){},startAtSteps:true,onFinalizarConfig:()=>finished++});assert.ok(byTestId(h,preview,'business-payment-preview-methods'));
 byTestId(h,preview,'payment-preview-next').props.onPress();preview=ui.render(Screen,{onBack(){},startAtSteps:true,onFinalizarConfig:()=>finished++});byTestId(h,preview,'payment-preview-finish').props.onPress();assert.equal(finished,1);
 const reopened=f.make();await reopened.load();const saved=plain(reopened.getSnapshot().config);assert.deepEqual(saved.completedSteps,[0,1,2,3,4,5,6,7]);
 assert.equal(saved.businessId,before.businessId);assert.equal(saved.timezone,before.timezone);assert.deepEqual(saved.daySchedules,before.daySchedules);assert.deepEqual(saved.services,before.services);assert.equal(saved.paymentMethod,before.paymentMethod);assert.equal(saved.bookingEnabled,before.bookingEnabled);assert.equal(ui.calls.external,0);
});

const flattenStyle = value => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));
const byTestId = (h, tree, id) => h.nodes(tree).find(node => node.props.testID === id);

test('business selector follows the persisted right, left and center preference across mobile sizes, keyboard and return', async () => {
 const h = await wizardFixture();
 const viewports = [
  {width:320,height:568,fontScale:1,insets:{top:20,bottom:0,left:0,right:0}},
  {width:375,height:667,fontScale:1.6,insets:{top:20,bottom:0,left:0,right:0}},
  {width:390,height:844,fontScale:1,insets:{top:47,bottom:34,left:0,right:0}},
  {width:430,height:932,fontScale:2,insets:{top:59,bottom:34,left:8,right:8}},
 ];
 for (const viewport of viewports) for (const position of ['right','left','center']) {
  const base = position === 'left' ? 'left' : 'right', f = h.dataFixture();
  await f.store.updateConfig({businessName:'Un negocio con nombre suficientemente largo para crecer',sectorId:'belleza',subId:'peluqueria',address:'Dirección conservada',phone:'912345678'});
  const ui = h.uiFixture(f,viewport), Panel = ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;
  const dock = ui.load('hooks/useGoDockPreference.ts');
  await dock.writeGoDockPreference(position,base);
  const props = {visible:true,previewReadOnly:true,initialModulo:'empresa_config',handedness:base,onClose(){}};
  const renderPanel = () => ui.render(Panel,props);
  renderPanel(); await h.turn(); let panel = renderPanel();
  let wizard = h.component(panel,'EmpresaConfigScreen');
  assert.equal(wizard.props.companyAlignment,position);
  assert.equal(wizard.props.fontScale,viewport.fontScale);
  const frame = byTestId(h,panel,'empresa-keyboard-frame');
  assert.equal(flattenStyle(frame.props.style).paddingTop,viewport.insets.top);
  assert.equal(h.nodes(panel).some(node => flattenStyle(node.props.style).width === 40 && flattenStyle(node.props.style).height === 4),false,'No decorative handle pushes the wizard down');
  const Screen = ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
  const screenProps = {...wizard.props,startAtSteps:true,initialStep:1};
  const renderScreen = () => ui.render(Screen,screenProps);
  let tree = renderScreen(), navigation = byTestId(h,tree,'config-company-navigation');
  assert.equal(flattenStyle(navigation.props.style).alignItems,{right:'flex-end',left:'flex-start',center:'center'}[position]);
  assert.equal(flattenStyle(navigation.props.style).paddingLeft,viewport.insets.left+12);
  assert.equal(flattenStyle(navigation.props.style).position,undefined,'The selector keeps its own normal-flow row');
  const selector = byTestId(h,tree,'config-company-list');
  assert.equal(selector.props.accessibilityRole,'button');assert.equal(selector.props.accessibilityLabel,'Mis negocios');
  assert.ok(flattenStyle(selector.props.style).minHeight >= 44);
  assert.equal(flattenStyle(selector.props.style).maxWidth,'100%');
  const measuredHeight = viewport.fontScale > 1 ? 62 : 44;
  navigation.props.onLayout({nativeEvent:{layout:{height:measuredHeight}}});
  assert.equal(h.component(renderPanel(),'GoNavigationFloating').props.protectedTop,measuredHeight,'Floating navigation cannot enter the measured selector row');
  const heading = byTestId(h,tree,'config-step-heading'), headingStyle = flattenStyle(heading.props.style);
  const icon = heading.children[0], iconStyle = flattenStyle(icon.props.style);
  assert.ok(iconStyle.height + 2 * headingStyle.paddingVertical + 2 * headingStyle.borderWidth <= 48,'The location heading fits a compact row at normal text size');
  assert.equal(headingStyle.height,undefined,'Large text may grow without clipping');
  assert.equal(h.nodes(heading).find(node=>node.type==='Text').props.numberOfLines,undefined);
  const name = byTestId(h,tree,'config-business-name');
  for (const ancestor of h.nodes(tree).filter(node=>h.nodes(node).includes(name))) {
   assert.equal(flattenStyle(ancestor.props.style).maxHeight,undefined,'Company identity has no fixed height cap');
   assert.notEqual(flattenStyle(ancestor.props.style).overflow,'hidden');
  }
  const steps = h.nodes(tree).find(node=>node.type==='ScrollView'&&node.props.horizontal);
  const pills = steps.children.filter(node=>node?.type==='TouchableOpacity');assert.equal(pills.length,8);
  assert.ok(pills.every(node=>flattenStyle(node.props.style).width>=92*viewport.fontScale));
  ui.emitKeyboard('keyboardWillShow');tree=renderScreen();
  assert.ok(byTestId(h,tree,'config-company-list'));assert.equal(byTestId(h,tree,'config-business-name'),undefined);
  const scroll = h.nodes(tree).find(node=>node.type==='ScrollView'&&node.props.ref);
  assert.equal(scroll.props.keyboardShouldPersistTaps,'handled');assert.equal(scroll.props.keyboardDismissMode,'interactive');
  assert.equal(h.nodes(scroll).includes(h.button(tree,'biz_next')),false);
  byTestId(h,tree,'config-company-list').props.onPress();await h.turn();
  panel=renderPanel();assert.equal(h.nodes(panel).find(node=>node.type==='DemoCompanyManager').props.open,true,'Press opens the existing business list');
  assert.equal(ui.isKeyboardVisible(),false);
  ui.unmount(Screen);ui.unmount(Panel);
  renderPanel();await h.turn();wizard=h.component(renderPanel(),'EmpresaConfigScreen');
  assert.equal(wizard.props.companyAlignment,position,'Returning to configuration keeps the preference');
  const fresh=h.uiFixture(f,viewport),FreshPanel=fresh.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;
  fresh.render(FreshPanel,props);await h.turn();
  assert.equal(h.component(fresh.render(FreshPanel,props),'EmpresaConfigScreen').props.companyAlignment,position,'A new preference module hydrates the stored value');
  assert.equal(f.store.getSnapshot().config.address,'Dirección conservada');
  assert.equal(ui.calls.external,0);
 }
});

test('location and all three contacts persist after compact-header navigation, with context management kept outside the eight steps', async () => {
 const h=await wizardFixture(),f=h.dataFixture();
 await f.store.updateConfig({businessName:'Empresa local',sectorId:'belleza',subId:'peluqueria',countryCode:'ES'});
 const gpsAdapter={Accuracy:{Balanced:3},requestForegroundPermissionsAsync:async()=>({status:'granted'}),getCurrentPositionAsync:async()=>({coords:{latitude:40.4,longitude:-3.7}}),reverseGeocodeAsync:async()=>[{street:'Calle de prueba',streetNumber:'12',city:'Madrid',postalCode:'28001',country:'España'}]};
 const ui=h.uiFixture(f,{gpsAdapter}),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const props={onBack(){},startAtSteps:true,initialStep:1,contextNavigation:'Cambiar contexto'},back={current:null};
 let tree=ui.render(Screen,{...props,goPrevRef:back}),location=h.component(tree,'StepUbicacion');
 let form=ui.render(location.type,location.props);
 h.button(form,'biz_use_current_location').props.onPress();await h.turn();
 form=ui.render(location.type,location.props);
 for(const [label,value] of [['biz_landline','912345678'],['Móvil','612345678'],['biz_whatsapp_business','612345679']]) {
  const input=h.nodes(form).find(node=>node.type==='TextInput'&&node.props.accessibilityLabel===label);assert.ok(input);input.props.onChangeText(value);await h.turn();form=ui.render(location.type,location.props);
 }
 const before=plain(f.store.getSnapshot().config);assert.match(before.address,/Calle de prueba 12/);assert.deepEqual(before.coordinates,{latitude:40.4,longitude:-3.7});
 assert.equal(before.phoneE164,'+34912345678');assert.equal(before.mobileE164,'+34612345678');assert.equal(before.whatsappE164,'+34612345679');
 tree=ui.render(Screen,props);assert.equal(h.text(tree).includes('Cambiar contexto'),false);
 back.current();tree=ui.render(Screen,props);assert.ok(h.component(tree,'StepNombre'));
 ui.unmount(Screen);tree=ui.render(Screen,props);assert.ok(h.component(tree,'StepUbicacion'));
 const reopened=f.make();await reopened.load();assert.deepEqual(plain(reopened.getSnapshot().config),before);
 const activity=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;ui.unmount(activity);
 tree=ui.render(activity,{onBack(){},contextNavigation:'Cambiar contexto'});assert.ok(byTestId(h,tree,'config-context-management'));
 const Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;let contextOpens=0;
 const panelProps={visible:true,previewReadOnly:true,onOpenContext:()=>contextOpens++,onClose(){}};
 ui.render(Panel,panelProps);tree=ui.render(Panel,panelProps);h.button(tree,'context_change').props.onPress();assert.equal(contextOpens,1);
 assert.match(fs.readFileSync('i18n/translations.ts','utf8'),/context_change: "Cambiar de usuario"/);
 assert.match(fs.readFileSync('components/perfil/PerfilPanel.tsx','utf8'),/>Cambiar de usuario<\/Text>/);
 assert.equal(ui.calls.external,0);
});

test('compact contact rows load legacy numbers, share the country selector and preserve national and international values on reload', async () => {
 const h=await wizardFixture(), f=h.dataFixture();
 await f.store.updateConfig({
  businessName:'Empresa local',sectorId:'belleza',subId:'peluqueria',countryCode:'ES',
  phone:'+34 912 345 678',mobile:'0034 612 345 678',whatsapp:'612345679',
 });
 const fields=['phone','mobile','whatsapp'];
 for(const [width,fontScale] of [[320,1],[390,1],[430,2]]) {
  const ui=h.uiFixture(f,{width,fontScale}),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
  const step=h.component(ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:1}),'StepUbicacion');
  const form=ui.render(step.type,step.props);
  const rows=fields.map(field=>byTestId(h,form,`config-contact-${field}`));
  assert.equal(h.text(form).includes('biz_contact'),false);
  assert.equal(h.nodes(form).filter(node=>node.props.accessibilityLabel?.startsWith('Elegir país y prefijo telefónico')).length,3);
  for(const [i,row] of rows.entries()) {
   const [type,input]=row.children;
   const [label,prefix]=type.children;
   assert.equal(row.props.style.flexDirection,'row');
   assert.equal(row.props.style.flexWrap,'wrap');
   assert.equal(h.text(label),['biz_landline','Móvil','WhatsApp'][i]);
   assert.equal(prefix.children[0].props.name,['phone','smartphone','message-circle'][i]);
   assert.equal(h.text(prefix).match(/\+34/g)?.length,1);
   assert.equal(prefix.props.style.minHeight,44);
   assert.equal(input.props.value,['912345678','612345678','612345679'][i]);
   assert.equal(input.props.keyboardType,'phone-pad');
   const inputStyle=Object.assign({},...input.props.style);
   assert.equal(inputStyle.minHeight,44);
   assert.equal(inputStyle.marginLeft,'auto');
   assert.equal(inputStyle.flexBasis,128*fontScale);
   ui.focusInput(input);
  }
 }
 const ui=h.uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const step=h.component(ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:1}),'StepUbicacion');
 const row=field=>byTestId(h,ui.render(step.type,step.props),`config-contact-${field}`);
 row('whatsapp').children[0].children[1].props.onPress();
 ui.alerts.at(-1)[2].find(option=>option.text.endsWith(' +44')).onPress();
 await h.turn();
 for(const [field,pasted,national,normalized] of [
  ['phone','+44 20 7946 0958','2079460958','phoneE164'],
  ['mobile','07700 900123','7700900123','mobileE164'],
  ['whatsapp','0044 7700 900124','7700900124','whatsappE164'],
 ]) {
  assert.match(h.text(row(field).children[0].children[1]),/\+44/);
  row(field).children[1].props.onChangeText(pasted);
  await h.turn();
  assert.equal(row(field).children[1].props.value,pasted,'pasted text stays untouched until editing ends');
  row(field).children[1].props.onEndEditing({nativeEvent:{text:pasted}});
  await h.turn();
  assert.equal(row(field).children[1].props.value,national);
  const reopened=f.make();
  await reopened.load();
  assert.equal(reopened.getSnapshot().config[field],national);
  assert.equal(reopened.getSnapshot().config[normalized],'+44'+national);
  assert.equal(reopened.getSnapshot().config.countryCode,'GB');
 }
});

test('phone entry keeps native text stable while editing, validates on end, and persists an explicitly cleared optional landline', async () => {
 const h=await wizardFixture(), f=h.dataFixture();
 await f.store.updateConfig({businessName:'Empresa local',sectorId:'belleza',subId:'unas',countryCode:'ES',phone:'+34 912 345 678',mobile:'612345678',whatsapp:'612345679'});
 const ui=h.uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const props={onBack(){},startAtSteps:true,initialStep:1};
 const render=()=>ui.render(Screen,props);
 const input=field=>{
  const step=h.component(render(),'StepUbicacion'),form=ui.render(step.type,step.props);
  return {form,node:h.nodes(form).find(node=>node.type==='TextInput'&&node.props.accessibilityLabel===field)};
 };
 let current=input('biz_landline');assert.equal(current.node.props.value,'912345678');
 current.node.props.onFocus();current.node.props.onChangeText('912');await h.turn();
 current=input('biz_landline');assert.equal(current.node.props.value,'912','partial deletion is not reformatted');
 assert.equal(h.nodes(current.form).some(node=>node.props.accessibilityRole==='alert'),false,'no validation error while typing');
 current.node.props.onChangeText('912345678');await h.turn();current=input('biz_landline');
 assert.equal(current.node.props.value,'912345678','replacement text remains exactly as entered');
 current.node.props.onEndEditing({nativeEvent:{text:'912345678'}});await h.turn();
 assert.equal(f.store.getSnapshot().config.phone,'912345678');assert.equal(f.store.getSnapshot().config.phoneE164,'+34912345678');

 current=input('Móvil');current.node.props.onFocus();current.node.props.onChangeText('612');await h.turn();current=input('Móvil');
 assert.equal(current.node.props.value,'612');assert.equal(h.nodes(current.form).some(node=>node.props.accessibilityRole==='alert'),false);
 current.node.props.onEndEditing({nativeEvent:{text:'612'}});await h.turn();current=input('Móvil');
 assert.equal(h.nodes(current.form).some(node=>node.props.accessibilityRole==='alert'),true,'invalid number is explained after editing ends');
 current.node.props.onFocus();current.node.props.onChangeText('612345678');await h.turn();current=input('Móvil');
 assert.equal(h.nodes(current.form).some(node=>node.props.accessibilityRole==='alert'),false,'editing resumes without an intrusive live error');
 current.node.props.onEndEditing({nativeEvent:{text:'612345678'}});await h.turn();
 assert.equal(f.store.getSnapshot().config.mobile,'612345678');assert.equal(f.store.getSnapshot().config.mobileE164,'+34612345678');

 current=input('biz_landline');current.node.props.onFocus();current.node.props.onChangeText('');await h.turn();current=input('biz_landline');
 assert.equal(current.node.props.value,'','full deletion stays empty');
 current.node.props.onEndEditing({nativeEvent:{text:''}});await h.turn();
 let saved=f.store.getSnapshot().config;assert.equal(saved.phone,'');assert.equal(saved.phoneE164,'');
 const reopened=f.make();await reopened.load();saved=reopened.getSnapshot().config;
 assert.equal(saved.phone,'','cleared landline survives reload');assert.equal(saved.phoneE164,'','old normalized phone is not restored');
 assert.equal(saved.mobile,'612345678');assert.equal(saved.whatsapp,'612345679');
 const next=h.nodes(render()).find(node=>node.props.testID==='business-wizard-next');assert.equal(next.props.disabled,false,'a valid mobile is enough to continue with the optional fixed line empty');
 await ui.unmount(Screen);
});

test('the header opens the actual business dropdown and selecting another company preserves both independent configurations', async () => {
 const h=await wizardFixture(),f=h.dataFixture();
 const catalogApi=h.loadPure('data/businessDemoCatalog.ts',{'./businessDemoStore':h.storeModule});
 f.catalog=catalogApi.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,initialConfig:h.initial,canUse:()=>true});
 await f.catalog.create('Negocio Uno');const first=f.catalog.getSelectedId();f.store=f.catalog.getSelectedStore();
 await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',address:'Dirección Uno',phone:'912345678'});
 let beforeFirst=plain(f.store.getSnapshot());
 await f.catalog.create('Negocio Dos');const second=f.catalog.getSelectedId();
 await f.catalog.getSelectedStore().updateConfig({sectorId:'belleza',subId:'peluqueria',address:'Dirección Dos',mobile:'612345678'});
 const beforeSecond=plain(f.catalog.getSelectedStore().getSnapshot());
 await f.catalog.select(first);f.store=f.catalog.getSelectedStore();
 const ui=h.uiFixture(f,{realCompanyManager:true}),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel,Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const props={visible:true,previewReadOnly:true,initialModulo:'empresa_config',handedness:'right',onClose(){}};
 const renderPanel=()=>ui.render(Panel,props);renderPanel();let panel=renderPanel(),wizard=h.component(panel,'EmpresaConfigScreen');
 const dock=ui.load('hooks/useGoDockPreference.ts');await dock.writeGoDockPreference('center','right');
 wizard=h.component(renderPanel(),'EmpresaConfigScreen');assert.equal(wizard.props.companyAlignment,'center','An already open panel responds to preference changes');
 await dock.writeGoDockPreference('left','left');props.handedness='left';wizard=h.component(renderPanel(),'EmpresaConfigScreen');assert.equal(wizard.props.companyAlignment,'left');
 let tree=ui.render(Screen,wizard.props);
 const pending=gate(),write=f.storage.setItem;f.storage.setItem=async(...args)=>{await pending.promise;return write(...args);};
 const edit=f.store.updateConfig({address:'Dirección Uno editada'});
 byTestId(h,tree,'config-company-list').props.onPress();byTestId(h,tree,'config-company-list').props.onPress();await h.turn();
 assert.ok(h.component(renderPanel(),'EmpresaConfigScreen'),'A pending field save must finish before opening the selector');
 pending.resolve();await edit;await h.turn();f.storage.setItem=write;beforeFirst=plain(f.store.getSnapshot());
 panel=renderPanel();const manager=h.component(panel,'DemoCompanyManager');assert.equal(manager.props.open,true);
 tree=ui.render(manager.type,manager.props);assert.ok(byTestId(h,tree,'demo-company-list'));
 assert.equal(byTestId(h,tree,'demo-company-toggle').props.accessibilityState.expanded,true);
 assert.match(h.text(byTestId(h,tree,'demo-company-'+first)),/Negocio Uno/);
 byTestId(h,tree,'demo-company-'+second).props.onPress();await h.turn();f.store=f.catalog.getSelectedStore();
 assert.equal(f.catalog.getSelectedId(),second);wizard=h.component(renderPanel(),'EmpresaConfigScreen');assert.ok(wizard.props.key.includes(f.store.businessId));
 ui.unmount(Screen);tree=ui.render(Screen,wizard.props);assert.equal(h.text(byTestId(h,tree,'config-business-name')),'Negocio Dos');
 assert.deepEqual(plain(f.store.getSnapshot()),beforeSecond);
 await f.catalog.select(first);assert.deepEqual(plain(f.catalog.getSelectedStore().getSnapshot()),beforeFirst);
 assert.equal(ui.calls.external,0);
});

test('Horario habitual retries a failed server timezone read without altering weekly hours, and a late read cannot overwrite a chosen timezone',async()=>{
 const h=await wizardFixture(),f=h.dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});const before=plain(f.store.getSnapshot().config);let offline=true;
 // Server retry/race checks need a live company: the preview intentionally skips the server.
 const ui=h.uiFixture(f,{liveMode:true,timezoneResolver:async source=>{if(offline)throw Error('Temporary server failure');return{sourceId:source,businessId:company,name:'Existing',timezone:'Atlantic/Canary'};}}),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const step=h.component(ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),'StepHorario');ui.render(step.type,step.props);await h.turn();let tree=ui.render(step.type,step.props);
 assert.ok(h.nodes(tree).some(node=>node.props?.accessibilityRole==='alert'));assert.equal(f.store.getSnapshot().config.timezone,undefined);
 offline=false;h.nodes(tree).find(node=>node.props?.testID==='business-timezone-retry').props.onPress();ui.render(step.type,step.props);await h.turn();tree=ui.render(step.type,step.props);
 assert.ok(h.text(h.nodes(tree).find(node=>node.props?.testID==='business-timezone-selector')).includes('Atlantic/Canary'));assert.deepEqual(plain(f.store.getSnapshot().config.daySchedules),before.daySchedules);
 const fresh=h.dataFixture();await fresh.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});const pending=gate(),race=h.uiFixture(fresh,{liveMode:true,timezoneResolver:source=>pending.promise.then(()=>({sourceId:source,businessId:company,name:'Existing',timezone:'Europe/Madrid'})),timezoneAdapter:async(_source,zone)=>zone}),Race=race.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const racedStep=h.component(race.render(Race,{onBack(){},startAtSteps:true,initialStep:2}),'StepHorario');tree=race.render(racedStep.type,racedStep.props);
 h.nodes(tree).find(node=>node.props?.testID==='business-timezone-selector').props.onPress();tree=race.render(racedStep.type,racedStep.props);h.nodes(tree).find(node=>node.props?.testID==='business-timezone-option-Atlantic/Canary').props.onPress();await h.turn();pending.resolve();await h.turn();
 assert.equal(fresh.store.getSnapshot().config.timezone,'Atlantic/Canary');
});

function registeredFixture(bookings=[]){
 const service='66666666-6666-4666-8666-666666666666',staff='77777777-7777-4777-8777-777777777777',local='registered-local',calls=[];
 const source={sourceId:local,businessId:company,timezone:'UTC',serviceLinks:[{id:service,sourceId:'local-service'}],staffLinks:[{id:staff,sourceId:'local-staff'}],bookingLinksComplete:false};
 const row={...booking,customerId:owner,bookableItemId:service,staffId:staff,receipt:{staffName:'Ana',serviceName:'Corte'}};
 const data={ownerUserId:owner,config:{services:[]},bookings,entries:[],reservations:[]};
 const store={ownerUserId:owner,businessId:local,load:async()=>data,transactBookings:async fn=>{calls.push('projection');return fn(data);}};
 class ApiError extends Error{}
 const scope={exports:{},Error,URLSearchParams,require:key=>key==='./booking'?{BookingApiError:ApiError,getAuthenticatedUserId:async()=>owner,supabaseApiRequest:async()=>source,getLiveBusinessBookings:async(id,user)=>{calls.push({id,user});return[row];}}:key==='./businessDemoStore'?{businessDemoProfessionalElement:()=>({id:'seat'})}:key==='./bookingTimeline'?{businessWallTime:instant=>instant}:key==='./catalogAssociations'?{}:undefined};
 vm.runInNewContext(compile(fs.readFileSync('data/registeredBookingRepository.ts','utf8')),scope);
 return{repo:scope.exports.withRegisteredBookingAuthority({},store,()=>{}),calls,data,row};
}

test('registered bookings are read from the server even after an empty local cache; reload uses persisted canonical IDs without duplicates',async()=>{
 const f=registeredFixture();const rows=await f.repo.getMyBookings();assert.equal(rows.length,1);assert.equal(rows[0].serverBookingId,bookingId);assert.equal(f.calls[0].id,company);assert.equal(f.calls[0].user,owner);
 const original={...rows[0],id:'historical-local-id'},reload=registeredFixture([original]);const again=await reload.repo.getMyBookings();assert.equal(again.length,1);assert.equal(again[0].id,'historical-local-id');assert.equal(again[0].serverBookingId,bookingId);
});

test('unavailable imported booking links retain unresolved history and never pretend an empty link list is complete',async()=>{
 const original={id:'unresolved-history',customerId:owner},f=registeredFixture([original]);await assert.rejects(f.repo.getMyBookings(),/sin duplicarlas/);assert.equal(f.data.bookings.length,1);assert.equal(f.data.bookings[0],original);assert.equal(f.calls.length,0);
});

test('saving renamed professionals preserves their persisted IDs, distinct equal names and inactive state',async()=>{
 const source=fs.readFileSync('contexts/GoBusinessConfigContext.tsx','utf8'),ast=ts.createSourceFile('provider.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),fn=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='ensureBookingRecord').getText(ast);
 const staffIds=['66666666-6666-4666-8666-666666666666','77777777-7777-4777-8777-777777777777'],saved=[];
 const scope={exports:{},Error,SECTORS:[],isCloudId:value=>/^[0-9a-f-]{36}$/.test(value),serializeServiceConfiguration:rows=>rows,validateBookingResources:value=>value,validateBusinessTimezone:value=>value,deriveCancellationPolicy:()=>({}),
  getBusinesses:async()=>[{id:company,timezone:'UTC',bookingActive:false}],saveBusiness:async()=>{},getBookableItems:async()=>[],
  getStaff:async()=>staffIds.map((id,index)=>({id,businessId:company,name:'Previous '+index,active:index===0})),saveStaff:async row=>saved.push(plain(row)),getAvailabilityWindows:async()=>[],deleteStaff:async()=>{throw Error('Existing professional must not be removed');}};
 vm.runInNewContext(compile('export '+fn),scope);await scope.exports.ensureBookingRecord({businessId:company,businessName:'Existing',services:[],activeDays:[],plantillaItems:[{staffNames:['Renamed','Renamed'],staffIds,staffServices:[[],[]]}]},async()=>{},owner,company);
 assert.deepEqual(saved.map(row=>row.id),staffIds);assert.deepEqual(saved.map(row=>row.name),['Renamed','Renamed']);assert.deepEqual(saved.map(row=>row.active),[true,false]);
});

test('a verified owner activates the existing company only after its catalogue sync, with no duplicate company',async()=>{
 const source=fs.readFileSync('contexts/GoBusinessConfigContext.tsx','utf8'),ast=ts.createSourceFile('provider.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),fn=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='ensureBookingRecord').getText(ast);
 const events=[];let fail=false;
 const scope={exports:{},Error,SECTORS:[],isCloudId:value=>/^[0-9a-f-]{36}$/.test(value),serializeServiceConfiguration:rows=>rows,validateBookingResources:value=>value,validateBusinessTimezone:value=>value,deriveCancellationPolicy:()=>({}),
  getAuthenticatedUserId:async()=>owner,getBusinesses:async user=>{assert.equal(user,owner);return[{id:company,timezone:'Europe/Madrid',bookingActive:false}];},
  saveBusiness:async row=>events.push(['business',row.bookingActive]),getBookableItems:async()=>{events.push(['catalogue']);if(fail)throw Error('Catalogue offline');return[];},
  getStaff:async()=>[],getAvailabilityWindows:async()=>[],createBusiness:async()=>{throw Error('Duplicate business');}};
 vm.runInNewContext(compile('export '+fn),scope);
 const cfg={businessId:company,businessName:'Existing',timezone:'Europe/Madrid',bookingEnabled:true,services:[],activeDays:[],plantillaItems:[]};
 assert.equal(await scope.exports.ensureBookingRecord(cfg,async id=>assert.equal(id,company),owner,company),company);
 assert.equal(events.at(-1)[0],'business');assert.equal(events.at(-1)[1],true);
 assert.equal(events.filter(event=>event[0]==='business'&&event[1]===true).length,1);
 events.length=0;fail=true;
 await assert.rejects(scope.exports.ensureBookingRecord(cfg,async()=>{},owner,company),/Catalogue offline/);
 assert.equal(events.some(event=>event[0]==='business'&&event[1]===true),false);
 events.length=0;
 await assert.rejects(scope.exports.ensureBookingRecord({...cfg,businessId:undefined},async()=>{},owner,company),/empresa seleccionada ha cambiado/);
 assert.equal(events.length,0);
});
