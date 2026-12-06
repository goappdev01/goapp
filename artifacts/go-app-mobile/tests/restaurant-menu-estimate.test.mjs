import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const product=(id,extra={})=>({id,businessId:'biz',title:id,catalogKind:'product',active:true,visible:true,price:123,currency:'EUR',catalogMetadata:{category:'Entrantes',menuSectionOrder:0},...extra});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function modelFixture(){
 const state={products:[product('one'),product('two',{catalogMetadata:{category:'Postres',menuSectionOrder:1}})]},reads=[],quotes=[];
 const data=evaluate('data/restaurantMenu.ts',{'./booking':{getBookableItems:async(...args)=>{reads.push(args);if(state.readError)throw Error(state.readError);return state.products;}},
  './catalogMenu':evaluate('data/catalogMenu.ts'),'./catalogAssociations':{quoteCatalog:async(businessId,rootIds)=>{
   quotes.push({businessId,rootIds});if(state.quotePending)return state.quotePending.promise;if(state.quoteError)throw Error(state.quoteError);
   return state.quote??{version:1,businessId,rootIds,serviceIds:[],lines:rootIds.map(itemId=>({itemId,kind:'product',charge:42,currency:'EUR'})),ready:true,currency:'EUR',totalPrice:42};
  }}});
 return {state,reads,quotes,data};
}
test('menu reads published products of one business and retains saved category order',async()=>{
 const f=modelFixture();f.state.products=[product('two',{catalogMetadata:{category:'Postres',menuSectionOrder:1}}),product('one'),
  product('hidden',{visible:false}),product('archived',{catalogMetadata:{archived:true}}),product('foreign',{businessId:'other'}),product('service',{catalogKind:'service'})];
 const rows=await f.data.loadRestaurantMenu('biz');assert.deepEqual(f.reads,[['biz',true]]);assert.deepEqual(Array.from(rows,r=>r.id),['two','one']);
 assert.deepEqual(Array.from(f.data.restaurantMenuSections(rows),r=>r.category),['Entrantes','Postres']);assert.equal(f.quotes.length,0);
});
test('estimate uses the common server quote, rejects services/foreign IDs and never becomes an order',async()=>{
 const f=modelFixture();const estimate=await f.data.estimateRestaurantMenu('biz',f.state.products,['one']);
 assert.equal(estimate.state,'estimate');assert.equal(estimate.confirmed,false);assert.equal(estimate.paid,false);assert.equal(estimate.quote.totalPrice,42);
 assert.equal(f.quotes.length,1);assert.equal(f.quotes[0].rootIds[0],'one');
 for(const ids of [[],['one','one'],['foreign']])await assert.rejects(f.data.estimateRestaurantMenu('biz',f.state.products,ids),/Revisa/);
 assert.equal(f.quotes.length,1);
 f.state.quote={version:1,businessId:'biz',rootIds:['one'],serviceIds:['service'],lines:[],ready:true,currency:'EUR',totalPrice:42};
 await assert.rejects(f.data.estimateRestaurantMenu('biz',f.state.products,['one']),/No se pudo calcular/);
});
async function fixture({allowed=false,hand='right',readError,empty=false}={}){
 const f=modelFixture();if(empty)f.state.products=[];if(readError)f.state.readError=readError;
 const host=name=>props=>React.createElement('div',{ref:node=>{if(node)node.props=props;},'data-native':name},typeof props.children==='function'?props.children({pressed:false}):props.children);
 const native={View:host('View'),Text:host('Text'),ScrollView:host('ScrollView'),Pressable:host('Pressable'),ActivityIndicator:host('ActivityIndicator'),StyleSheet:{create:x=>x}};
 const pressable=evaluate('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':evaluate('components/ui/goPressAction.ts')});
 const handContext=React.createContext(hand),continued=[];let sessionChanged,emptySkips=0;
 const {RestaurantMenuEstimate}=evaluate('components/booking/RestaurantMenuEstimate.tsx',{'react-native':native,
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/components/ui/GoNavigationHand':{GoNavigationHand:handContext},
  '@/components/ui/GoPressable':pressable,'@/data/restaurantMenu':f.data,'@/lib/sessionEvents':{onSessionChanged:fn=>{sessionChanged=fn;return()=>{sessionChanged=null;};}},
  './CatalogPhotoView':{CatalogItemPhoto:host('CatalogPhoto')}});
 const container=document.createElement('div'),root=createRoot(container);
 const settle=async run=>React.act(async()=>{await run?.();for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));});
 const props={businessId:'biz',advanceSelectionAllowed:allowed,onContinue:async value=>{continued.push(value);if(f.state.continuePending)await f.state.continuePending.promise;},onSkipEmptyMenu:()=>{emptySkips++;}};
 const render=()=>root.render(React.createElement(RestaurantMenuEstimate,props));await settle(render);
 const all=()=>{const out=[];const walk=node=>{if(node.props)out.push(node);for(const child of node.childNodes??[])walk(child);};walk(container);return out;};
 const find=id=>{const node=all().find(n=>n.props.testID===id);assert.ok(node,'Missing '+id);return node;};
 return {...f,props,container,continued,find,all,settle,render,click:id=>settle(()=>find(id).props.onPress()),session:()=>settle(()=>sessionChanged()),emptySkips:()=>emptySkips,close:()=>settle(()=>root.unmount())};
}
test('read-only menu loads with permission disabled, always permits skipping and never quotes',async()=>{
 const f=await fixture();try{assert.match(f.container.textContent,/Carta.*opcional/);assert.match(f.container.textContent,/Entrantes/);
  await f.click('restaurant-menu-one');assert.equal(f.quotes.length,0);await f.click('restaurant-menu-skip');assert.deepEqual(f.continued,[null]);
 }finally{await f.close();}
});
test('empty menu skips only the optional navigation step; network error offers retry and skip',async()=>{
 const empty=await fixture({empty:true});try{assert.equal(empty.emptySkips(),1);assert.equal(empty.continued.length,0);}finally{await empty.close();}
 const f=await fixture({readError:'Sin conexión'});try{assert.match(f.container.textContent,/No se pudo cargar la carta/);assert.ok(f.find('restaurant-menu-retry'));
  f.state.readError=null;await f.click('restaurant-menu-retry');assert.match(f.container.textContent,/Entrantes/);
  await f.click('restaurant-menu-skip');assert.deepEqual(f.continued,[null]);
 }finally{await f.close();}
});
test('selection shows server estimate and retains explicit estimate/order/payment distinction',async()=>{
 const f=await fixture({allowed:true});try{await f.click('restaurant-menu-one');assert.equal(f.quotes.length,1);
  assert.match(f.container.textContent,/42,00/);assert.match(f.container.textContent,/No es un pedido confirmado ni un pago/);
  await f.click('restaurant-menu-continue');assert.equal(f.continued[0].state,'estimate');assert.equal(f.continued[0].confirmed,false);
 }finally{await f.close();}
});
test('pending selection is invalidated across sessions and repeated taps do not duplicate quotes',async()=>{
 const f=await fixture({allowed:true});try{f.state.quotePending=deferred();const button=f.find('restaurant-menu-one');
  await f.settle(()=>{button.props.onPress();button.props.onPress();});assert.equal(f.quotes.length,1);
  await f.session();await f.settle(()=>f.state.quotePending.resolve({version:1,businessId:'biz',rootIds:['one'],serviceIds:[],lines:[],ready:true,currency:'EUR',totalPrice:42}));
  assert.equal(f.all().filter(n=>n.props.testID==='restaurant-menu-total').length,0);assert.equal(f.continued.length,0);
 }finally{await f.close();}
});
test('continue locks duplicates and left-handed controls leave the configured floating side free',async()=>{
 const f=await fixture({hand:'left'});try{f.state.continuePending=deferred();const b=f.find('restaurant-menu-skip');await f.settle(()=>{b.props.onPress();b.props.onPress();});
  assert.equal(f.continued.length,1);assert.ok(f.all().some(n=>Array.isArray(n.props.style)&&n.props.style.some(s=>s?.marginLeft===82&&s?.marginRight===12)));
  await f.settle(()=>f.state.continuePending.resolve());
 }finally{await f.close();}
});
