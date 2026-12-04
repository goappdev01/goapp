import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const h=createRequire(import.meta.url)('./helpers/unified-note-fixture.cjs');
const m=h.load('lib/shoppingNote.ts'),c=h.load('lib/shoppingComparison.ts',{'./shoppingNote':m});
function fixture(){let doc=m.emptyShopping(),seq=0;return{
 get doc(){return doc;},
 add(name,options={}){const draft={...m.shoppingEditor(),name,brand:'Marca',format:'Bolsa',...options};doc=m.applyShoppingOperation(doc,{type:'saveItem',operationId:'add-'+seq++,draft});return draft.id;},
 price(id,store,value,patch={}){const item=doc.items.find(i=>i.id===id);const price={id:'observation-'+seq++,store,price:value,currency:'EUR',observedOn:'2026-12-01',purchaseUnit:item.unit,perPresentation:true,brand:item.brand,format:item.format,variety:item.variety,product:item.name,...patch};item.prices.push(price);return price.id;},
};}
const plain=h.plain;

test('private basket projections reuse decimal totals, exact item IDs and the explicit store order without changing a list',()=>{
 const f=fixture(),a=f.add('Arroz',{quantity:'3'}),b=f.add('Pan',{quantity:'2'}),unselected=f.add('Fuera');
 f.doc.items.find(i=>i.id===unselected).selected=false;f.doc.items.find(i=>i.id===a).bought=true;
 f.price(a,'Tienda A',1.005);f.price(b,'Tienda A',2);f.price(a,'Tienda B',1.5);f.price(b,'Tienda B',1);
 f.doc.store='Tienda actual';const before=JSON.stringify(f.doc),r=c.comparePrivateShoppingBaskets(f.doc,['Tienda B','Tienda A']);
 assert.deepEqual(plain(r.baskets.map(b=>b.store)),['Tienda B','Tienda A']);
 assert.equal(r.baskets[0].totals.EUR,6.5);assert.equal(r.baskets[1].totals.EUR,7.02);
 for(const row of r.baskets){assert.equal(row.status,'complete_private');assert.equal(row.coverage,1);assert.equal(row.pricedItemsCount,2);assert.deepEqual(plain(row.lines.map(l=>l.itemId)),[a,b]);assert.deepEqual(plain(row.totals),plain(m.shoppingEstimate({...f.doc,store:row.store}).totals));}
 assert.equal(JSON.stringify(f.doc),before);assert.equal(r.publicationAvailable,false);assert.equal(r.rankingAvailable,false);
});
test('a cheaper partial subtotal never becomes a cheapest-store recommendation or changes ordering',()=>{
 const f=fixture();for(let i=0;i<12;i++){const id=f.add('Producto '+i);f.price(id,'Completa',2);if(i<7)f.price(id,'Parcial',1);}
 const r=c.comparePrivateShoppingBaskets(f.doc,['Completa','Parcial']),[full,partial]=r.baskets;
 assert.equal(full.totals.EUR,24);assert.equal(full.status,'complete_private');assert.equal(partial.totals.EUR,7);assert.equal(partial.status,'incomplete');
 assert.equal(partial.pricedItemsCount,7);assert.equal(partial.missingItemIds.length,5);assert.equal(partial.coverage,7/12);assert.equal(r.rankingAvailable,false);assert.equal('cheapest' in r,false);
});
test('missing store prices remain unknown, never zero or an invented absence of stock',()=>{
 const f=fixture(),id=f.add('Leche');f.price(id,'Tienda A',1.5);const row=c.comparePrivateShoppingBaskets(f.doc,['Sin datos']).baskets[0];
 assert.equal(row.status,'incomplete');assert.equal(row.pricedItemsCount,0);assert.deepEqual(plain(row.totals),{});assert.deepEqual(plain(row.missingItemIds),[id]);assert.equal('available' in row.lines[0],false);assert.equal('branchId' in row,false);
});
test('different currencies stay separate and cannot produce an exchange-rate or cheapest-store claim',()=>{
 const f=fixture(),a=f.add('A'),b=f.add('B');f.price(a,'Tienda',2);f.price(b,'Tienda',3,{currency:'USD'});
 const r=c.comparePrivateShoppingBaskets(f.doc,['Tienda']);assert.equal(r.baskets[0].status,'mixed_currencies');assert.deepEqual(plain(r.baskets[0].totals),{EUR:2,USD:3});assert.equal(r.rankingAvailable,false);
});
test('a different product, brand, variety, format or unit cannot be substituted to fill missing prices',()=>{
 for(const patch of [{product:'Otro'},{brand:'Otra'},{format:'Caja'},{variety:'Integral'},{purchaseUnit:'kg'}]){
  const f=fixture(),id=f.add('Arroz');f.price(id,'Tienda',1,patch);const row=c.comparePrivateShoppingBaskets(f.doc,['Tienda']).baskets[0];assert.equal(row.status,'incomplete');assert.equal(row.pricedItemsCount,0);
 }
 const f=fixture(),id=f.add('Leche',{unit:'litros'});f.price(id,'Tienda',1,{perPresentation:undefined,packageQuantity:500,packageUnit:'ml'});assert.equal(c.comparePrivateShoppingBaskets(f.doc,['Tienda']).baskets[0].pricedItemsCount,0);
});
test('an explicitly selected observation retains its ID and date instead of silently choosing a newer price',()=>{
 const f=fixture(),id=f.add('Aceite'),chosen=f.price(id,'Tienda',3,{observedOn:'2026-10-12'});f.price(id,'Tienda',1,{observedOn:'2026-12-02'});f.doc.items[0].selectedPriceId=chosen;
 const row=c.comparePrivateShoppingBaskets(f.doc,['Tienda']).baskets[0];assert.equal(row.totals.EUR,3);assert.equal(row.lines[0].observationId,chosen);assert.equal(row.observedFrom,'2026-10-12');assert.equal(row.observedTo,'2026-10-12');
});
test('unrepresentable aggregate cents stay incomplete even when each line alone fits',()=>{
 const f=fixture();for(let i=0;i<2;i++){const id=f.add('Importe '+i,{quantity:'50000000'});f.price(id,'Tienda',1e6);}
 const row=c.comparePrivateShoppingBaskets(f.doc,['Tienda']).baskets[0];assert.equal(row.status,'incomplete');assert.equal(row.pricedItemsCount,0);assert.equal(row.missingItemIds.length,2);assert.deepEqual(plain(row.totals),{});
});
test('store labels deduplicate using the existing normalizer without becoming verified branches',()=>{
 const f=fixture(),r=c.comparePrivateShoppingBaskets(f.doc,['  Tienda Á  ','tienda a','','Sin supermercado','Tienda B']);
 assert.deepEqual(plain(r.baskets.map(x=>x.store)),['Tienda Á','Tienda B']);assert.equal(r.baskets[0].status,'empty');assert.equal(r.baskets[0].coverage,0);assert.equal(r.basis,'private_list_observations');
 assert.deepEqual(plain(c.comparePrivateShoppingBaskets(f.doc,[]).baskets),[]);assert.throws(()=>c.comparePrivateShoppingBaskets(f.doc,[null]),/establecimientos/);
});
