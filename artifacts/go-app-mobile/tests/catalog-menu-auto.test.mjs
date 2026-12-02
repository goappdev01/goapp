import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture} from './helpers/catalog-review-fixture.mjs';
const rows=Array.from({length:28},(_,i)=>({name:`Plato ${i+1}`,price:[2,19].includes(i)?null:5+i,description:'',duration:null,category:i<14?'Entrantes':'Platos',needsReview:true}));
const id='11111111-1111-4111-8111-111111111111';
const file={source:'image',mime:'image/jpeg',content_base64:'selected'};
const plain=v=>JSON.parse(JSON.stringify(v));

test('menu source screen authorises before capture/selection, has only three readers and never sends content when opened',async()=>{
 const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:null});try{
  assert.match(f.container.textContent,/Al elegir Cámara, Galería o PDF/);assert.match(f.container.textContent,/automáticamente/);
  for(const key of ['catalog-ai-camera','catalog-ai-photo','catalog-ai-pdf','catalog-ai-privacy'])assert.ok(f.get(key));
  assert.equal(f.visible().some(p=>['catalog-ai-interpret','catalog-ai-text','catalog-ai-consent'].includes(p.testID)),false);
  assert.equal(f.calls.ai,0);assert.equal(f.calls.ocr,0);await f.settle(()=>f.get('catalog-ai-privacy').onPress());assert.match(f.container.textContent,/OpenAI/);assert.equal(f.calls.ai,0);
 }finally{await f.close();}
});
for(const source of ['camera','gallery','pdf'])test(source+': accepted source automatically interprets once, keeps order, highlights two missing prices and saves only reviewed products',async()=>{
 let finish;const pending=new Promise(r=>finish=r);
 const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:null,ai:()=>pending});try{
  const selected=source==='pdf'?{source:'pdf',mime:'application/pdf',content_base64:'accepted-pdf'}:file;
  await f.render({sourceFile:selected,selectionId:id,inputBusy:true});assert.equal(f.calls.ai,0);
  await f.render({inputBusy:false});assert.equal(f.calls.ai,1);assert.match(f.container.textContent,/GO IA está interpretando tu carta…/);
  await f.render({aiAvailable:false});await f.render({aiAvailable:true});assert.equal(f.calls.ai,1);assert.equal(f.calls.ocr,0);assert.equal(f.calls.requests[0][3],true);assert.equal(f.calls.requests[0][5],id);
  finish(rows);await f.settle();assert.match(f.container.textContent,/28 entradas para revisar/);assert.equal(f.calls.saved.length,0);
  for(const n of [2,19]){const field=f.get('catalog-price-'+n);assert.equal(field.value,'');assert.equal(field.placeholder,'Falta');await f.settle(()=>field.onChangeText('9,50'));}
  await f.settle(()=>f.get('catalog-confirm').onPress());assert.equal(f.calls.saved.length,1);const saved=f.calls.saved[0];assert.equal(saved.length,28);assert.deepEqual(saved.map(r=>r.name),rows.map(r=>r.name));assert.ok(saved.every(r=>r.kind==='product'&&r.duration===0));
 }finally{finish(rows);await f.close();}
});
test('failure retains the document, never retries on renders, explicit retry is deduplicated and reuses the durable request ID',async()=>{
 let attempt=0,answer;const gate=new Promise(r=>answer=r);
 const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:file,selectionId:id,ai:()=>{if(++attempt===1)throw Error('Conexión interrumpida');return gate;}});try{
  assert.match(f.container.textContent,/Conexión interrumpida/);await f.render({aiAvailable:false});await f.render({aiAvailable:true});assert.equal(f.calls.ai,1);
  const retry=f.get('catalog-menu-retry');await f.settle(()=>{void retry.onPress();void retry.onPress();});assert.equal(f.calls.ai,2);
  assert.equal(f.calls.requests[0][5],f.calls.requests[1][5]);assert.deepEqual(plain(f.calls.requests[0][2]),plain(f.calls.requests[1][2]));answer(rows);await f.settle();assert.equal(f.calls.saved.length,0);
 }finally{answer(rows);await f.close();}
});
test('closing an in-flight automatic read suppresses late results and never writes or starts another call',async()=>{
 let finish;const gate=new Promise(r=>finish=r);const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:file,selectionId:id,ai:()=>gate});try{
  assert.equal(f.calls.ai,1);await f.render({visible:false,sourceFile:null,selectionId:undefined});finish(rows);await f.settle();assert.equal(f.calls.ai,1);assert.equal(f.calls.saved.length,0);assert.equal(f.calls.ocr,0);
 }finally{finish(rows);await f.close();}
});

test('React StrictMode effect replay attaches to one pending interpretation instead of creating another paid request',async()=>{
 let finish;const gate=new Promise(r=>finish=r);const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:file,selectionId:id,strict:true,ai:()=>gate});try{
  assert.equal(f.calls.ai,1);finish(rows);await f.settle();assert.match(f.container.textContent,/28 entradas para revisar/);assert.equal(f.calls.ai,1);assert.equal(f.calls.ocr,0);
 }finally{finish(rows);await f.close();}
});

test('changing company or owner cannot reinterpret a previous selection under the new scope',async()=>{
 const f=await reviewFixture({rows,isAi:true,automaticMenu:true,sourceFile:file,selectionId:id});try{
  assert.equal(f.calls.ai,1);await f.render({businessId:'22222222-2222-4222-8222-222222222222'});assert.equal(f.calls.ai,1);assert.match(f.container.textContent,/empresa ha cambiado/);
  await f.settle(()=>f.get('catalog-menu-retry').onPress());assert.equal(f.calls.ai,1);assert.equal(f.calls.saved.length,0);
 }finally{await f.close();}
});
