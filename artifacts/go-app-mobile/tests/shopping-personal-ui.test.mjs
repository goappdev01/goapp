import test from 'node:test';import assert from 'node:assert/strict';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';

for(const handedness of ['left','right'])test('native purchase flow finalizes seven of ten together, preserves pending and favorites, and reopens the declared ticket: '+handedness,async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const products=[];for(let i=0;i<10;i++)products.push(await f.add('Compra '+i,{favorite:i%2===0,price:'2,50',pricePerPresentation:true}));
  ui=await shoppingUI(f,{handedness,width:handedness==='left'?320:768});
  await ui.tap('shopping-more');await ui.tap('shopping-preferences');await ui.run(()=>ui.hosts.get('shopping-budget-input').onChangeText('100'));await ui.tap('shopping-budget-save');assert.equal(f.doc().budget.amount,100);await ui.tap('shopping-back');
  for(const p of products.slice(0,8))await ui.tap('shopping-bought-'+p.id);
  await ui.tap('shopping-bought-'+products[7].id);await ui.tap('shopping-plus-'+products[0].id);assert.equal(f.doc().items[0].quantity,2);
  assert.ok(ui.hosts.has('shopping-budget-summary'));await ui.tap('shopping-finish');assert.ok(ui.hosts.has('shopping-personal-finish'));
  await ui.run(()=>ui.hosts.get('shopping-ticket-input').onChangeText('19,20'));await ui.tap('shopping-finish-confirm');
  assert.equal(f.doc().purchases.length,1);assert.equal(f.doc().purchases[0].items.length,7);assert.equal(f.doc().purchases[0].estimatedTotals.EUR,20);assert.equal(f.doc().purchases[0].receipt.amount,19.2);assert.equal(f.doc().items.filter(i=>i.selected&&!i.bought).length,3);assert.equal(f.doc().items.filter(i=>i.favorite).length,5);
  assert.equal(ui.hosts.has('shopping-finish'),false);await ui.tap('shopping-more');await ui.tap('shopping-history');assert.match(ui.container.textContent,/Ticket declarado: 19,20/);assert.match(ui.container.textContent,/Subtotal estimado: 20,00/);
  const saved=JSON.stringify(f.doc());await ui.close();ui=null;await f.disk.reopen();await f.open();assert.equal(JSON.stringify(f.doc()),saved);
 }finally{await ui?.close();f.disk.close();}
});
test('native finalization works with no price, store, budget or ticket; cancel does not write',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Sin datos opcionales');ui=await shoppingUI(f);await ui.tap('shopping-bought-'+p.id);const before=f.disk.writes;await ui.tap('shopping-finish');await ui.tap('shopping-finish-cancel');assert.equal(f.disk.writes,before);assert.equal(f.doc().purchases,undefined);
  await ui.tap('shopping-finish');await ui.tap('shopping-finish-confirm');assert.equal(f.doc().purchases.length,1);assert.equal(f.doc().purchases[0].items.length,1);assert.equal(f.doc().purchases[0].receipt,undefined);assert.equal(f.doc().items.length,1);assert.equal(f.doc().items[0].selected,false);
 }finally{await ui?.close();f.disk.close();}
});
test('a failed finalization preserves the green selection and a safe retry saves one purchase',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Conservado',{favorite:true});ui=await shoppingUI(f);await ui.tap('shopping-bought-'+p.id);await ui.tap('shopping-finish');f.disk.failWrite(true);await ui.tap('shopping-finish-confirm');assert.equal(f.doc().purchases,undefined);assert.equal(f.doc().items[0].bought,true);assert.ok(ui.hosts.has('shopping-finish-confirm'));assert.match(ui.container.textContent,/guardar|disco/i);f.disk.failWrite(false);await ui.tap('shopping-finish-confirm');assert.equal(f.doc().purchases.length,1);assert.equal(f.doc().items[0].favorite,true);
 }finally{await ui?.close();f.disk.close();}
});
test('preferences and favorite changes use the same atomic owner-scoped store and new lists inherit preferences',async()=>{
 const f=await shoppingFixture();try{
  const first=await f.open(),p=await f.add('Compartido',{favorite:true,price:'3',pricePerPresentation:true}),api=f.api(),second=await api.createShoppingList(f.disk.scope,f.disk.active,'Otra');
  await api.runShoppingOperation(f.disk.scope,f.disk.active,{type:'addCatalog',operationId:'copy',products:[{id:p.id,name:p.name,category:p.category,sourceListId:first.id,quantity:4}]},second.id);
  await api.runShoppingOperation(f.disk.scope,f.disk.active,{type:'favorite',id:p.id,value:false,operationId:'unfavorite'},second.id);
  for(const row of f.disk.rows.filter(r=>r.note?.shopping))assert.equal(row.note.shopping.items[0].favorite,false);
  await api.runShoppingOperation(f.disk.scope,f.disk.active,{type:'preferences',operationId:'pref',value:{updatePrices:true,recommendations:false,measureSystem:'us'}},second.id);
  const third=await api.createShoppingList(f.disk.scope,f.disk.active,'Nueva');assert.equal(third.note.shopping.preferences.updatePrices,true);assert.equal(third.note.shopping.budget,undefined);
  const rows=f.disk.rows.filter(r=>r.note?.shopping);assert.equal(rows.find(r=>r.id===first.id).note.shopping.items[0].quantity,1);assert.equal(rows.find(r=>r.id===second.id).note.shopping.items[0].quantity,4);assert.equal(rows.find(r=>r.id===first.id).note.shopping.items[0].prices.length,1);
  await f.disk.reopen();const reopen=await f.api().openShoppingNote(f.disk.scope,f.disk.active);assert.equal(reopen.id,third.id);assert.equal(reopen.note.shopping.preferences.recommendations,false);
 }finally{f.disk.close();}
});
test('native preferences suppress price invitations when off, and optional measurements and TESO drafts remain editable',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Arroz',{unit:'paquetes',quantity:'3',price:'2,50',pricePerPresentation:true,measureQuantity:'500',measureUnit:'g'});ui=await shoppingUI(f);
  await ui.tap('shopping-bought-'+p.id);assert.equal(ui.hosts.has('shopping-price-invitation-'+p.id),false);await ui.tap('shopping-more');await ui.tap('shopping-preferences');await ui.tap('shopping-pref-prices');await ui.tap('shopping-back');assert.ok(ui.hosts.has('shopping-price-invitation-'+p.id));
  await ui.run(()=>ui.hosts.get('shopping-details-'+p.id).onLongPress());assert.match(ui.hosts.get('shopping-total-content-'+p.id).children.join(''),/1\.?500 g/);await ui.tap('shopping-rating-'+p.id);await ui.run(()=>ui.hosts.get('shopping-rating-comment').onChangeText('Opinión propia'));await ui.tap('shopping-teso-tens-2');await ui.tap('shopping-teso-units-3');await ui.tap('shopping-rating-review');assert.match(String(ui.hosts.get('shopping-rating-preview').children),/23/);await ui.tap('shopping-rating-save');assert.equal(f.doc().items[0].tesoDraft.code,23);assert.equal(f.doc().items[0].tesoDraft.comment,'Opinión propia');assert.match(ui.container.textContent,/Borrador privado guardado/);assert.equal(ui.hosts.has('shopping-rating-publish'),false);
 }finally{await ui?.close();f.disk.close();}
});
test('native suggestions accept an editable count from finalized history without duplicating product identity',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Habitual',{favorite:true});
  const row=f.disk.rows.find(r=>r.note?.shopping),today=new Date(),date=n=>new Date(Date.UTC(today.getFullYear(),today.getMonth(),today.getDate()-n)).toISOString().slice(0,10);
  const next=JSON.parse(JSON.stringify(row));next.note.shopping.items[0].selected=false;next.note.shopping.purchases=[21,14,7].map((days,i)=>({id:'history-'+i,date:date(days),store:'',items:[{...next.note.shopping.items[0],selected:true,bought:true,quantity:2}]}));await f.disk.store.commitGoLogSnapshot([row],[next]);
  ui=await shoppingUI(f);await ui.tap('shopping-more');await ui.tap('shopping-suggestions');assert.ok(ui.hosts.has('shopping-suggestion-add-'+p.id));await ui.run(()=>ui.hosts.get('shopping-suggestion-quantity-'+p.id).onChangeText('3'));await ui.tap('shopping-suggestion-add-'+p.id);assert.equal(f.doc().items.length,1);assert.equal(f.doc().items[0].quantity,3);assert.equal(f.doc().items[0].selected,true);assert.equal(f.doc().items[0].bought,false);
 }finally{await ui?.close();f.disk.close();}
});

test('a failure after committing finalization can be cancelled and rechecked without a second purchase',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Una sola compra',{price:'3',pricePerPresentation:true});ui=await shoppingUI(f);await ui.tap('shopping-bought-'+p.id);await ui.tap('shopping-finish');await ui.run(()=>ui.hosts.get('shopping-ticket-input').onChangeText('2,90'));
  const read=f.disk.storage.getItem;let fail=true;f.disk.storage.getItem=async key=>{const value=await read(key);if(fail&&key==='go_log_v1'&&value&&JSON.parse(value).some(r=>r.note?.shopping?.purchases?.length)){fail=false;throw Error('Interrupción después de guardar');}return value;};
  await ui.tap('shopping-finish-confirm');assert.equal(f.doc().purchases.length,1);assert.ok(ui.hosts.has('shopping-finish-confirm'));await ui.tap('shopping-finish-cancel');assert.ok(ui.hosts.has('shopping-finish'));await ui.tap('shopping-finish');await ui.tap('shopping-finish-confirm');assert.equal(f.doc().purchases.length,1);assert.equal(f.doc().purchases[0].receipt.amount,2.9);assert.equal(ui.hosts.has('shopping-personal-finish'),false);
 }finally{await ui?.close();f.disk.close();}
});
test('native optional details save a U.S. measure in compatible metric fields and recover the original input',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();const p=await f.add('Envase americano',{unit:'paquetes',quantity:'3'});ui=await shoppingUI(f);await ui.tap('shopping-edit-'+p.id);await ui.tap('shopping-editor-details');await ui.run(()=>ui.hosts.get('shopping-measure-quantity').onChangeText('1'));await ui.tap('shopping-measure-unit-US gal');await ui.idle();await ui.tap('shopping-save');assert.equal(f.doc().items[0].packageUnit,'ml');assert.equal(f.doc().items[0].packageQuantity,3785.411784);assert.equal(f.doc().items[0].measureInput.unit,'US gal');assert.equal(f.doc().items[0].quantity,3);
  await ui.tap('shopping-edit-'+p.id);await ui.tap('shopping-editor-details');assert.equal(ui.hosts.get('shopping-measure-quantity').value,'1');assert.equal(f.doc().items[0].unit,'paquetes');
 }finally{await ui?.close();f.disk.close();}
});

test('new private prices are reusable across existing lists without changing their quantities or chosen observations',async()=>{
 const f=await shoppingFixture();try{
  const first=await f.open(),p=await f.add('Precio compartido',{price:'2,50',pricePerPresentation:true}),api=f.api(),second=await api.createShoppingList(f.disk.scope,f.disk.active,'Otra compra');await api.runShoppingOperation(f.disk.scope,f.disk.active,{type:'addCatalog',operationId:'copy-price',products:[{id:p.id,name:p.name,category:p.category,sourceListId:first.id,quantity:4}]},second.id);
  const oldChoice=f.disk.rows.find(r=>r.id===first.id).note.shopping.items[0].selectedPriceId;await api.runShoppingOperation(f.disk.scope,f.disk.active,{type:'price',id:p.id,value:3,unit:p.unit,observationId:'shared-observation',operationId:'new-observation'},second.id);
  const a=f.disk.rows.find(r=>r.id===first.id).note.shopping.items[0],b=f.disk.rows.find(r=>r.id===second.id).note.shopping.items[0];assert.equal(a.quantity,1);assert.equal(b.quantity,4);assert.equal(a.prices.length,2);assert.equal(b.prices.length,2);assert.equal(a.selectedPriceId,oldChoice);assert.equal(b.selectedPriceId,'shared-observation');assert.equal(a.prices[1].store,b.prices[1].store);assert.equal(a.prices[1].origin,'user');
 }finally{f.disk.close();}
});

test('native favorites from another list can be selected together, adjusted and saved with one stable identity per product',async()=>{
 const f=await shoppingFixture();let ui;try{
  const source=await f.open(),a=await f.add('Favorito de casa',{favorite:true,quantity:'3',price:'2,50',pricePerPresentation:true}),b=await f.add('Segundo favorito',{favorite:true}),api=f.api(),target=await api.createShoppingList(f.disk.scope,f.disk.active,'Celebración');
  ui=await shoppingUI(f);await ui.tap('shopping-more');await ui.tap('shopping-favorites');assert.ok(ui.hosts.has('shopping-favorite-item-'+a.id));assert.doesNotMatch(ui.container.textContent,/Aún no tienes favoritos/);await ui.tap('shopping-favorites-all');assert.equal(f.doc().items.length,0);await ui.run(()=>ui.alerts.at(-1).buttons.find(x=>x.text==='SELECCIONAR').onPress());await ui.tap('shopping-favorite-item-'+a.id+'-plus');await ui.tap('shopping-catalog-save');assert.ok(ui.hosts.has('shopping-seven-orbits'));
  const saved=f.disk.rows.find(r=>r.id===target.id).note.shopping;assert.equal(saved.items.length,2);assert.equal(saved.items.find(i=>i.id===a.id).quantity,2);assert.equal(saved.items.find(i=>i.id===a.id).prices[0].price,2.5);assert.equal(saved.items.find(i=>i.id===b.id).selected,true);assert.equal(f.disk.rows.find(r=>r.id===source.id).note.shopping.items[0].quantity,3);
  await ui.tap('shopping-list');await ui.tap('shopping-more');await ui.tap('shopping-favorites');await ui.tap('shopping-favorites-all');await ui.run(()=>ui.alerts.at(-1).buttons.find(x=>x.text==='SELECCIONAR').onPress());assert.equal(saved.items.length,2);assert.equal(f.doc().items.length,2);
 }finally{await ui?.close();f.disk.close();}
});

test('native comparison shows partial private baskets and existing GO commands navigate only an unambiguous owned list',async()=>{
 const f=await shoppingFixture();let ui;try{
  const first=await f.open();await f.run({type:'store',value:'Tienda A'});const p=await f.add('Producto comparado',{price:'2',pricePerPresentation:true,store:'Tienda A'});await f.run({type:'store',value:'Tienda B'});await f.run({type:'price',id:p.id,value:3,unit:p.unit,observationId:'price-b'});await f.add('Sin precio');const second=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Otra compra');await f.api().chooseShoppingList(f.disk.scope,f.disk.active,first.id);
  ui=await shoppingUI(f);await ui.tap('shopping-more');await ui.tap('shopping-compare');assert.ok(ui.hosts.has('shopping-comparison-Tienda A'));assert.ok(ui.hosts.has('shopping-comparison-Tienda B'));assert.match(ui.container.textContent,/1 de 2 productos con precio/);assert.match(ui.container.textContent,/No es una cesta completa/);assert.doesNotMatch(ui.container.textContent,/más barat/);await ui.tap('shopping-back');await ui.tap('shopping-go');await ui.run(()=>ui.hosts.get('shopping-command').onChangeText('cambia de lista a Otra compra'));await ui.tap('shopping-command-send');assert.equal((await f.open()).id,second.id);assert.equal(f.doc().items.length,0);
 }finally{await ui?.close();f.disk.close();}
});

test('business scope can consult the pending directory but cannot write even a private TESO draft',async()=>{
 const f=await shoppingFixture();let ui;try{
  f.disk.scope.context='demo:BUSINESS:synthetic';await f.open();const p=await f.add('Producto de empresa');ui=await shoppingUI(f,{goView:{view:'BUSINESS',isAdminView:false}});await ui.run(()=>ui.hosts.get('shopping-details-'+p.id).onLongPress());await ui.tap('shopping-rating-'+p.id);assert.match(ui.container.textContent,/empresas solo pueden consultar/);assert.equal(ui.hosts.has('shopping-rating-review'),false);assert.equal(ui.hosts.has('shopping-rating-save'),false);await ui.tap('shopping-rating-directory');assert.ok(ui.hosts.has('shopping-rating-directory-pending'));const before=JSON.stringify(f.disk.rows);await assert.rejects(f.run({type:'tesoDraft',id:p.id,value:{}}),/empresas solo pueden consultar/);assert.equal(JSON.stringify(f.disk.rows),before);
 }finally{await ui?.close();f.disk.close();}
});
