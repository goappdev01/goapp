import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const req=createRequire(path.join(process.cwd(),'package.json')),ts=req('typescript');
const {React,createRoot,document}=req('./tests/helpers/react-lifecycle.cjs');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const X='33333333-3333-4333-8333-333333333333',Y='44444444-4444-4444-8444-444444444444';
const initial={businessName:'',address:'',cartaUrl:'',sectorId:null,subId:null,plantillaItems:[],activeDays:[0,1,2,3,4],openFrom:'09:00',openTo:'20:00',daySchedules:{},services:[],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,bookingEnabled:false,completedSteps:[],paymentMethod:null,isBusinessActive:false,staffSchedules:{}};
const plain=v=>JSON.parse(JSON.stringify(v));
function loader(overrides={}){
 const cache=new Map();
 function load(file){
  file=path.normalize(file);if(cache.has(file))return cache.get(file);
  const exports={};cache.set(file,exports);
  let code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{exports,console,Date,Intl,Math,Promise,Set,Map,WeakSet,URL,URLSearchParams,setTimeout,clearTimeout,require:key=>{
   if(key in overrides)return overrides[key];if(key==='@workspace/api-zod')return load('../../lib/api-zod/src/pickup.ts');if(key==='react')return React;
   if(key==='@react-native-async-storage/async-storage')return{};
   if(key==='./registeredBookingRepository')return{withRegisteredBookingAuthority:()=>{throw Error('Live booking forbidden');}};
   if(key.startsWith('@/'))return load(key.slice(2)+'.ts');
   if(key.startsWith('.'))return load(path.resolve(path.dirname(file),key+'.ts'));
   throw Error('Forbidden dependency '+key+' in '+file);
  }},{filename:file});return exports;
 }return load;
}
const memoryStorage=(disk=new Map())=>({disk,getItem:async k=>disk.get(k)??null,setItem:async(k,v)=>{disk.set(k,v);}});
async function configure(store,label){
 await store.updateConfig({businessName:label,sectorId:'restauracion',subId:'restaurante',services:[{name:'Service '+label,duration:30,price:0}],plantillaItems:[{id:'resources',label:'Mesas',count:1,capacity:4,staffNames:['Professional '+label],staffServices:[['Service '+label]]}],completedSteps:[0,1,2,3,4,5,6,7]});
}
test('two independent owners and several companies share no professionals, services, plans or reservations after reopening',async()=>{
 const load=loader(),api=load('data/businessDemoStore.ts'),catalogApi=load('data/businessDemoCatalog.ts'),disk=memoryStorage();let current=A;
 const make=owner=>catalogApi.createBusinessDemoCatalog({ownerUserId:owner,initialConfig:initial,storage:disk,canUse:()=>current===owner});
 const ca=make(A);await ca.load();await ca.create('A-one');const a1=ca.getSelectedStore();await configure(a1,'A-one');
 await ca.create('A-two');const a2=ca.getSelectedStore();await configure(a2,'A-two');
 await ca.select(a1.documentKey);assert.equal(ca.getSelectedStore().businessId,a1.businessId);
 assert.notEqual(a1.businessId,a2.businessId);assert.notEqual(a1.planId,a2.planId);
 for (const [store,label] of [[a1,'A-one'],[a2,'A-two']]) await store.saveFloorPlan({id:store.planId,businessId:store.businessId,updatedAt:1,elements:[{id:store.businessId+'_original-table',type:'mesa',label:'Mesa '+label,capacity:4,x:0,y:0,width:80,height:80,status:'disponible',reservable:true,demoKind:'physical'}]});
 for (const [store,label] of [[a1,'A-one'],[a2,'A-two']]) {
  const data=store.getSnapshot(); assert.ok(data.plan.elements.length);
  await store.saveReservations(store.planId,[{id:'same-local-reservation-id',planId:store.planId,elementId:data.plan.elements[0].id,customerName:'Synthetic customer '+label,dateISO:'2030-01-07',date:'2030-01-07',time:'12:00',status:'pendiente',createdAt:1}]);
  const repo=load('data/demoBookingRepository.ts').createDemoBookingRepository(store);
  assert.deepEqual(plain((await repo.getStaff(store.businessId)).map(p=>p.name)),['Professional '+label]);
  assert.equal((await repo.getMyBookings()).length,1);assert.equal((await repo.getMyBookings())[0].businessId,store.businessId);
 }
 assert.notEqual(a1.getSnapshot().bookings[0].id,a2.getSnapshot().bookings[0].id);
 assert.deepEqual(plain(a1.getSnapshot().config.services.map(s=>s.name)),['Service A-one']);
 assert.deepEqual(plain(a2.getSnapshot().config.services.map(s=>s.name)),['Service A-two']);
 assert.ok(a1.getSnapshot().config.plantillaItems[0].staffIds.every(id=>id.startsWith(a1.businessId+'_')));
 const snapshot=a1.getSnapshot();assert.equal(snapshot,a1.getSnapshot());assert.ok(Object.isFrozen(snapshot.config.services));
 assert.throws(()=>snapshot.config.services.push({name:'Other company',duration:1,price:0}));
 current=B;assert.throws(()=>a1.getSnapshot(),/autorizado/);assert.throws(()=>ca.getCompanies(),/autorizado/);assert.throws(()=>ca.getSelectedStore(),/autorizado/);
 await assert.rejects(a1.updateConfig({businessName:'Unauthorized'}));
 const cb=make(B);await cb.load();await cb.create('B-one');const b1=cb.getSelectedStore();await configure(b1,'B-one');
 assert.ok(cb.getCompanies().every(c=>!c.name.startsWith('A-')));
 const foreign={...plain(a1===a2?null:snapshot),ownerUserId:B};await assert.rejects(b1.importSnapshot(foreign));
 current=A;const reopened=make(A);await reopened.load();
 assert.equal(reopened.getSelectedStore().getSnapshot().config.businessName,'A-one');
 assert.ok(reopened.getCompanies().some(c=>c.name==='A-two'));
 assert.throws(()=>b1.getSnapshot(),/autorizado/);
 const repo=load('data/demoBookingRepository.ts').createDemoBookingRepository(reopened.getSelectedStore());
 current=B;assert.throws(()=>repo.getCustomerEntries(),/autorizado/);
 await assert.rejects(repo.getBookableItems(a1.businessId));
});
test('floor caches require current ownership, isolate users, preserve originals and reject late account responses',async()=>{
 const storage=memoryStorage();let identity={userId:A,revision:1},owned={[A]:[X,Y],[B]:[Y]},reads=0,release,started;
 const auth={captureAuthIdentity:async()=>identity&&{...identity},isAuthIdentityCurrent:async who=>!!identity&&who.userId===identity.userId&&who.revision===identity.revision};
 const load=loader({'@react-native-async-storage/async-storage':{__esModule:true,default:storage},'@/lib/authSession':auth,'./booking':{getOwnedBusinesses:async user=>(owned[user]??[]).map(id=>({id}))}});
 const api=load('data/floorPlan.ts'),p={id:'plan-x',businessId:X,elements:[],updatedAt:1},original=JSON.stringify(p);
 storage.disk.set('go_floor_plan_v1_'+X,original);
 assert.equal((await api.loadFloorPlan(X)).id,p.id);
 assert.equal(storage.disk.get('go_floor_plan_v1_'+X),original);
 assert.ok([...storage.disk.keys()].some(k=>k.includes(A)&&k.endsWith(X)));
 identity={userId:B,revision:2};await assert.rejects(api.loadFloorPlan(X));await assert.rejects(api.saveFloorPlan(p));
 identity={userId:A,revision:3};await api.saveFloorPlan({...p,businessId:Y,id:'shared-authorized'});
 identity={userId:B,revision:4};assert.equal(await api.loadFloorPlan(Y),null,'No other user scoped cache is adopted without a legacy original');
 identity={userId:A,revision:5};
 storage.disk.set('go_floor_reservations_v1_plan-x',JSON.stringify([{id:'r',planId:'plan-x',elementId:'e'}]));
 assert.equal((await api.loadReservations('plan-x',X)).length,1);await assert.rejects(api.loadReservations('plan-x',Y));await assert.rejects(api.loadFloorPlan('my_business'));
 const originalRead=storage.getItem;storage.getItem=async k=>{reads++;if(k.endsWith(X)){started?.();await new Promise(r=>release=r);}return originalRead(k);};
 const began=new Promise(r=>started=r);const pending=api.loadFloorPlan(X);await began;identity={userId:B,revision:6};release();await assert.rejects(pending,/sesión/);
 assert.equal(storage.disk.get('go_floor_plan_v1_'+X),original);
});
async function providerFixture({storage=memoryStorage(),remote=new Map(),user=A}={}){
 const sessionListeners=new Set(),stateListeners=new Set();let admin={userId:user,isOwner:true,checking:false,allowed:true},value;
 const AppState={currentState:'active',addEventListener:(_event,fn)=>{stateListeners.add(fn);return{remove:()=>stateListeners.delete(fn)}}};
 const events={onSessionChanged:fn=>{sessionListeners.add(fn);return()=>sessionListeners.delete(fn);}};
 const load=loader({'react-native':{AppState},'@react-native-async-storage/async-storage':{__esModule:true,default:storage},
  '@/contexts/GoAdminAccessContext':{useAdminAccess:()=>admin},'./GoAdminAccessContext':{useAdminAccess:()=>admin},'@/lib/sessionEvents':events,
  '@/data/businessDocumentApi':{businessDocumentApi:owner=>({read:async id=>{if(admin.userId!==owner||!admin.isOwner)throw Error('Denied owner');return plain(remote.get(owner+':'+id)??{revision:0,payload:null});},
   write:async(id,payload,expected)=>{if(admin.userId!==owner||!admin.isOwner)throw Error('Denied owner');const key=owner+':'+id,old=remote.get(key)??{revision:0,payload:null};if(old.revision!==expected)throw Error('Conflict');const next={revision:expected+1,payload:plain(payload)};remote.set(key,next);return plain(next);}})}});
 const provider=load('contexts/OwnerBusinessDemoContext.tsx');
 function Read(){value=provider.useOwnerBusinessDemo();React.useSyncExternalStore(value.demo?.subscribe??(()=>()=>{}),value.demo?.getSnapshot??(()=>null));return React.createElement('span',null,value.config?.businessName??'no authorized company');}
 const root=createRoot(document.createElement('div'));
 const settle=async cb=>React.act(async()=>{await cb?.();for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));});
 const render=()=>settle(()=>root.render(React.createElement(provider.OwnerBusinessDemoProvider,{initialConfig:initial},React.createElement(Read))));
 await render();
 return{get value(){return value},storage,remote,settle,render,
  async session(user){await settle(()=>{admin=user?{userId:user,isOwner:true,allowed:true,checking:false}:{userId:null,isOwner:false,allowed:false,checking:false};for(const fn of sessionListeners)fn();});await render();await settle();await settle();},
  async close(){await settle(()=>root.unmount());}};
}
test('real owner provider invalidates retained stores at logout, account switch and same-owner re-login; reopen preserves each company',async()=>{
 const f=await providerFixture();try{
  await f.settle(()=>f.value.catalog.create('First owner business'));const oldCatalog=f.value.catalog,oldStore=f.value.demo;
  await f.settle(()=>oldStore.updateConfig({businessName:'Private A'}));
  await f.session(null);assert.equal(f.value.loaded,false);assert.equal(f.value.demo,undefined);assert.throws(()=>oldStore.getSnapshot());assert.throws(()=>oldCatalog.getCompanies());
  await f.session(B);await f.settle(()=>f.value.catalog.create('Second owner business'));assert.equal(f.value.config.businessName,'Second owner business');assert.throws(()=>oldStore.getSnapshot());
  await f.session(A);assert.equal(f.value.config.businessName,'Private A');assert.notEqual(f.value.demo,oldStore);assert.throws(()=>oldStore.getSnapshot(),'Old session stays revoked even after same owner returns');
 }finally{await f.close();}
});


test('closing and reopening the application rehydrates only the authenticated owner catalogue',async()=>{
 const first=await providerFixture();await first.settle(()=>first.value.catalog.create('Reopen A'));const savedId=first.value.demo.businessId;await first.close();
 const second=await providerFixture({storage:first.storage,remote:first.remote,user:B});try{assert.ok(!second.value.catalog.getCompanies().some(c=>c.name==='Reopen A'));}finally{await second.close();}
 const reopened=await providerFixture({storage:first.storage,remote:first.remote,user:A});try{await reopened.settle();await reopened.settle();assert.equal(reopened.value.config.businessName,'Reopen A');assert.equal(reopened.value.demo.businessId,savedId);}finally{await reopened.close();}
});

test('operational first render never labels old professionals or floor state as another selected business',()=>{
 const source=fs.readFileSync('components/booking/GoReservasConfigScreen.tsx','utf8');
 const file=ts.createSourceFile('screen.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const expressions={};const visit=node=>{if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&['businessId','liveProfessionals','reservas','elements'].includes(node.name.text)&&node.initializer)expressions[node.name.text]=node.initializer.getText(file);ts.forEachChild(node,visit);};visit(file);
 const evaluate=(name,args)=>vm.runInNewContext(expressions[name],args);
 assert.equal(evaluate('businessId',{demoStore:undefined,config:{businessId:Y}}),Y);
 const privateRows=[{name:'Previous company private name'}];
 assert.equal(evaluate('liveProfessionals',{professionalState:{businessId:X,rows:privateRows},config:{businessId:Y}}).length,0);
 assert.equal(evaluate('liveProfessionals',{professionalState:{businessId:Y,rows:privateRows},config:{businessId:Y}}),privateRows);
 assert.equal(evaluate('reservas',{floorBusinessId:X,businessId:Y,storedReservations:privateRows}).length,0);
 assert.equal(evaluate('elements',{floorBusinessId:X,businessId:Y,storedElements:privateRows}).length,0);
});
