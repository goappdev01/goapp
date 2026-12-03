import assert from 'node:assert/strict';
import test from 'node:test';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle,registry=new Map(),motions=[];
const Host=props=>{React.useLayoutEffect(()=>{if(props.testID)registry.set(props.testID,props);return()=>{if(registry.get(props.testID)===props)registry.delete(props.testID);};});return React.createElement('div',{},props.children);};
const Animated={Image:Host,Value:class{interpolate(value){return value;}setValue(value){this.value=value;}},
 timing:(value,options)=>({value,options}),loop:timing=>{const motion={...timing,starts:0,stops:0,start(){this.starts++;},stop(){this.stops++;}};motions.push(motion);return motion;}};
const {GoRotatingGlobe}=evaluate('components/ui/GoRotatingGlobe.tsx',{'react-native':{Animated,Easing:{linear:'linear'}}});
const {SpaceLoadingState}=evaluate('components/espacios/SpaceLoadingState.tsx',{'react-native':{View:Host,Text:Host},'@/components/ui/GoRotatingGlobe':{GoRotatingGlobe}});

test('GO Spaces shares the existing earth asset at double size, centers the status and cleans up native rotation immediately',async()=>{
 const element=document.createElement('div'),root=createRoot(element);
 try{
  await React.act(async()=>root.render(React.createElement(SpaceLoadingState,{progressLabel:'12 MB recibidos'})));
  const status=registry.get('space-opening-state'),globe=registry.get('go-rotating-globe'),motion=motions.at(-1);
  assert.equal(globe.style.width,208);assert.equal(globe.style.height,208);
  assert.equal(status.style.justifyContent,'center');assert.equal(status.style.alignItems,'center');
  assert.equal(element.textContent,'Abriendo GO Espacios…');assert.equal(status.accessibilityValue.text,'12 MB recibidos');
  assert.equal(motion.options.duration,8500);assert.equal(motion.options.easing,'linear');assert.equal(motion.options.useNativeDriver,true);assert.equal(motion.starts,1);
  assert.deepEqual(Array.from(globe.style.transform[0].rotate.outputRange),['0deg','360deg']);
  await React.act(async()=>root.render(React.createElement('div',{},'Listo')));
  assert.equal(motion.stops,1);assert.equal(registry.has('space-opening-state'),false);
  await React.act(async()=>root.render(React.createElement(GoRotatingGlobe,{})));
  assert.equal(registry.get('go-rotating-globe').style.width,104,'the shared default size is preserved');
 }finally{await React.act(async()=>root.unmount());}
});
