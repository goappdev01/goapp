import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const menu=evaluate('data/catalogMenu.ts'),draft=evaluate('data/catalogCategoryDraft.ts');
const hand=React.createContext('right');
const owner='11111111-1111-4111-8111-111111111111';
const product=(id,title,category='',confirmed=false)=>({id,businessId:owner,title,description:'Descripción '+title,price:8.5,type:'product',catalogKind:'product',durationMinutes:0,active:true,visible:true,photoUri:'go-storage:own.jpg',catalogMetadata:{category,categoryConfirmed:confirmed}});
const plain=value=>JSON.parse(JSON.stringify(value));
async function fixture(initial,{ai=async rows=>rows.map(row=>({id:row.id,category:row.name==='Agua'?'Bebidas':'Entrantes'})),local=true,handedness='right'}={}){
 const gestures=new Map(),props=new Map(),calls={ai:[],saved:[],remote:[]};let items=structuredClone(initial),changed=()=>{};
 const positions={'catalog-category-root':[0,0,390,844],'catalog-category-viewport':[0,60,390,600],'catalog-proposal-group-0':[10,65,370,170],'catalog-proposal-group-1':[10,247,370,170],'catalog-product-target-p1':[20,120,125,54],'catalog-product-target-p2':[155,120,125,54],'catalog-product-target-p3':[20,302,125,54]};
 const native=name=>p=>{const id=React.useId();props.set(id,{...p,native:name});React.useImperativeHandle(p.ref,()=>({measureInWindow:fn=>fn(...(positions[p.testID]??[0,0,0,0])),scrollTo:()=>{}}),[p.ref,p.testID]);return React.createElement('div',{'data-prop-id':id},p.visible===false?null:p.children);};
 const components=Object.fromEntries(['View','Text','TextInput','TouchableOpacity','Modal','ScrollView','Pressable','KeyboardAvoidingView'].map(name=>[name,native(name)]));
 components.Platform={OS:'ios'};components.StyleSheet={create:x=>x,absoluteFill:{position:'absolute',top:0,bottom:0,left:0,right:0}};
 const pan=()=>{const v={handlers:{},enabled(value){v.active=value;return v;},activateAfterLongPress(value){v.delay=value;return v;},minDistance(){return v;},runOnJS(){return v;}};for(const name of ['onStart','onUpdate','onEnd','onFinalize'])v[name]=fn=>{v.handlers[name]=fn;return v;};return v;};
 const {CatalogCategoryOrganizer}=evaluate('components/empresa/CatalogCategoryOrganizer.tsx',{'@/components/booking-assistant/GoAiLimitNotice':{GoAiLimitNotice:p=>p.children({indicator:null,notice:null})},
  '@/components/ai/GoAiIdentity':{GoAiIdentity:()=>null},
  'react-native':components,'@expo/vector-icons':{Feather:()=>null},'react-native-gesture-handler':{Gesture:{Pan:pan},GestureDetector:({gesture,children})=>{gestures.set(children.props.testID,gesture);return children;},GestureHandlerRootView:components.View},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34,left:0,right:0})},'@/components/ui/GoPressable':{GoPressable:components.Pressable},
  '@/components/ui/GoNavigationHand':{GoNavigationHand:hand},'@/components/ui/GoScreenModal':{GoScreenModal:components.Modal},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/data/catalogCategoryDraft':draft,
 });
 const catalog={businessId:owner,demo:local,items,relations:[],mutate:async work=>work({items,relations:[]}),
  transformProducts:async update=>{items=update(items);calls.saved.push(plain(items));},saveProduct:async()=>{throw Error('No row-by-row category writes');}};
 const {CatalogProductsEditor}=evaluate('components/empresa/ServiceComplementManager.tsx',{
  'react-native':components,'@/components/ui/GoPressable':{GoPressable:components.Pressable},'@/data/booking':{},'@/data/catalogAssociations':{},'@/data/demoBookingRepository':{},
  '@/contexts/GoBusinessConfigContext':{useBusinessConfig:()=>({})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/theme/businessActivityTheme':{useBusinessActivityPresentation:()=>({color:v=>v,foreground:()=> '#fff'})},'@/lib/sessionEvents':{onSessionChanged:fn=>{changed=fn;return()=>{};}},
  './CatalogPhotoButton':{CatalogPhotoButton:()=>null},'@/data/catalogMenu':menu,'./CatalogCategoryOrganizer':{CatalogCategoryOrganizer},
  './CatalogUniversalEditor':{CatalogUniversalEditor:()=>null},
  '@/data/catalogImport':{organizeCatalogCategories:async(_business,rows,consent,_scope,requestId)=>{assert.equal(consent,true);calls.ai.push({rows:plain(rows),requestId});return ai(rows);},confirmCatalogImport:async(_business,rows)=>calls.remote.push(plain(rows))},
 });
 const container=document.createElement('div'),root=createRoot(container),nodes=node=>[node,...node.childNodes.flatMap(nodes)];
 const visible=()=>nodes(container).map(node=>props.get(node.attributes?.['data-prop-id'])).filter(Boolean);
 const get=id=>{const result=visible().find(node=>node.testID===id||node.accessibilityLabel===id);assert.ok(result,'Missing '+id);return result;};
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<15;i++)await Promise.resolve();});
 await settle(()=>root.render(React.createElement(hand.Provider,{value:handedness},React.createElement(CatalogProductsEditor,{catalog,beforeSave:async()=>{}}))));
 return{calls,get,settle,gestures,wait:()=>React.act(async()=>{await new Promise(resolve=>setTimeout(resolve,60));}),items:()=>items,change:fn=>{items=fn(items);},session:()=>changed(),text:()=>container.textContent,close:()=>settle(()=>root.unmount())};
}
test('AI classification requires explicit consent, previews all rows and preserves confirmed categories and product data',async()=>{
 const source=[product('p1','Croquetas'),product('p2','Agua'),product('p3','Tortilla'),product('manual','Tarta','Postres',true),{...product('legacy','Café','Bebidas'),catalogMetadata:{category:'Bebidas'}}];
 const f=await fixture(source);try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-organize-ai').onPress());assert.equal(f.calls.ai.length,0);
  await f.settle(()=>f.get('catalog-ai-pending').onPress());assert.equal(f.calls.saved.length,0);assert.deepEqual(f.calls.ai[0].rows.map(row=>row.id),['p1','p2','p3']);
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.saved.length,1);
  const saved=f.items();assert.equal(saved[0].catalogMetadata.category,'Entrantes');assert.equal(saved[2].catalogMetadata.menuItemOrder,1);
  for(const item of saved){const original=source.find(row=>row.id===item.id);const {catalogMetadata,...data}=item;const {catalogMetadata:oldMetadata,...oldData}=original;assert.deepEqual(data,oldData);}
  assert.equal(saved[3].catalogMetadata.category,'Postres');assert.equal(saved[4].catalogMetadata.category,'Bebidas');
 }finally{await f.close();}
});

test('manual puzzle review can rename, collapse, create, move and undo for 50 products without AI',async()=>{
 const source=Array.from({length:50},(_,i)=>product('p'+i,'Plato '+i,i<25?'Entrantes':'Postres',true));
 const f=await fixture(source,{handedness:'left'});try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());assert.equal(f.get('catalog-category-toolbar').style[1].flexDirection,'row-reverse');
  await f.settle(()=>f.get('catalog-category-title-category:p0').onPress());await f.settle(()=>f.get('catalog-category-name').onChangeText('Aperitivos'));await f.settle(()=>f.get('Confirmar nombre').onPress());
  await f.settle(()=>f.get('catalog-category-add').onPress());await f.settle(()=>f.get('catalog-category-name').onChangeText('Especialidades'));await f.settle(()=>f.get('Confirmar nombre').onPress());
  await f.settle(()=>f.get('catalog-category-collapse-category:p25').onPress());assert.equal(f.get('catalog-category-collapse-category:p25').accessibilityState.expanded,false);
  await f.settle(()=>f.get('catalog-product-chip-p0').onPress());await f.settle(()=>f.get('catalog-move-to-category:p25').onPress());await f.settle(()=>f.get('catalog-category-undo').onPress());
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.ai.length,0);assert.equal(f.calls.saved.length,1);assert.equal(f.items().length,50);assert.equal(f.items()[0].catalogMetadata.category,'Aperitivos');
 }finally{await f.close();}
});

test('cancel and stale concurrent edits never write; cloud updates contain stable IDs and metadata-only mode',async()=>{
 const f=await fixture([product('p1','Croquetas')],{local:false});try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-proposal-cancel').onPress());assert.equal(f.calls.remote.length,0);
  await f.settle(()=>f.get('catalog-edit-categories').onPress());f.change(items=>items.map(row=>({...row,price:9})));
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.match(f.text(),/catálogo cambió/);assert.equal(f.calls.remote.length,0);
 }finally{await f.close();}
 const cloud=await fixture([product(owner,'Croquetas')],{local:false});try{
  await cloud.settle(()=>cloud.get('catalog-edit-categories').onPress());await cloud.settle(()=>cloud.get('catalog-category-title-category:'+owner).onPress());await cloud.settle(()=>cloud.get('catalog-category-name').onChangeText('Entrantes'));await cloud.settle(()=>cloud.get('Confirmar nombre').onPress());await cloud.settle(()=>cloud.get('catalog-proposal-apply').onPress());
  assert.equal(cloud.calls.remote[0][0].targetId,owner);assert.equal(cloud.calls.remote[0][0].menuMetadataOnly,true);assert.equal(cloud.calls.remote[0][0].manualCategoryReview,true);
 }finally{await cloud.close();}
});

test('entire catalogue is processed in bounded batches; successful suggestions are cached without a second paid request',async()=>{
 const f=await fixture(Array.from({length:85},(_,i)=>product('p'+i,'Plato '+i,'Confirmada',true)),{local:false});try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-organize-ai').onPress());await f.settle(()=>f.get('catalog-ai-all').onPress());
  assert.deepEqual(f.calls.ai.map(call=>call.rows.length),[40,40,5]);assert.equal(new Set(f.calls.ai.map(call=>call.requestId)).size,3);
  await f.settle(()=>f.get('catalog-organize-ai').onPress());await f.settle(()=>f.get('catalog-ai-all').onPress());assert.equal(f.calls.ai.length,3);
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.remote.length,1);assert.equal(f.calls.remote[0].length,85);
 }finally{await f.close();}
});

test('organization failure preserves draft and does not retry on rendering or save automatically',async()=>{
 const f=await fixture([product('p1','Croquetas')],{ai:async()=>{throw Error('Servicio no disponible');}});try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-organize-ai').onPress());await f.settle(()=>f.get('catalog-ai-all').onPress());
  assert.match(f.text(),/Servicio no disponible/);assert.equal(f.calls.ai.length,1);assert.equal(f.calls.saved.length,0);assert.ok(f.get('catalog-product-chip-p1'));
 }finally{await f.close();}
});

test('native long-press callbacks preview the destination, commit on release and cancel without writing',async()=>{
 const source=[product('p1','Croquetas','Entrantes',true),product('p2','Tortilla','Entrantes',true),product('p3','Tarta','Postres',true)];
 const f=await fixture(source);try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-category-root').onLayout());await f.wait();
  const gesture=f.gestures.get('catalog-product-target-p1');assert.equal(gesture.delay,400);assert.equal(gesture.active,true);
  await f.settle(()=>gesture.handlers.onStart({absoluteX:50,absoluteY:140}));await f.settle(()=>gesture.handlers.onUpdate({absoluteX:30,absoluteY:320}));assert.ok(f.get('catalog-drop-placeholder'));assert.equal(f.calls.saved.length,0);
  await f.settle(()=>gesture.handlers.onEnd({},true));await f.settle(()=>gesture.handlers.onFinalize());
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.saved.length,1);assert.equal(f.items()[0].catalogMetadata.category,'Postres');assert.equal(f.items()[0].catalogMetadata.menuItemOrder,0);assert.equal(f.items()[2].catalogMetadata.menuItemOrder,1);
 }finally{await f.close();}
 const cancelled=await fixture(source);try{
  await cancelled.settle(()=>cancelled.get('catalog-edit-categories').onPress());await cancelled.settle(()=>cancelled.get('catalog-category-root').onLayout());await cancelled.wait();const gesture=cancelled.gestures.get('catalog-product-target-p1');
  await cancelled.settle(()=>gesture.handlers.onStart({absoluteX:50,absoluteY:140}));await cancelled.settle(()=>gesture.handlers.onUpdate({absoluteX:30,absoluteY:320}));await cancelled.settle(()=>gesture.handlers.onFinalize());
  await cancelled.settle(()=>cancelled.get('catalog-proposal-apply').onPress());assert.equal(cancelled.items()[0].catalogMetadata.category,'Entrantes');
 }finally{await cancelled.close();}
});
