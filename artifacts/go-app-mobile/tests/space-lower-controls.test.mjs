import test from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle;
const registry=new Map(),texts=new Set(),calls=[];
const host=name=>React.forwardRef(function Host(props,ref){
  React.useImperativeHandle(ref,()=>({scrollToEnd:value=>calls.push(['scroll-end',value])}));
  const key=props.testID??props.accessibilityLabel;
  React.useLayoutEffect(()=>{if(key)registry.set(key,props);if(name==='Text')texts.add(props);return()=>{if(registry.get(key)===props)registry.delete(key);texts.delete(props);};});
  return React.createElement('div',{},props.children);
});
const rn=Object.fromEntries(['KeyboardAvoidingView','ScrollView','Text','TextInput','View'].map(name=>[name,host(name)]));
rn.Modal=({visible,children})=>visible?children:null;rn.Platform={OS:'ios'};rn.StyleSheet={create:v=>v};rn.Alert={alert(){}};
const commercial=evaluate('components/espacios/commercialDemo.ts');
const {GoNavigationHand}=evaluate('components/ui/GoNavigationHand.tsx');
const {CommercialDemoPanel}=evaluate('components/espacios/CommercialDemoPanel.tsx',{
  'react-native':rn,'@/components/ui/GoPressable':{GoPressable:host('Pressable')},
  '@/components/ui/GoNavigationHand':{GoNavigationHand},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},
  './SpaceFloatingNavigation':{SpaceFloatingNavigation:host('Navigation')},'./incidentWorkflow':{validDate:()=>true},
  './commercialDemo':commercial,'./commercialDemoStore':{loadCommercialDemo:async()=>commercial.emptyCommercialDemo(),updateCommercialDemo:async()=>{calls.push(['unexpected-write']);throw Error('Fixtures must not write');}},
});
const get=key=>{assert.ok(registry.has(key),key);return registry.get(key);};
const flush=fn=>React.act(async()=>{if(fn)await fn();await new Promise(r=>setTimeout(r,0));});

test('commercial tabs and creation stay in a compact lower lateral dock without changing stored terms',async()=>{
  const element=document.createElement('div'),root=createRoot(element);
  const render=hand=>root.render(React.createElement(GoNavigationHand.Provider,{value:hand},
    React.createElement(CommercialDemoPanel,{visible:true,userId:'fixture',onClose(){},onExit(){}})));
  await flush(()=>render('right'));
  assert.equal(get('space-commercial-screen').behavior,'padding','commercial forms retain iOS keyboard avoidance');
  const footer=get('space-commercial-controls');assert.equal(footer.contentContainerStyle.at(-1).paddingRight,92);
  assert.equal(footer.contentContainerStyle.at(-1).alignItems,'flex-end');
  for(const name of ['Modalidades','Espacios','Consumo','+ Crear modalidad'])assert.ok(get(name));
  await flush(()=>get('Consumo').onPress());assert.ok(element.textContent.includes('Casa · consumo estimado'));
  assert.ok(element.textContent.indexOf('Casa · consumo estimado')<element.textContent.indexOf('Modalidades'),'results precede lower actions');
  await flush(()=>get('Modalidades').onPress());await flush(()=>get('+ Crear modalidad').onPress());
  assert.ok(get('Nombre'));assert.equal(registry.has('+ Crear modalidad'),false);
  await flush(()=>get('Cancelar').onPress());assert.ok(get('+ Crear modalidad'));
  await flush(()=>render('left'));assert.equal(get('space-commercial-controls').contentContainerStyle.at(-1).paddingLeft,92);
  assert.equal(get('space-commercial-controls').contentContainerStyle.at(-1).alignItems,'flex-start');
  assert.equal(calls.some(call=>call[0]==='unexpected-write'),false);
  await flush(()=>root.unmount());
});

test('compact selection preserves the complete chosen wording instead of ellipsis',async()=>{
  const {SpaceChoicePicker}=evaluate('components/espacios/SpaceChoicePicker.tsx',{
    'react-native':rn,'@/components/ui/GoPressable':{GoPressable:host('Pressable')},'@expo/vector-icons':{Feather:()=>null},
  });
  const root=createRoot(document.createElement('div'));
  await flush(()=>root.render(React.createElement(SpaceChoicePicker,{compact:true,compactMinWidth:120,label:'Orden',value:'recent',options:[{value:'recent',label:'Más recientes'}],onChange(){}})));
  const chosen=[...texts].find(text=>text.children==='Más recientes');assert.ok(chosen);assert.equal(chosen.numberOfLines,undefined);
  assert.ok(get('Orden: Más recientes').style.minHeight>=44);
  await flush(()=>root.unmount());
});
test('lower filters keep the selected phrase on one line and use matching heights',async()=>{
  const {SpaceChoicePicker}=evaluate('components/espacios/SpaceChoicePicker.tsx',{
    'react-native':rn,'@/components/ui/GoPressable':{GoPressable:host('Pressable')},'@expo/vector-icons':{Feather:()=>null},
  });
  const root=createRoot(document.createElement('div'));
  await flush(()=>root.render(React.createElement(rn.View,{},
    React.createElement(SpaceChoicePicker,{compact:true,fitContent:true,label:'Estado',value:'all',options:[{value:'all',label:'Todos'}],onChange(){}}),
    React.createElement(SpaceChoicePicker,{compact:true,fitContent:true,label:'Orden',value:'recent',options:[{value:'recent',label:'Más recientes'}],onChange(){}}))));
  assert.equal(get('Estado: Todos').style.height,52);assert.equal(get('Orden: Más recientes').style.height,52);
  const chosen=[...texts].find(text=>text.children==='Más recientes');assert.equal(chosen.numberOfLines,1);assert.equal(chosen.style.flexShrink,0);
  await flush(()=>root.unmount());
});
