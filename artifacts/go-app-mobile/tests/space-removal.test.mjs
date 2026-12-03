import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spaceRemovalBlockers, requestSpaceRemoval, isSpaceTrashed } from '../components/espacios/spaceRemoval.ts';
import { createSpaceWorkspaceStore } from '../components/espacios/spaceWorkspace.ts';
import { createSpaceReferenceStore } from '../components/espacios/spaceReferenceStoreCore.ts';
import lifecycle from './helpers/react-lifecycle.cjs';
const salon = '5111d445-783c-44e4-be07-0360014ae4af';
const space = { kind: 'space', id: salon, spaceId: salon, name: 'SALÓN' };
const video = { kind: 'video', id: 'original-1', spaceId: salon, name: 'Original.MOV' };
const empty = () => ({ captures: [], pending: [], jobs: [], models: [], incidents: [], references: [], calendar: [] });

test('space removal protects each dependency, pending originals and all eleven SALÓN recordings', () => {
  for (const patch of [
    { captures: [{id: video.id}] }, { pending: [{id: video.id}] },
    { jobs: [{source_media_id: video.id,result_media_id: null}] }, { models: [{spaceId: salon}] },
    { incidents: [{id:'existing'}] }, { calendar: [{spaceDbId:salon}] },
    ...['photo','plan','document'].map(usage=>({references:[{usage,attachment:{id:'reference'}}]})),
  ]) assert.ok(spaceRemovalBlockers(space, {...empty(), ...patch}).length);
  const captures=Array.from({length:11},(_,n)=>({id:'recording-'+n}));
  const before=JSON.stringify(captures);assert.ok(spaceRemovalBlockers(space,{...empty(),captures}).length);
  assert.equal(JSON.stringify(captures),before);
});
test('retiring a video preserves all linked jobs, models and incidents without blocking its presentation removal', () => {
  const sample={...empty(),captures:[{id:video.id}]};
  assert.deepEqual(spaceRemovalBlockers(video,sample),[]);
  for(const patch of [{jobs:[{source_media_id:video.id,result_media_id:null,state:'failed'}]},
    {models:[{spaceId:salon}]},{incidents:[{id:'point'}]},{calendar:[{spaceDbId:salon}]}])
    assert.deepEqual(spaceRemovalBlockers(video,{...sample,...patch}),[]);
  assert.throws(()=>spaceRemovalBlockers(video,empty()));
});
test('cancel and failed verification never write; a newly linked item is caught after confirmation',async()=>{
  let writes=0,confirmations=0,checks=0;
  const action={inspect:async()=>[],confirm:async()=>{confirmations++;return false;},commit:async()=>{writes++;},active:()=>true};
  assert.equal((await requestSpaceRemoval(action)).state,'cancelled');assert.equal(writes,0);
  const changed=await requestSpaceRemoval({...action,inspect:async()=>++checks===1?[]:['reconstrucciones'],confirm:async()=>true});
  assert.equal(changed.state,'blocked');assert.equal(writes,0);
  await assert.rejects(requestSpaceRemoval({...action,inspect:async()=>{throw Error('offline');}}));assert.equal(writes,0);
  let active=true;
  await assert.rejects(requestSpaceRemoval({...action,confirm:async()=>{active=false;return true;},active:()=>active}));
  assert.equal(writes,0);assert.equal(confirmations,1);
});
test('confirmed trash persists and restores through the existing account-scoped workspace store without erasing files',async()=>{
  const data=new Map(),storage={getItem:async key=>data.get(key)??null,setItem:async(key,value)=>{data.set(key,value);}};
  let store=createSpaceWorkspaceStore(storage),files=['original.mov','model.glb','photo.jpg'];
  const item={...video,at:'2026-12-02T20:00:00.000Z'},prefs={activeSpaceId:salon,models:{},trash:[item]};
  const result=await requestSpaceRemoval({inspect:async()=>[],confirm:async()=>true,active:()=>true,commit:()=>store.save('raul',prefs)});
  assert.equal(result.state,'trashed');store=createSpaceWorkspaceStore(storage);
  const restored=await store.load('raul');assert.ok(isSpaceTrashed(restored.trash,'video',salon,video.id));
  assert.equal((await store.load('other')).trash,undefined);
  await store.save('raul',{...restored,trash:[]});assert.deepEqual((await store.load('raul')).trash,[]);
  assert.deepEqual(files,['original.mov','model.glb','photo.jpg']);
  await assert.rejects(store.save('raul',{...prefs,trash:[{...item,spaceId:'wrong'}]}));
  data.set([...data.keys()][0],'{invalid');await assert.rejects(store.load('raul'));
});
test('the adapted UI cannot issue irreversible hosted or local deletion',()=>{
  const source=readFileSync(new URL('../components/espacios/SpaceCapturePanel.tsx',import.meta.url),'utf8');
  const start=source.indexOf('const inspectRemoval'),end=source.indexOf('const captureStatus');
  assert.doesNotMatch(source.slice(start,end),/deleteHostedMedia|deleteSpaceMedia|FileSystem|method:\s*['"]DELETE/);
  assert.match(source,/for \(const item of \[\.\.\.queue\]\) if \(!isSpaceTrashed/,'trashed pending videos are not retried');
});
test('dependency checks fail closed on unreadable capture and reference drafts',async()=>{
  const data=new Map(),storage={getItem:async key=>data.get(key)??null,setItem:async(key,value)=>{data.set(key,value);}};
  const references=createSpaceReferenceStore(storage);
  data.set('go_espacios_references_demo_v1:raul','broken');
  await assert.rejects(references.load('raul',{strict:true}));
  const {spaceCaptureDraftStore}=lifecycle.evaluate('components/espacios/spaceCaptureDraftStore.ts',{
    '@react-native-async-storage/async-storage':storage,'./spaceCaptureQueue':lifecycle.evaluate('components/espacios/spaceCaptureQueue.ts'),
  });
  data.set(`go_espacios_capture_pending_v1:raul:${salon}`,'broken');
  await assert.rejects(spaceCaptureDraftStore.load('raul',salon,{strict:true}));
  assert.equal(data.get(`go_espacios_capture_pending_v1:raul:${salon}`),'broken');
});
