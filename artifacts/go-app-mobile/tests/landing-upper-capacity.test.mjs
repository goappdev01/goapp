import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs');
const {React,createRoot,document,rn,evaluate}=require('./helpers/react-lifecycle.cjs');
const policy=h.load('components/landing/landingPanels.ts');
const viewport=evaluate('components/landing/LandingContentViewport.tsx');
const flat=s=>Array.isArray(s)?Object.assign({},...s.map(flat)):s??{};

test('safe capacity is not capped by the previous panel or virtual frame ceiling',()=>{
 for(const virtual of [false,true])for(const offsetY of [-25,0,45])for(const side of ['left','right']){
  const frame={virtual,left:virtual?25:0,top:virtual?180:0,height:180,width:390};
  const origin=(virtual?180:0)+offsetY;
  const panel={x:18,y:220-origin,width:354,height:280};
  const control={x:side==='left'?18:316,y:50,width:56,height:76};
  const space=policy.landingScrollPanelSpace({panel,frame,insets:{top:46},titleBottom:0,offsetY,controls:[control]});
  assert.equal(space.availableHeight,450);assert.equal(space.bodyAvailableHeight,366);
  assert.equal(space.headerObstacles.length,1);
  const size=viewport.landingAdaptiveCardSizing({availableHeight:space.availableHeight,width:space.width,headerObstacles:space.headerObstacles,headerHeight:42,headerGap:4,footerHeight:0,footerGap:0,frameVerticalInset:0,contentHeight:340});
  assert.equal(size.scroll,false,'a complete 386pt card must not inherit the previous 280pt cap');
  const top=500-size.naturalHeight,bodyTop=top+46;
  assert.ok(top>=50);assert.ok(bodyTop>=control.y+control.height+4);
 }
});

test('translated bell floor and all three command positions remain unchanged while cards use the upper safe boundary',()=>{
 const devices=[...h.devices,{width:360,height:800,insets:{top:24,bottom:24,left:0,right:0}},{width:768,height:1024,insets:{top:24,bottom:20,left:0,right:0}},{width:1024,height:1366,insets:{top:24,bottom:20,left:0,right:0}}];
 for(const d of devices)for(const hand of ['left','right'])for(const dy of [-40,0,60]){
  const f=h.fixture(d,'estandar','ADMIN',hand,{landingOrbitDrag:{position:{x:0,y:dy}}});
  const before=JSON.stringify({commands:f.landingDisplayPanels.commands,orbit:f.compactLandingGeometry});
  const panel=f.landingDisplayPanels.next,controls=f.landingUpperPanelControls;
  const space=policy.landingScrollPanelSpace({panel,frame:f.landingFrame,insets:f.landingInformationInsets,titleBottom:0,offsetY:f.landingOffsetY,controls});
  const floor=panel.y+panel.height+(f.landingFrame.virtual?f.landingFrame.top:0)+f.landingOffsetY;
  assert.ok(Math.abs(space.availableHeight-Math.max(1,floor-f.landingInformationInsets.top-4))<.001);
  for(const height of [50,180,340,700]){
   const sizing=viewport.landingAdaptiveCardSizing({availableHeight:space.availableHeight,width:space.width,headerObstacles:space.headerObstacles,headerHeight:42,headerGap:4,footerHeight:0,footerGap:0,frameVerticalInset:0,contentHeight:height});
   assert.equal(sizing.scroll,height>sizing.bodyMaxHeight);
   const top=space.availableHeight-46-Math.min(height,sizing.bodyMaxHeight),headerBottom=top+42;
   if(sizing.bodyMaxHeight>0)assert.ok(top>=-.001);
   for(const obstacle of space.headerObstacles){
    if(obstacle.y<headerBottom&&obstacle.y+obstacle.height>top){
     if(obstacle.x+obstacle.width/2<space.width/2)assert.ok(sizing.headerLeftInset>=obstacle.x+obstacle.width+8);
     else assert.ok(sizing.headerRightInset>=space.width-obstacle.x+8);
    }
   }
  }
  assert.equal(JSON.stringify({commands:f.landingDisplayPanels.commands,orbit:f.compactLandingGeometry}),before);
 }
});

test('actual bounded renderer measures header separately, fits the whole card before enabling scroll, retains actions and cancels drag presses',async()=>{
 let scroll,header;const seen=new Map();let opened=0;
 function View(p){if(p.testID)seen.set(p.testID,p);if(p.testID==='landing-card-header'){header=p;React.useLayoutEffect(()=>p.onLayout?.({nativeEvent:{layout:{height:42,width:354}}}),[]);}return React.createElement('div',{},p.children);}
 const native={...rn,View,Pressable:View,ScrollView:React.forwardRef((p,_ref)=>{scroll=p;return React.createElement('div',{},p.children);})};
 const {LandingCardContents}=evaluate('components/landing/LandingContentViewport.tsx',{'react-native':native});
 const root=createRoot(document.createElement('div'));
 const draw=(height=450,key='visit:1')=>React.act(()=>root.render(React.createElement(LandingCardContents,{boundedHeight:height,scrollKey:key,overflowing:false,onHeight(){},onOpen(){opened++;},contentContainerStyle:{},adaptiveBody:{availableHeight:height,frameVerticalInset:0,width:354,headerObstacles:[{x:0,y:0,width:56,height:76}]},header:React.createElement(rn.Text,{},'VISITA'),headerGap:4,footer:React.createElement(rn.Text,{},'TODAS LAS ACCIONES')},React.createElement(rn.Text,{},'Información completa'))));
 try{
  await draw();await React.act(()=>scroll.onContentSizeChange(354,340));
  assert.equal(scroll.scrollEnabled,false);assert.equal(flat(scroll.style).maxHeight,370);
  assert.equal(flat(header.style).paddingLeft,64);assert.ok(seen.has('landing-card-operations'));
  await React.act(()=>scroll.onContentSizeChange(354,700));assert.equal(scroll.scrollEnabled,true);
  assert.equal(flat(scroll.style).maxHeight,370);
  await draw(800);assert.equal(scroll.scrollEnabled,false);assert.ok(seen.has('landing-card-operations'));
  scroll.onTouchStartCapture({nativeEvent:{pageX:100,pageY:100}});scroll.onTouchMoveCapture({nativeEvent:{pageX:100,pageY:140}});seen.get('landing-panel-open').onPress();assert.equal(opened,0);
  scroll.onTouchStartCapture({nativeEvent:{pageX:100,pageY:100}});seen.get('landing-panel-open').onPress();assert.equal(opened,1);
  await React.act(()=>scroll.onContentSizeChange(354,120));assert.equal(scroll.scrollEnabled,false);
 }finally{await React.act(()=>root.unmount());}
});

test('all four panels share capacity; actions have no nested 80pt details limit',()=>{
 const source=fs.readFileSync('app/index.tsx','utf8');
 for(const kind of ['next','changes'])assert.match(source,new RegExp('panel: landingDisplayPanels.'+kind+'[\\s\\S]{0,180}controls: landingUpperPanelControls'));
 assert.match(source,/const height=space.bodyAvailableHeight/);
 assert.ok(!source.slice(source.indexOf('const landingUpperPanelControls'),source.indexOf('// Keep the approved header reservation')).includes('closeHeaderObstacles'),'historical QR/header proxies must not consume actual safe height');
 const actions=fs.readFileSync('components/landing/LandingActionCompletion.tsx','utf8');
 assert.ok(!actions.includes('maxHeight:Math.round(80*fontScale)'));
 assert.match(actions,/scrollEnabled=\{inlineContentHeight>frame.height\+0.5\}/);
});

test('ACCIONES uses one measured scroller and retains the original decision controls',async()=>{
 for(const width of [284,339,354,394])for(const fontScale of [1,1.3,2]){
  const props=new Map();const View=p=>{if(p.testID)props.set(p.testID,p);return React.createElement('div',{},p.children);};
  const native={...rn,View,ScrollView:View,TouchableOpacity:View,PixelRatio:{getFontScale:()=>fontScale},Modal:()=>null};
  const ui=evaluate('components/landing/LandingActionCompletion.tsx',{'./GoPageTurn':require('./helpers/page-turn-motion.cjs').pageTurnModule(native),'react-native':native,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})},'@/components/ui/GoCloseButton':{GoCloseButton:()=>null},'@/lib/goActionCompletion':evaluate('lib/goActionCompletion.ts')});
  const entry={id:'geometry-only',notes:'Actuación de prueba',dateISO:'2032-01-02',time:'10:00'};
  const model={scope:{userId:'fixture',context:'isolated:USER'},doc:{preferences:{defaultDurationMinutes:60,reminderMinutes:1440,pendingAlerts:true},records:{}},unresolved:[entry],pending:[],selected:entry.id,savingCount:0,failedDecisions:[],setSelected(){},isSaving:()=>false};
  const root=createRoot(document.createElement('div'));
  try{
   await React.act(()=>root.render(React.createElement(ui.LandingActionCompletion,{model,frame:{x:18,y:120,width,height:450},visible:true,onPropose(){},onPendingList(){}})));
   const card=()=>props.get('completion-inline-card');
   await React.act(()=>card().onContentSizeChange(width,300));assert.equal(card().scrollEnabled,false);
   await React.act(()=>card().onContentSizeChange(width,700));assert.equal(card().scrollEnabled,true);assert.equal(card().showsVerticalScrollIndicator,true);
   await React.act(()=>card().onContentSizeChange(width,180));assert.equal(card().scrollEnabled,false);
   const details=props.get('completion-action-details');assert.equal(details.style.maxHeight,undefined);assert.equal(details.nestedScrollEnabled,undefined);
  }finally{await React.act(()=>root.unmount());}
 }
});


test('the non-ADMIN surface from the physical report reserves no invisible HUMANITY or hypothetical settings rectangle',()=>{
 for(const hand of ['left','right'])for(const device of h.devices.slice(0,4)){
  const f=h.fixture(device,'estandar','USER',hand,{adminAccess:{userId:'owner-fixture',allowed:true,checking:false,unavailable:false}});
  assert.equal(f.landingHumanityVisible,false);
  assert.equal(f.landingUpperPanelControls.length,1);
  assert.equal(f.landingUpperPanelControls[0],f.landingNavigationCloseRect);
 }
 const source=fs.readFileSync('app/index.tsx','utf8');
 assert.match(source,/\{landingHumanityVisible && \(/,'render and reservation use exactly the same visibility predicate');
});

test('native full-group measurement gives the overflowing viewport an explicit height reaching the safe top',async()=>{
 const props=new Map();let scroll;
 function View(p){if(p.testID)props.set(p.testID,p);return React.createElement('div',{},p.children);}
 const native={...rn,View,ScrollView:React.forwardRef((p,_ref)=>{scroll=p;return React.createElement('div',{},p.children);})};
 const {LandingCardContents}=evaluate('components/landing/LandingContentViewport.tsx',{'react-native':native});
 const root=createRoot(document.createElement('div'));
 const draw=height=>React.act(()=>root.render(React.createElement(LandingCardContents,{boundedHeight:height,overflowing:false,onHeight(){},contentContainerStyle:{},adaptiveBody:{availableHeight:height,width:354,frameVerticalInset:0,headerObstacles:[]},header:React.createElement(rn.Text,{},'VISITA'),headerGap:4,footer:React.createElement(rn.Text,{},'ÚLTIMA ACCIÓN')},React.createElement(rn.Text,{},'Datos completos'))));
 const measured=(key,height)=>React.act(()=>props.get(key).onLayout({nativeEvent:{layout:{height,width:354}}}));
 try{
  await draw(329);await measured('landing-card-header',26);await measured('landing-card-natural-group',450);
  assert.equal(flat(scroll.style).height,299);assert.equal(scroll.scrollEnabled,true);
  assert.equal(380-(flat(scroll.style).height+26+4),51,'overflow must reach the safe ceiling, not the invisible-header floor');
  assert.ok(props.has('landing-card-operations'));
  await draw(600);assert.equal(flat(scroll.style).height,450);assert.equal(scroll.scrollEnabled,false);
  await measured('landing-card-natural-group',120);assert.equal(flat(scroll.style).height,120);assert.equal(scroll.scrollEnabled,false);
  await draw(100);assert.equal(flat(scroll.style).height,70);assert.equal(scroll.scrollEnabled,true);
 }finally{await React.act(()=>root.unmount());}
});
