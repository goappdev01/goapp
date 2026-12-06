import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickupUI} from './helpers/pickup-fixture.mjs';
import {business} from '../../api-server/tests/helpers/pickup-fixture.mjs';
const restaurant=()=>{const b=business();b.name='SYNTHETIC RESTAURANT';b.config.categories=['restaurante'];b.config.freeText=false;b.products[0]={...b.products[0],unit:'unit',title:'SYNTHETIC DISH',description:'Synthetic description',priceMinor:850};return b;};
test('restaurant scope opens its single branch directly with no food categories, table or professional',async()=>{
 const f=await pickupUI({businessFixture:restaurant(),screenProps:{businessScope:'synthetic-shop'}});try{
  assert.ok(f.get('pickup-product-fish'));assert.equal(f.visible().filter(p=>p.testID?.startsWith('pickup-category-')).length,0);
  assert.doesNotMatch(f.container.textContent,/Comensales|Profesional|Reserva de mesa/);
  await f.press('pickup-product-fish');await f.input('pickup-line-quantity-'+f.visible().find(p=>p.testID?.startsWith('pickup-line-quantity-')).testID.replace('pickup-line-quantity-',''),'2');
  await f.input('Fecha de recogida','2026-12-05');await f.input('Desde','11:00');await f.input('Hasta','11:30');await f.press('pickup-review');
  assert.match(f.container.textContent,/17,00/);assert.match(f.container.textContent,/Pago en el establecimiento/);assert.equal(f.calls.send,0);
  await f.press('pickup-confirm');assert.equal(f.calls.send,1);const o=f.engine.state.orders[0];assert.equal(o.status,'pending');assert.equal(o.lines[0].estimateMinor,1700);assert.equal(o.totalMinor,null);assert.equal(o.payment,'at_pickup');
  for(const key of ['staffId','tableId','partySize','serviceId'])assert.equal(key in o,false);
 }finally{await f.close();}
});
test('scoped views do not show another business and Back returns without sending',async()=>{
 const f=await pickupUI({businessFixture:restaurant(),screenProps:{businessScope:'another-shop'}});try{
  assert.equal(f.visible().filter(p=>p.testID?.startsWith('pickup-product-')||p.testID?.startsWith('pickup-business-')).length,0);assert.equal(f.calls.send,0);
 }finally{await f.close();}
 const own=await pickupUI({businessFixture:restaurant(),screenProps:{businessScope:'synthetic-shop'}});try{await own.press('pickup-back');assert.equal(own.calls.back,1);assert.equal(own.calls.send,0);}finally{await own.close();}
});

const review=async f=>{
 await f.press('pickup-product-fish');await f.input('Fecha de recogida','2026-12-05');
 await f.input('Desde','11:00');await f.input('Hasta','11:30');await f.press('pickup-review');
};
test('shared close delegates to contextual Back: review returns to editing and the draft is retained',async()=>{
 const f=await pickupUI({businessFixture:restaurant(),screenProps:{businessScope:'synthetic-shop'}});try{
  await review(f);assert.equal(f.get('pickup-close-surface').enabled,true);
  await f.settle(()=>f.get('pickup-close-surface').onClose());assert.ok(f.get('pickup-review'));
  assert.equal(f.calls.back,0);assert.equal(f.calls.close,0);assert.equal(f.calls.send,0);
  await f.settle(()=>f.get('pickup-close-surface').onClose());assert.equal(f.calls.back,1);
  assert.equal(f.calls.close,0);assert.ok([...f.disk.values()].some(value=>value.includes('SYNTHETIC DISH')));
 }finally{await f.close();}
});
test('shared close is disabled during an uncertain send and cannot bypass its existing busy guard',async()=>{
 const f=await pickupUI({businessFixture:restaurant(),screenProps:{businessScope:'synthetic-shop'}});let release;
 try{
  await review(f);const send=f.api.send;f.api.send=operation=>new Promise(resolve=>{release=async()=>resolve(await send(operation));});
  let pending;await f.settle(()=>{pending=f.get('pickup-confirm').onPress();});
  assert.equal(f.get('pickup-close-surface').enabled,false);
  await f.settle(()=>f.get('pickup-close-surface').onClose());assert.equal(f.calls.back,0);assert.equal(f.calls.close,0);
  await f.settle(async()=>{await release();await pending;});assert.equal(f.calls.send,1);
  assert.equal(f.get('pickup-close-surface').enabled,true);assert.equal(f.engine.state.orders.length,1);
 }finally{await f.close();}
});
