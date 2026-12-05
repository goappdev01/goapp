import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import fs from 'node:fs';import vm from 'node:vm';
const h=createRequire(import.meta.url)('./helpers/unified-note-fixture.cjs'),m=h.load('lib/shoppingNote.ts'),measure=h.load('lib/shoppingMeasures.ts'),teso=h.load('lib/shoppingTeso.ts'),r=h.load('lib/shoppingRecommendations.ts',{'./shoppingNote':m}),facts=h.load('lib/shoppingProductFacts.ts',{'./shoppingNote':m,'./shoppingMeasures':measure});
function fixture(){let doc=m.emptyShopping(),seq=0;return{get doc(){return doc;},op(op){doc=m.applyShoppingOperation(doc,{operationId:'op-'+seq++,...op});return doc;},add(name,patch={}){const draft={...m.shoppingEditor(),name,...patch};doc=m.applyShoppingOperation(doc,{operationId:'add-'+seq++,type:'saveItem',draft});return draft.id;}};}
for(const priced of [false,true])test('realistic ten-product purchase closes seven together, retaining three pending, favorites and optional receipt: priced='+priced,()=>{
 const f=fixture();for(let n=0;n<10;n++)f.add('Producto '+n,{favorite:n%2===0,...(priced?{price:'2,50',pricePerPresentation:true}:{} )});
 f.op({type:'budget',...(priced?{value:{amount:100,currency:'EUR'}}:{})});
 for(const i of f.doc.items.slice(0,8))f.op({type:'bought',id:i.id,value:true});
 f.op({type:'bought',id:f.doc.items[7].id,value:false});f.op({type:'quantity',id:f.doc.items[0].id,value:2});
 const before=h.plain(f.doc),operation={type:'finish',confirmed:true,operationId:'same-finish',...(priced?{receipt:{amount:19.2,currency:'EUR'}}:{})};
 f.op(operation);f.op(operation);const p=f.doc.purchases[0];assert.equal(f.doc.purchases.length,1);assert.equal(p.items.length,7);assert.equal(p.items[0].quantity,2);assert.equal(f.doc.items.filter(i=>i.selected&&!i.bought).length,3);assert.equal(f.doc.items.filter(i=>i.selected&&i.bought).length,0);
 assert.deepEqual(h.plain(f.doc.items.map(i=>[i.id,i.favorite])),before.items.map(i=>[i.id,i.favorite]));
 assert.equal(priced?p.estimatedTotals.EUR:p.receipt,priced?20:undefined);if(priced)assert.equal(p.receipt.amount,19.2);assert.equal(f.doc.items.length,10);m.validateShopping(JSON.parse(JSON.stringify(f.doc)));
 assert.throws(()=>f.op({type:'finish',confirmed:true}),/No hay productos/);assert.equal(f.doc.purchases.length,1);
});
test('budget partitions cart and pending without double count, updates quantity/price and marks incomplete or different currencies',()=>{
 const f=fixture(),a=f.add('A',{quantity:'2',price:'10',pricePerPresentation:true}),b=f.add('B',{price:'5',pricePerPresentation:true});f.op({type:'budget',value:{amount:30,currency:'EUR'}});f.op({type:'bought',id:a,value:true});
 let p=m.shoppingBudgetProjection(f.doc);assert.equal(p.cart.totals.EUR,20);assert.equal(p.pending.totals.EUR,5);assert.equal(p.total.totals.EUR,25);assert.equal(p.margin,5);assert.equal(p.partial,false);
 f.op({type:'quantity',id:a,value:3});p=m.shoppingBudgetProjection(f.doc);assert.equal(p.margin,-5);f.add('Sin precio');assert.equal(m.shoppingBudgetProjection(f.doc).partial,true);
 f.add('Dólares',{price:'2',pricePerPresentation:true,currency:'USD'});assert.equal(m.shoppingBudgetProjection(f.doc).partial,true);assert.equal(m.shoppingBudgetProjection(f.doc).total.totals.USD,2);
 f.op({type:'budget'});assert.equal(m.shoppingBudgetProjection(f.doc).budget,undefined);assert.equal(f.doc.items.find(i=>i.id===b).selected,true);
});
test('legacy reader accepts all new optional fields, preserves them in an old operation and never sees unsupported units',()=>{
 const f=fixture(),id=f.add('Arroz',{quantity:'3',unit:'paquetes',price:'2,50',pricePerPresentation:true,measureQuantity:'500',measureUnit:'g'});f.op({type:'preferences',value:{updatePrices:true,recommendations:false,measureSystem:'us'}});f.op({type:'budget',value:{amount:100,currency:'EUR'}});
 const context={exports:{},Date,Intl,URL,console};vm.runInNewContext(h.compile(fs.readFileSync('tests/fixtures/shopping-ab8c9a06-legacy.source.txt','utf8')),context);const old=context.exports;
 old.validateShopping(h.plain(f.doc));const edited=old.applyShoppingOperation(h.plain(f.doc),{type:'quantity',id,value:4,operationId:'older-client'});assert.deepEqual(h.plain(edited.preferences),h.plain(f.doc.preferences));assert.deepEqual(h.plain(edited.budget),h.plain(f.doc.budget));
 const result=facts.shoppingProductFacts(f.doc.items[0]);assert.equal(result.totalContent.quantity,1500);assert.equal(result.per100.value,.5);assert.equal(result.subtotal.amount,7.5);
 const us=f.add('Onzas',{unit:'paquetes',measureQuantity:'1',measureUnit:'oz'});old.validateShopping(h.plain(f.doc));assert.equal(f.doc.items.find(i=>i.id===us).packageUnit,'g');assert.equal(f.doc.items.find(i=>i.id===us).measureInput.unit,'oz');
 const wire=h.plain(f.doc);wire.items.find(i=>i.id===us).packageQuantity=50;assert.equal(m.shoppingEditor(wire.items.find(i=>i.id===us)).measureQuantity,undefined,'stale original measurements must not overwrite edits from an older client');
});
test('U.S. mass and liquid conversions preserve original dimension and do not accept imperial or ambiguous fluid units',()=>{
 for(const [unit,value,base]of [['oz',28.349523125,'g'],['lb',453.59237,'g'],['US fl oz',29.5735295625,'ml'],['US pt',473.176473,'ml'],['US qt',946.352946,'ml'],['US gal',3785.411784,'ml']]){const converted=measure.convertShoppingMeasure(1,unit);assert.equal(converted.quantity,value);assert.equal(converted.unit,base);}
 assert.throws(()=>measure.convertShoppingMeasure(1,'gal'));assert.throws(()=>measure.convertShoppingMeasure(1,'fl oz'));assert.throws(()=>measure.convertShoppingMeasure(1,'imperial gal'));assert.throws(()=>measure.convertShoppingMeasure(1e9,'lb'));
});
test('recommendations need finalized repeated dates, are optional, editable and never write selected or cart data',()=>{
 const f=fixture(),id=f.add('Leche',{favorite:true});assert.equal(r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04').length,0);
 const item=f.doc.items[0];item.selected=false;f.doc.purchases=['2026-11-13','2026-11-20','2026-11-27'].map((date,n)=>({id:'p'+n,date,store:'',items:[{...h.plain(item),selected:true,bought:true,quantity:2}]}));
 const before=JSON.stringify(f.doc),suggestions=r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04');assert.equal(suggestions.length,1);assert.equal(suggestions[0].intervalDays,7);assert.equal(suggestions[0].quantity,2);assert.equal(JSON.stringify(f.doc),before);
 f.op({type:'dismissSuggestion',key:suggestions[0].key});assert.equal(r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04').length,0);
 f.op({type:'preferences',value:{...m.defaultShoppingPreferences(),recommendations:false}});assert.equal(r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04').length,0);assert.equal(f.doc.items[0].selected,false);
});
test('TESO codes have no zero digit and drafts stay private with a precise presentation and max 300 characters',()=>{
 const f=fixture(),id=f.add('Producto',{brand:'Marca',format:'Bolsa'}),item=f.doc.items[0];assert.equal(Array.from({length:89},(_,i)=>i+11).filter(teso.validTesoFoodCode).length,81);
 for(const code of [10,20,90,100,11.5])assert.equal(teso.validTesoFoodCode(code),false);
 assert.throws(()=>teso.makeShoppingTesoDraft(item,11,'x'.repeat(301),'2026-12-04'));const value=teso.makeShoppingTesoDraft(item,11,'Opinión subjetiva','2026-12-04');f.op({type:'tesoDraft',id,value});assert.equal(f.doc.items[0].tesoDraft.code,11);assert.equal(teso.SHOPPING_PUBLIC_RATINGS_AVAILABLE,false);assert.equal(teso.canPrepareShoppingRating('live:BUSINESS'),false);assert.equal(teso.canPrepareShoppingRating('live:USER'),true);
 f.op({type:'tesoDraft',id});assert.equal(f.doc.items[0].tesoDraft,undefined);
});

test('new price observations retain package identity; changing content cannot reuse a differently sized presentation',()=>{
 const f=fixture(),id=f.add('Arroz',{unit:'paquetes',packageQuantity:'500',packageUnit:'g',price:'2,50',pricePerPresentation:true});assert.equal(f.doc.items[0].prices[0].packageQuantity,500);
 f.op({type:'saveItem',draft:{...m.shoppingEditor(f.doc.items[0]),packageQuantity:'1000'}});assert.equal(m.shoppingSubtotal(f.doc.items[0]).amount,undefined);assert.equal(f.doc.items[0].prices.length,1);
 f.op({type:'price',id,value:4,unit:'paquetes',observationId:'new-size-price'});assert.equal(m.shoppingSubtotal(f.doc.items[0]).amount,4);assert.equal(f.doc.items[0].prices[1].packageQuantity,1000);
});
test('a favorite or selected cart without finalized snapshots does not invent a habit, and old brands are not current habits',()=>{
 const f=fixture();f.add('No inferir',{favorite:true});f.doc.items[0].bought=true;assert.equal(r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04').length,0);
 f.doc.items[0].selected=false;f.doc.purchases=['2026-11-13','2026-11-20','2026-11-27'].map((date,n)=>({id:'p'+n,date,store:'',items:[{...h.plain(f.doc.items[0]),brand:'Marca anterior'}]}));f.doc.items[0].brand='Marca nueva';assert.equal(r.shoppingRecommendations([{id:'list',doc:f.doc}],f.doc,'2026-12-04').length,0);
});
