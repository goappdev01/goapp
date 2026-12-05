import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),file='components/empresa/GoAdminDashboard.tsx';
const moduleContract=require('./helpers/admin-module-fixture.cjs');
const source=readFileSync(file,'utf8');
const sections=['Herramientas','Roadmap GO','Módulos empresariales','Siguientes módulos','Partners','Zonas y tarifas','Consumos','Publicidad','Facturación','Métricas','Empresas','Sistema'];
function screen({allowed=true,adminView=true,owner=true,lang='es'}={}){
 const states=[];let cursor=0,tree,tools=0,context=0,closed=0;
 const react={createElement(type,props,...children){return{type,props:props||{},children:children.flat(Infinity)};},Fragment:'Fragment',useRef(initial){const i=cursor++;if(!(i in states))states[i]={current:initial};return states[i];},useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return[states[i],next=>{states[i]=typeof next==='function'?next(states[i]):next;}];}};
 const native=Object.fromEntries(['SafeAreaView','ScrollView','Text','TouchableOpacity','View'].map(n=>[n,n]));native.Dimensions={get:()=>({width:390,height:844})};native.StyleSheet={create:s=>s};
 const modules={"@/components/ui/GoCloseButton":{GoCloseButton:"GoCloseButton"},"@/components/ui/GoNavigationRail":{GoNavigationRail:"GoNavigationRail"},react:{...react,default:react},'react-native':native,'@/components/debug/OwnerContextIndicator':{OwnerContextModal:'Modal'},'@expo/vector-icons':{Feather:'Icon'},'expo-web-browser':{openBrowserAsync:async()=>({type:'dismiss'})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'expo-status-bar':{StatusBar:'StatusBar'},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({allowed,userId:'SYNTHETIC',isOwner:owner})},'@/contexts/GoViewContext':{useGoView:()=>({isAdminView:adminView,isOwner:owner})}};
 modules['@/components/ui/GoScreenModal']={GoScreenHost:'GoScreenHost'};
 modules['@/components/ui/GoPressable']={GoPressable:'GoPressable'};
 modules['@/hooks/useGoNoteKeyboard']={useGoNoteKeyboard:()=>({visible:false,isActive:()=>false,dismiss:async()=>{}})};
 modules['@workspace/api-zod']=moduleContract;
 const c={exports:{},console,require:k=>{if(k in modules)return modules[k];if(k.startsWith('./')||k==='../DraggableFAB')return new Proxy({},{get:(_,name)=>String(name)});throw Error('Unexpected import '+k);}};
 modules['@/contexts/LanguageContext']={useLanguage:()=>({lang})};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText+'\nexports.catalogue=MODULOS_EMPRESA_ROADMAP;',c);
 const props={visible:true,onClose:()=>closed++,onOpenTools:()=>tools++,onOpenContext:()=>context++};
 function render(){cursor=0;tree=c.exports.GoAdminDashboard(props);return tree;}
 function* walk(n){if(!n||typeof n!=='object')return;yield n;for(const child of n.children||[])yield*walk(child);if(n.type==="GoNavigationRail"||n.type==="AdminModulesFrame")yield*walk(n.props.controls);}
 function all(){render();return[...walk(tree)];}
 function button(label){const b=all().find(n=>n.props.accessibilityLabel===label);assert.ok(b,'Button '+label);return b;}
 return{render,all,button,catalogue:c.exports.catalogue,setVisible:value=>{props.visible=value;},tools:()=>tools,context:()=>context,closed:()=>closed};
}
test('administrator opens with MODULES and exactly the existing cards in the approved order',()=>{
 const h=screen(),nodes=h.all(),scroll=nodes.find(n=>n.type==='ScrollView');assert.equal(scroll.children[0].type,'Text');assert.ok(scroll.children[0].children.includes('MÓDULOS'));
 const cards=nodes.filter(n=>n.props.accessibilityRole==='button'&&sections.includes(n.props.accessibilityLabel));assert.deepEqual(cards.map(n=>n.props.accessibilityLabel),sections);assert.ok(cards.every(n=>n.props.style.minHeight>=72&&n.props.style.borderRadius>=14));assert.equal(nodes.some(n=>n.type==='GoModulePublicationPanel'),false);assert.equal(nodes.filter(n=>n.type?.name==='MetricCard').length,0);
});
test('tools and Roadmap preserve actions without a context shortcut in the header',()=>{
 const h=screen();h.button('Herramientas').props.onPress();assert.equal(h.tools(),1);assert.equal(h.all().some(n=>n.children?.includes('MÓDULOS')),true);
 h.button('Roadmap GO').props.onPress();const roadmap=h.all().find(n=>n.type==='GoRoadmapScreen');assert.ok(roadmap);assert.equal(roadmap.props.allowFinancialPlan,true);roadmap.props.setNavStack([{key:'plan_financiero_y_proyecciones',label:'Plan Financiero y Proyecciones'}]);h.button('Volver al paso anterior').props.onPress();assert.equal(h.all().find(n=>n.type==='GoRoadmapScreen').props.navStack.length,0);h.button('Volver al paso anterior').props.onPress();assert.ok(h.all().some(n=>n.children?.includes('MÓDULOS')));assert.equal(h.closed(),0);
 assert.equal(h.all().some(n=>n.children?.includes('Cambiar contexto')),false);
});
test('System shows the original AdminScreen without the overlapping publication registry; Metrics remains unchanged',()=>{
 const h=screen();h.button('Sistema').props.onPress();assert.equal(h.all().filter(n=>n.type==='GoModulePublicationPanel').length,0);assert.equal(h.all().filter(n=>n.type==='AdminScreen').length,1);h.button('Volver al paso anterior').props.onPress();h.button('Métricas').props.onPress();assert.equal(h.all().filter(n=>n.type?.name==='MetricCard').length,4);assert.ok(h.all().some(n=>n.children?.includes('Ingreso total estimado')));assert.ok(h.all().some(n=>n.children?.includes('Partner más rentable')));
});
test('administrative guard still denies unauthorized identities or a non-admin context',()=>{assert.equal(screen({allowed:false}).render(),null);assert.equal(screen({adminView:false}).render(),null);const h=screen({owner:false});assert.equal(h.all().some(n=>n.children?.includes('Cambiar contexto')),false);});

test('ADMIN projection shortcut opens the same finance destination and returns to its original menu',()=>{
 const h=screen();h.button('GO Proyecciones').props.onPress();
 const route=h.all().find(n=>n.type==='GoRoadmapScreen');
 assert.equal(route.props.navStack.at(-1).key,'plan_financiero_y_proyecciones');
 assert.equal(route.props.allowFinancialPlan,true);
 h.button('Volver al paso anterior').props.onPress();
 assert.ok(h.all().some(n=>n.children?.includes('MÓDULOS')));
 assert.equal(h.closed(),0);
 const card=h.catalogue.filter(m=>m.key==='go_proyecciones');
 assert.equal(card.length,1);assert.equal(card[0].commercial.available,false);
 assert.equal(card[0].commercial.productId,'go_proyecciones');
 assert.ok(card[0].info.includes('pendientes'));assert.ok(card[0].info_en);
 h.button('Módulos empresariales').props.onPress();
 const catalogue=h.all().find(n=>n.type==='AdminBusinessModulesPanel');
 assert.ok(catalogue.props.modules.some(module=>module.key==='go_proyecciones'));
 catalogue.props.onInfo({title:card[0].label,desc:card[0].info,scrollable:true});
 const information=h.all().find(n=>n.props.accessibilityLabel==='Información del módulo');
 assert.ok(information);assert.equal(information.children[0].children[0],card[0].info);
 h.button('Cerrar').props.onPress();
 assert.equal(h.all().some(n=>n.props.accessibilityLabel==='Información del módulo'),false);
});
test('module catalogue and existing floating GO controls are unchanged; Expo Go controls are not included',()=>{
 const original=execFileSync('git',['show',(process.env.GO_FINANCE_NAV_BASE_REF||'HEAD')+':artifacts/go-app-mobile/components/empresa/GoAdminDashboard.tsx'],{encoding:'utf8'});
 function ast(text){return ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);}
 function constant(text,name){const f=ast(text);for(const s of f.statements)if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)if(d.name.getText(f)===name){
   if(name==='MODULOS_EMPRESA_ROADMAP'||name==='SECTIONS')return d.initializer.elements.filter(e=>!e.properties.some(p=>p.name?.getText(f)==='key'&&['go_proyecciones','projections'].includes(p.initializer?.text))).map(e=>e.getText(f).replace(/\r\n/g,'\n')).join('\n');
   return d.initializer.getText(f).replace(/\r\n/g,'\n');}throw Error(name);}
 for(const name of ['SECTIONS','SIGUIENTES_MODULOS','MOCK_METRICS']){if(source.includes('const '+name))assert.equal(constant(source,name),constant(original,name));}
 const baseline=ts.createSourceFile(file,original,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let previous;
 for(const statement of baseline.statements)if(ts.isVariableStatement(statement))for(const declaration of statement.declarationList.declarations)if(declaration.name.getText(baseline)==='MODULOS_EMPRESA_ROADMAP')previous=declaration.initializer.getText(baseline);
 if(previous?.startsWith('[')){const context={};vm.runInNewContext('value='+previous,context);assert.deepEqual(JSON.parse(JSON.stringify(moduleContract.ADMIN_BUSINESS_MODULES)),JSON.parse(JSON.stringify(context.value)));}
 function controls(text){const f=ast(text),found=[];function visit(n){if(ts.isJsxSelfClosingElement(n)&&n.tagName.getText(f)==='GoCloseButton'){const callback=n.attributes.properties.find(p=>p.name?.getText(f)==='onPress');found.push(callback.initializer.expression.getText(f));}ts.forEachChild(n,visit);}visit(f);return found;}
 assert.deepEqual(controls(source),controls(original));assert.doesNotMatch(source,/expo-dev-client|DevMenu|RCTEventEmitter/);
});


test('compact light header is exclusive to Finance and returns to the original Admin header',()=>{
 const h=screen();h.button('Roadmap GO').props.onPress();
 h.all().find(n=>n.type==='GoRoadmapScreen').props.setNavStack([{key:'plan_financiero_y_proyecciones',label:'Plan Financiero y Proyecciones'}]);
 const finance=h.all();assert.equal(finance.filter(n=>n.type==='Text'&&n.children.includes('Proyección de ingresos GO')).length,1);
 assert.equal(finance.some(n=>n.type==='Text'&&n.children.includes('Plan Financiero y Proyecciones')),false);
 assert.equal(finance.find(n=>n.type==='StatusBar').props.style,'dark');
 assert.deepEqual(Array.from(finance.find(n=>n.type==='Modal').props.supportedOrientations),['portrait','landscape-left','landscape-right']);
 assert.equal(finance.find(n=>n.type==='SafeAreaView').props.style[1].backgroundColor,'#FFFFFF');
 h.button('Volver al paso anterior').props.onPress();const roadmap=h.all();
 assert.equal(roadmap.find(n=>n.type==='StatusBar').props.style,'light');
 assert.deepEqual(Array.from(roadmap.find(n=>n.type==='Modal').props.supportedOrientations),['portrait']);
 assert.equal(roadmap.some(n=>n.type==='Text'&&n.children.includes('Roadmap GO')),true);
 assert.equal(roadmap.find(n=>n.type==='SafeAreaView').props.style[1],false);
});

test('only the financial view replaces persisted dragging with a rail and retains both navigation actions',()=>{
 const h=screen();
 assert.equal(h.all().find(n=>n.type==='DraggableFAB').props.screenKey,'admin_dashboard');
 h.button('GO Proyecciones').props.onPress();
 assert.equal(h.all().filter(n=>n.type==='DraggableFAB').length,0);
 const rail=h.all().find(n=>n.type==='GoNavigationRail');
 assert.equal(rail.children[0].type,'GoRoadmapScreen');
 assert.deepEqual(Array.from(rail.props.controls.children,n=>n.props.level),['panel','container']);
 h.button('Volver al paso anterior').props.onPress();
 assert.equal(h.all().some(n=>n.type==='GoNavigationRail'),false);
 assert.equal(h.closed(),0);
 h.button('GO Proyecciones').props.onPress();
 h.button('Volver al Landing GO').props.onPress();
 assert.equal(h.closed(),1);
});

test('closing the financial modal unmounts its orientation scope immediately',()=>{const h=screen();h.button('Roadmap GO').props.onPress();h.all().find(n=>n.type==='GoRoadmapScreen').props.setNavStack([{key:'plan_financiero_y_proyecciones',label:'Plan Financiero y Proyecciones'}]);h.setVisible(false);assert.equal(h.all().some(n=>n.type==='GoRoadmapScreen'),false);assert.deepEqual(Array.from(h.all().find(n=>n.type==='Modal').props.supportedOrientations),['portrait']);});

test('the existing GO back button delegates details/evaluation to the module panel and still closes normally from the showcase',()=>{
 const h=screen();h.button('Módulos empresariales').props.onPress();let steps=0;
 const panel=h.all().find(n=>n.type==='AdminBusinessModulesPanel');panel.props.onBackChange(()=>steps++);
 h.button('Volver al paso anterior').props.onPress();assert.equal(steps,1);assert.ok(h.all().find(n=>n.type==='AdminBusinessModulesPanel'));assert.equal(h.closed(),0);
 panel.props.onBackChange(null);h.button('Volver al paso anterior').props.onPress();assert.ok(h.all().some(n=>n.children?.includes('MÓDULOS')));
 h.button('Volver al Landing GO').props.onPress();assert.equal(h.closed(),1);
});

test('Soporte appears once in the ADMIN business catalogue with the existing card and translated information window',()=>{
 for(const lang of ['es','en']){
  const h=screen({lang}),support=h.catalogue.filter(m=>m.key==='soporte');assert.equal(support.length,1);
  const mod=support[0];assert.equal(new Set(h.catalogue.map(m=>m.key)).size,h.catalogue.length);
  assert.equal(mod.categoria,'empresa');assert.equal(mod.chips.length,8);assert.equal(mod.chips_en.length,8);
  assert.equal(mod.commercial.productId,mod.key);assert.equal(mod.commercial.billingInterval,'month');
  assert.equal(mod.commercial.activationScope,'business');assert.equal(mod.commercial.available,false);assert.equal(mod.commercial.sharedModule,'go_support');
  assert.equal(mod.estado.toLowerCase().startsWith('terminado'),false);
  h.button(lang==='en'?'Business Modules':'Módulos empresariales').props.onPress();
  const panel=h.all().find(n=>n.type==='AdminBusinessModulesPanel');assert.ok(panel);
  assert.ok(panel.props.modules.some(item=>item.key==='soporte'));assert.ok(panel.props.modules.some(item=>item.key==='industry'));
  panel.props.onInfo({title:lang==='en'?(mod.label_en??mod.label):mod.label,desc:lang==='en'?mod.info_en:mod.info,scrollable:true});
  let modal=h.all().find(n=>n.type==='Modal'&&n.props.transparent===true);assert.equal(modal.props.visible,true);
  const nodes=h.all();assert.ok(nodes.some(n=>n.type==='Text'&&n.children.includes(lang==='en'?'Support':'Soporte')));
  assert.ok(nodes.some(n=>n.type==='Text'&&n.children.includes(lang==='en'?mod.info_en:mod.info)));
  assert.ok(nodes.some(n=>n.type==='ScrollView'&&n.props.accessibilityLabel===(lang==='en'?'Module information':'Información del módulo')));
  h.button(lang==='en'?'Close':'Cerrar').props.onPress();modal=h.all().find(n=>n.type==='Modal'&&n.props.transparent===true);assert.equal(modal.props.visible,false);
 }
 assert.equal(screen({allowed:false}).render(),null);assert.equal(screen({adminView:false}).render(),null);
});


test('GO Espacios is passed into the shared scroll list instead of occupying a fixed panel above it',()=>{
 const h=screen();h.button('Módulos empresariales').props.onPress();
 const nodes=h.all(),panel=nodes.find(n=>n.type==='AdminBusinessModulesPanel');
 assert.ok(panel);assert.equal(nodes.filter(n=>n.props.testID==='admin-go-espacios-card').length,0);
 const card=panel.props.leadingModule;assert.equal(card.type,'GoPressable');assert.equal(card.props.testID,'admin-go-espacios-card');
 assert.equal(card.props.accessibilityLabel,'Abrir GO Espacios DEMO ADMIN');assert.equal(typeof card.props.onPress,'function');
});
