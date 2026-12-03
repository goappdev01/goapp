import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,rn,evaluate}=require('./tests/helpers/react-lifecycle.cjs');

test('switching a failed or partial OCR preview to GO AI retains the photograph and requires an explicit interpretation click (UI fixture)',async()=>{
 const props=new Map();let aiCalls=0,saves=0,tryAi=0;
 const native=name=>p=>{const id=React.useId();props.set(id,p);return React.createElement('div',{'data-prop-id':id},p.children);};
 const View=native('View'),Text=native('Text'),Pressable=native('Pressable');
 const animation={start(){},stop(){}},noop=()=>animation;
 const {GoOcrImportSheet}=evaluate('components/empresa/GoOcrImportSheet.tsx',{
  'react-native':{...rn,View,Text,Pressable,TouchableOpacity:Pressable,Modal:View,KeyboardAvoidingView:View,ScrollView:View,TextInput:View,useWindowDimensions:()=>({width:390,height:844,fontScale:1}),
   Dimensions:{get:()=>({height:844,width:390})},Keyboard:{dismiss(){}},Alert:{alert(){}},Easing:{out:x=>x,in:x=>x,inOut:x=>x,cubic:()=>{},ease:()=>{}},
   Animated:{View,Value:class{setValue(){}interpolate(){return 0;}},timing:noop,loop:noop,sequence:noop}},
  '@expo/vector-icons':{Feather:()=>null},'expo-haptics':{selectionAsync:async()=>{}},
  './CatalogCameraCapture':{CatalogCameraCapture:()=>null},'@/components/ui/GoPressable':{GoPressable:Pressable},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
  '@/theme/businessActivityTheme':{useBusinessActivityPresentation:styles=>({styles,color:v=>v})},
  '@/data/catalogReview':{catalogServiceId:()=>''},'@/data/catalogMenu':evaluate('data/catalogMenu.ts'),
  '@/data/catalogImportError':{catalogImportErrorMessage:e=>e.message},
  '@/data/catalogImport':{extractCatalogFile:async()=>[{name:'Entrada reconocida',price:8.5,duration:null,description:'',needsReview:true}],
    interpretCatalogWithGoAi:async()=>{aiCalls++;return [{name:'Propuesta IA',price:9,duration:null,description:''}];}},
 });
 const container=document.createElement('div'),root=createRoot(container),file={source:'image',mime:'image/jpeg',content_base64:'selected'};
 const base={visible:true,sourceFile:file,businessId:'11111111-1111-4111-8111-111111111111',defaultKind:'product',aiAvailable:true,onClose(){},onImport:async()=>{saves++;},onTryAi:async()=>{tryAi++;}};
 const settle=fn=>React.act(async()=>{fn();for(let i=0;i<12;i++)await Promise.resolve();});
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)];
 const get=id=>{const node=nodes(container).map(n=>props.get(n.attributes?.['data-prop-id'])).find(p=>p?.testID===id);assert.ok(node,'Missing '+id);return node;};
 try{
  await settle(()=>root.render(React.createElement(GoOcrImportSheet,base)));
  assert.ok(nodes(container).some(n=>props.get(n.attributes?.['data-prop-id'])?.value==='Entrada reconocida'));await settle(()=>get('catalog-review-warning-toggle').onPress());assert.match(container.textContent,/alérgenos dudosos/);
  await settle(()=>get('catalog-review-try-ai').onPress());assert.equal(tryAi,1);assert.equal(aiCalls,0);assert.equal(saves,0);
  await settle(()=>root.render(React.createElement(GoOcrImportSheet,{...base,isAi:true})));
  assert.equal(aiCalls,0);assert.equal(get('catalog-ai-interpret').disabled,false);
  assert.match(container.textContent,/Al pulsar Interpretar con GO IA, autorizas el procesamiento del contenido seleccionado/);
  assert.doesNotMatch(container.textContent,/OpenAI|presupuesto|créditos|costes/);
  await settle(()=>get('catalog-ai-privacy').onPress());assert.match(container.textContent,/OpenAI/);assert.equal(aiCalls,0);
  await settle(()=>get('catalog-ai-interpret').onPress());assert.equal(aiCalls,1);assert.equal(saves,0);
 }finally{await settle(()=>root.unmount());}
});

test('AI operational errors hide internal provider/budget names and retain the support reference; OCR diagnostics remain intact',()=>{
 const {catalogImportErrorMessage}=evaluate('data/catalogImportError.ts');
 const ref='11111111-1111-4111-8111-111111111111',error={message:'OpenAI budget exhausted',code:'GO_CENTRAL_AI_BUDGET_EXHAUSTED',requestId:ref};
 const visible=catalogImportErrorMessage(error,true);assert.doesNotMatch(visible,/OpenAI|budget|BUDGET/);assert.match(visible,/GO IA/);assert.ok(visible.includes(ref));
 assert.match(catalogImportErrorMessage({message:'El lector no está instalado',code:'CATALOG_ENGINE_MISSING'}),/CATALOG_ENGINE_MISSING/);
});
