import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const ts=createRequire(path.join(process.cwd(),'package.json'))('typescript');
const compile=s=>ts.transpileModule(s,{compilerOptions:{esModuleInterop:false,alwaysStrict:false,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const timing={exports:{},Intl};vm.runInNewContext(compile(readFileSync('data/serviceTiming.ts','utf8')),timing);
const plain=value=>JSON.parse(JSON.stringify(value));
function reactFixture(){
 const states=[];let cursor=0;
 const react={Fragment:'Fragment',createElement:(type,props,...children)=>({type,props:props??{},children}),useState:init=>{const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];}};
 react.useRef=initial=>react.useState(()=>({current:initial}))[0];
 return {react,reset:()=>{cursor=0;},unmount:()=>{cursor=0;states.length=0;}};
}
const native={Text:'Text',View:'View',Switch:'Switch',TextInput:'TextInput',TouchableOpacity:'TouchableOpacity',ScrollView:'ScrollView'};
function fixture(lang='es',initial){
 const hooks=reactFixture(),alerts=[],saves=[];let value=initial,persisted=JSON.stringify(initial??null);
 const scope={exports:{},require:name=>name==='react'?{...hooks.react,default:hooks.react}:name==='react-native'?{...native,Alert:{alert:(...args)=>alerts.push(args)}}:name==='@expo/vector-icons'?{Feather:'Feather'}:name==='@/contexts/LanguageContext'?{useLanguage:()=>({lang})}:name==='@/data/serviceTiming'?timing.exports:(()=>{throw new Error(name);})()};
 vm.runInNewContext(compile(readFileSync('components/empresa/ProfessionalGapPolicy.tsx','utf8')),scope);
 const render=()=>{hooks.reset();return scope.exports.ProfessionalGapPolicy({value,color:'#FFD700',onChange:p=>{value=p;saves.push(plain(p));persisted=JSON.stringify(p);}});};
 const expand=()=>{const tree=render();if(!byId(tree,'professional-gap-toggle').props.accessibilityState.expanded)byId(tree,'professional-gap-toggle').props.onPress();return render();};
 return {render,expand,alerts,saves,reload:()=>{hooks.unmount();value=JSON.parse(persisted)??undefined;}};
}
function all(tree){return [tree,...(Array.isArray(tree)?tree:tree?.children??[]).flatMap(child=>typeof child==='object'&&child!==null?all(child):[])];}
const byId=(tree,id)=>all(tree).find(node=>node?.props?.testID===id);
const text=tree=>typeof tree==='string'||typeof tree==='number'?String(tree):(Array.isArray(tree)?tree:tree?.children??[]).map(text).join('');
const staffA='33333333-3333-4333-8333-333333333333',staffB='44444444-4444-4444-8444-444444444444';
const business='11111111-1111-4111-8111-111111111111';
const day={shift1:{active:true,from:'09:00',to:'14:00'},shift2:{active:true,from:'16:00',to:'19:00'}};
function declaration(file,name){
 const ast=ts.createSourceFile('source.tsx',readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const node=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert.ok(node,name);return node.getText(ast);
}
function professionalFixture(initial){
 let config=plain(initial),persisted=JSON.stringify(config),currentId=staffA;
 const hooks=new Map(),react={Fragment:'Fragment',createElement:(type,props,...children)=>({type,props:props??{},children})};
 let active;
 const scope={exports:{},React:react,...native,Feather:'Feather',ProfessionalGapPolicy:'ProfessionalGapPolicy',GoTimeField:'GoTimeField',Alert:{alert(){}},
  Platform:{OS:'ios'},TEXT:'#111827',DIM:'#9CA3AF',RED:'#EF4444',SCHED_DAYS_SHORT:['L','M','X','J','V','S','D'],c:new Proxy({},{get:()=>({})}),
  Haptics:{selectionAsync:async()=>{},notificationAsync:async()=>{},NotificationFeedbackType:{Success:'success'}},
  buildDaysShortT:()=>['L','M','X','J','V','S','D'],buildDefaultStaffSchedules:()=>Object.fromEntries(Array.from({length:7},(_,i)=>[String(i),plain(day)])),
  useState:init=>active.react.useState(init),useLanguage:()=>({lang:'es',t:key=>key}),
  useBusinessConfig:()=>({config,updateConfig:patch=>{config={...config,...patch};persisted=JSON.stringify(config);}})};
 vm.runInNewContext(compile(declaration('components/empresa/EmpresaConfigScreen.tsx','ProfessionalScheduleSection')+';exports.Section=ProfessionalScheduleSection;'),scope);
 const render=(id=currentId)=>{currentId=id;if(!hooks.has(id))hooks.set(id,reactFixture());active=hooks.get(id);active.reset();return scope.exports.Section({staffName:id===staffA?'Ana':'Luis',staffId:id,businessId:business,color:'#FFD700'});};
 return {render,get config(){return config;},reload(){hooks.clear();config=JSON.parse(persisted);}};
}

test('exception is disabled by default; presets/custom input persist explicit authorization and can be disabled again',()=>{
 for(const lang of ['es','en']){
  const f=fixture(lang);let tree=f.expand();assert.equal(byId(tree,'professional-gap-enabled').props.value,false);
  assert.equal(byId(tree,'professional-gap-custom').props.editable,false);
  for(const hours of [24,12,6,3]){const option=byId(tree,'professional-gap-preset-'+hours);assert.equal(option.props.disabled,true);option.props.onPress();}
  assert.equal(f.saves.length,0,'inactive options cannot authorize or save a new value');
  byId(tree,'professional-gap-enabled').props.onValueChange(true);tree=f.render();assert.deepEqual(f.saves.at(-1),{allowLastMinuteGaps:true,lastMinuteMinutes:1440});
  for(const hours of [24,12,6,3]){byId(f.render(),'professional-gap-preset-'+hours).props.onPress();assert.deepEqual(f.saves.at(-1),{allowLastMinuteGaps:true,lastMinuteMinutes:hours*60});
   assert.equal(byId(f.render(),'professional-gap-preset-'+hours).props.accessibilityState.selected,true);}
  for(const [input,minutes]of [['17',1020],['1,5',90],['0.016666666666666666',1]]){
   byId(f.render(),'professional-gap-custom').props.onChangeText(input);byId(f.render(),'professional-gap-custom').props.onEndEditing();assert.equal(f.saves.at(-1).lastMinuteMinutes,minutes);
  }
  const before=f.saves.length;byId(f.render(),'professional-gap-custom').props.onChangeText('0');byId(f.render(),'professional-gap-custom').props.onEndEditing();assert.equal(f.saves.length,before);assert.equal(f.alerts.length,1);
  byId(f.render(),'professional-gap-enabled').props.onValueChange(false);assert.equal(f.saves.at(-1).allowLastMinuteGaps,false);assert.equal(byId(f.render(),'professional-gap-custom').props.editable,false);
  f.reload();f.expand();assert.equal(byId(f.render(),'professional-gap-enabled').props.value,false);assert.match(text(byId(f.render(),'professional-gap-selected')),/0\.016666/);
 }
});

test('only positive whole-minute custom windows are accepted; configuration never computes a frontend booking grid',()=>{
 for(const value of [0,-1,1.5,NaN,Infinity,'60',525601])assert.throws(()=>timing.exports.validateBookingGapPolicy({allowLastMinuteGaps:true,lastMinuteMinutes:value}));
 assert.deepEqual(plain(timing.exports.validateBookingGapPolicy({allowLastMinuteGaps:false,lastMinuteMinutes:1,authorizedBy:'untrusted'})),{allowLastMinuteGaps:false,lastMinuteMinutes:1});
});

test('custom intervals restore their visible value after reopening and independent professionals never share drafts',()=>{
 const ana=fixture('es',{allowLastMinuteGaps:true,lastMinuteMinutes:1020}),luis=fixture('es',{allowLastMinuteGaps:false,lastMinuteMinutes:360});
 ana.expand();
 assert.equal(byId(ana.render(),'professional-gap-custom').props.value,'17');
 byId(ana.render(),'professional-gap-custom').props.onChangeText('2.5');byId(ana.render(),'professional-gap-custom').props.onEndEditing();ana.reload();ana.expand();
 assert.equal(byId(ana.render(),'professional-gap-custom').props.value,'2.5');assert.match(text(byId(ana.render(),'professional-gap-selected')),/2\.5/);
 luis.reload();luis.expand();assert.equal(byId(luis.render(),'professional-gap-enabled').props.value,false);assert.equal(byId(luis.render(),'professional-gap-preset-6').props.accessibilityState.selected,true);assert.equal(luis.saves.length,0);
});

test('schedule collapsed or open: exceptions stay visible independently, with isolated per-professional saves and unchanged split shifts',()=>{
 const initial={businessId:business,staffSchedules:{[staffA]:{useCompanySchedule:false,daySchedules:{'0':day},gapPolicy:{allowLastMinuteGaps:true,lastMinuteMinutes:1020}},[staffB]:{useCompanySchedule:true,daySchedules:{},gapPolicy:{allowLastMinuteGaps:false,lastMinuteMinutes:360}}}};
 const f=professionalFixture(initial);let tree=f.render(staffA);
 assert.match(text(tree),/HORARIO DEL PROFESIONAL/);assert.equal(byId(tree,'professional-schedule-toggle').props.accessibilityState.expanded,false);
 assert.equal(all(byId(tree,'professional-schedule-section')).some(n=>n?.type==='ProfessionalGapPolicy'),false,'exceptions cannot be inside the schedule wrapper');
 let panel=all(tree).find(n=>n?.type==='ProfessionalGapPolicy');assert.ok(panel,'visible without expanding schedule');assert.equal(panel.props.key,staffA);
 panel.props.onChange({allowLastMinuteGaps:false,lastMinuteMinutes:1020});assert.deepEqual(f.config.staffSchedules[staffA].daySchedules,initial.staffSchedules[staffA].daySchedules);assert.deepEqual(f.config.staffSchedules[staffB],initial.staffSchedules[staffB]);
 byId(tree,'professional-schedule-toggle').props.onPress();tree=f.render(staffA);assert.equal(byId(tree,'professional-schedule-toggle').props.accessibilityState.expanded,true);assert.equal(all(tree).filter(n=>n?.type==='ProfessionalGapPolicy').length,1);
 assert.equal(all(tree).filter(n=>n?.type==='GoTimeField').length,4,'both existing shifts retain start and end controls');
 const company=all(tree).find(n=>n?.type==='TouchableOpacity'&&text(n)==='biz_company_schedule');assert.ok(company);company.props.onPress();
 assert.deepEqual(f.config.staffSchedules[staffA].gapPolicy,{allowLastMinuteGaps:false,lastMinuteMinutes:1020},'changing schedule mode preserves separate authorization');
 f.reload();tree=f.render(staffB);panel=all(tree).find(n=>n?.type==='ProfessionalGapPolicy');assert.equal(panel.props.key,staffB);assert.deepEqual(plain(panel.props.value),initial.staffSchedules[staffB].gapPolicy);
 panel.props.onChange({allowLastMinuteGaps:true,lastMinuteMinutes:720});f.reload();
 assert.deepEqual(f.config.staffSchedules[staffA].gapPolicy,{allowLastMinuteGaps:false,lastMinuteMinutes:1020});assert.deepEqual(f.config.staffSchedules[staffB].gapPolicy,{allowLastMinuteGaps:true,lastMinuteMinutes:720});
});

test('active and inactive exception text/input remains high contrast on white, with explicit selected/disabled states',()=>{
 const rgb=hex=>hex.slice(1,7).match(/../g).map(v=>parseInt(v,16)/255);
 const luminance=color=>color.map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
 const flatten=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
 for(const enabled of [false,true])for(const lang of ['es','en']){
  const tree=fixture(lang,{allowLastMinuteGaps:enabled,lastMinuteMinutes:360}).expand();let count=0;
  function inspect(node,bg=[1,1,1]){
   if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(n=>inspect(n,bg));return;}
   const style=flatten(node.props.style);
   if(style.backgroundColor){const hex=style.backgroundColor,alpha=hex.length===9?parseInt(hex.slice(7,9),16)/255:1;bg=rgb(hex).map((v,i)=>v*alpha+bg[i]*(1-alpha));}
   assert.ok(style.opacity===undefined||style.opacity===1,'disabled contents must not be faded out');
   for(const color of [style.color,node.props.placeholderTextColor].filter(Boolean)){
    const a=luminance(rgb(color)),b=luminance(bg),ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);assert.ok(ratio>=4.5,`${color}: contrast ${ratio}`);count++;
   }
   (node.children??[]).forEach(child=>inspect(child,bg));
  }
  inspect(tree);assert.ok(count>=10);assert.match(text(tree),lang==='es'?/HUECOS EXCEPCIONALES/:/EXCEPTIONAL GAPS/);
  assert.equal(byId(tree,'professional-gap-preset-6').props.accessibilityState.selected,true);assert.equal(byId(tree,'professional-gap-preset-6').props.accessibilityState.disabled,!enabled);
 }
});

test('existing storage/synchronization roundtrip preserves different authorizations and hours for two professionals',async()=>{
 const writes=new Map([[staffA,{id:staffA,businessId:business,name:'Ana',active:true,serviceIds:['cut']}],[staffB,{id:staffB,businessId:business,name:'Luis',active:true,serviceIds:['cut']}]]),windows=[];
 const scope={exports:{},...timing.exports,SECTORS:[],isCloudId:timing.exports.isStableBookingId,deriveCancellationPolicy:()=>({}),console:{log(){}},
  getBusinesses:async()=>[{id:business,timezone:'Europe/Madrid'}],saveBusiness:async()=>{},getBookableItems:async()=>[{id:'cut',title:'Corte',durationMinutes:20,price:12,customerCapacity:1,active:true}],
  getStaff:async()=>[...writes.values()].map(plain),saveStaff:async member=>{writes.set(member.id,plain(member));},getAvailabilityWindows:async()=>[],createAvailabilityWindow:async window=>windows.push(plain(window)),
  migrateDayScheduleEntry:v=>v.shift1?v:{shift1:{...v,active:true},shift2:{active:false}}};
 vm.runInNewContext(compile(declaration('contexts/GoBusinessConfigContext.tsx','ensureBookingRecord')+';exports.sync=ensureBookingRecord;'),scope);
 const stored=JSON.stringify({businessId:business,businessName:'Local',activeDays:[0],openFrom:'09:00',openTo:'19:00',daySchedules:{'0':day},
  services:[{name:'Corte',duration:20,price:12,capacity:1}],plantillaItems:[{staffNames:['Ana','Luis'],staffServices:[['Corte'],['Corte']]}],
  staffSchedules:{[staffA]:{useCompanySchedule:false,daySchedules:{'0':day},gapPolicy:{allowLastMinuteGaps:true,lastMinuteMinutes:1020}},[staffB]:{useCompanySchedule:true,daySchedules:{},gapPolicy:{allowLastMinuteGaps:false,lastMinuteMinutes:360}}}});
 await scope.exports.sync(JSON.parse(stored),async()=>{},'owner',business);
 assert.deepEqual(writes.get(staffA).gapPolicy,{allowLastMinuteGaps:true,lastMinuteMinutes:1020});assert.deepEqual(writes.get(staffB).gapPolicy,{allowLastMinuteGaps:false,lastMinuteMinutes:360});
 const before=plain([...writes.values()]);await scope.exports.sync(JSON.parse(stored),async()=>{},'owner',business);assert.deepEqual([...writes.values()],before);
 assert.deepEqual(windows.filter(w=>w.staffId===staffA).map(w=>[w.visibleStartHour,w.visibleEndHour]),[[9,14],[16,19],[9,14],[16,19]]);assert.equal(windows.some(w=>w.staffId===staffB),false);
});

test('canonical service and professional identities survive renames, retries and edits made during synchronization',async()=>{
 const service='55555555-5555-4555-8555-555555555555',owner='owner';let latest;
 const items=[{id:service,businessId:business,title:'Corte',durationMinutes:20,price:12,customerCapacity:1,active:true}];
 const members=[{id:staffA,businessId:business,name:'Ana',active:true,serviceIds:[service]}],calls=[];
 const scope={exports:{},...timing.exports,SECTORS:[],isCloudId:timing.exports.isStableBookingId,deriveCancellationPolicy:()=>({}),console:{log(){}},
  getBusinesses:async user=>{assert.equal(user,owner);return[{id:business,timezone:'Europe/Madrid'}];},saveBusiness:async(_row,user)=>assert.equal(user,owner),
  getBookableItems:async()=>items,getStaff:async()=>members,getAvailabilityWindows:async()=>[],
  saveBookableItem:async(row,user)=>{assert.equal(user,owner);calls.push(['service',row.id]);items[0]=plain(row);},
  saveStaff:async(row,user)=>{assert.equal(user,owner);calls.push(['staff',row.id]);members[0]=plain(row);return row;},
  deleteBookableItem:async()=>assert.fail('rename must preserve service'),deleteStaff:async()=>assert.fail('rename must preserve staff'),
  createBookableItem:async()=>assert.fail('rename must not create another service')};
 vm.runInNewContext(compile(declaration('contexts/GoBusinessConfigContext.tsx','ensureBookingRecord')+';exports.sync=ensureBookingRecord;'),scope);
 const cfg={businessId:business,businessName:'Existing',activeDays:[],services:[{id:service,name:'Corte nuevo',duration:20,price:12}],plantillaItems:[{id:'team',staffIds:[staffA],staffNames:['Ana nueva'],staffServices:[['Corte nuevo']]}],staffSchedules:{[staffA]:{useCompanySchedule:true,daySchedules:{},gapPolicy:{allowLastMinuteGaps:false,lastMinuteMinutes:360}}}};
 const legacy={...cfg,services:[{name:'Corte',duration:20,price:12}],plantillaItems:[{id:'team',staffNames:['Ana'],staffIds:['local-slot'],staffServices:[['Corte']]}],staffSchedules:{'local-slot':cfg.staffSchedules[staffA]}};
 const hydration={exports:{},require:key=>key==='./booking'?{getOwnedBusinesses:async()=>[{id:business,timezone:'Europe/Madrid'}],getCloudConfiguration:async()=>legacy,getOwnedBookableItems:async()=>items,getOwnedStaff:async()=>members,getAuthenticatedUserId:async()=>owner}:key==='./serviceTiming'?timing.exports:key==='@/data/goSectorData'?{SECTORS:[]}:undefined};
 vm.runInNewContext(compile(readFileSync('data/synchronizedBusinessConfig.ts','utf8')),hydration);
 const restored=await hydration.exports.loadSynchronizedBusinessConfig(business,owner,{});
 assert.equal(restored.services[0].id,service);assert.equal(restored.plantillaItems[0].staffIds[0],staffA);assert.deepEqual(plain(restored.staffSchedules[staffA]),cfg.staffSchedules[staffA]);
 const screen=ts.createSourceFile('screen.tsx',readFileSync('components/empresa/EmpresaConfigScreen.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const editor=screen.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='StepServicios');
 const save=editor.body.statements.find(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.some(decl=>decl.name.getText(screen)==='saveServices'));
 let patch;const ui={exports:{},config:{...cfg,services:[{...cfg.services[0],name:'Corte'}],plantillaItems:[{...cfg.plantillaItems[0],staffServices:[['Corte']]}]},demo:null,useCallback:fn=>fn,serializeServiceConfiguration:timing.exports.serializeServiceConfiguration,updateConfig:value=>{patch=plain(value);}};
 vm.runInNewContext(compile(save.getText(screen)+';exports.save=saveServices;'),ui);ui.exports.save(cfg.services);
 assert.equal(patch.services[0].id,service);assert.deepEqual(patch.plantillaItems[0].staffServices,[['Corte nuevo']]);
 await scope.exports.sync(cfg,async()=>{},owner,business,async row=>{latest=plain(row);});
 await scope.exports.sync(latest,async()=>{},owner,business);
 assert.equal(items[0].id,service);assert.equal(items[0].title,'Corte nuevo');assert.equal(members[0].id,staffA);assert.equal(members[0].name,'Ana nueva');
 assert.deepEqual(members[0].serviceIds,[service]);assert.deepEqual(latest.plantillaItems[0].staffIds,[staffA]);
 const identities={exports:{}};vm.runInNewContext(compile(readFileSync('data/businessConfigIdentity.ts','utf8')),identities);
 const before={...cfg,services:[{id:'draft',name:'Nuevo',duration:20,price:12}]},linked={...before,services:[{...before.services[0],id:service}]};
 const edited={...before,services:[{...before.services[0],name:'Editado mientras guarda',price:25}]};
 const merged=identities.exports.mergeBusinessConfigIdentities(edited,before,linked);
 assert.equal(merged.services[0].id,service);assert.equal(merged.services[0].name,'Editado mientras guarda');assert.equal(merged.services[0].price,25);
 assert.throws(()=>identities.exports.mergeBusinessConfigIdentities({...edited,businessId:'foreign'},before,linked),/empresa/);
 for(const broken of [{...cfg,services:[{...cfg.services[0],id:staffB}]},{...cfg,services:[cfg.services[0],cfg.services[0]]}])
  await assert.rejects(scope.exports.sync(broken,async()=>{},owner,business),/identidad|duplicados/);
});

test('public project diagnostics expose only a public reference and never inspect keys',()=>{
 for(const [url,expected]of [['https://abcdefghijklmnopqrst.supabase.co','abcdefghijklmnopqrst'],['https://name:password@abcdefghijklmnopqrst.supabase.co',null],['https://custom.invalid',null],['invalid',null]]){
  const scope={exports:{},URL,process:{env:{SUPABASE_URL:url}},require:()=>assert.fail('no connector or key lookup')};
  Object.defineProperty(scope.process.env,'SUPABASE_ANON_KEY',{get:()=>assert.fail('diagnostic must never read keys')});
  vm.runInNewContext(compile(readFileSync('../api-server/src/lib/supabase.ts','utf8')),scope);
  const result=scope.exports.supabaseProjectIdentity();assert.equal(result.projectRef,expected);assert.equal(Object.keys(result).length,2);
 }
});

test('recovered DEMO remains local, keeps both calendar projections and survives reopening without touching real storage',async()=>{
 const load=(file,imports={})=>{const scope={exports:{},Date,Intl,console,require:key=>{if(key in imports)return imports[key];assert.fail('DEMO must not import the real API: '+key);}};vm.runInNewContext(compile(readFileSync(file,'utf8')),scope);return scope.exports;};
 const stores=load('data/businessDemoStore.ts'),repositories=load('data/demoBookingRepository.ts',{'./businessDemoStore':stores,'./bookingServices':load('data/bookingServices.ts')});
 const storage=new Map([['real-booking-marker','untouched']]),owner='77777777-7777-4777-8777-777777777777';
 const initial={businessName:'DEMO conservada',sectorId:'belleza',subId:'peluqueria',address:'Local demo address',activeDays:[0],openFrom:'09:00',openTo:'18:00',daySchedules:{},staffSchedules:{},services:[{id:business,name:'Corte DEMO',duration:30,price:12}],plantillaItems:[{id:'team',emoji:'',label:'Profesionales',count:1,staffNames:['Ana DEMO'],staffServices:[['Corte DEMO']]}],completedSteps:[0,1,2,3,4,5,6,7]};
 const make=()=>stores.createBusinessDemoStore({ownerUserId:owner,initialConfig:initial,canUse:()=>true,serverBookings:false,storage:{getItem:async key=>storage.get(key)??null,setItem:async(key,value)=>storage.set(key,value)}});
 const store=make();await store.load();await store.updateConfig({paymentPolicy:0,approvalPolicy:0,cancelPolicy:0});await store.saveFloorPlan({id:store.planId,businessId:store.businessId,updatedAt:1,elements:[{id:'seat',label:'Ana DEMO',type:'silla',status:'disponible',reservable:true,x:0,y:0,width:30,height:40,capacity:1}]});
 const repo=repositories.createDemoBookingRepository(store,{now:()=>Date.parse('2030-01-07T08:00:00')});
 const item=(await repo.getBookableItems(store.businessId))[0],member=(await repo.getStaff(store.businessId))[0];assert.ok(!timing.exports.isStableBookingId(item.id));
 const hold=await repo.createHold({businessId:store.businessId,bookableItemId:item.id,customerId:owner,staffId:member.id,startDatetime:'2030-01-07T10:00:00',endDatetime:'2030-01-07T10:30:00',unitsReserved:1,peopleCount:1});
 assert.equal(hold.ok,true);const confirmed=await repo.claimSlot({...hold.booking,status:'CONFIRMED'});assert.equal(confirmed.ok,true);
 assert.equal(store.getSnapshot().reservations.length,1);assert.equal(store.getSnapshot().entries.length,1);assert.equal(repo.getCustomerEntries()[0].demoLocal,true);
 const reopened=make();await reopened.load();assert.equal(reopened.getSnapshot().bookings[0].id,confirmed.booking.id);assert.equal(storage.get('real-booking-marker'),'untouched');
});

// Local PostgreSQL and actual API/mobile code. Only the Supabase HTTP boundary
// and authentication provider are replaced. No Railway/Supabase credentials.
test('local API and PostgreSQL preserve one booking across accounts, restart and restored backup',async t=>{
 const apiRequire=createRequire(path.resolve('../api-server/package.json'));
 const {PGlite}=apiRequire('@electric-sql/pglite'),{btree_gist}=apiRequire('@electric-sql/pglite/contrib/btree_gist'),{pgcrypto}=apiRequire('@electric-sql/pglite/contrib/pgcrypto');
 const express=apiRequire('express'),crypto=apiRequire('node:crypto'),extensions={btree_gist,pgcrypto};
 let db=new PGlite({extensions}),server;
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const owner=uuid(1),otherOwner=uuid(2),customer=uuid(3),outsider=uuid(4),company=uuid(10),other=uuid(11),pending=uuid(12),cut=uuid(20),foreign=uuid(21),professional=uuid(30);
 const future=new Date(Date.now()+7*86400000);while(future.getUTCDay()!==1)future.setUTCDate(future.getUTCDate()+1);const dateISO=future.toISOString().slice(0,10);
 const base='../api-server/supabase',sql=name=>readFileSync(base+'/drafts/'+name,'utf8');
 const one=async(query,args=[])=>(await db.query(query,args)).rows[0]?.r;
 const actor=async(user,fn)=>{
  await db.exec('begin;set local role '+(user?'authenticated':'anon'));
  try{await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user??'']);const result=await fn();await db.exec('commit');return result;}
  catch(error){await db.exec('rollback');throw error;}
 };
 const load=(file,imports,globals={})=>{const scope={exports:{},URL,URLSearchParams,Headers,Response,Intl,Date,Error,console,AbortSignal,setTimeout,clearTimeout,process:{env:{}},...globals,require:name=>{
  if(name in imports)return imports[name];throw Error('Unexpected dependency '+name+' in '+file);
 }};vm.runInNewContext(compile(readFileSync(file,'utf8')),scope,{filename:file});return scope.exports;};
 try{
  await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;");
  for(const name of readdirSync(base+'/migrations').filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(base+'/migrations/'+name,'utf8'));
  for(const name of ['booking_multi_service_v2.sql','booking_negotiation_v1.sql','booking_verification_v1.sql','booking_timeline_v1.sql','booking_phase_wait_v1.sql','booking_gap_policy_v1.sql','booking_calendar_exceptions_v1.sql','booking_calendar_business_links_v1.sql','booking_calendar_source_guard_v1.sql'])await db.exec(sql(name));
  const predecessor=await one("select pg_get_functiondef('public.go_booking_calendar_business(text)'::regprocedure) r");
  await db.exec(sql('booking_calendar_timezone_v1.sql'));
  assert.equal(await one("select pg_get_functiondef('public.go_booking_calendar_business(text)'::regprocedure) r"),predecessor,'timezone migration must retain links');
  await db.exec(sql('booking_calendar_contract_v2.sql'));await db.exec(sql('booking_calendar_contract_v2.sql'));
  await db.exec(sql('booking_calendar_timezone_guard_v2.sql'));await db.exec(sql('booking_calendar_timezone_guard_v2.sql'));
  for(const user of [owner,otherOwner,customer,outsider])await db.query('insert into auth.users(id,email) values($1,$2)',[user,user+'@isolated.invalid']);
  await db.query("update public.profiles set role='empresa' where id in ($1,$2)",[owner,otherOwner]);
  await db.query("insert into public.businesses(id,owner_id,name,verified,booking_enabled,timezone,ui_metadata) values($1,$2,'Local company',true,true,'Europe/Madrid','{\"category\":\"peluqueria\"}'),($3,$4,'Other company',true,true,'UTC','{\"category\":\"peluqueria\"}'),($5,$2,'Pending fixture',false,false,'UTC','{}')",[company,owner,other,otherOwner,pending]);
  await db.query("insert into public.services(id,business_id,name,duration_minutes,price,currency) values($1,$2,'Corte',30,15,'EUR'),($3,$4,'Other service',30,15,'EUR')",[cut,company,foreign,other]);
  await db.query("insert into public.staff(id,business_id,display_name,ui_metadata) values($1,$2,'Professional',jsonb_build_object('serviceIds',jsonb_build_array($3::text)))",[professional,company,cut]);
  await db.query("insert into public.availability(business_id,weekday,start_time,end_time,timezone) values($1,1,'09:00','12:00','Europe/Madrid')",[company]);
  const definitions={go_booking_gap_policy_version:[],go_booking_phase_policy_version:[],go_booking_calendar_business:[['p_source_id','text']],
   go_booking_availability:[['p_business_id','uuid'],['p_service_ids','uuid[]'],['p_staff_id','uuid'],['p_from','timestamptz'],['p_to','timestamptz'],['p_date_iso','date'],['p_days','integer'],['p_dates_only','boolean'],['p_step_minutes','integer']],
   go_create_timeline_booking:[['p_business_id','uuid'],['p_service_ids','uuid[]'],['p_starts_at','timestamptz'],['p_staff_id','uuid'],['p_request_key','text'],['p_notes','text'],['p_status','public.booking_status'],['p_customer_id','uuid'],['p_expected_plan','jsonb'],['p_expected_end_at','timestamptz']],
   go_booking_receipts:[['p_business_id','uuid']],
   go_negotiate_booking:[['p_booking_id','uuid'],['p_operation','text'],['p_request_id','uuid'],['p_expected_revision','bigint'],['p_proposal_id','uuid'],['p_date_iso','text'],['p_time','text'],['p_starts_at','timestamptz'],['p_financial_consent','boolean']],
  };
  let missingSource=false;
  const boundary={bearerHeader:value=>value?{Authorization:value}:{},supabaseProjectIdentity:()=>({projectRef:null,transport:'isolated-test'}),supabaseRequest:async(url,init={})=>{
   const token=init.headers?.Authorization,user=token?.startsWith('Bearer local-')?token.slice(13):null;
   if(url==='/auth/v1/user')return Response.json(user?{id:user}:{},{status:user?200:401});
   try{return await actor(user,async()=>{
    const parsed=new URL(url,'http://isolated.invalid'),name=parsed.pathname.split('/').at(-1);
    if(parsed.pathname.includes('/rpc/')){
     if(name==='go_booking_calendar_business'&&missingSource)return Response.json({code:'PGRST202'},{status:404});
     const fields=definitions[name];assert.ok(fields,'Unknown RPC '+name);const body=JSON.parse(init.body??'{}');
     const result=await one('select public.'+name+'('+fields.map(([key,type],i)=>key+'=>$'+(i+1)+'::'+type).join(',')+') r',fields.map(([key,type])=>type==='jsonb'?JSON.stringify(body[key]??null):body[key]??null));return Response.json(result);
    }
    assert.ok(['businesses','business_verification_requests','business_settings','services','staff','availability'].includes(name),'Unexpected table '+name);
    const allowed=['id','business_id','owner_id','verified','booking_enabled','active'],values=[],filters=[];
    for(const [key,value]of parsed.searchParams){if(!allowed.includes(key))continue;
     if(value.startsWith('eq.')){values.push(value.slice(3));filters.push(key+'=$'+values.length);}
     else if(value.startsWith('in.(')){const ids=value.slice(4,-1).split(',');values.push(ids);filters.push(key+'=any($'+values.length+'::uuid[])');}
    }
    const where=filters.length?' where '+filters.join(' and '):'';
    if((init.method??'GET')==='GET')return Response.json((await db.query('select * from public.'+name+where,values)).rows);
    assert.equal(init.method,'PATCH');const body=JSON.parse(init.body),keys=Object.keys(body);
    assert.ok(keys.every(key=>['name','address','booking_enabled','ui_metadata','display_name','active'].includes(key)));
    const offset=values.length;values.push(...keys.map(key=>key==='ui_metadata'?JSON.stringify(body[key]):body[key]));
    return Response.json((await db.query('update public.'+name+' set '+keys.map((key,i)=>key+'=$'+(offset+i+1)).join(',')+where+' returning *',values)).rows);
   });}catch(error){return Response.json({code:error.code,message:error.message},{status:error.code==='42501'?403:422});}
  }};
  const publication=load('../../lib/api-zod/src/module-publication.ts',{});
  const policy=load('../api-server/src/lib/bookingGapPolicy.ts',{'./supabase':boundary});
  const modules=load('../api-server/src/lib/modulePublication.ts',{'./supabase':boundary,'@workspace/api-zod':publication,'../middleware/requireAdmin':{requireAdmin:async(_req,res)=>res.status(403).json({code:'ADMIN_PERMISSION_REQUIRED'})}});
  const imports={'express':express,'node:crypto':crypto,'../lib/supabase':boundary,'../lib/bookingGapPolicy':policy,'../lib/modulePublication':modules,'@workspace/api-zod':publication,
   '../lib/bookingServiceContract':{bookingCapabilities:async()=>{throw Error('Legacy circuit forbidden');},createServiceBooking:async()=>{throw Error('Legacy circuit forbidden');}}};
  const app=express();app.use(express.json());app.use('/api/supabase/manage',load('../api-server/src/routes/management.ts',imports).default);
  for(const name of ['modulePublication','bookingTimeline','bookingCalendar','bookingNegotiation','supabase'])app.use('/api/supabase',load('../api-server/src/routes/'+name+'.ts',imports).default);
  server=await new Promise(resolve=>{const listening=app.listen(0,'127.0.0.1',()=>resolve(listening));});
  const apiBase='http://127.0.0.1:'+server.address().port+'/api';
  const request=(user,route,init={})=>fetch(apiBase+'/supabase'+route,{...init,headers:{...(user?{Authorization:'Bearer local-'+user}:{}),'Content-Type':'application/json',...init.headers}});
  const timeline=load('data/bookingTimeline.ts',{});
  const mobile=user=>{
   const state={user,offline:false},storage=new Map([['go_bookings_v1',JSON.stringify([{id:'demo-existing',businessId:'demo-local',status:'CONFIRMED'}])]]);
   const session=async()=>state.user?{access_token:'local-'+state.user,user:{id:state.user}}:null;
   const api=load('data/booking.ts',{'@react-native-async-storage/async-storage':{default:{getItem:async key=>storage.get(key)??null,setItem:async(key,value)=>storage.set(key,value)}},'react-native':{Platform:{OS:'ios'}},'@/lib/loginResponse':{loginApiBase:()=>apiBase},
    '@/lib/authSession':{readAuthSession:session,AuthSessionRequiredError:class extends Error{},fetchWithAuth:async(url,init,required,expected)=>{if(state.offline)throw Error('local backend offline');if(required&&!state.user||expected&&expected!==state.user)throw Error('session changed');return fetch(url,init);}},
    './goSearchAliases':{normalize:value=>value.toLowerCase(),expandSearchTerms:value=>[value.toLowerCase()]},'./bookingTimeline':timeline,'@workspace/api-zod':publication},{fetch});
   return {api,state,storage};
  };
  await t.test('verification, ownership, source fallback and service assignments remain tenant scoped',async()=>{
   await assert.rejects(actor(null,()=>one('select public.go_booking_calendar_business($1) r',[company])),/permission denied/);
   assert.equal((await request(null,'/booking-calendar-business?source_id='+company)).status,401);
   assert.equal((await request(otherOwner,'/booking-calendar-business?source_id='+company)).status,404);
   const source=await (await request(owner,'/booking-calendar-business?source_id='+company)).json();assert.equal(source.serviceLinks[0].sourceId,cut);assert.equal(source.bookingAuthority,false);
   missingSource=true;const fallback=await(await request(owner,'/booking-calendar-business?source_id='+company)).json();assert.equal(fallback.businessId,company);assert.equal(fallback.bookingAuthority,false);
   assert.equal((await request(owner,'/booking-calendar-business?source_id=unreviewed-local-id')).status,501);missingSource=false;
   assert.equal((await request(owner,'/manage/businesses/'+pending+'/staff')).status,403);
   assert.equal((await request(otherOwner,'/manage/businesses/'+company+'/staff')).status,404);
   assert.equal((await request(owner,'/manage/businesses/'+company+'/staff/'+professional,{method:'PATCH',body:JSON.stringify({ui_metadata:{serviceIds:[foreign]}})})).status,400);
   await db.query("update public.staff set ui_metadata=ui_metadata||'{\"calendarSourceStaffId\":\"reviewed-local-staff\"}' where id=$1",[professional]);
   assert.equal((await request(owner,'/manage/businesses/'+company+'/staff/'+professional,{method:'PATCH',body:JSON.stringify({ui_metadata:{serviceIds:[cut],emoji:'A'}})})).status,200);
   assert.equal(await one("select ui_metadata->>'calendarSourceStaffId' r from public.staff where id=$1",[professional]),'reviewed-local-staff');
   assert.equal((await request(owner,'/manage/businesses/'+company+'/staff/'+professional,{method:'PATCH',body:JSON.stringify({ui_metadata:{calendarSourceStaffId:'invented'}})})).status,409);
   assert.equal((await request(owner,'/manage/businesses/'+company,{method:'PATCH',body:JSON.stringify({timezone:'UTC'})})).status,409);
   assert.equal((await request(owner,'/manage/businesses/'+company,{method:'PATCH',body:JSON.stringify({timezone:'Europe/Madrid',name:'Existing company'})})).status,200);
  });
  let booked,candidate;
  await t.test('actual mobile availability/confirmation and both participant calendars use the same persisted ID',async()=>{
   const client=mobile(customer),enterprise=mobile(owner);const demo=client.storage.get('go_bookings_v1');
   await client.api.purgeBookingsOnce();assert.equal(client.storage.get('go_bookings_v1'),demo,'bootstrap must preserve existing DEMO reservations');
   assert.equal((await client.api.getActivebusinesses()).length,2);
   const available=await client.api.getTimelineAvailability(company,[cut],dateISO,professional);assert.equal(available.timezone,'Europe/Madrid');
   const slot=available.slots.find(row=>row.startDatetime.slice(11,16)==='09:00');assert.ok(slot);
   candidate={id:'local-integration-retry',businessId:company,bookableItemId:cut,customerId:customer,status:'CONFIRMED',unitsReserved:1,peopleCount:1,...slot};
   booked=await client.api.checkAndClaimBookingSlot(candidate);assert.equal(booked.ok,true);assert.equal((await client.api.checkAndClaimBookingSlot(candidate)).booking.id,booked.booking.id);
   assert.equal((await client.api.getLiveCustomerBookings())[0].id,booked.booking.id);assert.equal((await enterprise.api.getLiveBusinessBookings(company,owner))[0].id,booked.booking.id);
   assert.equal(client.storage.get('go_bookings_v1'),demo);
   assert.equal(await one('select count(*)::int r from public.bookings'),1);
   const collision=await mobile(outsider).api.checkAndClaimBookingSlot({...candidate,id:'another-customer',customerId:outsider});assert.equal(collision.ok,false);
   const busy=await client.api.getTimelineAvailability(company,[cut],dateISO,professional);assert.ok(!busy.slots.some(row=>row.startInstant===slot.startInstant));
   await assert.rejects(client.api.getTimelineAvailability(company,[foreign],dateISO,professional));
   await actor(owner,()=>one('select public.go_save_booking_calendar_exception($1,$2,$3,$4,0,$5,false) r',[company,dateISO,professional,JSON.stringify([{kind:'closed',startMinute:660,endMinute:720}]),'local-closure']));
   const closed=await client.api.getTimelineAvailability(company,[cut],dateISO,professional);assert.ok(!closed.slots.some(row=>row.startDatetime.slice(11,16)>='11:00'));
   await assert.rejects(actor(otherOwner,()=>one('select public.go_save_booking_calendar_exception($1,$2,$3,$4,0,$5,false) r',[company,dateISO,professional,JSON.stringify([{kind:'closed',startMinute:540,endMinute:600}]),'foreign-closure'])),/FORBIDDEN/);
   assert.equal((await mobile(otherOwner).api.getLiveBusinessBookings(company,otherOwner)).length,0);
   assert.equal((await mobile(outsider).api.getLiveCustomerBookings()).length,0);
   client.state.user=null;await assert.rejects(client.api.getLiveCustomerBookings());
   assert.equal((await mobile(customer).api.getLiveCustomerBookings())[0].id,booked.booking.id);
   client.state.user=customer;client.state.offline=true;await assert.rejects(client.api.checkAndClaimBookingSlot({...candidate,id:'offline-reference'}),/offline/);assert.equal(client.storage.get('go_bookings_v1'),demo);
   enterprise.state.user=otherOwner;
   await assert.rejects(enterprise.api.saveStaff({id:professional,businessId:company,name:'Forbidden',active:true},owner));
   await assert.rejects(enterprise.api.saveCloudConfiguration(company,{businessName:'Foreign'},owner));
  });
  await t.test('timezone locks, DST validation, exact rollback and backup restoration retain persisted data',async()=>{
   await assert.rejects(actor(owner,()=>one("select public.go_set_booking_calendar_timezone($1,'UTC','Europe/Madrid') r",[company])),/HAS_COMMITMENTS/);
   await assert.rejects(actor(owner,()=>db.query("update public.businesses set timezone='UTC' where id=$1",[company])),/HAS_COMMITMENTS/);
   await db.exec(sql('booking_calendar_timezone_guard_v2_down.sql'));await db.exec(sql('booking_calendar_timezone_guard_v2.sql'));
   await assert.rejects(one("select go_booking_timeline_private.calendar_boundary('2030-03-31',150,'Europe/Madrid') r"),/NONEXISTENT/);
   await assert.rejects(one("select go_booking_timeline_private.calendar_boundary('2030-10-27',150,'Europe/Madrid') r"),/AMBIGUOUS/);
   await db.exec(predecessor);assert.equal(await one("select pg_get_functiondef('public.go_booking_calendar_business(text)'::regprocedure) r"),predecessor);
   await db.exec(sql('booking_calendar_contract_v2.sql'));
   const backup=await db.dumpDataDir('none');await db.close();db=new PGlite({extensions,loadDataDir:backup});
   assert.equal(await one('select count(*)::int r from public.bookings'),1);
   assert.equal((await mobile(customer).api.getLiveCustomerBookings())[0].id,booked.booking.id);
   assert.equal((await mobile(owner).api.getLiveBusinessBookings(company,owner))[0].id,booked.booking.id);
  });
  await t.test('modification and cancellation propagate through the existing negotiation engine to both accounts',async()=>{
   const client=mobile(customer),enterprise=mobile(owner),bookingId=booked.booking.id;
   await assert.rejects(mobile(outsider).api.changeBookingRequest(bookingId,'cancel',{expectedRevision:0},outsider));
   await assert.rejects(client.api.changeBookingRequest(bookingId,'propose',{expectedRevision:0,dateISO,time:'10:00'},customer),error=>error.code==='BOOKING_FINANCIAL_ACCEPTANCE_REQUIRED');
   const proposal=await client.api.changeBookingRequest(bookingId,'propose',{expectedRevision:0,dateISO,time:'10:00',acceptFinancialTerms:true},customer);
   assert.ok(proposal.changeProposal?.id);
   const accepted=await enterprise.api.changeBookingRequest(bookingId,'accept',{expectedRevision:proposal.changeRevision,proposalId:proposal.changeProposal.id,acceptFinancialTerms:true},owner);
   const wall=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(accepted.startInstant??accepted.startDatetime));
   assert.equal(wall,'10:00');
   const cancelled=await client.api.changeBookingRequest(bookingId,'cancel',{expectedRevision:accepted.changeRevision},customer);assert.equal(cancelled.status,'CANCELLED');
   assert.equal((await enterprise.api.getLiveBusinessBookings(company,owner))[0].status,'CANCELLED');
   assert.equal((await mobile(customer).api.getLiveCustomerBookings())[0].status,'CANCELLED');assert.equal(await one('select count(*)::int r from public.bookings'),1);
  });
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await db.close();}
});
