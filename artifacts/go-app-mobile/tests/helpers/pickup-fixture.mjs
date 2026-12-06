import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as contract from '../../../../lib/api-zod/src/pickup.ts';
import {fixture as serviceFixture,customer,loadTs} from '../../../api-server/tests/helpers/pickup-fixture.mjs';
const require=createRequire(import.meta.url),h=require('./react-lifecycle.cjs');
export async function pickupUI({available=true,width=390,hand='right',disk=new Map(),api:override,quote,category='pescaderia',screenProps={},businessFixture}={}){
 const {React,createRoot,document,evaluate,rn}=h,props=new Map(),engine=serviceFixture({initialBusiness:businessFixture}),calls={send:0,back:0,close:0,reads:0};let identity=customer.userId;
 const native=name=>p=>{const id=React.useId();props.set(id,{...p,native:name});return React.createElement('div',{'data-prop-id':id},typeof p.children==='function'?p.children({pressed:false}):p.children);};
 const components=Object.fromEntries(['View','Text','TextInput','ScrollView','Pressable','TouchableOpacity','KeyboardAvoidingView','ActivityIndicator'].map(n=>[n,native(n)]));
 const storage={getItem:async k=>disk.get(k)??null,setItem:async(k,v)=>disk.set(k,v)};
 const api=override??{capabilities:async()=>({version:1,available,reason:available?undefined:'Pendiente de conectar al almacenamiento común autorizado.'}),read:async()=>{calls.reads++;return engine.service.read(customer);},send:async operation=>{calls.send++;return engine.service.execute(customer,operation);},action:async(order,command,key)=>engine.action(order,command,customer,key),usual:async(order,title,id,key)=>engine.service.execute(customer,{type:'usual',requestId:key,id,title,orderId:order.id})};
 if(quote)api.quote=quote;
 const auth={readAuthSession:async()=>identity?{user:{id:identity}}:null};
 const data=loadTs(new URL('../../data/pickup.ts',import.meta.url),{'@react-native-async-storage/async-storage':storage,'./booking':{supabaseApiRequest:async()=>{throw Error('NO NETWORK IN TEST');}},'@/lib/authSession':auth});
 const imports={'react-native':{...rn,...components,Alert:{alert(){}},useWindowDimensions:()=>({width,height:844,fontScale:1}),Keyboard:{dismiss(){}}},'@workspace/api-zod':contract,
  '@/components/ui/GoPressable':{GoPressable:components.Pressable},'@/components/ui/GoNavigationHand':{GoNavigationHand:React.createContext(hand)},
  '@/components/ui/GoScreenCloseSurface':{GoScreenCloseSurface:({as:Root=components.View,...props})=>React.createElement(Root,props)},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34,left:0,right:0})},'@/lib/authSession':auth,'@/data/pickup':data,
 };
 const {PickupOrderCard}=evaluate('components/booking/PickupOrderCard.tsx',imports);
 const catalogue=loadTs(new URL('../../data/catalogAssociations.ts',import.meta.url),{'./booking':{}});
 const {CatalogComplementSelector}=evaluate('components/booking/CatalogComplementSelector.tsx',{...imports,
  '@/data/catalogAssociations':catalogue,'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/lib/sessionEvents':{onSessionChanged:()=>()=>{}},'./CatalogPhotoView':{CatalogItemPhoto:()=>null},'@/data/booking':{getBookableItems:async()=>[]}});
 const {PickupCatalogSelection}=evaluate('components/booking/PickupCatalogSelection.tsx',{'@/data/catalogAssociations':catalogue,'./CatalogComplementSelector':{CatalogComplementSelector}});
 const {PickupScreen}=evaluate('components/booking/PickupScreen.tsx',{...imports,'./PickupOrderCard':{PickupOrderCard},'./PickupCatalogSelection':{PickupCatalogSelection}});
 const container=document.createElement('div'),root=createRoot(container),settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<30;i++)await Promise.resolve();});
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)],visible=()=>nodes(container).map(n=>props.get(n.attributes?.['data-prop-id'])).filter(Boolean);
 const get=id=>{const p=visible().find(p=>p.testID===id||p.accessibilityLabel===id);assert.ok(p,'Missing '+id);return p;};
 await settle(()=>root.render(React.createElement(PickupScreen,{client:api,userId:customer.userId,...screenProps,onBack(){calls.back++;},onClose(){calls.close++;}})));
 const press=async id=>{const p=get(id);assert.ok(!p.disabled,'Disabled '+id);await settle(()=>p.onPress());};
 const input=(id,value)=>settle(()=>get(id).onChangeText(value));
 return{calls,engine,api,disk,get,visible,container,press,input,settle,async open(){await press('pickup-category-'+category);await press('pickup-business-synthetic-shop-synthetic-branch');},async close(){await settle(()=>root.unmount());},setUser(id){identity=id;}};
}
