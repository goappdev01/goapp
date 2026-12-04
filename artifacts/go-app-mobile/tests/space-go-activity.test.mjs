import test from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle;
const row=(extra={})=>({id:'incident',versionId:'v1',status:'pendiente',updatedAt:'2026-12-01T10:00:00Z',...extra});
const entry=(extra={})=>({id:'go',ownerUserId:'owner',createdAt:Date.parse('2026-12-02T10:00:00Z'),estado:'pendiente',moduleOrigin:{version:1,userId:'owner',evidence:'channel_opened',source:{module:'spaces',spaceId:'space',incidentId:'incident',versionId:'v1'}},...extra});
async function fixture(initial=[]){let rows=initial,records=[],listener;const calls=[];
 const {useSpaceGoActivity}=evaluate('hooks/useSpaceGoActivity.ts',{'@/lib/goLogStore':{readGoLog:async()=>records,getGoLogSnapshot:()=>records,subscribeGoLog:fn=>{listener=fn;return()=>{};}}});
 const root=createRoot(document.createElement('div'));
 function Host(){useSpaceGoActivity('owner','space',rows,async id=>{calls.push(id);return true;},()=>calls.push('error'));return null;}
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<20;i++)await Promise.resolve();});
 const render=()=>root.render(React.createElement(Host));await settle(render);
 return{calls,settle,commit:value=>{records=value;listener();},incidents:value=>{rows=value;render();},close:()=>settle(()=>root.unmount())};
}
test('only an acknowledged canonical GO starts management, without solving the incident',async()=>{
 const f=await fixture([row()]);assert.deepEqual(f.calls,[]);await f.settle(()=>f.commit([entry()]));assert.deepEqual(f.calls,['incident']);
 await f.settle(()=>f.commit([entry()]));assert.deepEqual(f.calls,['incident']);await f.close();
});
test('restoring incident rows after the GO read still recognizes a pending action',async()=>{
 const f=await fixture();await f.settle(()=>f.commit([entry()]));assert.deepEqual(f.calls,[]);
 await f.settle(()=>f.incidents([row()]));assert.deepEqual(f.calls,['incident']);await f.close();
});
test('wrong account, version, withdrawn or cancelled actions cannot change an incident',async()=>{
 const f=await fixture([row()]);const wrong=entry();wrong.moduleOrigin.source.versionId='other';
 await f.settle(()=>f.commit([entry({ownerUserId:'other'}),wrong,entry({deleted:true}),entry({estado:'rechazado'})]));assert.deepEqual(f.calls,[]);await f.close();
});
test('solved stays green; reopening restores management for a still active canonical action',async()=>{
 const f=await fixture([row({status:'resuelta'})]);await f.settle(()=>f.commit([entry()]));assert.deepEqual(f.calls,[]);
 await f.settle(()=>f.incidents([row({status:'reabierta',updatedAt:'2026-12-03T10:00:00Z'})]));assert.deepEqual(f.calls,['incident']);await f.close();
});

test('a merely recorded draft is not management; a confirmed accepted internal action is',async()=>{
 const f=await fixture([row({status:'asignada'})]);try{
 const pending=entry();pending.moduleOrigin.evidence='recorded_internal';await f.settle(()=>f.commit([pending]));assert.deepEqual(f.calls,[]);
 await f.settle(()=>f.commit([{...pending,estado:'aceptado'}]));assert.deepEqual(f.calls,['incident']);
 }finally{await f.close();}
});
