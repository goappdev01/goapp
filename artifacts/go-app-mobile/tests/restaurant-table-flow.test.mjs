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
async function fixture({allowed=true}={}){
 const host=(name)=>props=>React.createElement('div',{ref:node=>{if(node)node.props=props;},'data-native':name},typeof props.children==='function'?props.children({pressed:false}):props.children);
 const native={View:host('View'),Text:host('Text'),TextInput:host('TextInput'),ScrollView:host('ScrollView'),Pressable:host('Pressable'),ActivityIndicator:host('ActivityIndicator'),
   StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844}),Alert:{alert(){}}};
 const action=evaluate('components/ui/goPressAction.ts');
 const pressable=evaluate('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':action});
 const hand=React.createContext('right'),calls=[],writes=[],navigation=[],state={allowed,busy:false};
 const api={getRestaurantTables:async(...args)=>{calls.push(args);return {version:1,timezone:'UTC',slots:[{startsAt:start,endsAt:plan.endsAt}],tables:args[3]?tables:[]};}};
 const booking={createRestaurantTableBooking:async input=>{writes.push(input);if(state.pending)return state.pending.promise;if(state.error)throw Error(state.error);return {id:'persisted-row',serverStatus:'CONFIRMED'};}};
 const {RestaurantTableFlow}=evaluate('components/booking/RestaurantTableFlow.tsx',{'react-native':native,'@workspace/api-zod':visual,
  'react-native-gesture-handler':{GestureHandlerRootView:host('GestureHandlerRootView')},'react-native-reanimated':{useSharedValue:value=>React.useRef({value}).current},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({allowed:state.allowed,checking:false})},'@/components/ui/GoPressable':pressable,
  '@/components/ui/GoCloseButton':{GoCloseButton:host('CloseButton')},'@/components/ui/GoNavigationFloating':{GoNavigationFloating:host('Floating')},
  '@/components/ui/GoNavigationHand':{GoNavigationHand:hand},'@/components/notes/GoNoteDatePicker':{GoNoteDatePicker:host('DatePicker')},
  '@/data/booking':booking,'@/data/bookingTimeline':evaluate('data/bookingTimeline.ts'),'@/data/restaurantTables':api,'./PlanoEmpresaScreen':{FloorElementView:host('FloorElement')}});
 const container=document.createElement('div'),root=createRoot(container);
 const settle=async run=>React.act(async()=>{await run?.();for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));});
 const render=()=>root.render(React.createElement(RestaurantTableFlow,{business:{id:'biz',name:'Restaurant test',timezone:'UTC'},onBack:()=>navigation.push('back'),onClose:()=>navigation.push('close')}));
 await settle(render);
 const all=()=>{const out=[];const walk=node=>{if(node.props)out.push(node);for(const child of node.childNodes??[])walk(child);};walk(container);return out;};
 const find=id=>{const node=all().find(node=>node.props.testID===id);assert.ok(node,'Missing control '+id);return node;};
 const click=id=>settle(()=>find(id).props.onPress());
 const review=async()=>{await settle(()=>{find('table-party').props.onChangeText('2');all().find(node=>typeof node.props.onChange==='function').props.onChange('2035-01-10');});await click('table-primary');await click('table-slot-'+start);await click('table-choice-large');await click('table-primary');};
 return {state,api,booking,calls,writes,navigation,all,find,click,review,settle,render,container,close:()=>settle(()=>root.unmount())};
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
