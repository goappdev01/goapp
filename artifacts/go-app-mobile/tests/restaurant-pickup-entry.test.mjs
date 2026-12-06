import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {loadTs} from '../../api-server/tests/helpers/pickup-fixture.mjs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
const branch=(id='biz',enabled=true)=>({id,branchId:'branch',config:{version:1,businessId:id,branchId:'branch',enabled,categories:['restaurante']}});
async function fixture({available=true,enabled=true,allowed=true,matching=true}={}){
 const host=name=>props=>React.createElement('div',{ref:n=>{if(n)n.props=props;}},typeof props.children==='function'?props.children({pressed:false}):props.children);
 const native={View:host('View'),Text:host('Text'),ActivityIndicator:host('Spinner'),Pressable:host('Pressable'),StyleSheet:{create:x=>x}};
 const pressable=evaluate('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':evaluate('components/ui/goPressAction.ts')});
 const data=loadTs(new URL('../data/pickup.ts',import.meta.url),{'@react-native-async-storage/async-storage':{},'./booking':{},'@/lib/authSession':{}});
 const state={available,allowed,user:'actor-a',rows:[branch(matching?'biz':'other',enabled)],reads:0,caps:0},navigation=[];let sessionChanged;
 const client={capabilities:async()=>{state.caps++;if(state.capError)throw Error(state.capError);return {version:1,available:state.available};},read:async()=>{state.reads++;if(state.pending)return state.pending.promise;return {businesses:state.rows,orders:[],usuals:[]};}};
 const {RestaurantBookingEntry}=evaluate('components/booking/RestaurantBookingEntry.tsx',{'react-native':native,
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({allowed:state.allowed,checking:false})},
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/components/ui/GoPressable':pressable,'@/components/ui/GoNavigationHand':{GoNavigationHand:React.createContext('right')},
  '@/components/ui/GoNavigationFloating':{GoNavigationFloating:host('Floating')},'@/components/ui/GoCloseButton':{GoCloseButton:host('Close')},
  '@/lib/authSession':{readAuthSession:async()=>state.user?{user:{id:state.user}}:null},'@/lib/sessionEvents':{onSessionChanged:fn=>{sessionChanged=fn;return()=>{sessionChanged=null;};}},
  '@/data/pickup':{pickupClient:()=>client,scopePickupSnapshot:data.scopePickupSnapshot},
  './RestaurantTableFlow':{RestaurantTableFlow:p=>React.createElement(native.View,{...p,testID:'existing-table-flow'})},
  './PickupScreen':{PickupScreen:p=>React.createElement(native.View,{...p,testID:'existing-pickup-flow'})}});
 const container=document.createElement('div'),root=createRoot(container),props={business:{id:'biz',name:'Synthetic restaurant'},onBack:()=>navigation.push('back'),onClose:()=>navigation.push('close')};
 const settle=run=>React.act(async()=>{await run?.();for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));});
 const render=()=>root.render(React.createElement(RestaurantBookingEntry,props));await settle(render);
 const all=()=>{const out=[];const walk=n=>{if(n.props)out.push(n);for(const child of n.childNodes??[])walk(child);};walk(container);return out;};
 const find=id=>{const n=all().find(n=>n.props.testID===id);assert.ok(n,'Missing '+id);return n;};
 return {state,client,props,navigation,all,find,settle,render,click:id=>settle(()=>find(id).props.onPress()),session:()=>settle(()=>sessionChanged()),close:()=>settle(()=>root.unmount())};
}
test('absent common persistence opens the existing table flow directly, without fake pickup choices',async()=>{
 const f=await fixture({available:false});try{assert.ok(f.find('existing-table-flow'));assert.equal(f.state.reads,0);assert.equal(f.all().filter(n=>n.props.testID==='restaurant-choice-pickup').length,0);
  await f.settle(()=>f.find('existing-table-flow').props.onBack());assert.deepEqual(f.navigation,['back']);
 }finally{await f.close();}
});
for(const options of [{enabled:false},{matching:false}])test('disabled or another establishment cannot enable pickup '+JSON.stringify(options),async()=>{
 const f=await fixture(options);try{assert.ok(f.find('existing-table-flow'));assert.equal(f.all().filter(n=>n.props.testID==='restaurant-choice-pickup').length,0);}finally{await f.close();}
});
test('enabled restaurant offers two intents and composes only the existing scoped pickup screen',async()=>{
 const f=await fixture();try{assert.ok(f.find('restaurant-choice-table'));await f.click('restaurant-choice-pickup');
  const p=f.find('existing-pickup-flow').props;assert.equal(p.businessScope,'biz');assert.equal(p.userId,'actor-a');assert.equal(p.client,f.client);
  for(const key of ['staffId','serviceId','tableId','partySize'])assert.equal(key in p,false);
  await f.settle(()=>p.onBack());assert.ok(f.find('restaurant-choice-table'));await f.click('restaurant-entry-close');assert.deepEqual(f.navigation,['close']);
 }finally{await f.close();}
});
test('return from table revalidates pickup activation instead of retaining a stale enabled choice',async()=>{
 const f=await fixture();try{await f.click('restaurant-choice-table');f.state.rows=[branch('biz',false)];await f.settle(()=>f.find('existing-table-flow').props.onBack());
  assert.ok(f.find('existing-table-flow'));assert.equal(f.all().filter(n=>n.props.testID==='restaurant-choice-pickup').length,0);assert.equal(f.state.reads,2);
 }finally{await f.close();}
});
test('lookup error allows retry or the table engine, never an unverified pickup option',async()=>{
 const f=await fixture({available:false});try{f.state.capError='offline';await f.session();assert.ok(f.find('restaurant-pickup-retry'));assert.ok(f.find('restaurant-choice-table'));
  f.state.capError=null;f.state.available=true;await f.click('restaurant-pickup-retry');assert.ok(f.find('restaurant-choice-pickup'));
 }finally{await f.close();}
});
test('denied access performs no pickup reads; session replacement discards a late previous-user result',async()=>{
 const denied=await fixture({allowed:false});try{assert.equal(denied.state.caps,0);assert.equal(denied.state.reads,0);}finally{await denied.close();}
 const f=await fixture({available:false});try{f.state.available=true;const pending=deferred();f.state.pending=pending;await f.session();
  f.state.pending=null;f.state.rows=[branch('other')];f.state.user='actor-b';await f.session();assert.ok(f.find('existing-table-flow'));
  await f.settle(()=>pending.resolve({businesses:[branch()],orders:[],usuals:[]}));assert.ok(f.find('existing-table-flow'));assert.equal(f.all().filter(n=>n.props.testID==='restaurant-choice-pickup').length,0);
 }finally{await f.close();}
});
