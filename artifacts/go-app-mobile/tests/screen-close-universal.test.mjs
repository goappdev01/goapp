import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import life from './helpers/react-lifecycle.cjs';
const require=createRequire(import.meta.url),{nativePanResponder,touchStream}=require('./helpers/native-pan-responder.cjs');
const {React,createRoot,document,evaluate,ts}=life,actual=nativePanResponder();
const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<20;i++)await new Promise(setImmediate);});
async function fixture({hand='right',height=844,legacy=false,offset=0,mode='manual',refuseFirst=false,calendarB=false,ownerA=false,manualGuardOnly=false}={}){
 const props=new Map(),modals=new Map(),rect={x:0,y:offset,width:390,height};let update,attempts=0;
 function View(p){React.useImperativeHandle(p.ref,()=>({measureInWindow:cb=>cb(rect.x,rect.y,rect.width,rect.height)}),[]);if(p.testID)props.set(p.testID,p);return React.createElement('div',null,p.children);}
 function Native(p){modals.set(p.testID,p);return p.visible===false?null:React.createElement(View,null,p.children);}
 const native={...life.rn,View,Modal:Native,PanResponder:actual,StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,bottom:0,left:0,right:0},flatten:x=>Array.isArray(x)?Object.assign({},...x.filter(Boolean)):x},Platform:{OS:'ios'}};
 const ownership=evaluate('lib/calendarGestureOwnership.ts').calendarGestureOwnership,context=evaluate('components/ui/GoScreenLayerContext.tsx'),handContext=React.createContext(hand);
 const responder=evaluate('lib/calendarCloseResponder.ts',{'react-native':native,'./calendarGestureOwnership':{calendarGestureOwnership:ownership}}),delivery=evaluate('lib/entryDetailTouchDelivery.ts');
 const gesture=evaluate('lib/screenCloseGesture.ts',{'./calendarCloseResponder':responder,'./entryDetailTouchDelivery':delivery});
 const guide=evaluate('components/ui/CalendarCloseGuide.tsx',{'expo-linear-gradient':{LinearGradient:View}});
 const imports={'react-native':native,'@/lib/calendarGestureOwnership':{calendarGestureOwnership:ownership},'@/lib/screenCloseGesture':gesture,'./CalendarCloseGuide':guide,'./GoScreenLayerContext':context,'./GoScreenModal':context,'./GoNavigationHand':{GoNavigationHand:handContext}};
 let surface;
 if(legacy){const exports={},source=execFileSync('git',['show','0c30c614:artifacts/go-app-mobile/components/ui/GoScreenCloseSurface.tsx'],{encoding:'utf8'}),code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{exports,console,require:key=>key==='react'?React:imports[key]});surface=exports;}
 else surface=evaluate('components/ui/GoScreenCloseSurface.tsx',imports);
 const screen=evaluate('components/ui/GoScreenModal.tsx',{'react-native':native,'./GoScreenCloseSurface':surface,'./GoScreenLayerContext':context,'./GoNavigationHand':{GoNavigationHand:handContext}});
 const owner=evaluate('components/debug/OwnerContextIndicator.tsx',{'react-native':native,'@/components/ui/GoScreenModal':screen,'@/components/ui/GoScreenLayerContext':context,'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({isOwner:true,userId:'synthetic',checking:false})},'expo-linear-gradient':{LinearGradient:View}});
 function App(){const [state,set]=React.useState({a:true,b:false,nativeB:false,enabled:true});update=set;const closeA=()=>{attempts++;if(!refuseFirst||attempts>1)set(s=>({...s,a:false}));};return React.createElement(handContext.Provider,{value:hand},
  React.createElement(ownerA?owner.OwnerContextModal:screen.GoScreenModal,{visible:state.a,testID:'modal-a',closeGesture:manualGuardOnly?"automatic":mode,closeGestureEnabled:manualGuardOnly?true:state.enabled,onRequestClose:closeA},
   mode==='manual'?React.createElement(surface.GoScreenCloseSurface,{testID:'manual-a',handedness:hand,onClose:closeA,enabled:state.enabled,style:{flex:1}},React.createElement('input',{defaultValue:'borrador conservado'}),React.createElement(surface.GoScreenCloseGuide,{testID:'guide-a'}),React.createElement(screen.GoScreenModal,{visible:state.b,testID:'modal-b',onRequestClose:()=>set(s=>({...s,b:false}))},React.createElement(View,null,'B'))):React.createElement(View,null,'A')),
  React.createElement(calendarB?owner.OwnerContextModal:screen.GoScreenModal,{calendarWatermark:calendarB,visible:state.nativeB,testID:'native-b',onRequestClose:()=>set(s=>({...s,nativeB:false}))},React.createElement(View,null,'Native B')));}
 const root=createRoot(document.createElement('div'));await settle(()=>root.render(React.createElement(App)));let time=1000;
 const drag=async(name,{dy=Math.max(180,Math.min(260,height*.25)),dx=0,startY=height*.5+10,x=hand==='right'?389:1,ms=700,duplicate=false}={})=>{const p=props.get(name);assert.ok(p,name);const stream=touchStream({x,y:startY,time:time+=2000,historyEnumerable:false});p.onStartShouldSetResponderCapture(stream.event());const move=stream.event(0,13,ms);const claimed=p.onMoveShouldSetResponderCapture(move);if(claimed){p.onResponderGrant(move);p.onResponderMove(stream.event(dx,dy,ms));const end=stream.event(dx,dy,ms,true);await settle(()=>{p.onResponderEnd?.(end);p.onTouchEndCapture?.(end);p.onResponderRelease(end);if(duplicate)p.onResponderRelease(end);});}return claimed;};
 return{props,modals,drag,attempts:()=>attempts,rect,set:patch=>settle(()=>update(s=>({...s,...patch}))),show:()=>settle(()=>modals.get('modal-a').onShow({nativeEvent:{}})),close:()=>settle(()=>root.unmount())};
}
for(const legacy of [true,false])test((legacy?'baseline reproduces':'shared fix repairs')+' rejected close after keyboard or confirmation without remount',async()=>{const f=await fixture({legacy,refuseFirst:true});try{await f.drag('manual-a');assert.equal(f.attempts(),1);await f.drag('manual-a');assert.equal(f.attempts(),legacy?1:2);}finally{await f.close();}});
for(const legacy of [true,false])test((legacy?'baseline reproduces':'shared fix repairs')+' measured guide before native slide completion',async()=>{const f=await fixture({legacy,offset:1000});try{f.rect.y=0;await f.show();await f.drag('manual-a');assert.equal(f.attempts(),legacy?0:1);}finally{await f.close();}});
for(const hand of ['left','right'])for(const height of [568,844,1024])test(hand+'/'+height+': automatic future window uses exact Calendar threshold, no speed requirement and no duplicate close',async()=>{const f=await fixture({hand,height,mode:'automatic'});try{const threshold=Math.max(180,Math.min(260,height*.25));await f.drag('go-screen-host',{dy:threshold-1,ms:20});assert.equal(f.attempts(),0);await f.drag('go-screen-host',{dy:threshold,ms:1200,duplicate:true});assert.equal(f.attempts(),1);}finally{await f.close();}});
test('nested presented window owns one contact; original draft and parent stay mounted',async()=>{const f=await fixture();try{await f.set({b:true});await f.drag('manual-a');assert.equal(f.attempts(),0);await f.drag('go-presented-layer',{duplicate:true});assert.equal(f.attempts(),0);await f.drag('manual-a');assert.equal(f.attempts(),1);}finally{await f.close();}});
test('a separate native foreground disables the original window and critical operations disable its lane',async()=>{const f=await fixture();try{await f.set({nativeB:true});await f.drag('manual-a');assert.equal(f.attempts(),0);await f.set({nativeB:false,enabled:false});await f.drag('manual-a');assert.equal(f.attempts(),0);await f.set({enabled:true});await f.drag('manual-a');assert.equal(f.attempts(),1);}finally{await f.close();}});

test('OwnerContextModal delegates ordinary windows and preserves native Calendar foreground ownership',async()=>{const f=await fixture({ownerA:true,calendarB:true});try{await f.set({nativeB:true});await f.drag('manual-a');assert.equal(f.attempts(),0);await f.set({nativeB:false});await f.drag('manual-a');assert.equal(f.attempts(),1);}finally{await f.close();}});

test('a busy child retains ownership so the automatic parent cannot bypass its protection',async()=>{const f=await fixture({manualGuardOnly:true});try{await f.set({enabled:false});await f.drag('manual-a');await f.drag('go-screen-host');assert.equal(f.attempts(),0);await f.set({enabled:true});await f.drag('manual-a');assert.equal(f.attempts(),1);}finally{await f.close();}});
