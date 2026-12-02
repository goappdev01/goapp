import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const require=createRequire(path.join(process.cwd(),'package.json')),ts=require('typescript');
const plain=value=>JSON.parse(JSON.stringify(value));

async function wizardFixture(){
  // Reuse the real eight-step UI harness without registering unrelated test suites.
  const source=readFileSync('tests/business-demo.test.mjs','utf8'),ast=ts.createSourceFile('fixture.mjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  let declarations=ast.statements.filter(node=>ts.isVariableStatement(node)||ts.isFunctionDeclaration(node)||ts.isClassDeclaration(node)).map(node=>node.getText(ast)).join('\n');
  declarations=declarations.replace('if (key === "./CalendarExceptionsSection")','if (key === "./BookingDiscountSection") return { BookingDiscountSection: () => null };\n        if (key === "./CalendarExceptionsSection")');
  const publication=await import('./helpers/module-publication-fixture.mjs');
  const scope={console,Date,Set,Map,Promise,Error,process,setImmediate,createRequire,path,vm,readFileSync,...publication};
  vm.runInNewContext(declarations+'\nglobalThis.fixture={dataFixture,uiFixture,button,component,nodes,text,turn,loadPure,storeModule,initial,existingTwoSalonDirectory};',scope);
  return scope.fixture;
}
const h=await wizardFixture();
const sector=h.loadPure('data/goSectorData.ts',{react:{},'@react-native-async-storage/async-storage':{},
  '@/data/goSectorTranslations':h.loadPure('data/goSectorTranslations.ts'),'@/data/hairSalonBaseCatalog':h.loadPure('data/hairSalonBaseCatalog.ts')});
const templates=h.loadPure('data/bookingTemplates.ts',{'./hairSalonBaseCatalog':h.loadPure('data/hairSalonBaseCatalog.ts')});
const catalogModule=h.loadPure('data/businessDemoCatalog.ts',{'./businessDemoStore':h.storeModule});
const owner='11111111-1111-4111-8111-111111111111',company='33333333-3333-4333-8333-333333333333';
const byId=(tree,id)=>h.nodes(tree).find(node=>node.props.testID===id);

test('Uñas retains its existing beauty activity, people resources and yellow theme without sample prices, durations or staff',()=>{
  const beauty=sector.SECTORS.find(value=>value.id==='belleza'),nails=beauty.subs.find(value=>value.id==='unas');
  assert.equal(nails.name,'Uñas');assert.equal(nails.emoji,'💅');assert.equal(beauty.color,'#eab308');
  assert.equal(sector.SUB_TO_SECTOR.unas,'belleza');assert.ok(sector.PEOPLE_SECTORS.has('belleza'));
  assert.deepEqual(plain(sector.SUGGESTED_SERVICES.unas),[]);
  assert.deepEqual(plain(templates.BOOKING_TEMPLATES.unas),{id:'unas',label:'Uñas',emoji:'💅',color:beauty.color,services:[],staff:[]});
  const resources=sector.initPlantillaItems('unas');
  assert.equal(resources.length,1);assert.equal(resources[0].label,'Puestos de manicura');
  assert.equal(resources[0].staffNames,undefined);assert.equal(resources[0].elementType,undefined);
  assert.ok(!JSON.stringify(resources).includes('mesa'),'nail resources must not become restaurant tables');
  assert.equal(sector.SUGGESTED_SERVICES.peluqueria.length,14,'unrelated hair catalogue is preserved');
});

test('new nails drafts persist independently, remain inactive and never replace saved salons or existing nails services',async()=>{
  const {f,salons}=await h.existingTwoSalonDirectory(),catalog=f.catalog;
  const previousId=await catalog.createForActivity('belleza','unas'),previous=catalog.getSelectedStore();
  const actual={businessName:'Uñas existentes',services:[{name:'Servicio real conservado',duration:67,price:31.25,capacity:1}],
    plantillaItems:[{id:'existing-station',label:'Puesto existente',count:1,staffNames:['Profesional configurada']}],
    activeDays:[2],openFrom:'12:15',openTo:'16:45',timezone:'Atlantic/Canary'};
  await previous.updateConfig(actual);const saved=plain(previous.getSnapshot());
  const ids=[];
  for(const name of ['Uñas nuevas A','Uñas nuevas B']){
    ids.push(await catalog.createForActivity('belleza','unas'));
    const store=catalog.getSelectedStore(),fresh=store.getSnapshot().config;
    assert.equal(fresh.sectorId,'belleza');assert.equal(fresh.subId,'unas');assert.deepEqual(plain(fresh.services),[]);
    assert.equal(fresh.businessName,'');assert.equal(fresh.bookingEnabled,false);assert.equal(fresh.isBusinessActive,false);
    assert.deepEqual(plain(fresh.completedSteps),[],'default hours and resources are not reviewed/finished work');
    assert.deepEqual(plain(fresh.activeDays),[],'a new Uñas draft must not invent opening days');
    assert.equal(fresh.openFrom,'');assert.equal(fresh.openTo,'');
    assert.equal(h.storeModule.getBusinessDemoSetupState(fresh,store.getSnapshot().plan).ready,false);
    assert.ok(h.storeModule.getBusinessDemoSetupState(fresh,store.getSnapshot().plan).missingFields[3].includes('services'));
    assert.equal(fresh.plantillaItems.flatMap(item=>item.staffNames??[]).length,0);
    await store.updateConfig({businessName:name});
  }
  assert.notEqual(ids[0],ids[1]);assert.ok(ids.every(id=>id!==previousId));
  assert.deepEqual(plain(previous.getSnapshot()),saved);
  for(const salon of salons)assert.deepEqual(plain(salon.store.getSnapshot()),plain(salon.snapshot));
  const reopened=catalogModule.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:h.initial});
  await reopened.load();assert.equal(reopened.getSelectedId(),ids[1]);
  await reopened.select(previousId);assert.deepEqual(plain(reopened.getSelectedStore().getSnapshot()),saved);
  for(const id of ids){await reopened.select(id);assert.deepEqual(plain(reopened.getSelectedStore().getSnapshot().config.services),[]);assert.equal(reopened.getSelectedStore().getSnapshot().config.bookingEnabled,false);}
});

test('actual owner Empresa → activity creation → Belleza → Uñas enters the same eight-step wizard and reopens its private draft',async()=>{
  const {f,salons}=await h.existingTwoSalonDirectory(),ui=h.uiFixture(f,{realActivity:true,realCompanyManager:true,reactCompiler:true});
  const Provider=ui.load('contexts/GoBusinessConfigContext.tsx').GoBusinessPreviewProvider;
  const Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel,Config=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
  let route='home';const props=()=>({visible:true,previewReadOnly:true,onClose(){},initialModulo:route==='configuration'?'empresa_config':'home',
    onDemoNavigate:value=>{route=value;}});
  const panel=()=>{ui.render(Provider);return ui.render(Panel,props());};
  panel();await h.turn();let tree=panel();
  byId(tree,'empresa-create-by-activity').props.onPress();tree=panel();let wizard=h.component(tree,'EmpresaConfigScreen');
  assert.equal(wizard.props.startAtSteps,false);
  let page=ui.render(Config,wizard.props),activity=h.component(page,'Step0Actividad');
  h.button(ui.render(activity.type,activity.props),'Belleza').props.onPress();page=ui.render(Config,wizard.props);activity=h.component(page,'Step0Actividad');
  const initialCompanies=f.catalog.getCompanies().length;
  const choose=h.button(ui.render(activity.type,activity.props),'Uñas');
  choose.props.onPress();choose.props.onPress();await h.turn();
  const id=f.catalog.getSelectedId();f.store=f.catalog.getSelectedStore();
  assert.equal(f.store.getSnapshot().config.subId,'unas');assert.deepEqual(plain(f.store.getSnapshot().config.services),[]);
  assert.equal(f.catalog.getCompanies().filter(value=>value.id===id).length,1);assert.equal(f.catalog.getCompanies().length,initialCompanies+1);
  ui.unmount(Panel);ui.unmount(Config);tree=panel();await h.turn();tree=panel();wizard=h.component(tree,'EmpresaConfigScreen');
  assert.equal(wizard.props.startAtSteps,true);page=ui.render(Config,wizard.props);
  const stepOrder=h.nodes(page).filter(node=>node.props.testID?.startsWith('config-step-')&&node.props.testID!=='config-step-heading').map(node=>node.props.testID.replace('config-step-',''));
  assert.deepEqual(plain(stepOrder),['nombre','ubicacion','horario','servicios','espacios','plano','reservas','publicar']);
  assert.ok(byId(page,'config-step-plano'),'Uñas uses the shared business floor plan');
  const name=h.component(page,'StepNombre');let editor=ui.render(name.type,name.props),field=h.nodes(editor).find(node=>node.type==='TextInput');
  field.props.onChangeText('UÑAS PILOTO PRIVADO');editor=ui.render(name.type,name.props);h.nodes(editor).find(node=>node.type==='TextInput').props.onBlur?.();await h.turn();
  const reopened=catalogModule.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:h.initial});
  await reopened.load();assert.equal(reopened.getSelectedId(),id);assert.equal(reopened.getSelectedStore().getSnapshot().config.businessName,'UÑAS PILOTO PRIVADO');
  assert.equal(reopened.getSelectedStore().getSnapshot().config.bookingEnabled,false);
  assert.equal(reopened.getSelectedStore().getSnapshot().config.isBusinessActive,false);
  for(const salon of salons)assert.deepEqual(plain(salon.store.getSnapshot()),plain(salon.snapshot));
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.liveFloor,0);
});

test('enterprise wizard order is shared across Restaurants, Hair and Nails and omits the plan for home services',async()=>{
  for(const [sectorId,subId,expected] of [
    ['restauracion','restaurante',['nombre','ubicacion','horario','servicios','espacios','plano','reservas','publicar']],
    ['belleza','peluqueria',['nombre','ubicacion','horario','servicios','espacios','plano','reservas','publicar']],
    ['belleza','unas',['nombre','ubicacion','horario','servicios','espacios','plano','reservas','publicar']],
    ['hogar','fontanero',['nombre','ubicacion','horario','servicios','espacios','reservas','publicar']],
  ]){
    const f=h.dataFixture();await f.store.updateConfig({businessName:'Negocio de prueba',sectorId,subId,completedSteps:[0,1,2,3,4,5,6,7]});
    const ui=h.uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
    const tree=ui.render(Screen,{startAtSteps:true,onBack(){}});
    const order=h.nodes(tree).filter(node=>node.props.testID?.startsWith('config-step-')&&node.props.testID!=='config-step-heading').map(node=>node.props.testID.replace('config-step-',''));
    assert.deepEqual(plain(order),expected,sectorId+'/'+subId);
    assert.deepEqual(plain(f.store.getSnapshot().config.completedSteps),[0,1,2,3,4,5,6,7],'reordering leaves legacy progress IDs intact');
  }
});

function liveNailsSource(saved){
  const calls=[],business={id:company,name:'Uñas registrada',category:'unas',location:'Dirección configurada',timezone:'Atlantic/Canary',phone:'',bookingActive:false};
  const api={
    getAuthenticatedUserId:async()=>owner,
    getOwnedBusinesses:async user=>{calls.push(['businesses',user]);return[business];},
    getCloudConfiguration:async(id,user)=>{calls.push(['settings',id,user]);return saved?plain(saved):null;},
    getOwnedBookableItems:async(id,user)=>{calls.push(['services',id,user]);return[];},
    getOwnedStaff:async(id,user)=>{calls.push(['staff',id,user]);return[];},
    getOwnedAvailabilityWindows:async(id,user)=>{calls.push(['hours',id,user]);return[];},
  };
  const loader=h.loadPure('data/synchronizedBusinessConfig.ts',{'./booking':api,
    './serviceTiming':h.loadPure('data/serviceTiming.ts'),'@/data/goSectorData':sector});
  return {calls,load:()=>loader.loadSynchronizedBusinessConfig(company,owner,h.initial)};
}
test('registered nails read their actual saved prices, duration, professionals and schedule without replacing them with new empty templates',async()=>{
  const saved={...plain(h.initial),businessId:company,businessName:'Uñas configurada',sectorId:'belleza',subId:'unas',address:'Dirección conservada',
    timezone:'Atlantic/Canary',services:[{name:'Tratamiento existente',duration:73,price:44.5,capacity:1}],
    plantillaItems:[{id:'real-station',label:'Puesto real',count:1,staffNames:['Profesional real'],staffIds:['44444444-4444-4444-8444-444444444444']}],
    activeDays:[2],openFrom:'12:15',openTo:'16:45',daySchedules:{'2':{shift1:{from:'12:15',to:'16:45',active:true},shift2:{from:'00:00',to:'00:00',active:false}}}};
  const before=plain(saved),f=liveNailsSource(saved),loaded=await f.load();
  assert.equal(loaded.subId,'unas');assert.equal(loaded.sectorId,'belleza');assert.equal(loaded.businessId,company);
  assert.deepEqual(plain(loaded.services),saved.services);assert.deepEqual(plain(loaded.plantillaItems),saved.plantillaItems);
  assert.deepEqual(plain(loaded.activeDays),saved.activeDays);assert.deepEqual(plain(loaded.daySchedules),saved.daySchedules);
  assert.equal(loaded.bookingEnabled,false);assert.deepEqual(plain(saved),before);
  assert.deepEqual(f.calls.map(call=>call[0]),['businesses','settings']);
});
test('registered nails with no saved settings do not invent services, staff or open weekdays',async()=>{
  const f=liveNailsSource(),loaded=await f.load();
  assert.equal(loaded.subId,'unas');assert.equal(loaded.sectorId,'belleza');assert.equal(loaded.businessId,company);
  assert.deepEqual(plain(loaded.services),[]);assert.deepEqual(plain(loaded.plantillaItems),[]);
  assert.deepEqual(plain(loaded.activeDays),[]);assert.deepEqual(plain(loaded.daySchedules),{});
  assert.equal(loaded.bookingEnabled,false);
});

test('all eight existing steps accept explicit nails data, persist it and finish without activating or publishing the business',async()=>{
  const f=h.dataFixture(),catalog=catalogModule.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:h.initial});
  await catalog.load();const id=await catalog.createForActivity('belleza','unas');f.catalog=catalog;f.store=catalog.getSelectedStore();
  const actual={businessName:'Uñas privada ocho pasos',sectorId:'belleza',subId:'unas',address:'Dirección de prueba',countryCode:'ES',phone:'912345678',timezone:'Atlantic/Canary',
    activeDays:[2],openFrom:'12:15',openTo:'16:45',daySchedules:{'2':{shift1:{from:'12:15',to:'16:45',active:true},shift2:{from:'00:00',to:'00:00',active:false}}},
    services:[{name:'Servicio introducido',duration:73,price:44.5,capacity:1}],
    plantillaItems:[{id:'entered-station',label:'Puesto configurado',count:1,staffNames:['Profesional configurada'],staffServices:[['Servicio introducido']]}]};
  await f.store.updateConfig(actual);
  await f.store.saveFloorPlan({id:f.store.planId,businessId:f.store.businessId,elements:[{id:'entered-chair',type:'silla',label:'Puesto configurado',capacity:1,x:0,y:0,width:90,height:52,status:'disponible',reservable:true}],updatedAt:1});
  const ui=h.uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;let finished=0;
  const props={startAtSteps:true,onBack(){},onFinalizarConfig:()=>finished++};
  for(let step=0;step<8;step++){
    const tree=ui.render(Screen,props);const next=h.button(tree,step===7?'biz_finish_config':'biz_next');assert.ok(next,'Next for saved step '+step);
    next.props.onPress();await h.turn();
  }
  const done=ui.render(Screen,props);assert.ok(byId(done,'business-payment-preview-methods'));assert.equal(finished,0);
  assert.deepEqual(plain(f.store.getSnapshot().config.completedSteps),[0,1,2,3,4,5,6,7]);
  assert.equal(f.store.getSnapshot().config.bookingEnabled,false);assert.equal(f.store.getSnapshot().config.isBusinessActive,false);
  assert.deepEqual(plain(f.store.getSnapshot().config.services),actual.services);assert.deepEqual(plain(f.store.getSnapshot().config.daySchedules),actual.daySchedules);
  const reopened=catalogModule.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:h.initial});
  await reopened.load();assert.equal(reopened.getSelectedId(),id);assert.deepEqual(plain(reopened.getSelectedStore().getSnapshot().config),plain(f.store.getSnapshot().config));
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.liveFloor,0);
});

test('owner canonical-booking policy applies only to Uñas and survives reopening without registering or booking a business',async()=>{
  const f=h.dataFixture(),options={ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:h.initial,canonicalBookingActivities:['unas']};
  const catalog=catalogModule.createBusinessDemoCatalog(options);await catalog.load();const saved=[];
  for(const [sectorId,subId] of [['belleza','unas'],['belleza','peluqueria'],['restauracion','restaurante']]){
    const id=await catalog.createForActivity(sectorId,subId),store=catalog.getSelectedStore();
    assert.equal(store.serverBookings,subId==='unas');
    if(subId==='unas')await store.updateConfig({businessName:'Uñas privada con política canónica',services:[{name:'Servicio introducido',duration:53,price:18.5,capacity:1}]});
    assert.equal(store.getSnapshot().bookings.length,0);assert.equal(store.getSnapshot().config.bookingEnabled,false);
    saved.push({id,subId,config:plain(store.getSnapshot().config)});
  }
  const reopened=catalogModule.createBusinessDemoCatalog(options);await reopened.load();
  for(const record of saved){await reopened.select(record.id);const store=reopened.getSelectedStore();assert.equal(store.serverBookings,record.subId==='unas');assert.deepEqual(plain(store.getSnapshot().config),record.config);assert.equal(store.getSnapshot().bookings.length,0);}
});
