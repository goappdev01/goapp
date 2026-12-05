import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const h=createRequire(import.meta.url)('./helpers/unified-note-fixture.cjs'),m=h.load('lib/shoppingNote.ts');
function doc(lines){let d=m.emptyShopping();for(const [index,line]of lines.entries()){const draft={...m.shoppingEditor(),name:'Producto '+index,quantity:String(line.quantity??1),price:line.price===undefined?'':String(line.price),pricePerPresentation:true,currency:line.currency??'EUR'};d=m.applyShoppingOperation(d,{type:'saveItem',operationId:'price-'+index,draft});}return d;}

test('Spanish thousands and decimals parse without reinterpreting existing single-separator input',()=>{
 for(const [text,expected]of [['1.250,50',1250.5],['12.500,005',12500.005],['1.234.567',1234567],[' 0,250 ',.25],['1.250',1.25],['1,250',1.25],['1250.50',1250.5],['1.000.000.000,00',1e9]])assert.equal(m.shoppingDecimal(text),expected,text);
 assert.equal(m.shoppingDecimal(' ',true),undefined);
 for(const text of ['', '0','-1','1.25,50','1..250,50','1,250.50','1.2.3','1e3','Infinity','NaN','1.000.000.000,01'])assert.throws(()=>m.shoppingDecimal(text),undefined,text);
});
test('line totals round decimal prices once after multiplication, without binary-cent errors',()=>{
 for(const [price,quantity,expected]of [[10.075,1,10.08],[10.075,3,30.23],[1.005,1,1.01],[1.005,2,2.01],[2.675,1,2.68],[.335,3,1.01],[37.15,3,111.45],[.01,999999999,9999999.99]]){
  const d=doc([{price,quantity}]);const before=JSON.stringify(d);assert.equal(m.shoppingSubtotal(d.items[0]).amount,expected,price+' × '+quantity);assert.equal(m.shoppingEstimate(d).totals.EUR,expected);assert.equal(JSON.stringify(d),before);
 }
});
test('normalization covers verified package sizes, dimensions and zero/invalid inputs without inventing comparisons',()=>{
 const p={id:'observation',store:'Tienda',price:2.5,currency:'EUR',observedOn:'2026-12-01',purchaseUnit:'paquetes',packageQuantity:500,packageUnit:'g',brand:'Marca',format:'Bolsa',product:'Arroz'};
 assert.equal(m.normalizedShoppingPrice(p).value,5);assert.equal(m.normalizedShoppingPrice(p).unit,'kg');
 assert.equal(m.normalizedShoppingPrice({...p,price:1.5,packageQuantity:500,packageUnit:'ml'}).value,3);
 assert.equal(m.normalizedShoppingPrice({...p,price:3,packageQuantity:1,packageUnit:'docenas'}).value,.25);
 for(const patch of [{packageQuantity:undefined},{packageQuantity:0},{packageUnit:undefined},{price:-1},{price:Infinity}])assert.equal(m.normalizedShoppingPrice({...p,...patch}),null);
 const a={...p,id:'a'},b={...p,id:'b',price:2};assert.equal(m.comparableShoppingPrices([a,b]).length,1);
 for(const patch of [{currency:'USD'},{brand:'Otra'},{format:'Caja'},{product:'Otro arroz'},{variety:'Integral'}])assert.equal(m.comparableShoppingPrices([a,{...b,...patch}]).length,0);
});
test('totals keep currencies, cart, pending selection and missing prices independent',()=>{
 let d=doc([{price:.1},{price:.2},{price:.3,currency:'USD'},{price:undefined},{price:12}]);
 d=m.applyShoppingOperation(d,{type:'bought',id:d.items[0].id,value:true,operationId:'cart'});
 d=m.applyShoppingOperation(d,{type:'select',id:d.items[4].id,value:false,operationId:'unselected'});
 const before=JSON.stringify(d),all=m.shoppingEstimate(d),cart=m.shoppingEstimate(d,true);
 assert.equal(all.totals.EUR,.3);assert.equal(all.totals.USD,.3);assert.equal(all.unknown,1);assert.equal(cart.totals.EUR,.1);assert.equal(cart.unknown,0);assert.equal(cart.totals.USD,undefined);assert.equal(JSON.stringify(d),before);
});
test('unrepresentable money is not reported as an exact total and never rewrites the observations',()=>{
 const d=doc([{price:1e9,quantity:1e9},{price:2.5}]),before=JSON.stringify(d);
 assert.equal(m.shoppingSubtotal(d.items[0]).amount,undefined);const result=m.shoppingEstimate(d);assert.equal(result.unknown,1);assert.equal(result.totals.EUR,2.5);assert.equal(JSON.stringify(d),before);
});


test('direct price editing validates on blur, saves the complete observation and recovers it after disk reopen',async()=>{
 const {shoppingFixture,shoppingUI}=await import('./helpers/shopping-fixture.mjs');
 const f=await shoppingFixture();let ui;
 try{
  await f.open();const item=await f.add('Precio editable',{quantity:'2'});ui=await shoppingUI(f);
  const id='shopping-price-input-'+item.id;
  await ui.run(()=>{ui.hosts.get(id).onFocus();ui.hosts.get(id).onChangeText('1.250,50');});
  assert.equal(f.doc().items[0].prices.length,0,'typing alone never commits a price');
  await ui.run(()=>ui.hosts.get(id).onEndEditing());await ui.idle();
  assert.equal(f.doc().items[0].prices.at(-1).price,1250.5);
  assert.equal(f.model.shoppingEstimate(f.doc()).totals.EUR,2501);
  const saved=JSON.stringify(f.doc());await ui.close();ui=null;await f.disk.reopen();
  const reopened=await f.open();assert.equal(JSON.stringify(reopened.note.shopping),saved);
  assert.equal(f.model.shoppingEstimate(reopened.note.shopping).totals.EUR,2501);
 }finally{await ui?.close();f.disk.close();}
});
