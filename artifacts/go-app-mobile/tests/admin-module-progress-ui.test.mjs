import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),contract=require('./helpers/admin-module-fixture.cjs');
const {React,createRoot,document,evaluate}=h;
const row=(key,percent=null)=>({module_key:key,assessment:{...contract.initialAdminModuleAssessment(key),percent,basis:percent===null?'pending':'estimated'},revision:0,updated_at:'2026-11-28T18:00:00Z',updated_by:null});
const walk=n=>[n,...(n.childNodes??[]).flatMap(walk)];
async function fixture({allowed=true,owner=true,request,lang='es',canOpen=k=>k==='the_go',onOpen,leadingModule}={}){
 let identity={allowed,userId:'11111111-1111-4111-8111-111111111111',level:owner?'owner':'technical',permissions:['admin.access'],checking:false,unavailable:false},calls=[],opened=[],infos=[],dismissed=0,back=null;
 const native=name=>({children,...props})=>React.createElement('div',{ref:node=>{if(node)node.nativeProps={...props,name,style:typeof props.style==='function'?Object.assign({},...props.style({pressed:false}).filter(Boolean)):props.style};}},typeof children==='function'?children({pressed:false}):children);
 const rn=Object.fromEntries(['View','Text','ScrollView','TouchableOpacity','TextInput','ActivityIndicator','Pressable'].map(name=>[name,native(name)]));rn.Keyboard={dismiss:()=>dismissed++};rn.StyleSheet={create:x=>x};rn.Alert={alert(){}};
 const requestMock=async(...args)=>{calls.push(args);return request?request(...args):args[3]?{history:[]}:{records:[row('reservas',7),row('the_go',50),row('alarmas',100)]};};
 const imports={'react-native':rn,'@workspace/api-zod':contract,'@/data/adminModuleProgress':{adminModuleProgressRequest:requestMock},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>identity},'@/contexts/GoViewContext':{useGoView:()=>({isAdminView:true})},'@/contexts/LanguageContext':{useLanguage:()=>({lang})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:34})},'@expo/vector-icons':{Feather:({name,...props})=>React.createElement(rn.View,{...props,iconName:name})}};
 imports['./AdminModulesFrame']={AdminModuleScrollEndPaddingContext:React.createContext(178)};
 imports['./AdminModuleProgressEditor']=evaluate('components/empresa/AdminModuleProgressEditor.tsx',imports);
 imports['./adminProgressGeometry']=evaluate('components/empresa/adminProgressGeometry.ts',imports);
 imports['react-native-svg']={__esModule:true,default:native('Svg'),Circle:native('Circle'),Path:native('Path')};
 imports['./AdminProgressOutline']=evaluate('components/empresa/AdminProgressOutline.tsx',imports);
 imports['@/components/ui/GoPressable']=evaluate('components/ui/GoPressable.tsx',{'react-native':rn,'./goPressAction':evaluate('components/ui/goPressAction.ts')});
 const {AdminBusinessModulesPanel}=evaluate('components/empresa/AdminBusinessModulesPanel.tsx',imports);
 const container=document.createElement('div'),root=createRoot(container);
 const onBackChange=value=>{back=value;};
 const render=()=>root.render(React.createElement(AdminBusinessModulesPanel,{modules:contract.ADMIN_BUSINESS_MODULES,onInfo:v=>infos.push(v),onOpen:k=>{opened.push(k);return onOpen?.(k);},canOpen,onBackChange,leadingModule}));
 await React.act(async()=>render());
 const all=()=>walk(container).filter(node=>node.nativeProps),byId=id=>all().find(node=>node.nativeProps.testID===id),button=(label,within=container)=>walk(within).find(node=>node.nativeProps?.name==='TouchableOpacity'&&node.textContent===label);
 const press=async node=>{assert.ok(node);assert.ok(!node.nativeProps.disabled);await React.act(async()=>node.nativeProps.onPress());};
 return{container,all,byId,button,press,calls,opened,infos,identity,back:async()=>{assert.ok(back,'Secondary page must register with GO back');await React.act(async()=>back());},hasBack:()=>!!back,setIdentity:async value=>{identity={...identity,...value};await React.act(async()=>render());},dismissed:()=>dismissed,close:async()=>React.act(async()=>root.unmount())};
}
test('rendered panel places readable legend first, sorts all modules globally and uses only real destinations',async()=>{
 const f=await fixture();try{
  const root=f.byId('admin-business-modules');assert.equal(root.firstChild.nativeProps.testID,'admin-module-state-legend');
  const cards=f.all().filter(node=>node.nativeProps.testID?.startsWith('admin-module-card-'));
  assert.equal(cards.length,contract.ADMIN_BUSINESS_MODULES.length);assert.deepEqual(cards.slice(0,3).map(node=>node.nativeProps.testID),['admin-module-card-alarmas','admin-module-card-the_go','admin-module-card-reservas']);
  assert.match(cards[0].textContent,/Dependencia crítica/);assert.doesNotMatch(f.container.textContent,/DEMO no equivale|Etiqueta anterior|Fuente localizada|Revisión inicial|Criterios y evidencias/);
  assert.match(cards.at(-1).textContent,/Por evaluar/);
  await f.press(f.byId('admin-module-open-the_go'));assert.deepEqual(f.opened,['the_go']);
  assert.equal(f.byId('admin-module-open-pack_fast'),undefined);
  await React.act(async()=>cards[0].nativeProps.onLayout({nativeEvent:{layout:{width:288,height:480}}}));
  const outline=walk(cards[0]).find(node=>node.nativeProps?.testID==='admin-card-progress-path');assert.ok(outline);assert.equal(outline.nativeProps.strokeLinecap,'butt');assert.equal(outline.nativeProps.strokeDashoffset,undefined);
  const label=f.byId('admin-module-state-legend');assert.ok(walk(label).some(node=>node.nativeProps?.style?.fontSize>=14));
  await f.press(f.byId('admin-module-criteria'));assert.match(f.infos[0].desc,/DEMO no equivale/);assert.equal(f.infos[0].scrollable,true);
  await f.press(f.byId('admin-module-details-pack_fast'));assert.equal(f.opened.length,1);assert.equal(f.byId('admin-business-modules'),undefined);assert.ok(f.byId('admin-module-details'));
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
  await f.press(f.byId('admin-module-details-reservas'));await f.press(f.byId('admin-module-evaluate'));
  assert.ok(f.byId('admin-module-editor'));
  const input=f.all().find(node=>node.nativeProps.accessibilityLabel==='Porcentaje de avance');
  await React.act(async()=>input.nativeProps.onChangeText('50'));
  await f.press(f.button('Ocultar teclado'));assert.equal(f.dismissed(),1);
  await f.press(f.button('Guardar evaluación'));assert.match(f.container.textContent,/edición se conserva/);assert.equal(writes.length,1);
  fail=false;await f.press(f.button('Guardar evaluación'));assert.equal(writes.length,2);assert.equal(writes[0].requestId,writes[1].requestId);
  assert.equal(writes[0].expectedRevision,0);assert.equal(writes[1].assessment.percent,50);assert.equal(f.byId('admin-module-editor'),undefined);assert.match(f.byId('admin-module-details').textContent,/50% · Estimado/);
  await f.back();assert.match(f.byId('admin-module-card-reservas').textContent,/50%/);
 }finally{await f.close();}
});
test('read-only administrator can inspect history but cannot edit progress or save',async()=>{
 const f=await fixture({owner:false});try{
  await f.press(f.byId('admin-module-details-reservas'));await f.press(f.byId('admin-module-evaluate'));
  assert.equal(f.button('Guardar evaluación'),undefined);
  assert.ok(f.all().filter(node=>node.nativeProps.name==='TextInput').every(node=>node.nativeProps.editable===false));
  await f.press(f.button('Volver sin guardar'));assert.ok(f.byId('admin-module-details'));await f.back();assert.ok(f.byId('admin-business-modules'));assert.ok(f.calls.every(args=>!args[2]));
 }finally{await f.close();}
});

test('all compact cards preserve full descriptions, notes, sources and submodule information in their secondary details, in both languages',async()=>{
 for(const lang of ['es','en']){const f=await fixture({lang});try{
  assert.equal(f.hasBack(),false);const initialCalls=f.calls.length;
  for(const module of contract.ADMIN_BUSINESS_MODULES){
   const card=f.byId('admin-module-card-'+module.key);assert.ok(card);
   assert.equal(walk(card).filter(n=>['TouchableOpacity','Pressable'].includes(n.nativeProps?.name)).length,module.key==='the_go'?3:2);
   assert.ok(walk(card).some(n=>n.nativeProps?.numberOfLines===2));
   assert.ok(walk(card).filter(n=>['TouchableOpacity','Pressable'].includes(n.nativeProps?.name)).every(n=>n.nativeProps.style.minHeight>=44));
   assert.doesNotMatch(card.textContent,/Etiqueta anterior|Previous label|Fuente localizada/);
   await f.press(f.byId('admin-module-details-'+module.key));const details=f.byId('admin-module-details');assert.ok(details);
   assert.ok(details.textContent.includes(lang==='en'?module.info_en:module.info));
   assert.ok(details.textContent.includes(lang==='en'?module.estado_en:module.estado));
   if(module.nota)assert.ok(details.textContent.includes(lang==='en'?(module.nota_en??module.nota):module.nota));
   for(const chip of lang==='en'?module.chips_en:module.chips)assert.ok(details.textContent.includes(chip));
   for(const evidence of contract.initialAdminModuleAssessment(module.key).evidence)assert.ok(details.textContent.includes(evidence.source));
   for(const sub of module.submodulos??[]){const name=lang==='en'?(sub.label_en??sub.label):sub.label;const button=walk(details).find(n=>['TouchableOpacity','Pressable'].includes(n.nativeProps?.name)&&n.textContent.includes(name));await f.press(button);assert.equal(f.infos.at(-1).desc,lang==='en'?sub.info_en:sub.info);}
   await f.back();assert.ok(f.byId('admin-business-modules'));assert.equal(f.hasBack(),false);
  }
  assert.equal(f.calls.length,initialCalls,'Browsing details never writes, refetches history or changes assessments');
 }finally{await f.close();}}
});

test('GO back follows evaluation → details → showcase, preserves scroll and never writes when cancelling',async()=>{
 const f=await fixture();try{
  assert.equal(f.byId('admin-business-modules').nativeProps.contentContainerStyle.paddingBottom,178);
  assert.equal(f.byId('admin-business-modules').nativeProps.style?.paddingBottom,undefined);
  await React.act(async()=>f.byId('admin-business-modules').nativeProps.onScroll({nativeEvent:{contentOffset:{y:850}}}));
  await f.press(f.byId('admin-module-details-reservas'));assert.equal(f.byId('admin-module-details').nativeProps.contentContainerStyle.paddingBottom,178);await f.press(f.byId('admin-module-evaluate'));
  assert.ok(f.byId('admin-module-editor').nativeProps.contentContainerStyle.paddingBottom>=178);
  assert.ok(f.byId('admin-module-editor'));await f.back();assert.ok(f.byId('admin-module-details'));
  await f.back();assert.equal(f.byId('admin-business-modules').nativeProps.contentOffset.y,850);assert.ok(f.calls.every(args=>!args[2]));
 }finally{await f.close();}
});

test('all module cards use the Spaces chevron without a circular badge and retain real progress and destinations',async()=>{
 const f=await fixture({request:async()=>({records:[row('reservas',99.9)]})});try{
  for(const module of contract.ADMIN_BUSINESS_MODULES){
   const card=f.byId('admin-module-card-'+module.key),arrow=f.byId('admin-module-arrow-'+module.key);assert.ok(arrow);
   assert.equal(walk(card).some(n=>n.nativeProps?.name==='Circle'),false);
   const icon=walk(arrow).find(n=>n.nativeProps?.iconName==='chevron-right');assert.ok(icon);assert.equal(icon.nativeProps.size,19);assert.equal(icon.nativeProps.color,'#8fb7e7');
   assert.ok(arrow.nativeProps.style.minHeight>=44);
  }
  assert.match(f.byId('admin-module-card-reservas').textContent,/99.9% · Estimado/);
  await f.press(f.byId('admin-module-arrow-the_go'));assert.deepEqual(f.opened,['the_go']);
  await f.press(f.byId('admin-module-arrow-pack_fast'));assert.ok(f.byId('admin-module-details'));assert.equal(f.opened.length,1);
  assert.ok(f.calls.every(args=>!args[2]));
 }finally{await f.close();}
});


test('GO Compras appears once with real pending progress and duplicate-safe immediate opening feedback',async()=>{
 let finish;const waiting=new Promise(resolve=>{finish=resolve;});
 const f=await fixture({canOpen:key=>key==='compras',onOpen:()=>waiting});
 try{
  const card=f.byId('admin-module-card-compras');assert.ok(card);assert.match(card.textContent,/GO Compras/);assert.match(card.textContent,/En desarrollo/);assert.match(card.textContent,/Por evaluar/);
  assert.equal(f.all().filter(n=>n.nativeProps.testID==='admin-module-card-compras').length,1);
  let button=f.byId('admin-module-open-compras');assert.ok(button);const press=button.nativeProps.onPress;
  await React.act(async()=>{press({});press({});});assert.deepEqual(f.opened,['compras']);
  button=f.byId('admin-module-open-compras');assert.equal(button.nativeProps.accessibilityState.busy,true);assert.equal(button.nativeProps.disabled,true);
  assert.ok(f.all().some(n=>n.nativeProps.name==='ActivityIndicator'));
  await React.act(async()=>finish(true));assert.equal(f.byId('admin-module-open-compras').nativeProps.accessibilityState.busy,false);
  await f.press(f.byId('admin-module-details-compras'));assert.equal(f.byId('admin-module-evaluate').nativeProps.disabled,true,'no official row means no attempt to create progress metadata');
  assert.ok(f.calls.every(args=>!args[2]),'opening and reading the unassessed module makes no progress writes');
 }finally{finish?.(true);await f.close();}
});


test('the existing GO Espacios card scrolls below criteria with the other modules and disappears in secondary pages',async()=>{
 const f=await fixture({leadingModule:React.createElement('button',{'data-spaces':'true'},'GO Espacios')});
 try{
  const list=f.byId('admin-business-modules'),card=walk(list).find(n=>n.attributes?.['data-spaces']==='true');
  assert.ok(card);assert.equal(card.parentNode,list);assert.equal(walk(f.container).filter(n=>n.attributes?.['data-spaces']==='true').length,1);
  assert.ok(Array.from(list.childNodes).indexOf(card)>Array.from(list.childNodes).indexOf(f.byId('admin-module-state-legend')));
  await f.press(f.byId('admin-module-details-compras'));assert.equal(walk(f.container).find(n=>n.attributes?.['data-spaces']==='true'),undefined);
  await f.back();assert.ok(walk(f.byId('admin-business-modules')).find(n=>n.attributes?.['data-spaces']==='true'));
 }finally{await f.close();}
});
