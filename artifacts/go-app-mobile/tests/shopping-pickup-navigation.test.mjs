import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';
const change=(ui,id,value)=>ui.run(()=>ui.hosts.get(id).onChangeText(value));
const fill=async ui=>{await change(ui,'pickup-date','2026-12-10');await change(ui,'pickup-window-from','10:00');await change(ui,'pickup-window-to','11:00');await change(ui,'pickup-budget','25,50');await change(ui,'pickup-notes','Observación de prueba');};
async function setup(options={}){const f=await shoppingFixture();await f.open();await f.add('Manzanas',{quantity:'2',unit:'kg'});const ui=await shoppingUI(f,{pickupPreview:true,nativeNavigation:true,...options});return{f,ui};}

test('real shopping entry → selection → merchant → edit → review uses shared engine and never writes/sends',async()=>{
 const {f,ui}=await setup();try{
  const before=JSON.stringify(f.disk.rows),writes=f.disk.writes.length,item=f.doc().items[0];
  assert.ok(ui.hosts.has('shopping-pickup-open'));await ui.tap('shopping-pickup-open');assert.ok(ui.hosts.has('shopping-pickup-preview'));
  await ui.tap('shopping-pickup-select-'+item.id);await ui.tap('shopping-pickup-continue');await ui.tap('pickup-business-preview-food-shop-preview-food-shop-branch');
  const quantity=[...ui.hosts.keys()].find(id=>id.startsWith('pickup-line-quantity-'));assert.ok(quantity);await change(ui,quantity,'3');
  const preparation=[...ui.hosts.keys()].find(id=>id.startsWith('pickup-line-preparation-'));await change(ui,preparation,'Preparación de prueba');
  await fill(ui);await ui.tap('pickup-review');assert.match(ui.container.textContent,/3 kg/);assert.match(ui.container.textContent,/Preparación de prueba/);assert.match(ui.container.textContent,/25,50/);
  assert.match(ui.container.textContent,/Terminar revisión/);await ui.tap('pickup-confirm');assert.match(ui.container.textContent,/No se ha enviado ningún encargo/);assert.doesNotMatch(ui.container.textContent,/Encargo enviado|Reserva confirmada/);
  assert.equal(JSON.stringify(f.disk.rows),before);assert.equal(f.disk.writes.length,writes);assert.equal(ui.calls.filter(c=>c[0]==='pickup-network').length,0);
  await ui.tap('pickup-back');assert.ok(ui.hosts.has('pickup-date'));await ui.tap('pickup-back');await ui.tap('pickup-back');await ui.tap('shopping-pickup-back');assert.ok(ui.hosts.has('shopping-list-viewport'));assert.equal(ui.calls.filter(c=>c[0]==='close').length,0);
 }finally{await ui.close();}
});
test('synthetic sample products live only in the rehearsal, no list mutation on back/close',async()=>{
 const {f,ui}=await setup();try{const before=JSON.stringify(f.disk.rows),writes=f.disk.writes.length;await ui.tap('shopping-pickup-open');await ui.tap('shopping-pickup-sample-items');await ui.tap('shopping-pickup-select-all');await ui.tap('shopping-pickup-continue');await ui.tap('pickup-business-preview-market-preview-market-branch');await fill(ui);await ui.tap('pickup-review');assert.match(ui.container.textContent,/Manzanas de prueba/);assert.match(ui.container.textContent,/Pan de prueba/);await ui.tap('pickup-close');assert.equal(ui.calls.filter(c=>c[0]==='close').length,1);assert.equal(JSON.stringify(f.disk.rows),before);assert.equal(f.disk.writes.length,writes);}finally{await ui.close();}
});
test('a concurrent source change invalidates review and keeps the original list change intact',async()=>{
 const {f,ui}=await setup();try{const item=f.doc().items[0];await ui.tap('shopping-pickup-open');await ui.tap('shopping-pickup-select-all');await ui.tap('shopping-pickup-continue');await ui.tap('pickup-business-preview-food-shop-preview-food-shop-branch');await fill(ui);await ui.run(()=>f.run({type:'quantity',id:item.id,value:5}));await ui.idle();await ui.tap('pickup-review');assert.match(ui.container.textContent,/ha cambiado desde la revisión/);assert.equal(f.doc().items[0].quantity,5);assert.equal(ui.calls.filter(c=>c[0]==='pickup-network').length,0);}finally{await ui.close();}
});
for(const handedness of ['left','right'])test('both common floating actions retain their role in '+handedness+' mode',async()=>{
 const {f,ui}=await setup({handedness});try{await ui.tap('shopping-pickup-open');assert.ok(ui.hosts.has('shopping-pickup-back'));assert.ok(ui.hosts.has('shopping-pickup-close'));await ui.tap('shopping-pickup-select-all');await ui.tap('shopping-pickup-continue');await ui.tap('pickup-back');assert.ok(ui.hosts.has('shopping-pickup-selection'));await ui.tap('shopping-pickup-close');assert.equal(ui.calls.filter(c=>c[0]==='close').length,1);}finally{await ui.close();}
});

test('an empty existing list can rehearse with synthetic products without adding anything to that list',async()=>{const f=await shoppingFixture();await f.open();const ui=await shoppingUI(f,{pickupPreview:true,nativeNavigation:true});try{const before=JSON.stringify(f.disk.rows),writes=f.disk.writes.length;await ui.tap('shopping-pickup-open');await ui.tap('shopping-pickup-sample-items');await ui.tap('shopping-pickup-select-all');await ui.tap('shopping-pickup-continue');await ui.tap('pickup-business-preview-food-shop-preview-food-shop-branch');await fill(ui);await ui.tap('pickup-review');assert.match(ui.container.textContent,/Pan de prueba/);assert.equal(JSON.stringify(f.disk.rows),before);assert.equal(f.disk.writes.length,writes);}finally{await ui.close();}});
