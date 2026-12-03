import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,rn,evaluate}=require('./tests/helpers/react-lifecycle.cjs');

export async function reviewFixture({rows,kind='product',isAi=true,automaticMenu=true,selectionId,sourceFile,existingServices=[],strict=false,width=390,fontScale=1,save=async()=>{},ai=async()=>rows}={}){
 const props=new Map(),calls={saved:[],ai:0,close:0,tryAi:0,ocr:0,requests:[]};
 const native=name=>p=>{const id=React.useId();props.set(id,{...p,native:name});return React.createElement('div',{'data-prop-id':id},p.children);};
 const components=Object.fromEntries(['View','Text','Pressable','TouchableOpacity','Modal','KeyboardAvoidingView','ScrollView','TextInput'].map(n=>[n,native(n)]));
 const animation={start(){},stop(){}},noop=()=>animation;
 const Chat=p=>{const c=p.consultation,[text,setText]=React.useState('');
  React.useEffect(()=>{if(c.composerPrefill)setText(c.composerPrefill.text);},[c.composerPrefill?.key]);
  return React.createElement(components.View,null,c.controls,c.conversationActions,
   React.createElement(components.TextInput,{testID:'catalog-ai-text',value:text,onChangeText:setText}),
   React.createElement(components.Pressable,{testID:'catalog-ai-interpret',disabled:!c.respond||!text,onPress:()=>c.respond?.(text).catch(()=>{})}));
 };
 const {GoCatalogAiConversation}=evaluate('components/empresa/GoCatalogAiConversation.tsx',{
  'react-native':{...rn,...components},'@expo/vector-icons':{Feather:()=>null},
  '@/components/booking-assistant/BookingAssistantScreen':{BookingAssistantScreen:Chat},'@/components/ui/GoPressable':{GoPressable:components.Pressable},
  '@/components/ui/GoNavigationHand':{GoNavigationHand:React.createContext('right')},
  '@/lib/deviceSpeechRecognition':{getDeviceSpeechRecognitionSupport:()=>({available:false})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},
 });
 const {GoOcrImportSheet}=evaluate('components/empresa/GoOcrImportSheet.tsx',{
  './GoCatalogAiConversation':{GoCatalogAiConversation},
  'react-native':{...rn,...components,useWindowDimensions:()=>({width,height:844,fontScale}),Dimensions:{get:()=>({height:844,width})},Keyboard:{dismiss(){}},Alert:{alert(){}},
   Easing:{out:x=>x,in:x=>x,inOut:x=>x,cubic:()=>{},ease:()=>{}},Animated:{View:components.View,Value:class{setValue(){}interpolate(){return 0;}},timing:noop,loop:noop,sequence:noop}},
  '@expo/vector-icons':{Feather:()=>null},'expo-haptics':{selectionAsync:async()=>{},notificationAsync:async()=>{},NotificationFeedbackType:{Success:'success'}},
  './CatalogCameraCapture':{CatalogCameraCapture:()=>null},'@/components/ui/GoPressable':{GoPressable:components.Pressable},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@/theme/businessActivityTheme':{useBusinessActivityPresentation:styles=>({styles,color:v=>v})},
  '@/data/catalogReview':{catalogServiceId:()=>''},'@/data/catalogMenu':evaluate('data/catalogMenu.ts'),'@/data/catalogImportError':{catalogImportErrorMessage:e=>e.message},
  '@/data/catalogImport':{extractCatalogFile:async()=>{calls.ocr++;return rows;},interpretCatalogWithGoAi:async(...args)=>{calls.ai++;calls.requests.push(args);return ai(...args);}},
 });
 const container=document.createElement('div'),root=createRoot(container),file={source:'image',mime:'image/jpeg',content_base64:'isolated-fixture'};
 let current={visible:true,sourceFile:sourceFile===undefined?file:sourceFile,automaticMenu,selectionId:selectionId??(sourceFile===undefined?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':undefined),existingServices,businessId:'11111111-1111-4111-8111-111111111111',defaultKind:kind,isAi,aiAvailable:true,
  onClose(){calls.close++;},onImport:async data=>{calls.saved.push(data);await save(data);},onTryAi:async()=>{calls.tryAi++;}};
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<15;i++)await Promise.resolve();});
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)];
 const visible=()=>nodes(container).map(n=>props.get(n.attributes?.['data-prop-id'])).filter(Boolean);
 const get=id=>{const p=visible().find(p=>p.testID===id);assert.ok(p,'Missing '+id);return p;};
 await settle(()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(GoOcrImportSheet,current)):React.createElement(GoOcrImportSheet,current)));
 return{container,calls,get,visible,settle,async render(patch){current={...current,...patch};await settle(()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(GoOcrImportSheet,current)):React.createElement(GoOcrImportSheet,current)));},async close(){await settle(()=>root.unmount());}};
}
