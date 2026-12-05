import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const h=createRequire(import.meta.url)('./helpers/unified-note-fixture.cjs'),m=h.load('lib/shoppingNote.ts'),t=h.load('lib/shoppingTeso.ts'),taxonomy=h.load('lib/shoppingTaxonomy.ts',{'./shoppingNote':m}),commands=h.load('lib/shoppingExperience.ts',{'./shoppingNote':m,'./shoppingTaxonomy':taxonomy});

test('public rating preview is minimized, explicit and consumer-only; directory search never uses a private shopping list',()=>{
 let doc=m.emptyShopping(),draft={...m.shoppingEditor(),name:'Producto sintético',brand:'Marca',format:'Bolsa',favorite:true};doc=m.applyShoppingOperation(doc,{type:'saveItem',draft,operationId:'seed'});const rating=t.makeShoppingTesoDraft(doc.items[0],23,'Opinión subjetiva','2026-12-04'),ref={canonicalProductId:'canonical-test',presentationId:'presentation-test'};
 for(const actor of ['business','brand','store','admin'])assert.throws(()=>t.previewShoppingTesoPublicDraft(rating,ref,actor,true));assert.throws(()=>t.previewShoppingTesoPublicDraft(rating,ref,'consumer',false));
 const preview=t.previewShoppingTesoPublicDraft({...rating,budget:100,coordinates:{x:1},ownerUserId:'private',favorite:true},ref,'consumer',true);for(const field of ['itemId','budget','coordinates','ownerUserId','favorite','listId'])assert.equal(field in preview,false);
 const records=[{ratingId:'rating-test',canonicalProductId:ref.canonicalProductId,presentationId:ref.presentationId,name:'Producto sintético',brand:'Marca',format:'Bolsa',code:23,comment:'Opinión',date:'2026-12-04',validRatingsCount:1,insufficientData:true,ownerUserId:'private',listId:'private'}];
 const result=t.filterShoppingTesoDirectory(records,{text:'sintetico',brand:'Marca',format:'Bolsa',code:23});assert.equal(result.length,1);assert.equal('ownerUserId' in result[0],false);assert.equal('listId' in result[0],false);assert.equal(t.filterShoppingTesoDirectory(records,{code:24}).length,0);assert.throws(()=>t.filterShoppingTesoDirectory(records,{code:20}));assert.equal(t.SHOPPING_PUBLIC_RATINGS_AVAILABLE,false);
});
test('native directory component searches supplied synthetic public records and stays explicitly unavailable in the app default',async()=>{
 const hosts=new Map(),React=h.React;
 const host=tag=>props=>{if(props.testID)hosts.set(props.testID,props);return React.createElement(tag,{},tag==='input'?null:props.children);};
 const native={View:host('div'),Text:host('span'),TextInput:host('input'),StyleSheet:{create:x=>x}},button=host('button');
 const component=h.load('components/notes/ShoppingTesoDirectory.tsx',{'react-native':native,'@/components/ui/GoPressable':{GoPressable:button},'@/lib/shoppingTeso':t}).ShoppingTesoDirectory;
 const element=h.document.createElement('div'),root=h.createRoot(element);try{
  await h.settle(()=>root.render(React.createElement(component,{})));assert.ok(hosts.has('shopping-rating-directory-pending'));assert.equal(hosts.has('shopping-rating-search-submit'),false);hosts.clear();
  const records=[{ratingId:'test',canonicalProductId:'cp',presentationId:'pres',name:'Limones sintéticos',brand:'Marca ficticia',format:'Bolsa',code:11,comment:'Opinión ficticia',date:'2026-12-04',validRatingsCount:1,insufficientData:true}];
  await h.settle(()=>root.render(React.createElement(component,{available:true,records})));await h.settle(()=>hosts.get('shopping-rating-search').onChangeText('limones'));await h.settle(()=>hosts.get('shopping-rating-code').onChangeText('11'));await h.settle(()=>hosts.get('shopping-rating-search-submit').onPress());assert.match(element.textContent,/Limones sintéticos/);assert.match(element.textContent,/Valoraciones insuficientes/);assert.match(element.textContent,/no certificación/);
 }finally{await h.settle(()=>root.unmount());}
});
test('local GO queries read the same budget, favorite and price records and prepare list navigation without a write',()=>{
 let doc=m.emptyShopping();const draft={...m.shoppingEditor(),name:'Arroz',favorite:true,price:'2,50',pricePerPresentation:true};doc=m.applyShoppingOperation(doc,{type:'saveItem',draft,operationId:'add'});doc=m.applyShoppingOperation(doc,{type:'budget',value:{amount:10,currency:'EUR'},operationId:'budget'});const before=JSON.stringify(doc);
 assert.match(commands.shoppingCommand(doc,'presupuesto').message,/10,00 EUR/);assert.match(commands.shoppingCommand(doc,'mis favoritos').message,/Arroz/);assert.match(commands.shoppingCommand(doc,'precio de arroz').message,/2,50 EUR/);assert.equal(commands.shoppingCommand(doc,'cambia de lista a Semanal').switchListName,'Semanal');assert.equal(commands.shoppingCommand(doc,'prepara la próxima compra').suggestions,true);assert.equal(JSON.stringify(doc),before);
});
