import test from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle;
const texts=new Set(),registry=new Map();
const Text=props=>{React.useLayoutEffect(()=>{texts.add(props);return()=>texts.delete(props);});return React.createElement('span',{},props.children);};
const View=props=>{React.useLayoutEffect(()=>{if(props.testID)registry.set(props.testID,props);});return React.createElement('div',{},props.children);};
const typography=evaluate('components/espacios/SpaceOrbitLabel.tsx',{'react-native':{View,Text,Platform:{OS:'ios'}},'./spaceOrbit':evaluate('components/espacios/spaceOrbit.ts')});
const {SpaceOrbitWheel}=evaluate('components/espacios/SpaceOrbitWheel.tsx',{
 'react-native':{View,Text,useWindowDimensions:()=>({width:390,height:844})},'./SpaceOrbitLabel':typography,
 '@/components/ui/GoPressable':{GoPressable:View},'@expo/vector-icons':{Feather:()=>null},
 '@/components/ai/GoAiIdentity':{GoAiIdentity:()=>null},'./spaceOrbit':evaluate('components/espacios/spaceOrbit.ts'),
});
const {SPACE_ORBIT_ACTIONS}=evaluate('components/espacios/spaceOrbit.ts');
test('all eight orbit labels use one size and weight after measuring the longest word',async()=>{
 const root=createRoot(document.createElement('div'));
 await React.act(async()=>{root.render(React.createElement(SpaceOrbitWheel,{actions:SPACE_ORBIT_ACTIONS,variant:'landing',onAction(){},onGoAi(){}}));});
 await React.act(async()=>{for(const text of texts)if(text.onTextLayout)text.onTextLayout({nativeEvent:{lines:[{width:String(text.children)==='Documentos'?120:90}]}});});
 const visible=[...texts].filter(text=>text.numberOfLines===1);
 assert.equal(visible.length,11,'eight approved labels: visit, capture and incidents/solutions use two lines');
 assert.equal(new Set(visible.map(text=>text.style.fontSize)).size,1);
 assert.equal(new Set(visible.map(text=>text.style.fontWeight)).size,1);
 assert.ok(visible.every(text=>text.style.fontWeight==='800'&&!text.adjustsFontSizeToFit));
 assert.deepEqual(visible.map(t=>String(t.children)).sort(),['Visitar','espacio','Capturar','espacio','Vídeos','Planos','Incidencias','/ Soluciones','Fotografías','Documentos','Calendario'].sort());
 await React.act(async()=>root.unmount());
});
