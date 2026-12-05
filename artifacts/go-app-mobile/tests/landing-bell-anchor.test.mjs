import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs');const {landingBellPanelFrames}=h.load('components/landing/landingPanels.ts');
test('all upper panels end six points above the actual bell across viewports, keyboard and handedness',()=>{let cases=0;for(const width of [320,390,430,768,1024])for(const height of [568,844,1366])for(const side of ['left','right'])for(const keyboardHeight of [0,260])for(const virtual of [false,true]){const frame={virtual,left:virtual?10:0,top:virtual?30:0,width:width-20,height:height-50,baseline:100};const bell={x:width/2,y:height*.7,width:50,height:50};const panels={commands:{x:18,y:0,width:width-56,height:46},region:{x:18,y:0,width:width-56,height:100}};const controls=[{x:side==='left'?0:width-55,y:24,width:55,height:60}];const before=JSON.stringify({bell,controls,frame});const result=landingBellPanelFrames(panels,{bell,frame,screenHeight:height,keyboardHeight,safeTop:24,controls});const origin=virtual?30:0;assert.equal(result.commands.y+result.commands.height+origin,Math.min(bell.y-6,height-keyboardHeight-6,virtual?30+frame.height:Infinity));assert.equal(result.region.y+result.region.height+6,result.commands.y);assert.ok(result.region.height>=0);assert.equal(JSON.stringify({bell,controls,frame}),before);assert.deepEqual(result.next,result.changes);cases++;}assert.equal(cases,120);});

test('short cards do not scroll; long cards and all their operations remain scrollable after resizing',async()=>{
const {React,createRoot,document,rn,evaluate}=require('./helpers/react-lifecycle.cjs');let scroll;const native={...rn,ScrollView:React.forwardRef((p,_ref)=>{scroll=p;return React.createElement('div',{},p.children);})};const {LandingCardContents}=evaluate('components/landing/LandingContentViewport.tsx',{'react-native':native,'react-native-reanimated':{View:native.View}});const root=createRoot(document.createElement('div'));const draw=height=>React.act(()=>root.render(React.createElement(LandingCardContents,{boundedHeight:height,overflowing:false,onHeight(){},contentContainerStyle:{},header:React.createElement(rn.Text,{},'Title'),footer:React.createElement(rn.Text,{},'All actions')},React.createElement(rn.Text,{},'Full content'))));try{await draw(300);await React.act(()=>scroll.onContentSizeChange(300,180));assert.equal(scroll.scrollEnabled,false);await React.act(()=>scroll.onContentSizeChange(300,500));assert.equal(scroll.scrollEnabled,true);assert.equal(scroll.showsVerticalScrollIndicator,true);await draw(600);assert.equal(scroll.scrollEnabled,false);await React.act(()=>scroll.onContentSizeChange(300,160));assert.equal(scroll.scrollEnabled,false);}finally{await React.act(()=>root.unmount());}});


test('painted command buttons meet the translated bell even with the extra action row',()=>{
 const {landingPaintedBell,landingCommandSlots,landingActionPanelFrames}=h.load('components/landing/landingPanels.ts');
 for(const side of ['left','right'])for(const dy of [-90,0,85])for(const extra of [false,true]){
  const f=h.fixture(h.devices[2],'estandar','ADMIN',side,{landingOrbitDrag:{position:{x:0,y:dy}}});
  const bell=landingPaintedBell(f.compactLandingGeometry.directTools,f.ctx.fourthLevel.visualSize,{x:0,y:dy});assert.ok(bell);
  const panels=landingActionPanelFrames(f.landingPanels,undefined,extra),result=landingBellPanelFrames(panels,{bell,frame:f.landingFrame,screenHeight:844,safeTop:47,offsetY:f.landingOffsetY});
  const origin=(f.landingFrame.virtual?f.landingFrame.top:0)+f.landingOffsetY;
  for(const slot of landingCommandSlots(result.commands))assert.ok(Math.abs(result.commands.y+slot.y+slot.height+origin-(bell.y-6))<.001);
 }
});


test('live orbital following preserves the original viewport offset and full touch surface',async()=>{
 const {React,createRoot,document,rn,evaluate}=require('./helpers/react-lifecycle.cjs');let parent,child;
 const native={...rn,View:p=>{if(p.testID==='landing-content-static')parent=p;return React.createElement('div',{},p.children);}},Animated=p=>{child=p;return React.createElement('div',{},p.children);};
 const {LandingContentViewport}=evaluate('components/landing/LandingContentViewport.tsx',{'react-native':native,'react-native-reanimated':{View:Animated}});const root=createRoot(document.createElement('div'));
 try{await React.act(()=>root.render(React.createElement(LandingContentViewport,{frame:{virtual:false,height:240},offsetY:27,animatedStyle:{transform:[{translateY:15}]}},React.createElement(rn.Text,{},'Actions'))));assert.equal(parent.style[1].transform[0].translateY,27);assert.equal(child.style[1].transform[0].translateY,15);assert.equal(child.style[0],rn.StyleSheet.absoluteFill);assert.equal(parent.pointerEvents,'box-none');assert.equal(child.pointerEvents,'box-none');}finally{await React.act(()=>root.unmount());}
});
