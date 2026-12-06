import presenterImports from "./helpers/screen-close-presenter.cjs";
import fs from 'node:fs';
import {test} from 'node:test';import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
import {screenCloseSurface} from './helpers/screen-close-surface.mjs';
import {createRequire} from 'node:module';import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json')),{nativePanResponder,touchStream}=require('./tests/helpers/native-pan-responder.cjs');
const {React,createRoot,document,evaluate,rn}=lifecycle,actual=nativePanResponder();
const settle=async fn=>React.act(async()=>{fn?.();for(let i=0;i<16;i++)await Promise.resolve();});
async function fixture(width=390,height=844,hand='right'){
 const props=new Map(),ownership=evaluate('lib/calendarGestureOwnership.ts').calendarGestureOwnership,scroll={enabled:true,updates:[],setNativeProps({scrollEnabled}){this.enabled=scrollEnabled;this.updates.push(scrollEnabled);}};
 const rootRect={x:11,y:61,width:width-22,height:height-160};
 function View(p){React.useImperativeHandle(p.ref,()=>({measureInWindow:callback=>callback(rootRect.x,rootRect.y,rootRect.width,rootRect.height)}),[]);if(p.testID)props.set(p.testID,p);return React.createElement('div',{'data-testid':p.testID},p.children);}
 const native={...rn,View,StyleSheet:{absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}},PanResponder:actual};
 const screen=evaluate('components/ui/GoScreenModal.tsx',{'react-native':{...native,Modal:p=>p.children},...presenterImports({...native,Modal:p=>p.children})});
 const guide=evaluate('components/ui/CalendarCloseGuide.tsx',{'expo-linear-gradient':{LinearGradient:View}}),surface=screenCloseSurface(native,ownership,guide,screen);
 let state,update;const calls={detail:0,messages:0,ia:0};
 function Layer({name,children}){return React.createElement(surface.GoScreenCloseSurface,{testID:name,handedness:hand,onClose:()=>{calls[name]++;update(s=>({...s,[name]:false}));},scrollRefs:[{current:scroll}]},React.createElement('input',{'data-thread':'draft preserved',defaultValue:'Mensaje sin enviar'}),React.createElement(surface.GoScreenCloseGuide,{testID:name+'-guide'}),children);}
 function Host(){const[s,set]=React.useState({detail:true,messages:false,ia:false});state=s;update=set;return React.createElement(screen.GoScreenHost,null,'CALENDARIO',React.createElement(screen.GoScreenModal,{visible:s.detail},React.createElement(Layer,{name:'detail'},React.createElement(screen.GoScreenModal,{visible:s.messages},React.createElement(Layer,{name:'messages'},React.createElement(screen.GoScreenModal,{visible:s.ia},React.createElement(Layer,{name:'ia'})))))));}
 const root=createRoot(document.createElement('div'));await settle(()=>root.render(React.createElement(Host)));
 let time=1000;return{props,scroll,calls,ownership,get state(){return state;},resize(w,h){rootRect.width=w-22;rootRect.height=h-160;for(const [id,p] of props)if(id.endsWith('-guide-bounds'))p.onLayout();},async set(patch){await settle(()=>update(s=>({...s,...patch})));},stream(x,y){return touchStream({x,y,time:time+=2000,historyEnumerable:false});},get rect(){return{x:rootRect.x+(hand==='right'?rootRect.width*.75:0),y:rootRect.y+rootRect.height*.5,width:rootRect.width*.25,height:rootRect.height*.5}},async close(){await settle(()=>root.unmount());assert.equal(ownership.detailOpen(),false);}};
}
async function drag(f,name,x,y,dy=260,dx=0){const p=f.props.get(name),s=f.stream(x,y);p.onStartShouldSetResponderCapture(s.event());const move=s.event(0,13,30),claimed=p.onMoveShouldSetResponderCapture(move);if(claimed){p.onResponderGrant(move);p.onResponderMove(s.event(dx,dy,250));await settle(()=>{const up=s.event(dx,dy,10,true);p.onResponderRelease(up);p.onTouchEndCapture(up);});}return{claimed,p,s};}

for(const hand of['left','right'])for(const width of[320,375,390,430])test(`${width}/${hand}: all three screens recognize every measured guide edge, corner and center with the installed RN responder`,async()=>{
 const f=await fixture(width,width===320?568:844,hand);try{
  for(const name of['detail','messages','ia'])for(const fx of[0,.5,1])for(const fy of[0,.5,1]){
   await f.set({detail:true,messages:name!=='detail',ia:name==='ia'});const r=f.rect,before=f.calls[name],other=JSON.stringify(f.calls);const {claimed}=await drag(f,name,r.x+r.width*fx,r.y+r.height*fy,260,hand==='right'?-2:2);assert.equal(claimed,true);assert.equal(f.calls[name],before+1);
   assert.equal(f.state.detail,name!=='detail');if(name==='ia')assert.equal(f.state.messages,true);assert.equal(f.scroll.enabled,true);
  }
 }finally{await f.close();}
});

for(const hand of['left','right'])test(`${hand}: only the top layer can own the contact, incomplete gestures recover and closing proceeds IA → Messages → detail → Calendar`,async()=>{
 const f=await fixture(390,844,hand);try{await f.set({messages:true,ia:true});const r=f.rect,x=r.x+r.width/2,y=r.y+20;
  for(const name of['detail','messages'])assert.equal((await drag(f,name,x,y)).claimed,false,'inactive layer cannot claim a queued event');
  const short=await drag(f,'ia',x,y,35);assert.equal(short.claimed,true);assert.equal(f.state.ia,true);assert.equal(f.scroll.enabled,true);
  const old=await drag(f,'ia',x,y);assert.equal(f.state.ia,false);assert.equal(f.state.messages,true);await settle(()=>old.p.onResponderRelease(old.s.event(0,150,10,true)));assert.equal(f.calls.ia,1);assert.equal(f.calls.messages,0);
  await drag(f,'messages',x,y);assert.equal(f.state.messages,false);assert.equal(f.state.detail,true);assert.equal(f.ownership.detailOpen(),true);
  await drag(f,'detail',x,y);assert.equal(f.state.detail,false);assert.equal(f.ownership.detailOpen(),false);assert.deepEqual(f.calls,{detail:1,messages:1,ia:1});
  await f.set({detail:true});assert.equal((await drag(f,'detail',r.x-r.width-8,y)).claimed,false,'central scrolling cannot turn into a close');
 }finally{await f.close();}
});

test('a contact interrupted by a new foreground screen cannot close its origin after that screen returns',async()=>{
 const f=await fixture();try{
  const r=f.rect,p=f.props.get('detail'),s=f.stream(r.x+r.width/2,r.y+30);
  p.onStartShouldSetResponderCapture(s.event());const move=s.event(0,13,30);assert.equal(p.onMoveShouldSetResponderCapture(move),true);p.onResponderGrant(move);assert.equal(f.scroll.enabled,false);
  await f.set({messages:true});assert.equal(f.scroll.enabled,true,'background activation releases native scroll immediately');
  await f.set({messages:false});await settle(()=>p.onResponderRelease(s.event(0,160,500,true)));
  assert.equal(f.calls.detail,0,'stale touch cannot resume when the former screen becomes active again');assert.equal(f.state.detail,true);
  await drag(f,'detail',r.x+r.width/2,r.y+30);assert.equal(f.calls.detail,1);
 }finally{await f.close();}
});


for(const hand of ['left','right'])test(hand+': upward and horizontal scrolling return native control; taps and disabled layers never close',async()=>{
 const f=await fixture(390,844,hand);try{const r=f.rect,x=r.x+r.width/2,y=r.y+30;
  for(const [dx,dy]of [[0,-40],[40,0],[-40,0]]){const pan=f.props.get('detail'),s=f.stream(x,y);assert.equal(pan.onStartShouldSetResponderCapture(s.event()),false);assert.equal(f.scroll.enabled,false);assert.equal(pan.onMoveShouldSetResponderCapture(s.event(dx,dy,40)),false);assert.equal(f.scroll.enabled,true);await settle(()=>pan.onResponderRelease(s.event(0,300,10,true)));assert.equal(f.calls.detail,0);}
  const pan=f.props.get('detail'),tap=f.stream(x,y);pan.onStartShouldSetResponderCapture(tap.event());assert.equal(f.scroll.enabled,false);pan.onTouchEndCapture(tap.event(0,0,10,true));assert.equal(f.scroll.enabled,true);assert.equal(f.calls.detail,0);
 }finally{await f.close();}
});

test('measurement changes cancel a held close and a new gesture uses the resized guide',async()=>{
 const f=await fixture();try{const r=f.rect,pan=f.props.get('detail'),s=f.stream(r.x+r.width/2,r.y+20);pan.onStartShouldSetResponderCapture(s.event());const move=s.event(0,13,30);assert.ok(pan.onMoveShouldSetResponderCapture(move));pan.onResponderGrant(move);assert.equal(f.scroll.enabled,false);
 f.resize(430,932);assert.equal(f.scroll.enabled,true);await settle(()=>pan.onResponderRelease(s.event(0,300,100,true)));assert.equal(f.calls.detail,0);
 const next=f.rect;await drag(f,'detail',next.x+next.width/2,next.y+20,260);assert.equal(f.calls.detail,1);
 }finally{await f.close();}
});


test('standalone Calendar guide reports exactly the same measured visible quarter and lower half',async()=>{
 const reported=[];const rect={x:13,y:72,width:364,height:620};
 function View(p){React.useImperativeHandle(p.ref,()=>({measureInWindow:cb=>cb(rect.x,rect.y,rect.width,rect.height)}),[]);return React.createElement('div',{},p.children);}
 const native={...rn,View,PanResponder:actual,StyleSheet:{absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}}};
 const ownership=evaluate('lib/calendarGestureOwnership.ts').calendarGestureOwnership;
 const guide=evaluate('components/ui/CalendarCloseGuide.tsx',{'expo-linear-gradient':{LinearGradient:View}});const surface=screenCloseSurface(native,ownership,guide);const root=createRoot(document.createElement('div'));
 try{await settle(()=>root.render(React.createElement(surface.GoScreenCloseGuide,{onBounds:b=>reported.push(b)})));assert.deepEqual(JSON.parse(JSON.stringify(reported.at(-1))),{x:286,y:382,width:91,height:310});}finally{await settle(()=>root.unmount());}
});


test('current and future gradient windows use the shared measured guide instead of independent decorative lanes',()=>{
 const direct=[];for(const folder of ['app','components'])for(const file of fs.readdirSync(folder,{recursive:true}).filter(file=>file.endsWith('.tsx'))){const full=folder+'/'+file.replaceAll('\\','/');if(fs.readFileSync(full,'utf8').includes('<CalendarCloseGuide'))direct.push(full);}
 assert.deepEqual(direct,['components/ui/GoScreenCloseSurface.tsx']);
 for(const file of ['components/GoEntryDetails.tsx','components/MessagesScreen.tsx','components/booking-assistant/BookingAssistantScreen.tsx','components/notes/GoNoteEditor.tsx','components/notes/GoTaskScheduleStep.tsx']){const source=fs.readFileSync(file,'utf8');assert.ok(source.includes('<GoScreenCloseSurface'));assert.ok(source.includes('<GoScreenCloseGuide'));}
});
