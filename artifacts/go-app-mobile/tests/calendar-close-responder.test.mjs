import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { nestedCalendarFixture } from './helpers/nested-calendar-gestures.mjs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const {nativePanResponder,touchStream}=require('./tests/helpers/native-pan-responder.cjs');
function fixture(width,height,hand){
 const native=nativePanResponder(),ownership=evaluate('lib/calendarGestureOwnership.ts').calendarGestureOwnership;
 const api=evaluate('lib/calendarCloseResponder.ts',{'react-native':{PanResponder:native},'./calendarGestureOwnership':{calendarGestureOwnership:ownership}});let time=1000;
 return(detail=false)=>{const calls=[];let enabled=true;const pan=api.createCalendarCloseResponder({enabled:()=>enabled,width:()=>width,height:()=>height,handedness:()=>hand,detail,onClose:()=>calls.push('close')}).panHandlers;
 return{pan,calls,distance:api.screenCloseDistance(height),stream:(x=hand==='right'?width-10:10,y=height*.55)=>touchStream({x,y,time:time+=2000}),setEnabled:v=>enabled=v};};
}
function begin(pan,s,dy=13,dx=0){pan.onStartShouldSetResponderCapture(s.event());const e=s.event(dx,dy,40);const claimed=pan.onMoveShouldSetResponderCapture(e)||pan.onMoveShouldSetResponder(e);if(claimed)pan.onResponderGrant(e);return claimed;}
function finish(f,s,dy,dx=0,duration=600){f.pan.onResponderMove(s.event(dx,dy,duration));const up=s.event(dx,dy,10,true);f.pan.onResponderRelease(up);return up;}
for(const hand of ['left','right'])for(const [width,height]of [[320,568],[375,667],[390,844],[430,932],[768,1024]])test(width+'/'+height+'/'+hand+': one long downward distance for parent and detail, without a velocity requirement',()=>{
 const make=fixture(width,height,hand),threshold=make().distance;assert.ok(threshold>=180&&threshold<=260);
 for(const duration of [80,600,1600])for(const dy of [13,50,55,140,179,threshold-1,threshold,threshold+40]){
  const results=[];for(const detail of [false,true]){const f=make(detail),s=f.stream();assert.equal(begin(f.pan,s),true);finish(f,s,dy,0,duration);results.push(f.calls.length);}
  assert.deepEqual(results,[dy>=threshold?1:0,dy>=threshold?1:0]);
 }
 for(const [dy,dx]of [[12,0],[-200,0],[13,13],[13,20]]){const f=make(true);assert.equal(begin(f.pan,f.stream(),dy,dx),false);assert.equal(f.calls.length,0);}
});
for(const hand of ['left','right'])test(hand+': a deliberate curved gesture works; aborts, stale releases and multitouch never close',()=>{
 const make=fixture(390,844,hand);for(const duration of [100,1200]){const f=make(true),s=f.stream();assert.ok(begin(f.pan,s));finish(f,s,260,hand==='right'?-100:100,duration);assert.deepEqual(f.calls,['close']);}
 const f=make(true),central=f.stream(195);assert.equal(begin(f.pan,central),false);
 const aborted=f.stream();assert.ok(begin(f.pan,aborted));const stale=aborted.event(0,80);f.pan.onResponderTerminate(stale);f.pan.onResponderRelease(aborted.event(0,300,10,true));assert.equal(f.calls.length,0);
 const fresh=f.stream();assert.ok(begin(f.pan,fresh));f.pan.onResponderTerminate(stale);f.pan.onResponderRelease(stale);finish(f,fresh,260);assert.deepEqual(f.calls,['close']);
 const multi=make(true),s=multi.stream();assert.ok(begin(multi.pan,s));const second=s.event(0,30);second.nativeEvent.touches.push({...second.nativeEvent,identifier:1});multi.pan.onResponderStart(second);finish(multi,s,300);assert.equal(multi.calls.length,0);
});
for(const hand of ['left','right'])test(hand+': one native gesture closes only the detail; the next Calendar gesture follows the same long rule',async()=>{
 const f=await nestedCalendarFixture({hand});try{for(let cycle=0;cycle<4;cycle++){
  await f.open();await f.releaseDetail(f.stream(),140);assert.equal(f.detail.props.get('entry-details-modal').visible,true);
  const result=await f.releaseDetail(f.stream(),260,1200);assert.equal(result.claimed,true);assert.equal(f.detail.props.get('entry-details-modal').visible,false);
  f.calendarPan.onResponderRelease(result.up);assert.equal(f.calendarOpenRef.current,true);await f.acknowledge();f.calendarPan.onResponderRelease(result.up);assert.equal(f.calendarOpenRef.current,true);
  const short=f.stream(380),pan=f.calendarPan;assert.ok(begin(pan,short));finish({pan},short,140);assert.equal(f.calendarOpenRef.current,true);assert.equal(f.counters.collapsed,0);
  const close=f.stream(380);assert.ok(begin(pan,close));finish({pan},close,260,0,1200);f.refreshRoot();assert.equal(f.calendarOpenRef.current,false);assert.equal(f.root.enabled,true);await f.reopenCalendar();
 }assert.equal(f.counters.detailCloses,4);assert.equal(f.counters.calendarCloses,4);assert.equal(f.counters.globalCloses,0);}finally{await f.dispose();}
});


test('Calendar root accepts only its entire measured gradient and respects foreground panels',async()=>{
 const f=await nestedCalendarFixture({hand:'right'});try{
  const r=f.scope.calCloseGuideRef.current;
  for(const [x,y]of [[r.x-1,r.y+20],[r.x+20,r.y-1],[r.x+20,r.y+r.height+1]]){const s=f.stream(x,y);assert.equal(begin(f.calendarPan,s),false);assert.equal(f.calendarOpenRef.current,true);}
  for(const fx of [0,.5,1])for(const fy of [0,.5,1]){const s=f.stream(r.x+r.width*fx,r.y+r.height*fy);assert.ok(begin(f.calendarPan,s));finish({pan:f.calendarPan},s,260);assert.equal(f.calendarOpenRef.current,false);await f.reopenCalendar();}
  f.scope.monthGridOpenRef.current=true;assert.equal(begin(f.calendarPan,f.stream(380)),false);f.scope.monthGridOpenRef.current=false;
  const stale=f.stream(380);assert.ok(begin(f.calendarPan,stale));f.scope.calCloseGuideRef.current={...r,height:r.height+40};finish({pan:f.calendarPan},stale,300);assert.equal(f.calendarOpenRef.current,true,'resizing cannot finish an old contact');
 }finally{await f.dispose();}
});
