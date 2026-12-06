import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {visual} from '../../../lib/api-zod/tests/helpers/go-visual-loader.mjs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const start='2035-01-10T14:00:00Z';
const plan={version:1,kind:'restaurant-table',tableId:'large',partySize:2,startsAt:start,endsAt:'2035-01-10T15:45:00Z',latestDeparture:'2035-01-10T15:45:00Z',timezone:'UTC',serviceIds:[],serviceDetails:[],staffId:null};
const tables=[{id:'large',type:'mesa',label:'Mesa 4',capacity:4,x:100,y:20,width:100,height:100,available:true,plan},{id:'small',type:'mesa',label:'Mesa 2',capacity:2,x:0,y:20,width:75,height:75,available:false,plan:null}];
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function fixture({allowed=true,menuProducts=[]}={}){
 const host=(name)=>props=>React.createElement('div',{ref:node=>{if(node)node.props=props;},'data-native':name},typeof props.children==='function'?props.children({pressed:false}):props.children);
 const native={View:host('View'),Text:host('Text'),TextInput:host('TextInput'),ScrollView:host('ScrollView'),Pressable:host('Pressable'),ActivityIndicator:host('ActivityIndicator'),
   StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844}),Alert:{alert(){}}};
 const action=evaluate('components/ui/goPressAction.ts');
 const pressable=evaluate('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':action});
 const hand=React.createContext('right'),calls=[],writes=[],navigation=[],state={allowed,busy:false,menuProducts,menuReads:[],menuQuotes:[]};
 const sessionListeners=new Set(),sessionEvents={onSessionChanged:fn=>{sessionListeners.add(fn);return()=>sessionListeners.delete(fn);}};
 const api={getRestaurantTables:async(...args)=>{calls.push(args);return {version:1,timezone:'UTC',slots:[{startsAt:start,endsAt:plan.endsAt}],tables:args[3]?tables:[]};}};
 const booking={createRestaurantTableBooking:async input=>{writes.push(input);if(state.pending)return state.pending.promise;if(state.error)throw Error(state.error);return {id:'persisted-row',serverStatus:'CONFIRMED'};}};
 const menuData=evaluate('data/restaurantMenu.ts',{'./booking':{getBookableItems:async(...args)=>{
  state.menuReads.push(args);if(state.menuPending)return state.menuPending.promise;if(state.menuError)throw Error(state.menuError);return state.menuProducts;
 }},'./catalogMenu':evaluate('data/catalogMenu.ts'),'./catalogAssociations':{quoteCatalog:async(businessId,rootIds)=>{
  state.menuQuotes.push({businessId,rootIds});const lines=rootIds.map(itemId=>{const item=state.menuProducts.find(item=>item.id===itemId);return {itemId,name:item.title,kind:'product',charge:state.serverPrice??7.75,currency:'EUR'};});
  return {version:1,businessId,rootIds,serviceIds:[],lines,ready:true,currency:'EUR',totalPrice:lines.reduce((sum,line)=>sum+line.charge,0)};
 }}});
 const menu=evaluate('components/booking/RestaurantMenuEstimate.tsx',{'react-native':native,
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/components/ui/GoNavigationHand':{GoNavigationHand:hand},
  '@/components/ui/GoPressable':pressable,'@/data/restaurantMenu':menuData,'@/lib/sessionEvents':sessionEvents,
  './CatalogPhotoView':{CatalogItemPhoto:host('CatalogPhoto')}});
 const {RestaurantTableFlow}=evaluate('components/booking/RestaurantTableFlow.tsx',{'react-native':native,'@workspace/api-zod':visual,
  'react-native-gesture-handler':{GestureHandlerRootView:host('GestureHandlerRootView')},'react-native-reanimated':{useSharedValue:value=>React.useRef({value}).current},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({allowed:state.allowed,checking:false})},'@/components/ui/GoPressable':pressable,
  '@/components/ui/GoCloseButton':{GoCloseButton:host('CloseButton')},'@/components/ui/GoNavigationFloating':{GoNavigationFloating:host('Floating')},
  '@/components/ui/GoNavigationHand':{GoNavigationHand:hand},'@/components/notes/GoNoteDatePicker':{GoNoteDatePicker:host('DatePicker')},
  '@/data/booking':booking,'@/data/bookingTimeline':evaluate('data/bookingTimeline.ts'),'@/data/restaurantTables':api,'./PlanoEmpresaScreen':{FloorElementView:host('FloorElement')},'./RestaurantMenuEstimate':menu,'@/lib/sessionEvents':sessionEvents});
 const container=document.createElement('div'),root=createRoot(container);
 const settle=async run=>React.act(async()=>{await run?.();for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));});
 const render=()=>root.render(React.createElement(RestaurantTableFlow,{business:{id:'biz',name:'Restaurant test',timezone:'UTC'},onBack:()=>navigation.push('back'),onClose:()=>navigation.push('close')}));
 await settle(render);
 const all=()=>{const out=[];const walk=node=>{if(node.props)out.push(node);for(const child of node.childNodes??[])walk(child);};walk(container);return out;};
 const find=id=>{const node=all().find(node=>node.props.testID===id);assert.ok(node,'Missing control '+id);return node;};
 const click=id=>settle(()=>find(id).props.onPress());
 const review=async()=>{await settle(()=>{find('table-party').props.onChangeText('2');all().find(node=>typeof node.props.onChange==='function').props.onChange('2035-01-10');});await click('table-primary');await click('table-slot-'+start);await click('table-choice-large');await click('table-primary');};
 return {state,api,booking,calls,writes,navigation,all,find,click,review,settle,render,container,session:()=>settle(()=>{for(const fn of sessionListeners)fn();}),close:()=>settle(()=>root.unmount())};
}
test('real React flow: criteria, time, existing floor, review and no write on cancellation',async()=>{
 const f=await fixture();try{await f.review();assert.equal(f.calls.length,2);assert.equal(f.calls[1][3],start);
  assert.match(f.container.textContent,/15:45/);assert.doesNotMatch(f.container.textContent,/profesional|servicio ficticio/i);
  await f.click('table-back');assert.ok(f.find('restaurant-table-plan'));assert.equal(f.writes.length,0);
  await f.click('table-back');await f.click('table-back');await f.click('table-back');assert.deepEqual(f.navigation,['back']);
  await f.click('table-close');assert.deepEqual(f.navigation,['back','close']);
 }finally{await f.close();}
});
test('confirmation guards repeated presses, retains the retry key and only reports persisted success',async()=>{
 const f=await fixture();try{await f.review();f.state.pending=deferred();const button=f.find('table-primary');
  await f.settle(()=>{button.props.onPress();button.props.onPress();});assert.equal(f.writes.length,1);assert.doesNotMatch(f.container.textContent,/Reserva confirmada/);
  const key=f.writes[0].requestKey;await f.settle(()=>{f.state.pending.reject(Error('Sin red'));});assert.match(f.container.textContent,/No se pudo confirmar/);
  f.state.pending=null;await f.click('table-primary');assert.equal(f.writes[1].requestKey,key);assert.match(f.container.textContent,/persisted-row/);
 }finally{await f.close();}
});
test('criteria changes invalidate earlier selection and unauthorized sessions cannot query or write',async()=>{
 const f=await fixture();try{await f.review();await f.click('table-back');await f.click('table-back');await f.click('table-back');
  await f.settle(()=>f.find('table-party').props.onChangeText('4'));assert.equal(f.writes.length,0);await f.click('table-primary');assert.equal(f.calls.at(-1)[2],4);
 }finally{await f.close();}
 const denied=await fixture({allowed:false});try{assert.match(denied.container.textContent,/ADMIN/);assert.equal(denied.calls.length,0);assert.equal(denied.writes.length,0);}finally{await denied.close();}
});

const dish={id:'dish',businessId:'biz',title:'Producto de prueba',catalogKind:'product',active:true,visible:true,price:8.5,currency:'EUR',catalogMetadata:{category:'Entrantes',menuSectionOrder:0}};
test('real parent flow: published menu follows the chosen table, skips optionally and back preserves the table',async()=>{
 const f=await fixture({menuProducts:[dish]});try{await f.review();assert.ok(f.find('restaurant-menu-estimate'));
  assert.match(f.container.textContent,/Entrantes/);assert.match(f.container.textContent,/8,50/);assert.equal(f.state.menuReads[0][0],'biz');
  await f.click('restaurant-menu-dish');assert.equal(f.writes.length,0);
  await f.click('restaurant-menu-skip');assert.match(f.container.textContent,/15:45/);assert.equal(f.writes.length,0);
  await f.click('table-back');assert.ok(f.find('restaurant-menu-estimate'));
  await f.click('table-back');assert.ok(f.find('restaurant-table-plan'));assert.equal(f.find('table-choice-large').props.accessibilityState.selected,true);
  await f.click('table-close');assert.deepEqual(f.navigation,['close']);assert.equal(f.writes.length,0);
 }finally{await f.close();}
});
test('menu failure does not block a real table command or turn estimated products into a stored order',async()=>{
 const f=await fixture();try{f.state.menuError='Sin conexión';await f.review();assert.ok(f.find('restaurant-menu-error'));assert.ok(f.find('restaurant-menu-retry'));
  await f.click('restaurant-menu-skip');await f.click('table-back');assert.ok(f.find('restaurant-table-plan'));
  f.state.menuError=null;f.state.menuProducts=[dish];await f.click('table-primary');await f.click('restaurant-menu-skip');await f.click('table-primary');
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].tableId,'large');assert.equal(f.writes[0].partySize,2);
  assert.equal(Object.keys(f.writes[0]).sort().join(','),'businessId,expectedPlan,partySize,requestKey,startsAt,tableId');assert.match(f.container.textContent,/persisted-row/);
 }finally{await f.close();}
});
test('back during menu loading discards a late response without moving away from the floor',async()=>{
 const f=await fixture();try{f.state.menuPending=deferred();await f.review();assert.ok(f.find('restaurant-menu-loading'));
  await f.click('table-back');assert.ok(f.find('restaurant-table-plan'));
  await f.settle(()=>f.state.menuPending.resolve([dish]));assert.ok(f.find('restaurant-table-plan'));assert.equal(f.writes.length,0);
 }finally{await f.close();}
});
test('budget is a server estimate, refreshed on return, and never enters a table booking command',async()=>{
 const f=await fixture({menuProducts:[dish]});try{await f.review();await f.click('restaurant-menu-dish');assert.equal(f.state.menuQuotes.length,1);
  await f.click('restaurant-menu-continue');assert.match(f.container.textContent,/7,75/);assert.match(f.container.textContent,/no se enviará al restaurante/);assert.equal(f.writes.length,0);
  f.state.serverPrice=9.25;await f.click('table-back');assert.ok(f.find('restaurant-menu-total'));assert.match(f.container.textContent,/9,25/);
  await f.click('restaurant-menu-continue');assert.match(f.container.textContent,/9,25/);await f.click('table-primary');
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].tableId,'large');assert.equal(Object.keys(f.writes[0]).sort().join(','),'businessId,expectedPlan,partySize,requestKey,startsAt,tableId');
 }finally{await f.close();}
});
test('session replacement clears the old budget/table and ignores a late booking result',async()=>{
 const f=await fixture({menuProducts:[dish]});try{await f.review();await f.click('restaurant-menu-dish');await f.click('restaurant-menu-continue');
  f.state.pending=deferred();await f.settle(()=>{f.find('table-primary').props.onPress();});assert.equal(f.writes.length,1);
  await f.session();assert.ok(f.find('table-party'));assert.doesNotMatch(f.container.textContent,/7,75/);
  await f.settle(()=>f.state.pending.resolve({id:'old-session-booking',serverStatus:'CONFIRMED'}));assert.ok(f.find('table-party'));assert.doesNotMatch(f.container.textContent,/old-session-booking/);
 }finally{await f.close();}
});
