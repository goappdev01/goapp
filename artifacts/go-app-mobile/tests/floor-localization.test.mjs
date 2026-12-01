import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const ts=createRequire(path.join(process.cwd(),'package.json'))('typescript');
const source=name=>readFileSync(name,'utf8');
const compile=name=>ts.transpileModule(source(name),{compilerOptions:{ esModuleInterop: false, alwaysStrict: false,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const tx={};vm.runInNewContext(compile('i18n/translations.ts'),{exports:tx});const {translations}=tx;
const owner='11111111-1111-4111-8111-111111111111';
const storeModule={};
vm.runInNewContext(compile("data/businessDemoStore.ts"),{exports:storeModule,console,Date,Set,Map});
const turn=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const names=Array.from({length:4},(_,i)=>'Raul '+(i+1)+' GO PRUEBA');
function dataFixture(){
 const plan={id:'demo_plan',businessId:'demo_business',updatedAt:1,elements:names.map((label,i)=>({id:'space'+i,type:'silla',label,capacity:1,x:20+i*7,y:20+i*70,width:240,height:52,status:i===0?'reservado':'disponible',reservable:true}))};
 const snapshot={config:{businessName:'GO Peluquería Prueba',sectorId:'belleza',subId:'peluqueria',plantillaItems:[{id:'staff',count:4,emoji:'',staffNames:names}],services:[],completedSteps:[0,1,2,3,4,5,6,7]},plan,reservations:[],bookings:[],entries:[],preferences:{}};
 const writes=[];const store={businessId:plan.businessId,planId:plan.id,getSnapshot:()=>snapshot,load:async()=>snapshot,
 reconcileProfessionalPlan:async()=>{storeModule.reconcileBusinessDemoProfessionalPlan(snapshot,true);return JSON.parse(JSON.stringify(snapshot.plan));},
 loadFloorPlan:async()=>JSON.parse(JSON.stringify(snapshot.plan)),loadReservations:async()=>JSON.parse(JSON.stringify(snapshot.reservations)),
 saveFloorPlan:async value=>{writes.push('floor');snapshot.plan=value;return value;},saveReservations:async(_id,value)=>{writes.push('res');snapshot.reservations=value;},
 updateConfig:async patch=>Object.assign(snapshot.config,patch),updateEntries:async fn=>{snapshot.entries=typeof fn==='function'?fn(snapshot.entries):fn;},
 preferences:{getItem:async key=>snapshot.preferences[key]??null,setItem:async(key,value)=>snapshot.preferences[key]=value},reset:async()=>{},transformConfig:async()=>{}};
 return{store,storage:{},writes};
}
function uiFixture(data, { authorized = true, windowWidth = 390, iosPad = false } = {}) {
  const cache = new Map(), hooks = new Map(), alerts = [], calls = { liveAgenda: 0, liveFloor: 0, external: 0 };
  let current, cursor = 0, effects = [], lang = "es";
  const hook = () => { const i = cursor++; return [current, i]; };
  const same = (a,b) => a && b && a.length === b.length && a.every((v,i) => Object.is(v,b[i]));
  const React = {
    Fragment: "Fragment",
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    createContext(value) { const context = { value }; context.Provider = { context }; return context; },
    useContext: context => context.value,
    useSyncExternalStore(_subscribe,getSnapshot) { return getSnapshot(); },
    useState(initial) { const [slots,i] = hook(); slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, next => { slots[i].value = typeof next === "function" ? next(slots[i].value) : next; }]; },
    useRef(initial) { return React.useState(() => ({ current: initial }))[0]; },
    useMemo(fn,deps) { const [slots,i] = hook(); if (!slots[i] || !same(slots[i].deps,deps)) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useCallback(fn,deps) { return React.useMemo(() => fn,deps); },
    useEffect(fn,deps) { const [slots,i] = hook(), old = slots[i]; if (!old || !same(old.deps,deps)) {
      slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); });
    } },
  };
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return 0; } }
  const animation = { start(fn) { fn?.({ finished: true }); }, stop() {} };
  const native = new Proxy({
    Alert: { alert: (...args) => alerts.push(args) },
    AppState: { currentState: "active" }, Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} },
    StyleSheet: { create: v => v, absoluteFill: {}, absoluteFillObject: {} }, Dimensions: { get: () => ({ width: windowWidth, height: 844 }) },
    useWindowDimensions: () => ({ width: windowWidth, height: 844, scale: 1, fontScale: 1 }),
    Platform: { OS: "ios", isPad: iosPad, select: options => options.ios ?? options.default },
    Animated: { Value, View: "Animated.View", timing: () => animation, sequence: () => animation, loop: () => animation },
    Easing: { in: () => 0, inOut: () => 0, quad: 0 },
    PanResponder: { create: config => ({ panHandlers: config }) },
  }, { get: (target,key) => target[key] ?? key });
  const chain = new Proxy({}, { get: () => () => chain });
  const external = () => { calls.external++; throw new Error("External service must not run"); };
  const storage = { getItem: async () => { calls.liveFloor++; throw new Error("Live key read"); },
    setItem: async () => { calls.liveFloor++; throw new Error("Live key write"); } };
  const componentMocks = new Proxy({ __esModule: true }, { get(target,key) {
    if (key in target) return target[key];
    const component = { [key]: function() {} }[key]; target[key] = component; return component;
  } });
  const configApi = () => ({ config: data.store.getSnapshot().config, loaded: true, demo: data.store,
    updateConfig: patch => data.store.updateConfig(patch), resetConfig: () => data.store.reset(),
    resetToSubActivity: (sectorId,subId) => data.store.transformConfig(config => ({ ...config, sectorId, subId })),
  });
  const imports = {
    react: { ...React, default: React }, "react-native": native,
    "@react-native-async-storage/async-storage": { default: storage },
    "@/contexts/GoViewContext": { useGoView: () => ({ isBusinessPreview: authorized, isOwner: authorized, isAdminView: false }) },
    "./GoViewContext": { useGoView: () => ({ isBusinessPreview: authorized }) },
    "./GoAdminAccessContext": { useAdminAccess: () => ({ userId: owner, isOwner: authorized, checking: false }) },
    "@/contexts/GoAdminAccessContext": { useAdminAccess: () => ({ userId: owner, isOwner: authorized, allowed: authorized }) },
    "./GoBusinessAccessContext": { useBusinessAccess: () => ({ allowed: false }) },
    "@/contexts/GoBusinessConfigContext": { useBusinessConfig: configApi },
    "@/contexts/LanguageContext": { useLanguage: () => ({ lang, locale: lang === "en" ? "en-US" : "es-ES", t: key => translations[lang][key] ?? translations.es[key] ?? key }) },
    "@/theme/goAssistantColors": { GO_ASSISTANT_GOLD: "#B58C45", GO_ASSISTANT_LABEL: "GO" },
    "@/lib/sessionEvents": { onSessionChanged: () => () => {} },
    "@/data/booking": new Proxy({}, { get: () => external }),
    "@/data/businessDemoStore": { ...storeModule, createBusinessDemoStore: options => storeModule.createBusinessDemoStore({ ...options, storage: data.storage }) },
    "@/hooks/useGoLog": { useGoLog: () => { calls.liveAgenda++; return React.useState([]); } },
    "@/hooks/useVerification": { useVerification: () => ({ status: "unverified" }) },
    "@/utils/guidance": { getGuidanceConfig: () => ({ labelOpacity: () => 0 }), swipeGuideMaxOpacity: () => 0 },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }) },
    "@expo/vector-icons": { Feather: "Feather", MaterialCommunityIcons: "MaterialCommunityIcons" },
    "expo-linear-gradient": { LinearGradient: "LinearGradient" },
    "expo-haptics": { selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {},
      NotificationFeedbackType: { Success: "success" }, ImpactFeedbackStyle: { Light: "light" } },
    "react-native-reanimated": { default: { View: "Reanimated.View" }, useSharedValue: value => React.useRef({ value }).current,
      useAnimatedStyle: fn => fn(), withTiming: value => value, withDecay: () => 0, runOnJS: fn => fn },
    "react-native-gesture-handler": { Gesture: new Proxy({}, { get: () => () => chain }), GestureDetector: "GestureDetector" },
    "expo-image": { Image: "Image" }, "expo-status-bar": { StatusBar: "StatusBar" },
    "expo-location": new Proxy({}, { get: () => external }),
    "expo-image-picker": new Proxy({}, { get: () => external }),
    "expo-document-picker": new Proxy({}, { get: () => external }),
    "expo-clipboard": new Proxy({}, { get: () => external }),
    "react-native-qrcode-svg": { default: "QRCode" },
  };
  native.Share = { share: external };
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const exports = {}; cache.set(name,exports);
    vm.runInNewContext(compile(name), { exports, console, Date, Set, Map, setTimeout: () => 1, clearTimeout() {},
      setInterval: () => 1, clearInterval() {}, require(key) {
        if (key in imports) return imports[key];
        if (key === "@/hooks/useConfigPanelPreference") return load("hooks/useConfigPanelPreference.ts");
        if (key === "./PhysicalElementIcon") return load("components/booking/PhysicalElementIcon.tsx");
        if (key === "@/data/floorPlan") {
          const module = load("data/floorPlan.ts");
          return { ...module, loadFloorPlan: external, saveFloorPlan: external, loadReservations: external, saveReservations: external };
        }
        if (key.startsWith("@/data/")) return load(key.replace("@/","") + ".ts");
        if (key === "@/lib/time") return load("lib/time.ts");
        if (key === "@/lib/businessIcons") return { getBusinessIcon: () => ({}) };
        if (key.includes("components/") || key.startsWith("./Plano") || key.startsWith("../Draggable") || (key.startsWith("./") && key.endsWith("Screen"))) return componentMocks;
        throw new Error("Unexpected UI import " + key);
      },
    }, { filename: name });
    return exports;
  }
  const render = (component, props = {}) => {
    current = hooks.get(component) ?? []; hooks.set(component,current); cursor = 0; effects = [];
    const tree = component(props); if (tree?.type?.context) tree.type.context.value = tree.props.value;
    const run = effects; effects = []; for (const fn of run) fn(); return tree;
  };
  return { load, render, alerts, calls, configApi, setLanguage(value) { lang = value; } };
}

const nodes=tree=>!tree||typeof tree!=='object'?[]:[tree,...(tree.children??[]).flatMap(nodes)];
const text=node=>typeof node==='string'?node:node?.children?.map(text).join('')??'';
const button=(tree,label)=>nodes(tree).find(n=>(n.type==='TouchableOpacity'||n.type?.name==='GoPressable')&&text(n).includes(label));
const component=(tree,name)=>nodes(tree).find(n=>n.type?.name===name);
const noEnglish=/\b(?:Free|Reserved|Occupied|Blocked|Business|Client|Split|Element|Template|Save|Next|Config)\b/;
async function setupFloor(lang='es',props={},fixtureOptions={}){const data=fixtureOptions.data??dataFixture(),ui=uiFixture(data,fixtureOptions);ui.setLanguage(lang);const Plano=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;const opts={businessId:'my_business',businessName:'GO Peluquería Prueba',onClose(){},hideFAB:true,...props};ui.render(Plano,opts);await turn();return{data,ui,Plano,opts,tree:ui.render(Plano,opts)};}
test('embedded iPhone floor has one compact editor row, keeps Empresa and Cliente, and preserves add, edit, duplicate and save',async()=>{
 const f=await setupFloor('es',{embeddedInBookingPanel:true});let tree=f.tree;
 assert.equal(button(tree,'Dividido'),undefined);assert.ok(button(tree,'Empresa'));assert.ok(button(tree,'Cliente'));
 assert.equal(nodes(tree).filter(n=>n.type==='Text'&&text(n)==='Plano').length,0);
 const add=button(tree,'+ Elemento'),template=button(tree,'Plantilla'),save=button(tree,'Guardar');
 assert.ok(add&&template&&save);assert.ok(nodes(tree).some(n=>n.type==='View'&&[add,template,save].every(control=>n.children?.includes(control))));
 for(const control of [add,template,save]){assert.equal(control.props.accessibilityRole,'button');assert.ok(control.props.accessibilityLabel);assert.ok(control.props.style.some(style=>style?.minHeight===44));}
 assert.equal(save.props.disabled,true);add.props.onPress();tree=f.ui.render(f.Plano,f.opts);
 assert.equal(component(tree,'ElementTypeSelector').props.visible,true);
 component(tree,'ElementTypeSelector').props.onSelect('mesa');tree=f.ui.render(f.Plano,f.opts);
 const added=nodes(tree).filter(n=>n.type?.name==='FloorElementView').map(n=>n.props.el).find(el=>el.type==='mesa');assert.ok(added);
 component(tree,'SelectedElementBar').props.onEdit();tree=f.ui.render(f.Plano,f.opts);
 const editor=component(tree,'ElementEditor');assert.equal(editor.props.visible,true);
 editor.props.onDuplicate(added.id);tree=f.ui.render(f.Plano,f.opts);
 assert.ok(nodes(tree).filter(n=>n.type?.name==='FloorElementView').some(n=>n.props.el.label.endsWith('(copia)')));
 component(tree,'ElementEditor').props.onSave({...added,label:'Mesa editada'});tree=f.ui.render(f.Plano,f.opts);
 assert.ok(nodes(tree).filter(n=>n.type?.name==='FloorElementView').some(n=>n.props.el.label==='Mesa editada'));
 await button(tree,'Guardar').props.onPress();tree=f.ui.render(f.Plano,f.opts);
 assert.equal(button(tree,'Guardar').props.disabled,true);assert.deepEqual(f.data.writes,['floor']);
 button(tree,'Cliente').props.onPress();tree=f.ui.render(f.Plano,f.opts);assert.ok(button(tree,'Empresa'));assert.equal(button(tree,'Dividido'),undefined);
});
test('narrow iPhone keeps primary editor actions in one row when a background can be removed',async()=>{
 const data=dataFixture();data.store.getSnapshot().plan.backgroundImage='test://background';
 const {tree}=await setupFloor('es',{embeddedInBookingPanel:true},{data,windowWidth:320});
 const add=button(tree,'+ Elemento'),template=button(tree,'Plantilla'),save=button(tree,'Guardar');
 assert.ok(nodes(tree).some(n=>n.type==='View'&&[add,template,save].every(control=>n.children?.includes(control))));
 const remove=nodes(tree).find(n=>n.type==='TouchableOpacity'&&n.props.accessibilityLabel==='Quitar imagen');
 assert.ok(remove);assert.ok(remove.props.style.some(style=>style?.height===44));
});
test('embedded iPad keeps the inner split option and the full-width add action',async()=>{
 const f=await setupFloor('es',{embeddedInBookingPanel:true},{windowWidth:820,iosPad:true});
 assert.ok(button(f.tree,'Dividido'));assert.ok(nodes(button(f.tree,'+ Elemento')).some(n=>n.type==='Feather'&&n.props.name==='plus'));
 button(f.tree,'Dividido').props.onPress();const tree=f.ui.render(f.Plano,f.opts);
 assert.ok(component(tree,'SplitReservationsPanel'));assert.equal(nodes(tree).filter(n=>n.type==='Text'&&text(n)==='Plano').length,0);
});
test('standalone iPhone floor keeps its title, Empresa and Cliente controls, and translated legend',async()=>{const {tree}=await setupFloor();const value=text(tree);for(const label of ['Plano','Empresa','Cliente','+ Elemento','Plantilla','Guardar','Libre','Reservado','Ocupado','Bloqueado'])assert.ok(value.includes(label),label);assert.equal(value.includes('Dividido'),false);assert.equal(noEnglish.test(value),false);});
test('English remains available and switching language immediately updates the standalone floor',async()=>{const f=await setupFloor();f.ui.setLanguage('en');const value=text(f.ui.render(f.Plano,f.opts));for(const label of ['Layout','Business','Client','Element','Template','Save','Free','Reserved','Occupied','Blocked'])assert.ok(value.includes(label),label);assert.equal(value.includes('Split'),false);assert.equal(value.includes('Dividido'),false);});
test('reading an existing floor preserves all four names and their x/y positions without reseeding',async()=>{const f=await setupFloor();const items=nodes(f.tree).filter(n=>n.type?.name==='FloorElementView').map(n=>n.props.el);assert.equal(items.length,4);for(let i=0;i<4;i++){assert.equal(items[i].id,'space'+i);assert.equal(items[i].label,names[i]);assert.equal(items[i].x,20+i*7);assert.equal(items[i].y,20+i*70);}assert.deepEqual(f.data.writes,[]);assert.equal(f.ui.calls.liveFloor,0);});
test('embedded floor delegates navigation; full-screen wizard has distinct floating Back and Close',async()=>{
 const embedded=await setupFloor();assert.equal(component(embedded.tree,'GoNavigationFloating'),undefined);assert.equal(component(embedded.tree,'GoCloseButton'),undefined);
 for(const hideFAB of [false,true]){
  const calls=[],wizard=await setupFloor('es',{hideFAB,showBackButton:true,onBack:()=>calls.push('back'),onClose:()=>calls.push('close'),navigationScreenKey:'empresa',navigationButtonKey:'main',navigationHandedness:'left'});
  const pair=component(wizard.tree,'GoNavigationFloating'),buttons=nodes(pair).filter(n=>n.type?.name==='GoCloseButton');
  assert.ok(pair);assert.equal(pair.props.screenKey,'empresa');assert.equal(pair.props.buttonKey,'main');assert.equal(pair.props.handedness,'left');
  assert.equal(pair.props.width,64);assert.equal(pair.props.height,136);assert.equal(pair.props.vertical,true);assert.equal(pair.props.keyboardResponsive,true);
  assert.deepEqual(buttons.map(n=>n.props.level),['panel','container']);await buttons[0].props.onPress();await buttons[1].props.onPress();assert.deepEqual(calls,['back','close']);
  assert.equal(nodes(wizard.tree).filter(n=>n.type?.name==='GoCloseButton').length,2);assert.equal(component(wizard.tree,'DraggableFAB'),undefined);
 }
});

test('element editor statuses are translated without modifying their persisted identifiers',async()=>{const f=await setupFloor();const editor=component(f.tree,'ElementEditor');const opts={...editor.props,visible:true,el:f.data.store.getSnapshot().plan.elements[0]};f.ui.render(editor.type,opts);let page=f.ui.render(editor.type,opts);assert.ok(text(page).includes('Reservado'));assert.ok(button(page,'Guardar cambios'));const status=button(page,'Reservado');status.props.onPress();page=f.ui.render(editor.type,opts);for(const label of ['Libre','Reservado','Ocupado','Bloqueado','Mantenimiento','Pendiente'])assert.ok(text(page).includes(label),label);assert.equal(noEnglish.test(text(page)),false);assert.equal(f.data.store.getSnapshot().plan.elements[0].status,'reservado');});
test('DEMO reserved space can request another date/time while a real reserved space stays blocked',async()=>{const f=await setupFloor();const sheet=component(f.tree,'ClientBookingSheet'),el=f.data.store.getSnapshot().plan.elements[0];const opts={...sheet.props,visible:true,el};let page=f.ui.render(sheet.type,opts);assert.ok(button(page,'CONFIRMAR RESERVA'));const real=uiFixture(f.data),mod=real.load('components/booking/PlanoEmpresaScreen.tsx');real.render(mod.PlanoEmpresaScreen,f.opts);await turn();const other=component(real.render(mod.PlanoEmpresaScreen,f.opts),'ClientBookingSheet');page=real.render(other.type,{...opts,demo:false});assert.equal(button(page,'CONFIRMAR RESERVA'),undefined);assert.ok(text(page).includes('Este espacio está reservado.'));});
test('GO Reservas Spanish/English mobile tabs stay translated and one parent owns closure',async()=>{const data=dataFixture(),ui=uiFixture(data),Screen=ui.load('components/booking/GoReservasConfigScreen.tsx').GoReservasDemoScreen,opts={onClose(){},hideFAB:true};ui.render(Screen,opts);await turn();let tree=ui.render(Screen,opts);for(const label of ['Plano','Calendario'])assert.ok(text(tree).includes(label),label);assert.equal(text(tree).includes('Dividido'),false);assert.equal(noEnglish.test(text(tree)),false);assert.equal(component(tree,'DraggableFAB'),undefined);assert.ok(component(tree,'GoCloseButton').props.accessibilityLabel);for(const n of nodes(tree).filter(n=>n.type?.name==='PlanoEmpresaScreen')){assert.equal(n.props.hideFAB,true);assert.equal(n.props.embeddedInBookingPanel,true);}ui.setLanguage('en');tree=ui.render(Screen,opts);for(const label of ['Layout','Calendar'])assert.ok(text(tree).includes(label),label);assert.equal(text(tree).includes('Split'),false);});
test('DEMO reservations list uses canonical dateISO even when date is a localized display label',async()=>{const data=dataFixture();data.store.getSnapshot().reservations=[{id:'r',planId:'demo_plan',elementId:'space1',customerName:'Cliente de prueba',date:'Mañana',dateISO:'2099-11-12',time:'12:00',status:'pendiente'}];const ui=uiFixture(data,{windowWidth:820,iosPad:true}),Screen=ui.load('components/booking/GoReservasConfigScreen.tsx').GoReservasDemoScreen,opts={onClose(){},hideFAB:true};ui.render(Screen,opts);await turn();const tree=ui.render(Screen,opts),list=component(tree,'ReservasList');let page=ui.render(list.type,{...list.props,compact:false});assert.ok(text(page).includes('Próximas reservas'.toUpperCase()));const row=component(page,'ReservaRow');assert.ok(row);page=ui.render(row.type,row.props);assert.ok(text(page).includes('Pendiente'));assert.ok(text(page).includes('11/12'));});
test('new floor ES/EN keys are paired and neither language changes persisted business names',()=>{const keys=Object.keys(translations.es).filter(k=>k.startsWith('floor_'));assert.ok(keys.length>=80);for(const key of keys){assert.equal(typeof translations.en[key],'string',key);assert.ok(translations.es[key]);}assert.equal(noEnglish.test(['floor_status_disponible','floor_status_reservado','floor_status_ocupado','floor_status_bloqueado','floor_business','floor_client','floor_save','floor_template','floor_configuration'].map(k=>translations.es[k]).join(' ')),false);});

test('standalone floor measures its toolbar and Next before placing shared floating navigation, without changing the plan',async()=>{
 for(const windowWidth of [320,390,430])for(const hand of ['left','right']){
  const heights=[],f=await setupFloor('en',{hideFAB:false,navigationHandedness:hand,onNext(){},onFooterHeightChange:h=>heights.push(h)},{windowWidth});
  const before=JSON.stringify(f.data.store.getSnapshot().plan),footer=nodes(f.tree).find(n=>n.props.testID==='floor-workspace-footer');
  assert.ok(button(footer,'Next'));footer.props.onLayout({nativeEvent:{layout:{height:172}}});let tree=f.ui.render(f.Plano,f.opts);
  const pair=component(tree,'GoNavigationFloating');assert.equal(pair.props.protectedBottom,172-34);assert.equal(pair.props.screenKey,'plano');assert.equal(pair.props.buttonKey,'close');assert.equal(pair.props.handedness,hand);
  footer.props.onLayout({nativeEvent:{layout:{height:100}}});tree=f.ui.render(f.Plano,f.opts);assert.equal(component(tree,'GoNavigationFloating').props.protectedBottom,100-34);
  assert.deepEqual(heights,[172,100]);assert.equal(JSON.stringify(f.data.store.getSnapshot().plan),before);
 }
});

test('manual floor duration is explicit only in DEMO and uses the selected language',async()=>{
  const f=await setupFloor();const sheet=component(f.tree,'ClientBookingSheet'),el=f.data.store.getSnapshot().plan.elements[1];
  let page=f.ui.render(sheet.type,{...sheet.props,visible:true,el});assert.ok(text(page).includes('Reserva manual · 30 minutos'));
  f.ui.setLanguage('en');page=f.ui.render(sheet.type,{...sheet.props,visible:true,el});assert.ok(text(page).includes('Manual reservation · 30 minutes'));
  page=f.ui.render(sheet.type,{...sheet.props,visible:true,el,demo:false});assert.equal(text(page).includes('30 minutes'),false);
});

test('workspace tools share a scrollable strip at every phone width without shrinking actions or changing the plan',async()=>{
 for(const windowWidth of [320,375,390,430,844]){
  const heights=[],data=dataFixture();data.store.getSnapshot().plan.backgroundImage='test://background';
  const f=await setupFloor('es',{embeddedInBookingPanel:true,onFooterHeightChange:h=>heights.push(h)},{data,windowWidth});
  const before=JSON.stringify(data.store.getSnapshot().plan);
  const strip=nodes(f.tree).find(n=>n.props.testID==='floor-tools-scroll');assert.equal(strip.props.horizontal,true);
  const legend=nodes(strip).find(n=>n.props.testID==='floor-inline-status-legend');assert.ok(legend);
  assert.equal(legend.props.style.minHeight,44);
  assert.equal(nodes(f.tree).filter(n=>n.props.testID==='floor-inline-status-legend').length,1);
  for(const label of ['Empresa','Cliente','+ Elemento','Plantilla','Guardar']){
   const control=button(strip,label);assert.ok(control,label);
   const style=Object.assign({},...control.props.style.filter(Boolean));assert.ok(style.minHeight>=44);assert.ok(style.minWidth>=44);
   assert.equal(style.flexShrink,0);assert.equal(nodes(control).some(n=>n.props.adjustsFontSizeToFit),false);
  }
  assert.ok(nodes(strip).find(n=>n.props.accessibilityLabel==='Quitar imagen'));
  const footer=nodes(f.tree).find(n=>n.props.testID==='floor-workspace-footer');
  footer.props.onLayout({nativeEvent:{layout:{height:108}}});assert.deepEqual(heights,[108]);
  button(strip,'Cliente').props.onPress();let tree=f.ui.render(f.Plano,f.opts);
  assert.equal(button(tree,'Guardar'),undefined);assert.ok(nodes(tree).find(n=>n.props.accessibilityLabel==='Reservas activas'));
  button(tree,'Empresa').props.onPress();tree=f.ui.render(f.Plano,f.opts);assert.ok(button(tree,'Guardar'));
  assert.equal(JSON.stringify(data.store.getSnapshot().plan),before);assert.deepEqual(data.writes,[]);
 }
});

test('booking floor presenter keeps Back inside its flow and Close exits to its existing main route',()=>{
 const file=source('components/booking/GoBookingScreen.tsx'),ast=ts.createSourceFile('screen.tsx',file,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let floor;
 const visit=n=>{if(ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='PlanoEmpresaScreen')floor=n;ts.forEachChild(n,visit);};visit(ast);assert.ok(floor);
 const calls=[],scope={setShowPlano:value=>calls.push(['floor',value]),onClose:()=>calls.push(['main'])};
 for(const name of ['onBack','onClose']){const prop=floor.attributes.properties.find(p=>p.name?.getText(ast)===name);assert.ok(prop);vm.runInNewContext('('+prop.initializer.expression.getText(ast)+')()',scope);}
 assert.deepEqual(calls,[['floor',false],['floor',false],['main']]);
});
