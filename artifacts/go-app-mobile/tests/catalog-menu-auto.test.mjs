import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {reviewFixture} from './helpers/catalog-review-fixture.mjs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const menu=evaluate('data/catalogMenu.ts');
const rows=Array.from({length:28},(_,i)=>({name:`Plato ${i+1}`,price:[2,19].includes(i)?null:5+i,description:'',duration:null,category:i<14?'Entrantes':'Platos',needsReview:true}));
const id='11111111-1111-4111-8111-111111111111';
const file={source:'image',mime:'image/jpeg',content_base64:'selected'};
const plain=v=>JSON.parse(JSON.stringify(v));

test('menu sections and products retain source order without alphabetical sorting',()=>{
 const rows=menu.assignCatalogMenuOrder([
  {id:'p1',title:'Zamburiñas',category:'Entrantes'},
  {id:'p2',title:'Croquetas',category:'Entrantes'},
  {id:'p3',title:'Agua',category:'Bebidas'},
  {id:'p4',title:'Tarta',category:'Postres'},
 ]).map(row=>({id:row.id,title:row.title,catalogMetadata:{category:row.category,menuSectionOrder:row.menuSectionOrder,menuItemOrder:row.menuItemOrder,menuSourceOrder:row.menuSourceOrder}}));
 const grouped=menu.groupCatalogMenuProducts(rows);
 assert.deepEqual(plain(grouped.map(section=>section.category)),['Entrantes','Bebidas','Postres']);
 assert.deepEqual(plain(grouped[0].items.map(item=>item.title)),['Zamburiñas','Croquetas']);
});

test('new menu import appends within saved sections and gives repeated headings distinct order slots',()=>{
 const existing=[
  {id:'old-1',title:'Sopa',catalogMetadata:{category:'Entrantes',menuSectionOrder:3,menuItemOrder:4,menuSourceOrder:8}},
  {id:'old-2',title:'Flan',catalogMetadata:{category:'Postres',menuSectionOrder:4,menuItemOrder:1,menuSourceOrder:9}},
 ];
 const ordered=menu.assignCatalogMenuImportOrder([
  {category:'Entrantes'},{category:'Entrantes'},{category:'Bebidas'},{category:'Entrantes'},
 ],existing);
 assert.deepEqual(ordered.map(row=>[row.menuSectionOrder,row.menuItemOrder,row.menuSourceOrder]),[
  [3,5,10],[3,6,11],[5,0,12],[6,0,13],
 ]);
});

test('uncategorized products share the saved pending section and the allowed 10000 order boundary is consistent',()=>{
 const rows=menu.assignCatalogMenuImportOrder([{category:''}],[
  {id:'pending',title:'Pendiente',catalogMetadata:{category:'',menuSectionOrder:4,menuItemOrder:2,menuSourceOrder:7}},
 ]);
 assert.deepEqual([rows[0].menuSectionOrder,rows[0].menuItemOrder,rows[0].menuSourceOrder],[4,3,8]);
 const boundary=menu.assignCatalogMenuImportOrder([{category:'Nueva'}],[
  {id:'last',title:'Última',catalogMetadata:{category:'Anterior',menuSectionOrder:9999,menuItemOrder:0,menuSourceOrder:9999}},
 ]);
 assert.equal(boundary[0].menuSectionOrder,10000);
});

test('legacy catalog rows remain visible after ordered rows without being alphabetized',()=>{
 const sections=menu.groupCatalogMenuProducts([
  {id:'legacy',title:'Pimientos',catalogMetadata:{category:'Entrantes'}},
  {id:'ordered-2',title:'Croquetas',catalogMetadata:{category:'Entrantes',menuSectionOrder:0,menuItemOrder:2,menuSourceOrder:3}},
  {id:'ordered-1',title:'Tosta',catalogMetadata:{category:'Entrantes',menuSectionOrder:0,menuItemOrder:0,menuSourceOrder:1}},
 ]);
 assert.deepEqual(plain(sections.map(section=>section.items.map(item=>item.title))),[['Tosta','Croquetas','Pimientos']]);
});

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
test('import review appends products to existing category order without moving saved rows',async()=>{
 const existingServices=[
  {catalogId:'old-1',name:'Sopa',duration:0,category:'Entrantes',menuSectionOrder:2,menuItemOrder:0,menuSourceOrder:4},
  {catalogId:'old-2',name:'Agua',duration:0,category:'Bebidas',menuSectionOrder:3,menuItemOrder:0,menuSourceOrder:5},
 ];
 const f=await reviewFixture({rows:rows.slice(0,2),isAi:true,automaticMenu:true,sourceFile:file,selectionId:id,existingServices});try{
  await f.settle(()=>f.get('catalog-confirm').onPress());
  const saved=f.calls.saved[0];
  assert.deepEqual(saved.map(item=>[item.category,item.menuSectionOrder,item.menuItemOrder,item.menuSourceOrder]),[
   ['Entrantes',2,1,6],['Entrantes',2,2,7],
  ]);
 }finally{await f.close();}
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
