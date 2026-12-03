import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const {React,createRoot,document,ts}=require('./helpers/react-lifecycle.cjs');
const compile=file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;

async function fixture(active){
 const calls={writes:0,flushes:0,accountReads:0},props=new Map();
 const native=name=>p=>{const key=React.useId();props.set(key,{...p,native:name});return React.createElement('div',{'data-prop-id':key},p.children);};
 const nativeComponents=Object.fromEntries(['View','Text','TextInput','TouchableOpacity'].map(name=>[name,native(name)]));
 const api={getAuthenticatedUserId:async()=>{calls.accountReads++;return 'account';}};
 const imports={react:React,'react-native':nativeComponents,'@/components/ui/GoPressable':{GoPressable:nativeComponents.TouchableOpacity},
  '@/theme/businessActivityTheme':{},'@/data/booking':api,'./CatalogUniversalEditor':{CatalogUniversalEditor:()=>React.createElement('div',null,'Universal editor')},
  '@/data/catalogAssociations':{parseEuroSupplement:v=>Number(v.replace(',','.'))},'@/data/demoBookingRepository':{},
  '@/contexts/GoBusinessConfigContext':{useBusinessConfig:()=>({demo:null})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/lib/sessionEvents':{onSessionChanged:()=>()=>{}},'./CatalogPhotoButton':{CatalogPhotoButton:()=>null},'@/data/catalogImport':{},
  '@/data/catalogMenu':{assignCatalogMenuImportOrder:()=>[{menuSectionOrder:0,menuItemOrder:0,menuSourceOrder:0}]},'./CatalogCategoryOrganizer':{CatalogCategoryOrganizer:()=>null}};
 const scope={exports:{},process:{env:{EXPO_PUBLIC_GO_CATALOG_STRUCTURE_EDITOR_ENABLED:active}},require:key=>{if(key in imports)return imports[key];throw Error('Unexpected dependency '+key);}};
 vm.runInNewContext(compile('components/empresa/ServiceComplementManager.tsx'),scope);
 const catalog={businessId:'business',demo:false,items:[{id:'item',title:'Producto existente',price:12,active:true,catalogKind:'product',catalogMetadata:{}}],
  mutate:async fn=>fn(catalog),saveProduct:async row=>{calls.writes++;catalog.items=catalog.items.map(item=>item.id===row.id?row:item);}};
 const container=document.createElement('div'),root=createRoot(container);
 const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));});
 const nodes=node=>[node,...node.childNodes.flatMap(nodes)];
 const visible=()=>nodes(container).filter(node=>node.attributes?.['data-prop-id']).map(node=>props.get(node.attributes['data-prop-id']));
 await settle(()=>root.render(React.createElement(scope.exports.CatalogProductsEditor,{catalog,beforeSave:async()=>{calls.flushes++;}})));
 return{catalog,calls,container,visible,settle,close:()=>settle(()=>root.unmount())};
}
for(const active of ['false','1',''])test('disabled editor stays hidden and the existing product editor saves without the new SQL: '+active,async()=>{
 const f=await fixture(active);try{
  assert.ok(!f.visible().some(p=>p.testID==='catalog-universal-open'));
  assert.ok(f.visible().some(p=>p.testID==='catalog-product-manual'));
  assert.ok(f.visible().some(p=>p.testID==='catalog-edit-categories'));
  assert.ok(f.visible().some(p=>p.testID==='associated-product-item'));
  const field=()=>f.visible().find(p=>p.accessibilityLabel==='Precio de Producto existente');
  await f.settle(()=>field().onChangeText('14,50'));await f.settle(()=>field().onBlur());
  assert.equal(f.calls.writes,1);assert.equal(f.catalog.items[0].price,14.5);assert.equal(f.catalog.items[0].id,'item');
  assert.equal(f.calls.accountReads,0);assert.equal(f.calls.flushes,1);
 }finally{await f.close();}
});
for(const active of [undefined,'true'])test('authorized mobile activation exposes the new entry and preserves the existing catalogue controls: '+active,async()=>{
 const f=await fixture(active);try{
  const button=f.visible().find(p=>p.testID==='catalog-universal-open');assert.ok(button);
  await f.settle(()=>button.onPress());assert.match(f.container.textContent,/Universal editor/);
  assert.equal(f.calls.writes,0);assert.equal(f.calls.accountReads,1);assert.equal(f.calls.flushes,1);
 }finally{await f.close();}
});

function pricingFixture(){
 const calls=[],business='business',roots=['service'];
 const quote={version:1,businessId:business,rootIds:roots,selectedAssociationIds:[],lines:[],options:[],totalPrice:12,ready:true};
 class ApiError extends Error{constructor(status,code){super('Unavailable');this.status=status;this.code=code;}}
 const state={failure:null},api={BookingApiError:ApiError,supabaseApiRequest:async(path,input)=>{calls.push({path,body:JSON.parse(input.body)});if(state.failure)throw state.failure;return quote;}};
 const load=(file,imports)=>{const scope={exports:{},require:key=>{if(key in imports)return imports[key];throw Error(key);}};vm.runInNewContext(compile(file),scope);return scope.exports;};
 const catalog=load('data/catalogAssociations.ts',{'./booking':api});
 const discounts=load('data/bookingDiscounts.ts',{'./booking':api,'./catalogAssociations':catalog});
 return{calls,quote,ApiError,state,catalog,discounts};
}
test('new mobile preserves the strict old API request bodies when no structure has been activated',async()=>{
 const f=pricingFixture(),startsAt='2035-01-08T10:00:00.000Z';
 await f.catalog.quoteCatalog('business',['service']);
 await f.discounts.quoteBookingDiscount(f.quote,startsAt,'professional',4);
 await f.discounts.getBookingDiscountPrices(f.quote,[startsAt],'professional',4);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.map(v=>v.body))),[
  {businessId:'business',rootIds:['service'],selectedIds:[]},
  {businessId:'business',rootIds:['service'],selectedIds:[],startsAt},
  {businessId:'business',rootIds:['service'],selectedIds:[],startsAt:[startsAt]},
 ]);
});
test('explicit offers send their server conditions and never fall back to an unverified base price',async()=>{
 const f=pricingFixture(),offer={...f.quote,editorStructureRevision:3,editorOfferMembershipIds:['offer-v1']},startsAt='2035-01-08T10:00:00.000Z';
 await f.discounts.quoteBookingDiscount(offer,startsAt,'professional',4);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].body)),{businessId:'business',rootIds:['service'],selectedIds:[],startsAt,offerMembershipIds:['offer-v1'],staffId:'professional',partySize:4});
 for(const failure of [new f.ApiError(404),new f.ApiError(501,'BOOKING_DISCOUNTS_UNAVAILABLE'),new f.ApiError(503,'CATALOG_EDITOR_NOT_ACTIVE')]){
  f.state.failure=failure;await assert.rejects(f.discounts.quoteBookingDiscount(offer,startsAt),e=>e===failure);
 }
});
