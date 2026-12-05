import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';

const pan='shopping-catalog-bakery-Pan común',baguette='shopping-catalog-bakery-Baguette';
const products=async ui=>{await ui.tap('shopping-orbit-bakery');await ui.tap('shopping-subgroup-0');};
const prepare=async ui=>{
  await products(ui);await ui.tap(pan);await ui.tap(baguette);
  await ui.tap(pan+'-plus');await ui.tap(pan+'-plus');await ui.tap(baguette+'-plus');
};
const assertPrepared=ui=>{
  assert.equal(ui.hosts.get(pan).accessibilityState.checked,true);assert.equal(ui.hosts.get(baguette).accessibilityState.checked,true);
  assert.equal(ui.hosts.get(pan+'-quantity-value').children,3);assert.equal(ui.hosts.get(baguette+'-quantity-value').children,2);
};
const home=async ui=>{await ui.tap('shopping-back');await ui.tap('shopping-back');assert.ok(ui.hosts.has('shopping-seven-orbits'));};
const cancel=ui=>ui.run(()=>ui.alerts.at(-1).buttons.find(button=>button.style==='cancel').onPress?.());
const discard=ui=>ui.run(()=>ui.alerts.at(-1).buttons.find(button=>button.text==='DESCARTAR').onPress());
const closed=ui=>ui.calls.filter(call=>call[0]==='close').length;
test('catalog Back keeps both quantities, orbit Lista requires a decision, save survives closing and reopening',async()=>{
  const f=await shoppingFixture();let ui;try{
    await f.open();ui=await shoppingUI(f,{startList:false});await prepare(ui);
    await ui.tap('shopping-back');assert.equal(ui.alerts.length,0);assert.ok(ui.hosts.has('shopping-catalog-save'));
    await ui.tap('shopping-subgroup-0');assertPrepared(ui);
    await home(ui);await ui.tap('shopping-list');
    assert.match(ui.alerts.at(-1).message,/todavía no/);assert.equal(closed(ui),0);assert.equal(f.doc().items.length,0);
    assert.ok(ui.hosts.has('shopping-seven-orbits'));await cancel(ui);
    await products(ui);assertPrepared(ui);await ui.tap('shopping-catalog-save');await ui.idle();
    assert.deepEqual(f.doc().items.map(item=>[item.name,item.quantity]),[['Pan común',3],['Baguette',2]]);
    const alertCount=ui.alerts.length;await ui.tap('shopping-list');await ui.tap('shopping-back');assert.equal(closed(ui),0);assert.ok(ui.hosts.has('shopping-seven-orbits'));assert.equal(ui.alerts.length,alertCount);await ui.tap('shopping-close');assert.equal(closed(ui),1);
    await ui.render({visible:false});await ui.render({visible:true});await ui.tap('shopping-list');
    assert.deepEqual(f.doc().items.map(item=>[item.name,item.quantity]),[['Pan común',3],['Baguette',2]]);
    assert.ok(ui.hosts.has('shopping-item-'+f.doc().items[0].id));
  }finally{await ui?.close();f.disk.close();}
});
test('Mis listas cannot drop pending products or retarget them to another list without explicit discard',async()=>{
  const f=await shoppingFixture();let ui;try{
    const origin=await f.open(),other=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Viaje');
    await f.api().openShoppingNote(f.disk.scope,f.disk.active,origin.id);
    await f.open();ui=await shoppingUI(f,{startList:false});await prepare(ui);await home(ui);
    await ui.tap('shopping-manage-lists');assert.match(ui.alerts.at(-1).message,/todavía no/);
    assert.equal(ui.hosts.has('shopping-list-select-'+other.id),false);assert.equal(closed(ui),0);await cancel(ui);
    await products(ui);assertPrepared(ui);await home(ui);await ui.tap('shopping-manage-lists');await discard(ui);await ui.idle();
    assert.ok(ui.hosts.has('shopping-list-select-'+other.id));await ui.tap('shopping-list-select-'+other.id);
    await ui.tap('shopping-add');await products(ui);
    assert.equal(ui.hosts.get(pan).accessibilityState.checked,false);assert.equal(ui.hosts.get(baguette).accessibilityState.checked,false);
    assert.equal(f.disk.rows.find(row=>row.id===origin.id).note.shopping.items.length,0);
    assert.equal(f.disk.rows.find(row=>row.id===other.id).note.shopping.items.length,0);
    await ui.tap('shopping-close');assert.equal(closed(ui),1);await ui.render({visible:false});await ui.render({visible:true});await products(ui);
    assert.equal(ui.hosts.get(pan).accessibilityState.checked,false);assert.equal(ui.hosts.get(baguette).accessibilityState.checked,false);
    assert.equal((await f.open()).id,other.id);
  }finally{await ui?.close();f.disk.close();}
});
test('a selection followed immediately by close is protected before React renders the new checkbox',async()=>{
  const f=await shoppingFixture();let ui;try{
    await f.open();ui=await shoppingUI(f,{startList:false});await products(ui);
    await ui.run(()=>{ui.hosts.get(pan).onPress();ui.hosts.get('shopping-close').onPress();});
    assert.equal(closed(ui),0);assert.match(ui.alerts.at(-1).message,/todavía no/);await cancel(ui);
    assert.equal(ui.hosts.get(pan).accessibilityState.checked,true);assert.equal(f.doc().items.length,0);
    await ui.tap('shopping-catalog-save');await ui.idle();assert.equal(f.doc().items.length,1);assert.equal(f.doc().items[0].name,'Pan común');
  }finally{await ui?.close();f.disk.close();}
});
