import assert from 'node:assert/strict';
import test from 'node:test';
import {build}from'../../api-server/node_modules/esbuild/lib/main.js';
import{fileURLToPath}from'node:url';

test('a large review original survives queue reload without changing normal upload/incident limits',async()=>{
 const original='file:///photos/original.mov',files=new Map([[original,{exists:true,size:350000000}]]),data=new Map();
 globalThis.captureOriginalFixture={files,data,fs:{documentDirectory:'file:///documents/',
  makeDirectoryAsync:async()=>{},copyAsync:async({from,to})=>{assert.ok(files.has(from));files.set(to,{...files.get(from)});},
  getInfoAsync:async uri=>files.get(uri)||{exists:false},deleteAsync:async uri=>{assert.notEqual(uri,original);files.delete(uri);}}};
 try{
  const compiled=await build({stdin:{contents:`export{copySpaceMedia}from'./components/espacios/localMediaStore';export{spaceCaptureDraftStore}from'./components/espacios/spaceCaptureDraftStore';`,
   resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'ts'},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'native-file-and-queue-fixtures',setup(builder){
    builder.onResolve({filter:/^(expo-file-system\/legacy|@react-native-async-storage\/async-storage)$/},args=>({path:args.path,namespace:'fixture'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='expo-file-system/legacy'
      ? 'export const {documentDirectory,makeDirectoryAsync,copyAsync,getInfoAsync,deleteAsync}=globalThis.captureOriginalFixture.fs;'
      : 'export default{getItem:async key=>globalThis.captureOriginalFixture.data.get(key)||null,setItem:async(key,value)=>globalThis.captureOriginalFixture.data.set(key,value)};'}));
   }}]});
  const {copySpaceMedia,spaceCaptureDraftStore:queue}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  await assert.rejects(copySpaceMedia('owner',original,'original.MOV','video/quicktime',null,undefined,true),/120 MB/);
  const saved=await copySpaceMedia('owner',original,'original.MOV','video/quicktime',null,{width:3840,height:2160,durationSeconds:120},true,1000000000);
  assert.equal(saved.bytes,350000000);assert.equal(saved.width,3840);assert.equal(saved.height,2160);
  const space='5111d445-783c-44e4-be07-0360014ae4af';await queue.save('owner',space,[saved]);
  assert.deepEqual(await queue.load('owner',space),[saved]);assert.deepEqual(await queue.load('another',space),[]);
  await assert.rejects(queue.save('another',space,[saved]),/cuenta/);
  await assert.rejects(copySpaceMedia('owner',original,'incident.MOV','video/quicktime',null),/40 MB/);
  assert.deepEqual(files.get(original),{exists:true,size:350000000});assert.ok(files.has('file:///documents/'+saved.fileKey));
 }finally{delete globalThis.captureOriginalFixture;}
});
