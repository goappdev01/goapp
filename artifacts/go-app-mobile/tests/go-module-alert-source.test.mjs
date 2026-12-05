import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { goAlertSourceKey, sameGoAlertSource, withoutGoAlertSource } from '../lib/goAlertSource.ts';
import { projectGoModuleFollowup } from '../lib/goModuleFollowup.ts';
import { goModuleSourceId } from '../lib/goModuleHandoff.ts';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs');
const {React,createRoot,document:dom,evaluate,rn}=h;
const origin={module:'spaces',spaceId:'space',incidentId:'incident',versionId:'version'};
const row=()=>({id:'go-1',ownerUserId:'owner',actionContext:'live:ADMIN',moduleOrigin:{version:1,userId:'owner',sourceId:goModuleSourceId(origin),requestId:'request-1',source:origin,kind:'quote',evidence:'channel_opened'},kind:'sent',intentKey:'generico',intentLabel:'GO',color:'#fff',place:'',date:'',dateISO:'',time:'',duration:'',contactName:'',phone:'',estado:'pendiente',notes:'Solicitud de prueba'});
async function fixture(rows=[]){
 let entries=rows,scope={userId:'owner',context:'live:ADMIN'},value;const subscribers=new Set(),writes=[];
 const settings={mode:'visual',priority:'standard',categories:{booking:true,solicitud:true,go:true,pedido:true,visita:true,task:true},intervalMinutes:0,repeats:0,quietHours:{enabled:false,start:'22:00',end:'08:00'}};
 const storage={getItem:async()=>null,setItem:async(k,v)=>{writes.push(k);}};
 const {GoNotificationProvider,useGoNotification}=evaluate('contexts/GoNotificationContext.tsx',{
  'react-native':{...rn,Animated:{},AppState:{addEventListener:()=>({remove(){}})},Switch:rn.View},
  '@expo/vector-icons':{Feather:()=>null},'@react-native-async-storage/async-storage':{__esModule:true,default:storage},
  'expo-haptics':{notificationAsync:async()=>{},NotificationFeedbackType:{Warning:'warning'}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
  '@/hooks/useAssistantZoneScope':{useAssistantZoneScope:()=>({ready:true,scope})},
  '@/lib/goAlertPreferences':{DEFAULT_GO_ALERT_SETTINGS:settings,inQuietHours:()=>false,loadGoAlertSettings:async()=>settings,saveGoAlertSettings:async(_u,s)=>s},
  '@/lib/goAlertSource':{goAlertSourceKey,sameGoAlertSource,withoutGoAlertSource},
  '@/lib/goLogStore':{getGoLogSnapshot:()=>entries,readGoLog:async()=>entries,subscribeGoLog:fn=>{subscribers.add(fn);return()=>subscribers.delete(fn);}},
  '@/lib/goModuleFollowup':{projectGoModuleFollowup},
 });
 const Probe=()=>{value=useGoNotification();return null;},container=dom.createElement('div'),root=createRoot(container);
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<30;i++)await Promise.resolve();});
 const render=()=>root.render(React.createElement(GoNotificationProvider,null,React.createElement(Probe)));
 await settle(render);
 return{get value(){return value;},writes,settle,replace:async rows=>settle(()=>{entries=rows;subscribers.forEach(fn=>fn());}),
  account:async next=>settle(()=>{scope={...scope,userId:next};render();}),close:()=>settle(()=>root.unmount())};
}

test('source identity and removal preserve unrelated and legacy GO alerts',()=>{
 const events=[{kind:'go',count:2},{kind:'go',sourceId:'spaces',count:1},{kind:'go',sourceId:'other-module',count:3}];
 assert.notEqual(goAlertSourceKey(events[0]),goAlertSourceKey(events[1]));
 assert.equal(sameGoAlertSource(events[0],events[1]),false);
 assert.deepEqual(withoutGoAlertSource(events,{kind:'go',sourceId:'spaces'}),[events[0],events[2]]);
 assert.deepEqual(withoutGoAlertSource(events,{kind:'go'}),[events[1],events[2]]);
});
test('canonical source automatically enters central GO alerts without overwriting existing GO counters',async()=>{
 const f=await fixture([row()]);try{
  assert.equal(f.value.pendingEvents.length,1);assert.equal(f.value.pendingEvents[0].sourceId,'module-followup:owner:live:ADMIN');
  assert.equal(f.value.pendingEvents[0].count,1,'date and responsible warnings represent one action');
  await f.settle(()=>f.value.notify({kind:'go',title:'Otro GO',count:2}));
  assert.equal(f.value.pendingEvents.length,2);assert.equal(f.value.totalPending,3);
  await f.settle(()=>f.value.resolveEvent('go'));
  assert.equal(f.value.pendingEvents.length,1);assert.equal(f.value.pendingEvents[0].sourceId,'module-followup:owner:live:ADMIN');
  assert.equal(f.writes.includes('go_log_v1'),false,'source never creates or rewrites canonical actions');
 }finally{await f.close();}
});
test('fixing actual fields or resolving GO removes only its derived source; other alerts survive',async()=>{
 const f=await fixture([row()]);try{
  await f.settle(()=>f.value.notify({kind:'go',title:'Otro GO',count:2}));
  await f.replace([{...row(),dateISO:'2099-12-05',assignedTo:'Responsable autorizado'}]);
  assert.equal(f.value.pendingEvents.length,1);assert.equal(f.value.pendingEvents[0].title,'Otro GO');
  await f.replace([{...row(),localResolutionStatus:'done'}]);assert.equal(f.value.pendingEvents.length,1);
 }finally{await f.close();}
});
test('other account or context cannot surface a private module action',async()=>{
 const f=await fixture([{...row(),ownerUserId:'other'},{...row(),id:'go-2',actionContext:'live:USER'}]);try{
  assert.equal(f.value.pendingEvents.length,0);
  await f.replace([row()]);assert.equal(f.value.pendingEvents.length,1);
  await f.account('other');assert.equal(f.value.pendingEvents.some(e=>e.sourceId?.includes(':owner:')),false);
 }finally{await f.close();}
});
