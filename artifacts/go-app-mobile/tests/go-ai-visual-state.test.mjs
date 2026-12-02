import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/unified-note-fixture.cjs');
const {assistantActivity,visibleExpression,goAiActivityIsAnimated}=h.load('lib/goAiVisualState.ts');

test('GO rests as a complete friendly identity with no activity indicator',()=>{
 assert.equal(assistantActivity({voice:'idle'}),'available');
 assert.equal(visibleExpression('available','wink'),'friendly');
 assert.equal(visibleExpression('closing','serious'),'friendly');
 assert.equal(goAiActivityIsAnimated('available'),false);
});
test('indicators follow capture, analysis, playback and authorized action states',()=>{
 assert.equal(assistantActivity({voice:'preparing'}),'entry');
 assert.equal(assistantActivity({voice:'listening'}),'listening');
 assert.equal(assistantActivity({voice:'transcribing'}),'processing');
 assert.equal(assistantActivity({voice:'idle',speaking:true}),'speaking');
 assert.equal(assistantActivity({voice:'idle',speaking:true,error:true}),'speaking');
 assert.equal(assistantActivity({voice:'idle',busy:'Consultando GO…'}),'processing');
 assert.equal(assistantActivity({voice:'idle',busy:'Guardando en GO…'}),'executing');
 assert.equal(assistantActivity({voice:'idle',completed:true}),'completed');
 assert.equal(assistantActivity({voice:'idle',error:true}),'error');
 assert.equal(goAiActivityIsAnimated('listening'),true);
 assert.equal(goAiActivityIsAnimated('entry'),false);
});
test('explicit serious and confirmation contexts take precedence over playful expression',()=>{
 assert.equal(visibleExpression('listening','serious'),'serious');
 assert.equal(visibleExpression('error','serious'),'serious');
 assert.equal(visibleExpression('completed','serious'),'serious');
 assert.equal(visibleExpression('processing','confirmation'),'confirmation');
 assert.equal(visibleExpression('error','wink'),'attention');
 assert.equal(visibleExpression('completed','wink'),'positive');
});

test('the common GO renders its moving mouth only during playback with motion enabled',async()=>{
 const {React,document,createRoot,settle}=h;
 const container=document.createElement('div'),root=createRoot(container);
 const host=({testID,children})=>React.createElement('div',{'data-testid':testID},children);
 const animation=()=>({start(){},stop(){}});
 let motionChanged;
 const {GoAiIdentity}=h.load('components/ai/GoAiIdentity.tsx',{
  'react-native':{View:host,Animated:{View:host,Value:class{stopAnimation(){}setValue(){}interpolate(){return 1;}},
   timing:animation,loop:animation,sequence:animation},Easing:{sin:()=>0,inOut:fn=>fn},
   AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:(_name,fn)=>{motionChanged=fn;return{remove(){}};}}},
  '@expo/vector-icons':{Feather:()=>null},'react-native-svg':{default:'svg',Circle:'circle',Defs:'defs',LinearGradient:'linearGradient',Path:'path',Stop:'stop',Text:'text',__esModule:true},
  '@/lib/goAiVisualState':h.load('lib/goAiVisualState.ts'),
 });
 const render=activity=>settle(()=>root.render(React.createElement(GoAiIdentity,{size:64,activity})));
 const hasMouth=node=>node.attributes?.['data-testid']==='go-ai-speaking-mouth'||node.childNodes.some(hasMouth);
 const mouth=()=>hasMouth(container);
 try{
  for(const activity of ['available','listening','processing']){await render(activity);assert.equal(mouth(),false);}
  await render('speaking');assert.ok(mouth());
  await settle(()=>motionChanged(true));assert.equal(mouth(),false);
  await settle(()=>motionChanged(false));assert.ok(mouth());
  await render('available');assert.equal(mouth(),false);
 }finally{await settle(()=>root.unmount());}
});
