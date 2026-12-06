import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickupUI} from './helpers/pickup-fixture.mjs';
import {business} from '../../api-server/tests/helpers/pickup-fixture.mjs';

test('pickup reuses the actual catalogue selector, passes quantity/date/options and blocks incomplete choices',async()=>{
 const b=business();b.products[0]={...b.products[0],unit:'unit',requiresQuote:true};b.config.freeText=false;
 const calls=[];
 const quote=async(businessId,line,startsAt)=>{
  calls.push({businessId,line:structuredClone(line),startsAt});
  const selected=line.selectedAssociationIds.includes('extra');
  return{version:1,businessId,rootIds:[line.productId],selectedAssociationIds:line.selectedAssociationIds,
   editorOfferMembershipIds:[],lines:[{itemId:'fish',name:'Producto sintético',kind:'product',charge:8,currency:'EUR',included:false}],
   ready:true,missingRequired:[],totalPrice:selected?10:8,currency:'EUR',serviceIds:[],
   options:[{associationId:'extra',sourceId:'fish',itemId:'side',name:'Extra sintético',kind:'product',price:2,currency:'EUR',mode:'optional',selected}]};
 };
 const f=await pickupUI({businessFixture:b,quote,screenProps:{businessScope:b.id}});
 try{
  await f.press('pickup-product-fish');assert.equal(calls.length,1);assert.equal(calls[0].startsAt,undefined);
  const extra=f.visible().find(p=>p.accessibilityRole==='checkbox');assert.ok(extra);await f.settle(()=>extra.onPress());
  assert.equal(calls.length,2);assert.deepEqual(calls.at(-1).line.selectedAssociationIds,['extra']);
  const quantity=f.visible().find(p=>p.testID?.startsWith('pickup-line-quantity-')).testID;
  await f.input(quantity,'2');assert.equal(calls.at(-1).line.quantity,'2');
  await f.input('Fecha de recogida','2026-12-05');await f.input('Desde','11:00');await f.input('Hasta','11:30');
  assert.equal(calls.at(-1).startsAt,'2026-12-05T10:00:00.000Z');
  const beforeReview=calls.length;await f.press('pickup-review');assert.equal(calls.length,beforeReview,'render/review does not repeat quotes');
  assert.match(f.container.textContent,/20,00/);assert.equal(f.calls.send,0);
  assert.ok([...f.disk.values()].some(value=>value.includes('"selectedAssociationIds":["extra"]')));
 }finally{await f.close();}
});

test('missing quote connection blocks review without sending; business catalogue filter never duplicates items',async()=>{
 const b=business();b.products[0]={...b.products[0],requiresQuote:true};
 const f=await pickupUI({businessFixture:b,screenProps:{businessScope:b.id}});try{
  await f.press('pickup-product-fish');assert.equal(f.get('pickup-review').disabled,true);
  assert.match(f.container.textContent,/No se pudieron comprobar las opciones/);assert.equal(f.calls.send,0);
 }finally{await f.close();}
 const filtered=business();filtered.config.catalogIds=[];
 const empty=await pickupUI({businessFixture:filtered,screenProps:{businessScope:filtered.id}});try{
  assert.equal(empty.visible().some(p=>p.testID==='pickup-product-fish'),false);
  assert.equal(empty.engine.state.business.products.length,1,'master catalogue preserved');
 }finally{await empty.close();}
});
