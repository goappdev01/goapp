import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture} from './helpers/catalog-review-fixture.mjs';
const rows=Array.from({length:28},(_,i)=>({name:`Plato independiente ${i+1}`,price:3.5+i,duration:null,description:`Descripción ${i+1}`,category:i<14?'Entrantes':'Platos',variant:i===0?'Individual':'',needsReview:true}));
const flat=s=>Object.assign({},...(Array.isArray(s)?s.flat(Infinity):[s]).filter(Boolean));
test('28 restaurant products: full-screen grouped review, compact rows, editable details and zero-duration confirmation, no inference',async()=>{
 const f=await reviewFixture({rows});try{
  assert.match(f.container.textContent,/28 entradas para revisar/);assert.match(f.container.textContent,/Entrantes · 14/);assert.match(f.container.textContent,/Platos · 14/);
  const modal=f.visible().find(p=>p.native==='Modal');assert.equal(modal.presentationStyle,'fullScreen');assert.equal(modal.transparent,false);
  const frame=f.visible().find(p=>p.style?.[0]?.minHeight===0&&p.style?.[0]?.overflow==='hidden');assert.equal(frame.style[0].flex,1);
  assert.equal(f.visible().filter(p=>p.native==='TextInput').length,56,'Only name and price fields occupy collapsed rows');
  assert.ok(f.visible().some(p=>p.native==='KeyboardAvoidingView'&&p.behavior==='padding'));assert.ok(f.get('catalog-review-scroll'));assert.ok(f.get('catalog-cancel'));assert.ok(f.get('catalog-confirm'));
  await f.settle(()=>f.get('catalog-details-0').onPress());
  await f.settle(()=>{f.get('catalog-name-0').onChangeText('Plato revisado');f.get('catalog-price-0').onChangeText('12,50');f.get('catalog-category-0').onChangeText('Especialidades');f.get('catalog-description-0').onChangeText('Descripción comprobada');f.get('catalog-variant-0').onChangeText('Grande');});
  assert.equal(f.visible().some(p=>p.testID==='catalog-duration-0'),false);assert.equal(f.visible().some(p=>p.testID==='catalog-kind-0'),false);
  await f.settle(()=>f.get('catalog-select-1').onPress());await f.settle(()=>f.get('catalog-details-2').onPress());await f.settle(()=>f.get('catalog-remove-2').onPress());
  assert.equal(f.calls.saved.length,0);await f.settle(()=>f.get('catalog-confirm').onPress());
  assert.equal(f.calls.saved.length,1);const saved=f.calls.saved[0];assert.equal(saved.length,26);assert.ok(saved.every(r=>r.kind==='product'&&r.duration===0));
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0])),{name:'Plato revisado',price:12.5,duration:0,capacity:1,kind:'product',category:'Especialidades',description:'Descripción comprobada',variant:'Grande',categoryConfirmed:true,menuSectionOrder:0,menuItemOrder:0,menuSourceOrder:0});
  assert.equal(f.calls.ai,1);assert.equal(f.calls.ocr,0);
 }finally{await f.close();}
});
test('salon services still require an explicit valid duration; invalid field is identified without inventing minutes',async()=>{
 const f=await reviewFixture({rows:[{name:'Corte',price:20,duration:null,description:''}],kind:'service'});try{
  await f.settle(()=>f.get('catalog-confirm').onPress());assert.equal(f.calls.saved.length,0);assert.match(f.container.textContent,/Corte: revisa duración del servicio/);
  await f.settle(()=>f.get('catalog-duration-0').onChangeText('30'));await f.settle(()=>f.get('catalog-confirm').onPress());
  assert.equal(f.calls.saved[0][0].duration,30);assert.equal(f.calls.saved[0][0].kind,'service');
 }finally{await f.close();}
});
test('a late restaurant context cannot leave pending review rows classified as reservation services',async()=>{
 const f=await reviewFixture({rows:rows.slice(0,2),kind:'service'});try{
  await f.render({defaultKind:'product'});await f.settle(()=>f.get('catalog-confirm').onPress());
  assert.equal(f.calls.saved.length,1);assert.ok(f.calls.saved[0].every(r=>r.kind==='product'&&r.duration===0));
 }finally{await f.close();}
});
test('a single GO IA row stays reviewable; selection and cancellation never save or invoke a classic reader',async()=>{
 const f=await reviewFixture({rows:rows.slice(0,1)});try{
  assert.equal(f.visible().some(p=>p.testID==='catalog-ocr-insufficient'||p.testID==='catalog-review-try-ai'),false);assert.equal(f.calls.ocr,0);
  await f.settle(()=>f.get('catalog-select-all').onPress());assert.equal(f.get('catalog-confirm').disabled,true);
  await f.settle(()=>f.get('catalog-cancel').onPress());assert.equal(f.calls.close,1);assert.equal(f.calls.saved.length,0);assert.equal(f.calls.ai,1);
 }finally{await f.close();}
});
test('confirmation and paid interpretation reject concurrent double presses; interpretation requires consent',async()=>{
 let release;const gate=new Promise(r=>release=r);const f=await reviewFixture({rows:rows.slice(0,2),save:()=>gate});try{
  await f.settle(()=>{void f.get('catalog-confirm').onPress();void f.get('catalog-confirm').onPress();});assert.equal(f.calls.saved.length,1);release();await f.settle();
 }finally{release();await f.close();}
 let answer;const aiGate=new Promise(r=>answer=r);const a=await reviewFixture({rows,isAi:true,sourceFile:null,ai:()=>aiGate});try{
  await a.settle(()=>a.get('catalog-ai-text').onChangeText('Interpreta el catálogo aportado'));
  assert.equal(a.get('catalog-ai-interpret').disabled,false);assert.equal(a.calls.ai,0);
  await a.settle(()=>{void a.get('catalog-ai-interpret').onPress();void a.get('catalog-ai-interpret').onPress();});assert.equal(a.calls.ai,1);answer(rows);await a.settle();assert.match(a.container.textContent,/28 entradas para revisar/);
 }finally{answer(rows);await a.close();}
});
for(const [width,fontScale] of [[320,1],[390,1],[768,1],[390,1.8]])test(`review ${width}px/text ${fontScale}: wrapping name, independent touch controls and pinned actions`,async()=>{
 const f=await reviewFixture({rows,width,fontScale});try{
  assert.equal(f.get('catalog-name-0').multiline,true);assert.ok(flat(f.get('catalog-select-0').style).minHeight>=44);assert.ok(flat(f.get('catalog-details-0').style).minHeight>=44);
  assert.ok(f.get('catalog-confirm'));assert.ok(f.get('catalog-cancel'));assert.equal(f.calls.saved.length,0);
 }finally{await f.close();}
});


test('review and save retain original noncontiguous category order, never alphabetically regroup',async()=>{
 const ordered=[{name:'Zeta',price:9,category:'Entrantes'},{name:'Alfa',price:5,category:'Especiales'},{name:'Beta',price:6,category:'Entrantes'}].map(r=>({...r,description:'',duration:null}));
 const f=await reviewFixture({rows:ordered});try{assert.ok(f.container.textContent.indexOf('Especiales')<f.container.textContent.lastIndexOf('Entrantes'));await f.settle(()=>f.get('catalog-confirm').onPress());assert.deepEqual(f.calls.saved[0].map(r=>r.name),['Zeta','Alfa','Beta']);}finally{await f.close();}
});
test('preparing a source disables interpretation and all picker actions without requiring a second consent control',async()=>{
 const f=await reviewFixture({rows,isAi:true,sourceFile:null});try{await f.render({inputBusy:true});for(const id of ['catalog-ai-interpret','catalog-ai-camera','catalog-ai-photo','catalog-ai-pdf'])assert.equal(f.get(id).disabled,true);await f.settle(()=>f.get('catalog-ai-interpret').onPress());assert.equal(f.calls.ai,0);}finally{await f.close();}
});
