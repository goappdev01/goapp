import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const menu=evaluate('data/catalogMenu.ts');
const owner='11111111-1111-4111-8111-111111111111';
const product=(id,title,category='',confirmed=false)=>({id,businessId:owner,title,description:'Descripción '+title,price:8.5,type:'product',catalogKind:'product',durationMinutes:0,active:true,visible:true,photoUri:'go-storage:own.jpg',catalogMetadata:{category,categoryConfirmed:confirmed}});
const plain=value=>JSON.parse(JSON.stringify(value));
async function fixture(initial,{ai=async rows=>rows.map(row=>({id:row.id,category:row.name==='Agua'?'Bebidas':'Entrantes'})),local=true}={}){
 const props=new Map(),calls={ai:[],saved:[],remote:[]};let items=structuredClone(initial),changed=()=>{};
 const native=name=>p=>{const id=React.useId();props.set(id,{...p,native:name});return React.createElement('div',{'data-prop-id':id},p.visible===false?null:p.children);};
 const components=Object.fromEntries(['View','Text','TextInput','TouchableOpacity','Modal','ScrollView','Pressable'].map(name=>[name,native(name)]));
 const catalog={businessId:owner,demo:local,items,relations:[],mutate:async work=>work({items,relations:[]}),
  transformProducts:async update=>{items=update(items);calls.saved.push(plain(items));},saveProduct:async()=>{throw Error('No row-by-row category writes');}};
 const {CatalogProductsEditor}=evaluate('components/empresa/ServiceComplementManager.tsx',{
  'react-native':components,'@/components/ui/GoPressable':{GoPressable:components.Pressable},'@/data/booking':{},'@/data/catalogAssociations':{},'@/data/demoBookingRepository':{},
  '@/contexts/GoBusinessConfigContext':{useBusinessConfig:()=>({})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/theme/businessActivityTheme':{useBusinessActivityPresentation:()=>({color:v=>v,foreground:()=> '#fff'})},'@/lib/sessionEvents':{onSessionChanged:fn=>{changed=fn;return()=>{};}},
  './CatalogPhotoButton':{CatalogPhotoButton:()=>null},'@/data/catalogMenu':menu,
  '@/data/catalogImport':{organizeCatalogCategories:async(_business,rows,consent)=>{assert.equal(consent,true);calls.ai.push(plain(rows));return ai(rows);},confirmCatalogImport:async(_business,rows)=>calls.remote.push(plain(rows))},
 });
 const container=document.createElement('div'),root=createRoot(container),nodes=node=>[node,...node.childNodes.flatMap(nodes)];
 const visible=()=>nodes(container).map(node=>props.get(node.attributes?.['data-prop-id'])).filter(Boolean);
 const get=id=>{const result=visible().find(node=>node.testID===id||node.accessibilityLabel===id);assert.ok(result,'Missing '+id);return result;};
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<15;i++)await Promise.resolve();});
 await settle(()=>root.render(React.createElement(CatalogProductsEditor,{catalog,beforeSave:async()=>{}})));
 return{calls,get,settle,items:()=>items,change:fn=>{items=fn(items);},session:()=>changed(),text:()=>container.textContent,close:()=>settle(()=>root.unmount())};
}
test('AI classification excludes confirmed and legacy categories, groups suggestions, and writes once only after review',async()=>{
 const source=[product('p1','Croquetas'),product('p2','Agua'),product('p3','Tortilla'),product('manual','Tarta','Postres',true),{...product('legacy','Café','Bebidas'),catalogMetadata:{category:'Bebidas'}}];
 const f=await fixture(source);try{
  await f.settle(()=>f.get('catalog-organize-ai').onPress());assert.equal(f.calls.saved.length,0);assert.deepEqual(f.calls.ai[0].map(row=>row.id),['p1','p2','p3']);
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.saved.length,1);
  const saved=f.items();assert.equal(saved[0].id,'p1');assert.equal(saved[0].photoUri,source[0].photoUri);assert.equal(saved[0].price,8.5);
  assert.equal(saved[0].catalogMetadata.category,'Entrantes');assert.equal(saved[2].catalogMetadata.menuItemOrder,1);
  assert.deepEqual(plain(saved.slice(3)),source.slice(3));
 }finally{await f.close();}
});
test('manual review can rename, reorder and move saved categories for more than 40 dishes without calling AI',async()=>{
 const source=Array.from({length:50},(_,i)=>product('p'+i,'Plato '+i,i<25?'Entrantes':'Postres',true));
 const f=await fixture(source);try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());
  await f.settle(()=>f.get('Nombre de categoría 1').onChangeText('Aperitivos'));
  await f.settle(()=>f.get('catalog-proposal-down-0').onPress());
  await f.settle(()=>f.get('catalog-proposal-category-p0').onChangeText('Especialidades'));
  await f.settle(()=>f.get('catalog-proposal-apply').onPress());assert.equal(f.calls.ai.length,0);assert.equal(f.calls.saved.length,1);assert.equal(f.items().length,50);
  const grouped=menu.groupCatalogMenuProducts(f.items());assert.equal(grouped[0].category,'Postres');assert.equal(f.items()[0].catalogMetadata.category,'Especialidades');assert.equal(f.items()[1].catalogMetadata.category,'Aperitivos');
 }finally{await f.close();}
});
test('cancel and stale concurrent edits never write; cloud updates contain stable IDs and metadata-only mode',async()=>{
 const f=await fixture([product('p1','Croquetas')],{local:false});try{
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('catalog-proposal-cancel').onPress());assert.equal(f.calls.remote.length,0);
  await f.settle(()=>f.get('catalog-edit-categories').onPress());await f.settle(()=>f.get('Nombre de categoría 1').onChangeText('Entrantes'));
  f.change(items=>items.map(row=>({...row,price:9})));
  await assert.rejects(()=>f.get('catalog-proposal-apply').onPress(),/catálogo cambió/);assert.equal(f.calls.remote.length,0);
 }finally{await f.close();}
 const cloud=await fixture([product(owner,'Croquetas')],{local:false});try{
  await cloud.settle(()=>cloud.get('catalog-edit-categories').onPress());await cloud.settle(()=>cloud.get('Nombre de categoría 1').onChangeText('Entrantes'));await cloud.settle(()=>cloud.get('catalog-proposal-apply').onPress());
  assert.equal(cloud.calls.remote[0][0].targetId,owner);assert.equal(cloud.calls.remote[0][0].menuMetadataOnly,true);assert.equal(cloud.calls.remote[0][0].manualCategoryReview,true);
 }finally{await cloud.close();}
});
