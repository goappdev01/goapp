import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url), life=require('./helpers/react-lifecycle.cjs');
const {React,ts,createRoot,document}=life;
const plain=value=>JSON.parse(JSON.stringify(value));
const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<20;i++)await new Promise(setImmediate);});
function compile(file,imports={}){
 const exports={};const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{alwaysStrict:false,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,{exports,__DEV__:true,React,console,Date,Intl,URL,Promise,Set,Map,setTimeout,clearTimeout,require:key=>{
  if(key==='react')return React;if(key in imports)return imports[key];throw Error('Network/native import forbidden: '+key+' in '+file);
 }});return exports;
}
const cache=new Map();
function pure(file,extra={}){
 file=path.normalize(file);if(cache.has(file))return cache.get(file);
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,exports={};
 vm.runInNewContext(source,{exports,console,Date,Intl,URL,Promise,Set,Map,require:key=>{
  if(key in extra)return extra[key];if(key==='@workspace/api-zod')return pure('../../lib/api-zod/src/pickup.ts');if(key.startsWith('.'))return pure(path.resolve(path.dirname(file),key+'.ts'),extra);
  if(key==='react'||key==='@react-native-async-storage/async-storage')return{};
  if(key.startsWith('@/data/'))return pure('data/'+key.slice(7)+'.ts',extra);
  throw Error('Forbidden dependency: '+key);
 }});cache.set(file,exports);return exports;
}
const storeApi=pure('data/realisticBookingStore.ts');
const businessApi=pure('data/businessDemoStore.ts');
let registeredCalls=0; const repositoryApi=pure('data/demoBookingRepository.ts',{'./registeredBookingRepository':{withRegisteredBookingAuthority:base=>new Proxy(base,{get(target,key){const value=target[key];return typeof value==='function'?async()=>{registeredCalls++;throw Error('Registered backend forbidden');}:value;}})}});
const adapterApi=pure('data/realisticBookingAdapter.ts');
const commercial=pure('components/espacios/commercialDemo.ts');
const viewPolicy=pure('data/goViewPolicy.ts');
const ownerView=(view='BUSINESS',owner=true,allowed=true)=>{const resolved=viewPolicy.resolveGoView(view,owner,allowed,true);return{view:resolved,isOwner:owner,isAdminView:viewPolicy.isAuthorizedAdminView(resolved,allowed),isBusinessPreview:viewPolicy.isOwnerBusinessPreview(resolved,owner)};};
const initial={businessName:'',address:'',cartaUrl:'',sectorId:null,subId:null,plantillaItems:[],activeDays:[],openFrom:'09:00',openTo:'18:00',daySchedules:{},services:[],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,bookingEnabled:false,completedSteps:[],paymentMethod:null,isBusinessActive:false,staffSchedules:{}};
let sequence=0;
async function fixture({privateModel=false,delaySpaces=false,adminAllowed=true,ownerRole=true,checking=false,view='BUSINESS',serverBookings=false}={}){
 const owner='11111111-1111-4111-8111-'+String(++sequence).padStart(12,'0'),memory=new Map(),storage={getItem:async key=>memory.get(key)??null,setItem:async(key,value)=>memory.set(key,value)};
 const auth={userId:owner,allowed:true,isOwner:adminAllowed&&ownerRole,checking};const goView=ownerView(view,auth.isOwner,adminAllowed);let currentDemo;
 const makeBusiness=async(companyId)=>{
  const demo=businessApi.createBusinessDemoStore({ownerUserId:owner,companyId:companyId==="a"?"22222222-2222-4222-8222-222222222222":"33333333-3333-4333-8333-333333333333",storage,initialConfig:initial,canUse:()=>auth.allowed});
  await demo.updateConfig({businessName:'Establecimiento ficticio '+companyId,address:'Dirección exclusivamente ficticia',sectorId:'restauracion',subId:'restaurante',activeDays:[0,1,2,3,4,5,6],openFrom:'09:00',openTo:'18:00',services:[{name:'Servicio de prueba',duration:30,price:0}],plantillaItems:[{id:'mesas',label:'Mesas',emoji:'mesa',count:2,capacity:4}],completedSteps:[0,1,2,3,4,5,6,7]});
  await demo.saveFloorPlan({id:demo.planId,businessId:demo.businessId,updatedAt:1,elements:[0,1].map(i=>({id:'original-'+i,label:'Mesa '+(i+1),type:'mesa',status:'disponible',reservable:true,capacity:4,x:10+i*50,y:25,width:40,height:40,demoKind:'physical'}))});return demo;
 };
 currentDemo=await makeBusiness('a'); if(serverBookings){currentDemo=businessApi.createBusinessDemoStore({ownerUserId:owner,companyId:'22222222-2222-4222-8222-222222222222',storage,initialConfig:initial,canUse:()=>auth.allowed,serverBookings:true});await currentDemo.load();} auth.allowed=adminAllowed;
 const buttons=new Map(),fields=new Map(),switches=new Map(),views=new Map(),alerts=[],calls=[];
 const nodes=new Set();let viewerProps,planProps,releaseSpaces,network=0;
 const spacesGate=delaySpaces?new Promise(resolve=>releaseSpaces=resolve):null;
 const text=value=>React.Children.toArray(value).map(item=>typeof item==='string'||typeof item==='number'?String(item):React.isValidElement(item)?text(item.props.children):'').join('');
 const host=name=>props=>{
  const token=React.useRef({}).current,record={token,props,name},previous=React.useRef(null); if(previous.current){const old=previous.current;if(buttons.get(old.label)===old.props)buttons.delete(old.label);if(fields.get(old.props.accessibilityLabel)===old.props)fields.delete(old.props.accessibilityLabel);if(switches.get(old.props.accessibilityLabel)===old.props)switches.delete(old.props.accessibilityLabel);} previous.current={props,label:name==="Pressable"?text(typeof props.children==="function"?props.children({pressed:false}):props.children):null};nodes.add(record);
  React.useEffect(()=>()=>{for(const r of nodes)if(r.token===token)nodes.delete(r);const last=previous.current;if(buttons.get(last.label)===last.props)buttons.delete(last.label);if(fields.get(last.props.accessibilityLabel)===last.props)fields.delete(last.props.accessibilityLabel);if(switches.get(last.props.accessibilityLabel)===last.props)switches.delete(last.props.accessibilityLabel);},[token]);
  if(name==='Pressable')buttons.set(text(typeof props.children==='function'?props.children({pressed:false}):props.children),props);
  if(props.accessibilityLabel)fields.set(props.accessibilityLabel,props);
  if(name==='Switch'&&props.accessibilityLabel)switches.set(props.accessibilityLabel,props);
  return React.createElement('div',{'data-native':name},typeof props.children==='function'?props.children({pressed:false}):props.children);
 };
 const native={...life.rn,...Object.fromEntries(['View','Text','TextInput','ScrollView','KeyboardAvoidingView','ActivityIndicator','Pressable','Switch'].map(name=>[name,host(name)])),
  Keyboard:{dismiss:()=>calls.push('keyboard-dismiss'),addListener:()=>({remove(){}})},Alert:{alert:(title,message,buttons)=>alerts.push({title,message,buttons})},Platform:{OS:'ios'},StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844,fontScale:1,scale:3})};
 const actionApi=pure('components/ui/goPressAction.ts');
 const pressable=compile('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':actionApi});
 const economicsApi=pure('data/moduleEconomics.ts'),registry=pure('../../lib/api-zod/src/admin-module-catalogue.ts');
 const commercialStore=compile('components/espacios/commercialDemoStore.ts',{'@react-native-async-storage/async-storage':{default:storage,__esModule:true},'./commercialDemo':commercial,'./goSpaceGateway':{hasHostedSpaceConfig:()=>{throw Error('Remote storage forbidden in local pricing');}}});
 const localEconomics=(userId,canRead,canManage)=>economicsApi.createModuleEconomics({userId,canRead,canManage,moduleKeys:()=>registry.ADMIN_BUSINESS_MODULES.map(m=>m.key),load:()=>commercialStore.loadCommercialDemo(userId,{localOnly:true,canUse:canRead}),update:fn=>commercialStore.updateCommercialDemo(userId,fn,{localOnly:true,canUse:()=>canRead()&&canManage()})});
 const contractUi=compile('components/booking/RealisticContractSection.tsx',{'react-native':native,'../ui/GoPressable':pressable,'../espacios/commercialDemo':commercial,'../../data/realisticBookingContract':pure('data/realisticBookingContract.ts')});
 const hand=React.createContext('right');
 const gateway={loadPrivateCaptureSpaces:async()=>{network++;if(spacesGate)await spacesGate;return [{id:'old-private',name:'Old private space'}];},loadSpaceReconstructionJobs:async()=>privateModel?[{id:'private-job',created_at:'2026-12-05T10:00:00Z',state:'review',result_media_id:'private-file'}]:[],openSpaceReconstructionModel:async()=>{if(!privateModel)throw Error('No private file fixture configured');return{spaceId:'old-private',jobId:'private-job',versionId:'private-version',modelUrl:'https://synthetic.invalid/private.glb'};}};
 const imports={'@/components/espacios/SpaceOrbitWheel':{SpaceOrbitWheel:props=>React.createElement(native.View,null,...props.actions.map(a=>React.createElement(pressable.GoPressable,{key:a.id,onPress:()=>props.onAction(a.id)},React.createElement(native.Text,null,a.label))))},'./BookingSearchOverlay':{BookingSearchOverlay:props=>{views.set('shared-booking',props);return React.createElement(native.View,null,'Motor transversal de reservas');}},'react-native':native,'@react-native-async-storage/async-storage':{default:storage,__esModule:true},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:20})},
  '@/components/ui/GoPressable':pressable,'@/components/ui/GoScreenModal':{GoScreenModal:({children})=>React.createElement(native.View,null,children)},
  '@/components/ui/GoNavigationFloating':{GoNavigationFloating:({children})=>React.createElement(native.View,null,children)},'@/components/ui/GoNavigationHand':{GoNavigationHand:hand},
  '@/components/ui/GoCloseButton':{GoCloseButton:props=>React.createElement(pressable.GoPressable,props,React.createElement(native.Text,null,props.accessibilityLabel))},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>auth},'@/contexts/GoViewContext':{useGoView:()=>goView},
  '@/contexts/GoBusinessConfigContext':{useBusinessConfig:()=>({demo:auth.allowed?currentDemo:undefined,config:auth.allowed?currentDemo.getSnapshot().config:initial})},'@/data/demoBookingRepository':repositoryApi,'@/data/realisticBookingAdapter':adapterApi,
  '@/data/realisticBookingStore':storeApi,'@/data/realisticBookingContract':pure('data/realisticBookingContract.ts'),'@/components/espacios/goSpaceGateway':gateway,'@/components/espacios/SpaceCapturePanel':{SpaceCapturePanel:props=>{views.set('capture',props);return React.createElement(native.View,null);}},
  './PlanoEmpresaScreen':{PlanoEmpresaScreen:props=>{planProps=props;return React.createElement(native.View,null,'Plano de prueba');}},
  '@/data/realisticBookingDevFixture':{realisticBookingDevSourceUrl:()=> 'data:model/gltf-binary;base64,SYNTHETIC'},
  './RealisticResourceView':{RealisticResourceView:props=>{viewerProps=props;return React.createElement(native.View,null,'Visor nativo sustituido explícitamente en esta prueba');}},'./RealisticContractSection':contractUi};
 const serviceUi=compile('components/booking/ModuleServiceSection.tsx',{'react-native':native,'../ui/GoPressable':pressable,'@/data/moduleEconomics':economicsApi,'../espacios/commercialDemo':commercial,'./RealisticContractSection':contractUi});
 imports['./ModuleServiceSection']=serviceUi;imports['@/data/moduleEconomicsStorage']={localModuleEconomics:localEconomics};
 const panel=compile('components/booking/RealisticBookingPanel.tsx',imports);
 const adminUi=compile('components/booking/RealisticTariffAdmin.tsx',{...imports,'./RealisticContractSection':contractUi,'@/contexts/OwnerBusinessDemoContext':{useOwnerBusinessDemo:()=>({demo:currentDemo,catalog:{ownerUserId:owner,getCompanies:()=>[{id:'a',name:'Empresa A',archived:false}],select:async()=>{}}})}});
 const pricingUi=compile('components/empresa/ModuleTariffsAdmin.tsx',{...imports,'@workspace/api-zod':registry,'@/data/moduleEconomics':economicsApi,'@/data/moduleEconomicsStorage':{localModuleEconomics:localEconomics},'../espacios/commercialDemo':commercial,'../booking/RealisticTariffAdmin':adminUi});
 const zonesUi=compile('components/empresa/ZonasScreen.tsx',{'react-native':native,'../ui/GoPressable':pressable,'./ModuleTariffsAdmin':pricingUi,'@expo/vector-icons':{Feather:()=>null},'@/data/mockEconomia':pure('data/mockEconomia.ts'),'@/utils/guidance':{getGuidanceConfig:()=>({hintMaxCount:0})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})}});
 const container=document.createElement('div'),root=createRoot(container);
 const render=async()=>{buttons.clear();fields.clear();switches.clear();await settle(()=>root.render(React.createElement(panel.RealisticBookingPanel,{onClose:()=>calls.push('close')})));};
 const idle=()=>settle();
 const tap=async label=>{const props=buttons.get(label)??[...buttons.values()].find(p=>p.accessibilityLabel===label);assert.ok(props,'Button exists '+label+'\n'+container.textContent);assert.ok(!props.disabled,'Button enabled '+label);await settle(()=>props.onPress({nativeEvent:{}}));};
 const input=async(label,value)=>{const props=fields.get(label);assert.ok(props?.onChangeText,'Field exists '+label);await settle(()=>props.onChangeText(value));};
 const toggle=async(label,value)=>{const props=switches.get(label);assert.ok(props,'Switch exists '+label);await settle(()=>props.onValueChange(value));};
 await render();
 return {root,container,buttons,fields,alerts,calls,memory,auth,goView,storage,render,idle,tap,input,toggle,makeBusiness,views,network:()=>network,
  async renderZones(){await settle(()=>root.render(React.createElement(zonesUi.ZonasScreen)));},async renderAdmin(){await settle(()=>root.render(React.createElement(pricingUi.ModuleTariffsAdmin)));},get demo(){return currentDemo;},get viewer(){return viewerProps;},get plan(){return planProps;},
  async changeBusiness(demo){currentDemo=demo;await render();},releaseSpaces:()=>releaseSpaces?.(),
  async close(){await settle(()=>root.unmount());}};
}
const anchor=model=>({spaceId:model.spaceId,versionId:model.versionId,roomId:null,location:{mode:'mesh3d',frameId:model.versionId,surfaceId:'floor',point:{x:1,y:0,z:1},normal:{x:0,y:1,z:0},camera:{position:{x:1,y:1,z:3},yaw:0,pitch:0},calibratedMeters:false}});

test('real panel press flow configures simulated contract, preserves exact resource points and confirms one shared calendar booking',async()=>{
 const f=await fixture();try{
  assert.equal(f.goView.view,'BUSINESS');assert.equal(f.goView.isBusinessPreview,true);assert.equal(f.goView.isAdminView,false);
  for(const name of ['Servicio','Modelos','Recursos','Vista cliente'])assert.ok(f.buttons.has(name));
  await f.tap('Servicio');assert.ok(!f.buttons.has('Configurar tarifas DEV'));
  const adminStore=storeApi.createRealisticBookingStore({scope:{ownerUserId:f.auth.userId,businessId:f.demo.businessId},storage:f.storage,canUse:()=>f.auth.allowed,isAdmin:()=>f.goView.isAdminView});
  const contract=pure('data/realisticBookingContract.ts');
  const tariff={id:'synthetic-plan',label:'Tarifa sintética',minM2:1,maxM2:100,setupCents:0,monthlyCents:0,annualCents:0,conditions:'Prueba sin cobros',published:true,components:contract.emptyRealisticPriceComponents()};
  await adminStore.load();await assert.rejects(adminStore.savePlan(tariff,0),/ADMIN/);
  Object.assign(f.goView,ownerView('ADMIN'));await f.render();await adminStore.savePlan(tariff,0);
  Object.assign(f.goView,ownerView('BUSINESS'));await f.render();if(f.buttons.has('Servicio'))await f.tap('Servicio');
  await f.tap('Configuración anterior conservada');await f.tap('Tarifa sintética');await f.input('Superficie de prueba en metros cuadrados','30');await f.tap('Confirmar prueba sin cargo');
  assert.match(f.container.textContent,/Contratación simulada confirmada/);await f.tap('Atrás');
  await f.tap('Modelos');await f.tap('Geometría sintética para probar recursos');
  const draft=f.viewer.model;assert.equal(draft.authorized,false);assert.equal(draft.assetRef,'test-room-v1');
  for(const id of ['original-0','original-1']){
   await settle(()=>f.viewer.onSelectResource(id));await settle(()=>f.viewer.onAnchorPicked(anchor(f.viewer.model)));
   await f.tap('Confirmar correspondencia de '+(id==='original-0'?'Mesa 1':'Mesa 2'));
  }
  await f.tap('Autorizar versión para prueba cliente');const consent=f.alerts.at(-1);assert.match(consent.message,/No publica archivos en Internet/);
  await settle(()=>consent.buttons.find(b=>b.text==='Autorizar prueba').onPress());
  await f.tap('Atrás');await f.tap('Vista cliente');assert.equal(f.viewer.model.versionId,draft.versionId);assert.equal(f.viewer.model.authorized,true);
  assert.equal(f.viewer.bindings.length,2);assert.equal(f.viewer.mode,'customer');
  await settle(()=>f.viewer.onSelectResource('original-0'));await f.tap('Disponibilidad y reserva');
  const ui=f.views.get('shared-booking');assert.equal(ui.initialBusinessId,f.demo.businessId);
  const item=(await ui.demoRepository.getBookableItems(f.demo.businessId))[0];
  const slots=await ui.demoRepository.getAllSlots(f.demo.businessId,item.id,'2030-01-07',undefined,undefined,1);
  const slot=slots.find(s=>s.isAvailable);assert.ok(slot);
  const hold=await ui.demoRepository.createHold({businessId:f.demo.businessId,customerId:f.auth.userId,bookableItemId:item.id,startDatetime:slot.startDatetime,endDatetime:slot.endDatetime,peopleCount:1,unitsReserved:1});
  assert.equal(hold.ok,true);assert.equal(hold.booking.elementId,'original-0');
  const confirmed=await ui.demoRepository.claimSlot({...hold.booking,status:'CONFIRMED'});assert.equal(confirmed.ok,true);
  assert.equal(f.demo.getSnapshot().bookings.length,1);assert.equal(f.demo.getSnapshot().reservations.length,1);assert.equal(f.demo.getSnapshot().entries.length,1);
  await settle(()=>ui.onBookingConfirmed(confirmed.booking));await settle(()=>ui.onClose());
  await f.tap('Plano convencional');assert.equal(f.plan.businessId,f.demo.businessId);assert.equal(f.plan.resourceSelection.selectedId,'original-0');
  const stored=[...f.memory.values()].map(v=>{try{return JSON.parse(v);}catch{return null;}}).find(v=>v?.schemaVersion===1&&v?.environment==='development');
  assert.equal(stored.contract.simulation,true);assert.equal(stored.contract.realEntitlement,false);assert.equal(stored.bindings.length,2);
  assert.ok(!JSON.stringify(stored).includes('data:model'));assert.equal(f.network(),0);
 }finally{await f.close();}
});

test('switching a permitted company while a private list loads cannot expose the previous company response',async()=>{
 const f=await fixture({delaySpaces:true});try{
  await f.tap('Modelos');
  // Start without awaiting the deliberately held transport response.
  const props=f.buttons.get('Capturas privadas existentes');await React.act(async()=>{props.onPress({nativeEvent:{}});await Promise.resolve();});
  const other=await f.makeBusiness('b');await f.changeBusiness(other);f.releaseSpaces();await f.idle();
  await f.tap('Modelos');assert.doesNotMatch(f.container.textContent,/Old private space/);
  assert.equal(f.demo.businessId,other.businessId);
 }finally{f.releaseSpaces();await f.close();}
});







test('owner authorization and real BUSINESS presentation are required; USER, ADMIN alone and revalidation are denied',async()=>{
 for(const options of [{adminAllowed:false},{ownerRole:false},{view:'USER'},{view:'ADMIN'},{checking:true}]){
  const before=registeredCalls,f=await fixture(options);try{
   assert.match(f.container.textContent,/disponible en una empresa de prueba local/);
   assert.ok(!f.buttons.has('Configurar tarifas DEV'));assert.ok(!f.buttons.has('Modelos'));
   assert.equal([...f.memory.keys()].filter(key=>key.startsWith('go_realistic_booking_dev')).length,0);
   assert.equal(f.network(),0);assert.equal(registeredCalls,before);
  }finally{await f.close();}
 }
});
test('a registered booking authority cannot open this isolated local write flow or call its backend',async()=>{
 const before=registeredCalls,f=await fixture({serverBookings:true});try{
  assert.equal(f.demo.serverBookings,true);assert.match(f.container.textContent,/empresas registradas conservan su plano habitual/);
  assert.ok(!f.buttons.has('Configurar tarifas DEV'));assert.ok(!f.buttons.has('Retener horario'));
  assert.equal([...f.memory.keys()].filter(key=>key.startsWith('go_realistic_booking_dev')).length,0);
  assert.equal(f.network(),0);assert.equal(registeredCalls,before);assert.equal(f.demo.getSnapshot().bookings.length,0);
 }finally{await f.close();}
});
test('capture delegates to the existing GO Espacios component with new paid reconstruction disabled',async()=>{
 const f=await fixture();try{
  await f.tap('Modelos');await f.tap('Abrir captura GO Espacios');
  const capture=f.views.get('capture');assert.ok(capture);assert.equal(capture.allowNewReconstruction,false);assert.equal(capture.userId,f.auth.userId);
  assert.equal(f.network(),0);assert.equal(f.demo.getSnapshot().bookings.length,0);
 }finally{await f.close();}
});
test('the existing plan step remains among eight persisted steps and opens both original plan and realistic entry',async()=>{
 const file='components/empresa/EmpresaConfigScreen.tsx',source=fs.readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const functionText=name=>{const node=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);assert.ok(node,'Existing function '+name);return node.getText(tree);};
 const buttons=new Map();let opened=0,realistic=0;
 const host=name=>props=>{if(props.testID)buttons.set(props.testID,props);return React.createElement('div',null,props.children);};
 const context={exports:{},__DEV__:true,React,useState:React.useState,View:host('View'),Text:host('Text'),GoPressable:host('Button'),Feather:()=>null,
  useBusinessActivityPresentation:()=>({styles:{bigBtn:{},bigBtnTxt:{}},color:value=>value,foreground:'#000'}),baseConfigStyles:{},PURPLE:'#708',
  useLanguage:()=>({t:value=>value}),useAdminAccess:()=>({allowed:true,isOwner:true,checking:false}),useGoView:()=>ownerView(),
  Haptics:{impactAsync:async()=>{},ImpactFeedbackStyle:{Medium:'medium'}},RealisticBookingPanel:()=>{realistic++;return React.createElement('div',null,'Realistic workflow');}};
 const code=ts.transpileModule(functionText('buildStepsCfg')+'\n'+functionText('StepPlano')+'\nexports.steps=buildStepsCfg;exports.Step=StepPlano;',
  {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
 vm.runInNewContext(code,context);const steps=context.exports.steps(value=>value,'#123',true);
 assert.equal(steps.length,8);assert.deepEqual(plain(steps.map(step=>step.persistedStep)),[0,1,2,3,4,6,5,7]);
 assert.equal(steps.filter(step=>step.key==='plano').length,1);assert.equal(steps.filter(step=>/realista/.test(step.key)).length,0);
 const container=document.createElement('div'),root=createRoot(container);try{
  await settle(()=>root.render(React.createElement(context.exports.Step,{currentSector:null,onOpenEditor:()=>{opened++;}})));
  assert.ok(buttons.has('business-open-floor-editor'));assert.ok(buttons.has('business-open-realistic-3d'));
  await settle(()=>buttons.get('business-open-floor-editor').onPress());assert.equal(opened,1);
  await settle(()=>buttons.get('business-open-realistic-3d').onPress());assert.equal(realistic,1);
 }finally{await settle(()=>root.unmount());}
});

test('a private owner-library model is not assigned to a business without explicit confirmation',async()=>{
 const f=await fixture({privateModel:true});try{
  await f.tap('Modelos');await f.tap('Capturas privadas existentes');await f.tap('Old private space');
  await f.tap('Vincular modelo conservado');let consent=f.alerts.at(-1);assert.match(consent.message,/Establecimiento ficticio a/);
  await settle(()=>consent.buttons.find(b=>b.text==='Cancelar').onPress());
  let records=[...f.memory.values()].map(v=>{try{return JSON.parse(v);}catch{return null;}}).filter(v=>v?.schemaVersion===1&&v?.environment==='development');
  assert.ok(records.every(v=>v.versions.length===0));
  await f.tap('Vincular modelo conservado');consent=f.alerts.at(-1);
  await settle(()=>consent.buttons.find(b=>b.text==='Vincular').onPress());
  records=[...f.memory.values()].map(v=>{try{return JSON.parse(v);}catch{return null;}}).filter(v=>v?.schemaVersion===1&&v?.environment==='development');
  const linked=records.find(v=>v.versions.length);assert.equal(linked.scope.businessId,f.demo.businessId);assert.equal(linked.versions[0].versionId,'private-version');
 }finally{await f.close();}
});

test('ADMIN tariff editor is separate and a stale save cannot write after switching to Empresa',async()=>{const f=await fixture();try{
 Object.assign(f.goView,ownerView('ADMIN'));await f.renderAdmin();await f.tap('Tarifas de GO Espacios');await f.tap('Configuración avanzada');await f.tap('Configurar tarifas DEV');
 for(const [label,value]of [['Modalidad','Solo ADMIN'],['Desde m²','1'],['Inicial · €','0'],['Mensual · €','0']])await f.input(label,value);
 const save=f.buttons.get('Guardar tarifa de prueba');assert.ok(save);const before=JSON.stringify([...f.memory]);
 Object.assign(f.goView,ownerView('BUSINESS'));await f.renderAdmin();await settle(()=>save.onPress());assert.equal(JSON.stringify([...f.memory]),before);assert.doesNotMatch(f.container.textContent,/Configurar tarifas DEV|Solo ADMIN/);
 }finally{await f.close();}});

test('ADMIN common modalities persist, appear in owner Servicio and freeze terms independently per business',async()=>{const f=await fixture();try{
 Object.assign(f.goView,ownerView('ADMIN'));await f.renderAdmin();await f.tap('Tarifas de GO Espacios');await f.tap('Crear modalidad');
 await f.input('Nombre de modalidad','Modalidad sintética');await f.input('Precio por unidad','12,50');await f.tap('m²');await f.toggle('Modalidad activa',true);await f.tap('Guardar modalidad');
 assert.match(f.container.textContent,/Modalidad guardada/);await f.tap('Todos los módulos');await f.tap('Tarifas de GO Compras');assert.doesNotMatch(f.container.textContent,/Modalidad sintética/);
 Object.assign(f.goView,ownerView('BUSINESS'));await f.render();await f.tap('Servicio');assert.ok(f.buttons.has('Modalidad sintética'));assert.ok(!f.buttons.has('Crear modalidad'));
 await f.tap('Modalidad sintética');await f.input('Cantidad de contratación','30');await f.tap('Confirmar modalidad sin cargo');assert.match(f.container.textContent,/375,00/);
 const source=[...f.memory.values()].map(v=>JSON.parse(v)).find(d=>d?.scope?.businessId===f.demo.businessId&&d.schemaVersion===1);assert.equal(source.moduleAgreement.totalCents,37500);assert.equal(source.moduleAgreement.realEntitlement,false);
 const other=await f.makeBusiness('b');await f.changeBusiness(other);await f.tap('Servicio');assert.doesNotMatch(f.container.textContent,/375,00/);assert.ok(f.buttons.has('Modalidad sintética'));
 const reload=storeApi.createRealisticBookingStore({scope:source.scope,storage:f.storage,canUse:()=>true,isAdmin:()=>false});assert.equal((await reload.load()).moduleAgreement.totalCents,37500);
 }finally{await f.close();}});

test('Zonas, Reglas and Módulos remain separate and the catalogue is displayed once',async()=>{const f=await fixture();try{
 Object.assign(f.goView,ownerView('ADMIN'));await f.renderZones();const before=f.container.textContent;assert.match(before,/Centro/);await f.tap('Reglas');assert.match(f.container.textContent,/Base/);await f.tap('MÓDULOS');assert.ok(f.buttons.has('Crear modalidad')===false);
 const registry=pure('../../lib/api-zod/src/admin-module-catalogue.ts');const rows=[...f.buttons.values()].filter(p=>p.accessibilityLabel?.startsWith('Tarifas de '));assert.equal(rows.length,registry.ADMIN_BUSINESS_MODULES.length);assert.equal(rows.filter(p=>p.accessibilityLabel==='Tarifas de GO Espacios').length,1);
 await f.tap('Zonas');assert.equal(f.container.textContent,before);
 }finally{await f.close();}});
