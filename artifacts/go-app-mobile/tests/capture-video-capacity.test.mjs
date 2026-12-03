import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPTURE_VIDEO_LIMIT, activeCaptureVideoIds, assertCaptureVideoSlot } from '../components/espacios/spaceCaptureQueue.ts';
import { createSpaceWorkspaceStore } from '../components/espacios/spaceWorkspace.ts';
import { spaceRemovalBlockers, requestSpaceRemoval } from '../components/espacios/spaceRemoval.ts';

const salon='5111d445-783c-44e4-be07-0360014ae4af',kitchen='0111d445-783c-44e4-be07-0360014ae4af';
test('30 visible videos include unique queued and hosted IDs, never a transient duplicate or an archived original',()=>{
 assert.equal(CAPTURE_VIDEO_LIMIT,30);
 const hosted=Array.from({length:29},(_,i)=>({id:'video-'+i})),queued=[hosted[0],{id:'pending'}];
 const before=JSON.stringify({hosted,queued});
 assert.equal(activeCaptureVideoIds(salon,queued,hosted,[]).size,30);
 assert.throws(()=>assertCaptureVideoSlot(activeCaptureVideoIds(salon,queued,hosted,[])),/30 vídeos/);
 const unrelated=[{kind:'video',spaceId:kitchen,id:hosted[0].id},{kind:'model',spaceId:salon,id:hosted[1].id}];
 assert.equal(activeCaptureVideoIds(salon,queued,hosted,unrelated).size,30);
 assert.equal(activeCaptureVideoIds(salon,queued,hosted,[...unrelated,{kind:'video',spaceId:salon,id:hosted[0].id}]).size,29);
 assert.equal(JSON.stringify({hosted,queued}),before);
});

test('a multi-select reserves each saved slot even after upload removes it from the pending queue',()=>{
 const ids=activeCaptureVideoIds(salon,[],Array.from({length:29},(_,i)=>({id:'video-'+i})),[]),saved=[];
 for(const item of[{id:'new-1'},{id:'new-2'}]){try{assertCaptureVideoSlot(ids);}catch{break;}saved.push(item);ids.add(item.id);}
 assert.deepEqual(saved,[{id:'new-1'}]);assert.equal(ids.size,30);
});

test('retirement and restoration persist per account, release and reclaim a slot, and retain every original and dependency',async()=>{
 const data=new Map(),storage={getItem:async key=>data.get(key)||null,setItem:async(key,value)=>{data.set(key,value);}},videos=Array.from({length:30},(_,i)=>({id:'video-'+i}));
 const snapshot={captures:videos,pending:[],jobs:[{source_media_id:'video-0',result_media_id:'model'}],models:[{spaceId:salon}],incidents:[{id:'incident'}],references:[],calendar:[{spaceDbId:salon}]},unchanged=JSON.stringify(snapshot),files=new Map(videos.map(v=>[v.id,'original-file-'+v.id]));
 let store=createSpaceWorkspaceStore(storage);const item={kind:'video',spaceId:salon,id:'video-0',name:'Original.MOV',at:'2026-12-03T10:00:00Z'};
 const commit=()=>store.save('owner',{activeSpaceId:salon,models:{},trash:[item]});
 assert.equal((await requestSpaceRemoval({inspect:async()=>spaceRemovalBlockers(item,snapshot),confirm:async()=>false,commit,active:()=>true})).state,'cancelled');
 assert.equal(data.size,0);
 assert.equal((await requestSpaceRemoval({inspect:async()=>spaceRemovalBlockers(item,snapshot),confirm:async()=>true,commit,active:()=>true})).state,'trashed');
 store=createSpaceWorkspaceStore(storage);const reloaded=await store.load('owner');
 assertCaptureVideoSlot(activeCaptureVideoIds(salon,[],videos,reloaded.trash));
 assert.equal(activeCaptureVideoIds(salon,[],videos,reloaded.trash).size,29);
 assert.equal(activeCaptureVideoIds(salon,[],videos,(await store.load('other')).trash??[]).size,30);
 await store.save('owner',{...reloaded,trash:[]});
 const restored=await store.load('owner');
 assert.throws(()=>assertCaptureVideoSlot(activeCaptureVideoIds(salon,[],videos,restored.trash)),/30 vídeos/);
 assert.equal(files.size,30);assert.equal(files.get('video-0'),'original-file-video-0');assert.equal(JSON.stringify(snapshot),unchanged);
});
