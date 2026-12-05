import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';

const request=(f,products)=>({id:f.model.shoppingId(),operation:{type:'addCatalog',operationId:f.model.shoppingId(),products}});
const rows=f=>f.disk.rows.filter(r=>r.note?.shopping);
const choose=async ui=>{await ui.tap('shopping-orbit-bakery');await ui.tap('shopping-subgroup-0');await ui.tap('shopping-catalog-bakery-Pan común');};

test('create and add share one canonical update; replay does not add another list or increase quantities',async()=>{
 const f=await shoppingFixture();try{
  const creation=request(f,[{name:'Pan común',category:'bakery',quantity:3},{name:'Agua',category:'drinks',quantity:2}]);
  const a=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Semana',creation);
  const b=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Semana',creation);
  assert.equal(a.id,b.id);assert.equal(rows(f).length,1);assert.equal(b.note.shopping.items.length,2);
  assert.equal(b.note.shopping.items[0].quantity,3);assert.equal(b.note.shopping.items[0].selected,true);
  const reopened=await f.api().openShoppingView(f.disk.scope,f.disk.active);
  assert.equal(reopened.entry.id,a.id);assert.equal(reopened.entry.note.shopping.items[0].quantity,3);
 }finally{f.disk.close();}
});

test('invalid selection leaves no empty list; concurrent duplicate confirmations use one stable destination',async()=>{
 const f=await shoppingFixture();try{
  const category=f.model.suggestShoppingCategory('Leche',f.model.emptyShopping());
  await assert.rejects(f.api().createShoppingList(f.disk.scope,f.disk.active,'Fallida',request(f,[{name:'Leche',category,quantity:-1}])));
  assert.equal(rows(f).length,0);
  const creation=request(f,[{name:'Leche',category,quantity:2}]);
  const [a,b]=await Promise.all([f.api().createShoppingList(f.disk.scope,f.disk.active,'Compra',creation),f.api().createShoppingList(f.disk.scope,f.disk.active,'Compra',creation)]);
  assert.equal(a.id,b.id);assert.equal(rows(f).length,1);assert.equal(rows(f)[0].note.shopping.items.length,1);
 }finally{f.disk.close();}
});

test('copying a personal presentation preserves its ID, units, price and source; foreign sources are rejected',async()=>{
 const f=await shoppingFixture();try{
  const source=await f.open();const item=await f.add('Leche propia',{quantity:'2',brand:'Marca de prueba',unit:'litros',price:'1.40',store:'Tienda',customCatalog:true});
  const before=JSON.stringify(rows(f)[0]);
  const creation=request(f,[{id:item.id,name:item.name,category:item.category,sourceListId:source.id,quantity:4}]);
  const row=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Otra compra',creation);
  assert.equal(row.note.shopping.items[0].id,item.id);assert.equal(row.note.shopping.items[0].unit,item.unit);
  assert.equal(JSON.stringify(row.note.shopping.items[0].prices),JSON.stringify(item.prices));assert.equal(row.note.shopping.items[0].quantity,4);
  assert.equal(JSON.stringify(rows(f).find(r=>r.id===source.id)),before);
  const invalid=request(f,[{...creation.operation.products[0],sourceListId:'not-owned'}]);
  await assert.rejects(f.api().createShoppingList(f.disk.scope,f.disk.active,'Ajena',invalid),/cuenta|contexto/);
  assert.equal(rows(f).length,2);
 }finally{f.disk.close();}
});

test('a deleted destination is never restored or overwritten by replay',async()=>{
 const f=await shoppingFixture();try{
  const creation=request(f,[{name:'Agua',category:f.model.suggestShoppingCategory('Agua',f.model.emptyShopping())}]);
  const row=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Archivada',creation);
  await f.api().deleteShoppingList(f.disk.scope,f.disk.active,row.id);
  const before=JSON.stringify(rows(f));
  await assert.rejects(f.api().createShoppingList(f.disk.scope,f.disk.active,'Archivada',creation),/eliminada/);
  assert.equal(JSON.stringify(rows(f)),before);
 }finally{f.disk.close();}
});

test('GUARDAR without a list opens an inline name form; cancel keeps products and quantities without a write',async()=>{
 const f=await shoppingFixture();let ui;try{
  ui=await shoppingUI(f,{startList:false});await choose(ui);await ui.tap('shopping-catalog-bakery-Pan común-plus');await ui.tap('shopping-catalog-bakery-Pan común-plus');await ui.tap('shopping-catalog-save');
  assert.ok(ui.hosts.has('shopping-create-to-save'));assert.equal(rows(f).length,0);
  assert.equal(ui.hosts.get('shopping-create-to-save-confirm').disabled,true);
  await ui.tap('shopping-create-to-save-cancel');assert.equal(rows(f).length,0);
  assert.ok(!ui.hosts.has('shopping-create-to-save'));
  await ui.tap('shopping-catalog-save');
  await ui.run(()=>ui.hosts.get('shopping-create-to-save-name').onChangeText('Pan de la semana'));
  await ui.tap('shopping-create-to-save-confirm');
  assert.equal(rows(f).length,1);assert.equal(rows(f)[0].note.title,'Pan de la semana');
  assert.equal(rows(f)[0].note.shopping.items.length,1);assert.equal(rows(f)[0].note.shopping.items[0].selected,true);assert.equal(rows(f)[0].note.shopping.items[0].quantity,3);
  assert.ok(ui.hosts.has('shopping-seven-orbits'),'successful save returns to the unchanged catalogue landing');
 }finally{await ui?.close();f.disk.close();}
});

test('failure after the canonical commit preserves selection and reuses the saved list on retry',async()=>{
 const f=await shoppingFixture();let ui;try{
  ui=await shoppingUI(f,{startList:false});await choose(ui);await ui.tap('shopping-catalog-save');
  await ui.run(()=>ui.hosts.get('shopping-create-to-save-name').onChangeText('Reintento'));
  const set=f.disk.storage.setItem;let fail=true;
  f.disk.storage.setItem=async(key,value)=>{if(fail&&key.endsWith(':active_list')){fail=false;throw Error('Conexión interrumpida de prueba');}return set(key,value);};
  await ui.tap('shopping-create-to-save-confirm');
  assert.equal(rows(f).length,1);assert.ok(ui.hosts.has('shopping-create-to-save'));
  assert.match(ui.container.textContent,/Conexión interrumpida/);
  await ui.tap('shopping-create-to-save-confirm');
  assert.equal(rows(f).length,1);assert.equal(rows(f)[0].note.shopping.items.length,1);
  assert.ok(ui.hosts.has('shopping-seven-orbits'));assert.ok(!ui.hosts.has('shopping-create-to-save'));
 }finally{await ui?.close();f.disk.close();}
});
