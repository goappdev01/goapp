import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture} from './helpers/catalog-review-fixture.mjs';
const id='11111111-1111-4111-8111-111111111111';

for(const kind of ['product','service'])for(const source of ['image','pdf'])test(`${kind} ${source}: one automatic GO IA call, editable review, no classic reader`,async()=>{
 const rows=[{name:kind==='service'?'Manicura':'Crema',price:12.5,duration:kind==='service'?40:null,description:'Descripción de la fuente',category:'Belleza › Cuidado',kind}];
 const f=await reviewFixture({rows,kind,isAi:true,automaticMenu:true,sourceFile:null});try{
  for(const key of ['catalog-ai-camera','catalog-ai-photo','catalog-ai-pdf','catalog-ai-web','catalog-ai-instructions'])assert.ok(f.get(key));
  assert.equal(f.calls.ai,0);assert.equal(f.calls.ocr,0);assert.doesNotMatch(f.container.textContent,/OpenAI|presupuesto|créditos/);
  await f.render({sourceFile:{source,mime:source==='pdf'?'application/pdf':'image/jpeg',content_base64:'isolated'},selectionId:id});
  assert.equal(f.calls.ai,1);await f.render({aiAvailable:true});assert.equal(f.calls.ai,1);
  await f.settle(()=>f.get('catalog-confirm').onPress());
  const saved=f.calls.saved[0][0];assert.equal(saved.kind,kind);assert.equal(saved.duration,kind==='service'?40:0);assert.equal(saved.category,rows[0].category);
  assert.equal(f.calls.ocr,0);
 }finally{await f.close();}
});

for(const mode of ['web','instructions'])test(`${mode} stays local until explicit processing and never uses classic extraction`,async()=>{
 let finish;const gate=new Promise(r=>finish=r);
 const f=await reviewFixture({rows:[],kind:'service',isAi:true,automaticMenu:true,sourceFile:null,ai:()=>gate});try{
  await f.settle(()=>f.get('catalog-ai-'+mode).onPress());
  if(mode==='web')await f.settle(()=>f.get('catalog-ai-text').onChangeText('https://catalogue.example/prices'));
  else await f.settle(()=>f.get('catalog-ai-text').onChangeText('Manicura 25 EUR, 45 minutos'));
  assert.equal(f.calls.ai,0);assert.equal(f.calls.ocr,0);assert.equal(f.calls.saved.length,0);
  await f.settle(()=>{void f.get('catalog-ai-interpret').onPress();void f.get('catalog-ai-interpret').onPress();});
  assert.equal(f.calls.ai,1);assert.equal(f.calls.requests[0][6],mode==='web'?'https://catalogue.example/prices':undefined);
  finish([{name:'Manicura',price:25,duration:null,description:'',kind:'service'}]);await f.settle();
  await f.settle(()=>f.get('catalog-confirm').onPress());assert.equal(f.calls.saved.length,0,'missing duration cannot be invented');
 }finally{finish([]);await f.close();}
});
