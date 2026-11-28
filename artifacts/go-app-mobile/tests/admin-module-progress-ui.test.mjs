import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),contract=require('./helpers/admin-module-fixture.cjs');
const {React,createRoot,document,evaluate}=h;
const row=(key,percent=null)=>({module_key:key,assessment:{...contract.initialAdminModuleAssessment(key),percent,basis:percent===null?'pending':'estimated'},revision:0,updated_at:'2026-11-28T18:00:00Z',updated_by:null});
const walk=n=>[n,...(n.childNodes??[]).flatMap(walk)];
async function fixture({allowed=true,owner=true,request}={}){
 let identity={allowed,userId:'11111111-1111-4111-8111-111111111111',level:owner?'owner':'technical',permissions:['admin.access'],checking:false,unavailable:false},calls=[],opened=[],infos=[],dismissed=0;
 const native=name=>({children,...props})=>React.createElement('div',{ref:node=>{if(node)node.nativeProps={...props,name};}},children);
 const rn=Object.fromEntries(['View','Text','ScrollView','TouchableOpacity','TextInput','ActivityIndicator'].map(name=>[name,native(name)]));rn.Keyboard={dismiss:()=>dismissed++};
 const requestMock=async(...args)=>{calls.push(args);return request?request(...args):args[3]?{history:[]}:{records:[row('reservas',7),row('the_go',50),row('alarmas',100)]};};
 const imports={'react-native':rn,'@workspace/api-zod':contract,'@/data/adminModuleProgress':{adminModuleProgressRequest:requestMock},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>identity},'@/contexts/GoViewContext':{useGoView:()=>({isAdminView:true})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:34})},'@expo/vector-icons':{Feather:()=>null}};
 imports['./AdminModuleProgressEditor']=evaluate('components/empresa/AdminModuleProgressEditor.tsx',imports);
 imports['./adminProgressGeometry']=evaluate('components/empresa/adminProgressGeometry.ts',imports);
 imports['react-native-svg']={__esModule:true,default:native('Svg'),Circle:native('Circle'),Path:native('Path')};
 imports['./AdminProgressOutline']=evaluate('components/empresa/AdminProgressOutline.tsx',imports);
 const {AdminBusinessModulesPanel}=evaluate('components/empresa/AdminBusinessModulesPanel.tsx',imports);
 const container=document.createElement('div'),root=createRoot(container);
 const render=()=>root.render(React.createElement(AdminBusinessModulesPanel,{modules:contract.ADMIN_BUSINESS_MODULES,onInfo:v=>infos.push(v),onOpen:k=>opened.push(k),canOpen:k=>k==='the_go'}));
 await React.act(async()=>render());
 const all=()=>walk(container).filter(node=>node.nativeProps),byId=id=>all().find(node=>node.nativeProps.testID===id),button=(label,within=container)=>walk(within).find(node=>node.nativeProps?.name==='TouchableOpacity'&&node.textContent===label);
 const press=async node=>{assert.ok(node);assert.ok(!node.nativeProps.disabled);await React.act(async()=>node.nativeProps.onPress());};
 return{container,all,byId,button,press,calls,opened,infos,identity,setIdentity:async value=>{identity={...identity,...value};await React.act(async()=>render());},dismissed:()=>dismissed,close:async()=>React.act(async()=>root.unmount())};
}
test('rendered panel places readable legend first, sorts all modules globally and uses only real destinations',async()=>{
 const f=await fixture();try{
  const root=f.byId('admin-business-modules');assert.equal(root.firstChild.nativeProps.testID,'admin-module-state-legend');
  const cards=f.all().filter(node=>node.nativeProps.testID?.startsWith('admin-module-card-'));
  assert.equal(cards.length,24);assert.deepEqual(cards.slice(0,3).map(node=>node.nativeProps.testID),['admin-module-card-alarmas','admin-module-card-the_go','admin-module-card-reservas']);
  assert.match(cards[0].textContent,/Dependencia crítica/);assert.match(f.container.textContent,/DEMO no equivale/);
  assert.match(cards.at(-1).textContent,/Por evaluar/);
  await f.press(f.byId('admin-module-open-the_go'));assert.deepEqual(f.opened,['the_go']);
  await f.press(f.byId('admin-module-open-pack_fast'));assert.equal(f.opened.length,1);assert.equal(f.infos.length,1);
  await React.act(async()=>cards[0].nativeProps.onLayout({nativeEvent:{layout:{width:288,height:480}}}));
  const outline=walk(cards[0]).find(node=>node.nativeProps?.testID==='admin-card-progress-path');assert.ok(outline);assert.equal(outline.nativeProps.strokeLinecap,'butt');assert.equal(outline.nativeProps.strokeDashoffset,undefined);
  const label=f.byId('admin-module-state-legend');assert.ok(walk(label).some(node=>node.nativeProps?.style?.fontSize>=15));
 }finally{await f.close();}
});
test('ordinary identities, expired checks and revoked permission clear the rendered panel without cross-account records',async()=>{
 const f=await fixture({allowed:false});try{assert.equal(f.calls.length,0);assert.equal(f.container.textContent,'');
  await f.setIdentity({allowed:true});assert.equal(f.calls.length,1);assert.ok(f.byId('admin-business-modules'));
  await f.setIdentity({checking:true});assert.equal(f.container.textContent,'');
  await f.setIdentity({allowed:false,checking:false,userId:'22222222-2222-4222-8222-222222222222'});assert.equal(f.container.textContent,'');
 }finally{await f.close();}
});
test('real editor keeps failed drafts, retries idempotently, dismisses keyboard and commits only the server-confirmed record',async()=>{
 let fail=true,writes=[];const base=row('reservas',7);
 const f=await fixture({request:async(_user,key,body,history)=>{
  if(history)return{history:[]};if(!body)return{records:[base]};writes.push(body);if(fail)throw Error('Conexión interrumpida; edición conservada');return{record:{...base,assessment:body.assessment,revision:1}};
 }});try{
  await f.press(f.button('Evaluación e historial',f.byId('admin-module-card-reservas')));
  assert.ok(f.byId('admin-module-editor'));
  const input=f.all().find(node=>node.nativeProps.accessibilityLabel==='Porcentaje de avance');
  await React.act(async()=>input.nativeProps.onChangeText('50'));
  await f.press(f.button('Ocultar teclado'));assert.equal(f.dismissed(),1);
  await f.press(f.button('Guardar evaluación'));assert.match(f.container.textContent,/edición se conserva/);assert.equal(writes.length,1);
  fail=false;await f.press(f.button('Guardar evaluación'));assert.equal(writes.length,2);assert.equal(writes[0].requestId,writes[1].requestId);
  assert.equal(writes[0].expectedRevision,0);assert.equal(writes[1].assessment.percent,50);assert.equal(f.byId('admin-module-editor'),undefined);assert.match(f.byId('admin-module-card-reservas').textContent,/50% · Estimado/);
 }finally{await f.close();}
});
test('read-only administrator can inspect history but cannot edit progress or save',async()=>{
 const f=await fixture({owner:false});try{
  await f.press(f.button('Evaluación e historial',f.byId('admin-module-card-reservas')));
  assert.equal(f.button('Guardar evaluación'),undefined);
  assert.ok(f.all().filter(node=>node.nativeProps.name==='TextInput').every(node=>node.nativeProps.editable===false));
  await f.press(f.button('Volver sin guardar'));assert.ok(f.byId('admin-business-modules'));assert.ok(f.calls.every(args=>!args[2]));
 }finally{await f.close();}
});
