import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
const compile=file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{esModuleInterop:false,alwaysStrict:false,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
function load(file,imports={}){const exports={};vm.runInNewContext(compile(file),{exports,Date,Intl,Set,Map,Error,console,require:key=>{if(key in imports)return imports[key];throw Error('Unexpected import '+key);}});return exports;}
const api=load('data/businessTimezone.ts'),timeline=load('data/bookingTimeline.ts'),storeAPI=load('data/businessDemoStore.ts');
const plain=value=>JSON.parse(JSON.stringify(value));
const madrid={latitude:40.4168,longitude:-3.7038},canary={latitude:28.1248,longitude:-15.43},ny={latitude:40.7128,longitude:-74.006},la={latitude:34.0522,longitude:-118.2437};
const owner='11111111-1111-4111-8111-111111111111';
const initial={businessName:'Test business',address:'Validated business address',cartaUrl:'',sectorId:null,subId:null,plantillaItems:[],services:[],activeDays:[0],daySchedules:{},openFrom:'09:00',openTo:'18:00',completedSteps:[],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,isBusinessActive:false};
const addresses=point=>[{timezone:point.longitude < -100?'America/Los_Angeles':point.longitude < -50?'America/New_York':point.latitude < 30?'Atlantic/Canary':'Europe/Madrid'}];
function fixture(seed={},options={}){
 let config={...initial,...seed},user=owner,hook=0,effects=[],unmounted=false;
 const slots=[],calls=[],writes=[],alerts=[];
 const React={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),useState(initial){const i=hook++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{if(unmounted)throw Error('State update after unmount');slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},useRef:value=>React.useState(()=>({current:value}))[0],useEffect(fn,deps){const i=hook++;if(!slots[i]||deps.some((v,j)=>!Object.is(v,slots[i].deps[j]))){const old=slots[i];slots[i]={deps,cleanup:undefined};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});}}};
 const update=async patch=>{if(options.diskFailure)throw Error('Disk unavailable');writes.push(plain(patch));config={...config,...patch};};
 const demo=options.remote?undefined:{serverBookings:false,updateConfig:update};
 const native={Platform:{OS:options.platform??'ios'},Alert:{alert:(...args)=>alerts.push(args)},Text:'Text',TextInput:'TextInput',TouchableOpacity:'TouchableOpacity',View:'View'};
 const geo=load('lib/businessTimezoneLocation.ts',{'react-native':native,'expo-location':{reverseGeocodeAsync:async point=>{calls.push({kind:'geocode',point:plain(point)});return options.lookup?options.lookup(point):addresses(point);}},'@/data/businessTimezone':api});
 const component=load('components/empresa/BusinessTimezoneSection.tsx',{
  react:{default:React,...React},'react-native':native,'@/contexts/GoBusinessConfigContext':{useBusinessConfig:()=>({config,demo,updateConfig:update})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/data/businessTimezone':api,'@/lib/businessTimezoneLocation':geo,
  '@/lib/authSession':{captureAuthIdentity:async()=>user?{userId:user}:null,isAuthIdentityCurrent:async who=>who.userId===user},
  '@/data/calendarExceptions':{resolveCalendarExceptionBusiness:async(source,userId)=>{calls.push({kind:'recover',source,userId});if(options.offline)throw Error('Backend unavailable');return {businessId:source,sourceId:source,name:'Stored',timezone:options.remoteTimezone??'Europe/Madrid'};},setCalendarBusinessTimezone:async(source,zone,userId,expected)=>{calls.push({kind:'save',source,zone,userId,expected});if(options.save)await options.save();if(options.offline)throw Error('Backend unavailable');return zone;}},
 }).BusinessTimezoneSection;
 const render=()=>{hook=0;effects=[];const tree=component({color:'#123456'});for(const effect of effects)effect();return tree;};
 const frame=async()=>{let tree;for(let i=0;i<8;i++){tree=render();await new Promise(resolve=>setImmediate(resolve));}return tree;};
 return {calls,writes,alerts,frame,render,config:()=>config,change:patch=>{config={...config,...patch};},account:value=>{user=value;},unmount(){for(const slot of slots)slot?.cleanup?.();unmounted=true;}};
}
const nodes=root=>!root||typeof root!=='object'?[]:[root,...root.children.flatMap(nodes)];
const id=(tree,value)=>nodes(tree).find(node=>node.props.testID===value);
const text=root=>typeof root==='string'?root:!root||typeof root!=='object'?'':root.children.map(text).join(' ');

test('valid IANA identifiers retain their DST rules; offsets and fabricated zones are rejected',()=>{
 for(const zone of ['Europe/Madrid','Atlantic/Canary','America/New_York','America/Los_Angeles','Australia/Lord_Howe','UTC'])assert.equal(api.ianaTimezone(zone),zone);
 for(const zone of ['',null,'Unknown/City','+02:00'])assert.equal(api.ianaTimezone(zone),undefined);
 assert.equal(api.sameTimezone('US/Eastern','America/New_York'),true);
});
test('commercial coordinates are the only resolver inputs across countries with several zones',async()=>{
 for(const [point,zone] of [[madrid,'Europe/Madrid'],[canary,'Atlantic/Canary'],[ny,'America/New_York'],[la,'America/Los_Angeles']]){
  const result=await api.resolveBusinessLocationTimezone(point,async actual=>{assert.deepEqual(plain(actual),point);return addresses(actual);});
  assert.deepEqual(plain(result.zones),[zone]);
  const config={coordinates:point,countryCode:'ES',language:'es'};
  const state=api.businessTimezoneState(config,result,'Asia/Tokyo');assert.equal(state.effective,zone);
 }
 await assert.rejects(api.resolveBusinessLocationTimezone({latitude:91,longitude:0},async()=>assert.fail('Invalid coordinates must never be queried')));
});
test('a saved valid zone always survives travel, a conflicting location and stale location results',()=>{
 const config={timezone:'Europe/Madrid',coordinates:canary};
 const state=api.businessTimezoneState(config,{locationKey:api.businessLocationKey(canary),zones:['Atlantic/Canary']},'Asia/Tokyo');
 assert.equal(state.effective,'Europe/Madrid');assert.equal(state.conflict,true);
 assert.equal(api.businessTimezoneState(config,{locationKey:api.businessLocationKey(madrid),zones:['America/New_York']}).conflict,false);
 assert.throws(()=>api.businessTimezonePatch(config,'Atlantic/Canary','location',api.businessLocationKey(canary)));
});
test('new business resolves on iPhone without GPS permission, stores a small audit and reloads the same zone',async()=>{
 const f=fixture({coordinates:canary});let tree=await f.frame();assert.equal(f.config().timezone,'Atlantic/Canary');assert.equal(f.writes.length,1);assert.equal(f.config().timezoneHistory[0].source,'location');assert.ok(!id(tree,'business-timezone-advanced'));assert.ok(!id(tree,'business-timezone-selector'));assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].point,canary);f.unmount();
 const again=fixture(f.config());tree=await again.frame();assert.equal(again.writes.length,0);assert.match(text(tree),/Atlantic\/Canary/);again.unmount();
});
test('device fallback remains provisional without coordinates and never blocks weekly setup or writes a zone',async()=>{
 const f=fixture({countryCode:'ES'});let tree=await f.frame();assert.match(text(tree),/Propuesta del dispositivo/);assert.equal(f.calls.length,0);assert.equal(f.writes.length,0);
 id(tree,'business-timezone-advanced').props.onPress();tree=await f.frame();assert.equal(id(tree,'business-timezone-apply').props.disabled,true);assert.match(text(tree),/Confirma las coordenadas/);assert.equal(f.config().timezone,undefined);f.unmount();
});
test('ambiguous geocoding requires an explicit correction and rejects a mistyped IANA zone',async()=>{
 const f=fixture({coordinates:ny},{lookup:async()=>[{timezone:'America/New_York'},{timezone:'America/Chicago'}]});let tree=await f.frame();assert.equal(f.writes.length,0);assert.match(text(tree),/varias zonas/);
 id(tree,'business-timezone-advanced').props.onPress();tree=await f.frame();id(tree,'business-timezone-custom').props.onChangeText('Bad/Zone');tree=await f.frame();id(tree,'business-timezone-apply').props.onPress();tree=await f.frame();assert.match(text(tree),/IANA válida/);assert.equal(f.alerts.length,0);
 id(tree,'business-timezone-option-America/New_York').props.onPress();assert.equal(f.writes.length,0);f.alerts.at(-1)[2][1].onPress();tree=await f.frame();assert.equal(f.config().timezone,'America/New_York');assert.equal(f.config().timezoneHistory[0].source,'manual');f.unmount();
});
test('existing business conflicts preserve hours until the owner confirms a correction',async()=>{
 const schedules={'0':{shift1:{from:'09:17',to:'18:42',active:true},shift2:{active:false,from:'19:00',to:'20:00'}}};
 const f=fixture({businessId:'existing',timezone:'Europe/Madrid',coordinates:canary,daySchedules:schedules});let tree=await f.frame();assert.equal(f.writes.length,0);assert.ok(id(tree,'business-timezone-conflict'));
 id(tree,'business-timezone-advanced').props.onPress();tree=await f.frame();id(tree,'business-timezone-option-Atlantic/Canary').props.onPress();assert.equal(f.writes.length,0);f.alerts.at(-1)[2][1].onPress();await f.frame();assert.equal(f.config().timezone,'Atlantic/Canary');assert.deepEqual(f.config().daySchedules,schedules);assert.equal(f.config().timezoneHistory[0].previousTimezone,'Europe/Madrid');f.unmount();
});
test('late location results and confirmation dialogs cannot modify another selected business',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve);
 const f=fixture({businessId:'first',coordinates:madrid},{lookup:async point=>{await gate;return addresses(point);}});await f.frame();f.change({businessId:'second',coordinates:canary});await f.frame();release();await f.frame();assert.equal(f.config().timezone,'Atlantic/Canary');assert.equal(f.writes.length,1);f.unmount();
 const g=fixture({businessId:'first',timezone:'Europe/Madrid',coordinates:canary});let tree=await g.frame();id(tree,'business-timezone-advanced').props.onPress();tree=await g.frame();id(tree,'business-timezone-option-Atlantic/Canary').props.onPress();g.change({businessId:'second'});await g.frame();g.alerts.at(-1)[2][1].onPress();await g.frame();assert.equal(g.writes.length,0);g.unmount();
});
test('no native answer, unsupported platform and persistence failure remain visible without simulated success',async()=>{
 for(const options of [{lookup:async()=>[]},{platform:'web'},{diskFailure:true}]){const f=fixture({coordinates:madrid},options),tree=await f.frame();assert.equal(f.writes.length,0);assert.equal(f.config().timezone,undefined);assert.ok(id(tree,'business-timezone-retry'));assert.ok(id(tree,'business-timezone-advanced'));f.unmount();}
});
test('remote saved zone wins; absent backend stays an error and cannot be replaced by the device proposal',async()=>{
 const f=fixture({businessId:'remote',coordinates:canary},{remote:true});const tree=await f.frame();assert.equal(f.config().timezone,'Europe/Madrid');assert.ok(id(tree,'business-timezone-conflict'));assert.equal(f.calls.filter(c=>c.kind==='save').length,0);f.unmount();
 const g=fixture({businessId:'remote',coordinates:madrid},{remote:true,offline:true});const failed=await g.frame();assert.match(text(failed),/Backend unavailable/);assert.equal(g.writes.length,0);assert.equal(g.calls.filter(c=>c.kind==='save').length,0);g.unmount();
});
test('a remote correction captures account, exact business and old zone; a changed account discards the acknowledgement',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve);
 const f=fixture({businessId:'remote',timezone:'Europe/Madrid',coordinates:canary},{remote:true,save:()=>gate});let tree=await f.frame();id(tree,'business-timezone-advanced').props.onPress();tree=await f.frame();id(tree,'business-timezone-option-Atlantic/Canary').props.onPress();f.alerts.at(-1)[2][1].onPress();await f.frame();const call=f.calls.find(c=>c.kind==='save');assert.equal(call.source,'remote');assert.equal(call.userId,owner);assert.equal(call.expected,'Europe/Madrid');f.account('other-owner');release();await f.frame();assert.equal(f.writes.length,0);assert.equal(f.config().timezone,'Europe/Madrid');f.unmount();
});
test('local repository preserves business-specific history across reload and refuses changes with commitments',async()=>{
 const memory=new Map(),storage={getItem:async key=>memory.get(key)??null,setItem:async(key,value)=>memory.set(key,value)};
 const make=()=>storeAPI.createBusinessDemoStore({ownerUserId:owner,storage,canUse:()=>true,initialConfig:{...initial,coordinates:madrid}});
 const store=make();await store.load();const patch=api.businessTimezonePatch(store.getSnapshot().config,'Europe/Madrid','location',api.businessLocationKey(madrid));await store.updateConfig(patch);
 const again=make();await again.load();assert.deepEqual(plain(again.getSnapshot().config.timezoneHistory),plain(patch.timezoneHistory));
 await assert.rejects(again.updateConfig({timezone:'Atlantic/Canary'},'America/New_York'),/ha cambiado/);assert.equal(again.getSnapshot().config.timezone,'Europe/Madrid');
 const key=storeAPI.businessDemoStorageKey(owner),data=JSON.parse(memory.get(key));data.bookings=[{id:'existing-booking',businessId:store.businessId,customerId:owner,startDatetime:'2026-10-25T02:30:00',endDatetime:'2026-10-25T03:00:00',status:'CONFIRMED'}];memory.set(key,JSON.stringify(data));
 const withBookings=make();await withBookings.load();const before=memory.get(key);await assert.rejects(withBookings.updateConfig({timezone:'Atlantic/Canary'}),/reservas guardadas/);assert.equal(memory.get(key),before);
});
test('company queries keep a missing definitive zone empty instead of inventing one from the owner device',async()=>{
 const source=readFileSync('data/booking.ts','utf8'),ast=ts.createSourceFile('booking.ts',source,ts.ScriptTarget.Latest,true);
 const declaration=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='mapRemoteBusiness');
 const context={exports:{},Date,canonicalBookingActivity:value=>value};
 vm.runInNewContext(ts.transpileModule(declaration.getText(ast)+';exports.map=mapRemoteBusiness;',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
 assert.equal(context.exports.map({id:'remote',name:'Test business'}).timezone,'');assert.equal(context.exports.map({id:'remote',name:'Test business',timezone:'America/New_York'}).timezone,'America/New_York');
 const repoAPI=load('data/demoBookingRepository.ts',{'./bookingServices':load('data/bookingServices.ts'),'./businessDemoStore':{...storeAPI,getBusinessDemoSetupState:()=>({ready:true})}});
 let config={...initial};const store={ownerUserId:owner,businessId:'local',serverBookings:false,load:async()=>({config})};const repo=repoAPI.createDemoBookingRepository(store);
 assert.equal((await repo.getActiveBusinesses())[0].timezone,'');config={...config,timezone:'Atlantic/Canary'};assert.equal((await repo.getActiveBusinesses())[0].timezone,'Atlantic/Canary');
});
test('IANA formatting handles summer, winter, spring gaps and both autumn instants without modifying bookings',()=>{
 const wall=timeline.businessWallTime;
 assert.equal(wall('2026-01-15T12:00:00Z','Europe/Madrid'),'2026-01-15T13:00:00');assert.equal(wall('2026-07-15T12:00:00Z','Europe/Madrid'),'2026-07-15T14:00:00');
 assert.equal(wall('2026-03-29T00:59:00Z','Europe/Madrid'),'2026-03-29T01:59:00');assert.equal(wall('2026-03-29T01:00:00Z','Europe/Madrid'),'2026-03-29T03:00:00');
 const bookings=[{startInstant:'2026-10-25T00:30:00Z'},{startInstant:'2026-10-25T01:30:00Z'}],before=JSON.stringify(bookings);
 const slots=bookings.map(b=>({...b,startDatetime:wall(b.startInstant,'Europe/Madrid'),timezone:'Europe/Madrid'}));assert.equal(slots[0].startDatetime,slots[1].startDatetime);assert.notEqual(timeline.timelineOptionLabel(slots[0],slots),timeline.timelineOptionLabel(slots[1],slots));assert.equal(JSON.stringify(bookings),before);
 assert.equal(wall('2026-11-01T05:30:00Z','America/New_York'),wall('2026-11-01T06:30:00Z','America/New_York'));
});
