import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,rn,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const gate=()=>{let resolve;const promise=new Promise(a=>resolve=a);return{promise,resolve};};
const nodes=n=>[n,...n.childNodes.flatMap(nodes)];
async function cameraFixture({picture=async()=>({uri:'file://adapter',width:2000,height:3000}),permission={granted:true,canAskAgain:true},request=async()=>permission,confirmPhoto=false}={}){
 const props=new Map(),calls={closed:0,captured:[],native:0},listeners=new Set();let preview=false;
 const native=p=>{const id=React.useId();props.set(id,p);return React.createElement('div',{'data-p':id},p.children);};
 const Camera=React.forwardRef((p,ref)=>{React.useImperativeHandle(ref,()=>({takePictureAsync:async()=>{calls.native++;return picture();}}));React.useEffect(()=>{preview=true;return()=>{preview=false;};},[]);return React.createElement(native,p);});
 const {CatalogCameraCapture}=evaluate('components/empresa/CatalogCameraCapture.tsx',{
  'react-native':{...rn,View:native,Text:native,Image:native,AppState:{addEventListener:(_event,cb)=>{listeners.add(cb);return{remove:()=>listeners.delete(cb)};}},Linking:{openSettings:async()=>{}}},
  'expo-camera':{CameraView:Camera,useCameraPermissions:()=>[permission,request]},'@/components/ui/GoPressable':{GoPressable:native},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})}
 });
 const container=document.createElement('div'),root=createRoot(container);
 const settle=fn=>React.act(async()=>{fn?.();for(let n=0;n<12;n++)await Promise.resolve();});
 const get=id=>{const p=nodes(container).map(n=>props.get(n.attributes?.['data-p'])).find(p=>p?.testID===id);assert.ok(p,'Missing '+id);return p;};
 function Host(){const[open,setOpen]=React.useState(true);return open?React.createElement(CatalogCameraCapture,{confirmPhoto,onClose:()=>{calls.closed++;setOpen(false);},onCaptured:async asset=>{assert.equal(preview,false,'Preview must release before normalization/OCR');calls.captured.push(asset);setOpen(false);}}):null;}
 await settle(()=>root.render(React.createElement(Host)));
 return{calls,get,settle,get preview(){return preview;},background:state=>settle(()=>listeners.forEach(f=>f(state))),close:()=>settle(()=>root.unmount())};
}
test('controlled capture releases preview before OCR, rejects double shutter, repeated sessions work (native adapter fixture)',async()=>{
 for(let i=0;i<3;i++){const f=await cameraFixture();try{await f.settle(()=>f.get('catalog-camera-preview').onCameraReady());await f.settle(()=>{void f.get('catalog-camera-shutter').onPress();void f.get('catalog-camera-shutter').onPress();});assert.equal(f.calls.native,1);assert.equal(f.calls.captured.length,1);assert.equal(f.preview,false);}finally{await f.close();}}
});
test('Cancel and X remain available during capture; late native responses never start OCR',async()=>{
 for(const id of ['catalog-camera-cancel','catalog-camera-close']){const p=gate(),f=await cameraFixture({picture:()=>p.promise});try{await f.settle(()=>f.get('catalog-camera-preview').onCameraReady());await f.settle(()=>{void f.get('catalog-camera-shutter').onPress();});assert.ok(!f.get(id).disabled);await f.settle(()=>f.get(id).onPress());p.resolve({uri:'file://late',width:2000,height:3000});await f.settle();assert.equal(f.calls.closed,1);assert.equal(f.calls.captured.length,0);assert.equal(f.preview,false);}finally{p.resolve();await f.close();}}
});
test('background and native errors release preview; permission sheet can become inactive without cancelling itself',async()=>{
 const f=await cameraFixture();try{await f.background('background');assert.equal(f.calls.closed,1);assert.equal(f.preview,false);}finally{await f.close();}
 const e=await cameraFixture({picture:async()=>{throw Error('Camera unavailable');}});try{await e.settle(()=>e.get('catalog-camera-preview').onCameraReady());await e.settle(()=>{void e.get('catalog-camera-shutter').onPress();});assert.equal(e.preview,false);assert.equal(e.calls.captured.length,0);assert.ok(e.get('catalog-camera-close'));}finally{await e.close();}
 const p=gate(),d=await cameraFixture({permission:{granted:false,canAskAgain:true},request:()=>p.promise});try{await d.background('inactive');assert.equal(d.calls.closed,0);p.resolve({granted:false});await d.settle();await d.settle(()=>d.get('catalog-camera-cancel').onPress());assert.equal(d.calls.closed,1);}finally{p.resolve();await d.close();}
});
test('actual source hook serializes pickers, cancels former company results and never calls UIKit camera',async()=>{
 const library=gate(),calls={camera:0,gallery:0,file:[],opened:0,cancelled:0};let hook;
 const {useCatalogSources}=evaluate('hooks/useCatalogSources.ts',{
 'expo-image-picker':{launchCameraAsync:()=>{calls.camera++;throw Error('legacy camera forbidden');},launchImageLibraryAsync:()=>{calls.gallery++;return library.promise;}},
 'expo-document-picker':{getDocumentAsync:async()=>({canceled:true})},'expo-file-system/legacy':{},'@/data/catalogImage':{prepareCatalogImage:async()=>({source:'image',mime:'image/jpeg',content_base64:'normalized'})}});
 function Host({scope}){hook=useCatalogSources(scope,{check:async()=>{},onFile:f=>calls.file.push(f),onCameraOpen:()=>calls.opened++,onCameraCancel:()=>calls.cancelled++});return null;}
 const root=createRoot(document.createElement('div')),settle=fn=>React.act(async()=>{fn?.();for(let n=0;n<12;n++)await Promise.resolve();});
 try{await settle(()=>root.render(React.createElement(Host,{scope:'a'})));await settle(()=>{void hook.image(false);void hook.image(false);});assert.equal(calls.gallery,1);
 await settle(()=>root.render(React.createElement(Host,{scope:'b'})));library.resolve({assets:[{uri:'file://a',width:1000,height:1000}]});await settle();assert.equal(calls.file.length,0);
 await settle(()=>{void hook.image(true,true);});assert.equal(hook.camera,true);assert.equal(calls.camera,0);await settle(()=>hook.closeCamera());assert.equal(hook.camera,false);assert.equal(calls.cancelled,1);
 await settle(()=>{void hook.image(true,false);});await settle(()=>{void hook.capture({uri:'file://b',width:1000,height:1000});});assert.equal(calls.file.length,1);assert.equal(hook.busy,false);assert.equal(hook.camera,false);
 }finally{library.resolve({canceled:true});await settle(()=>root.unmount());}
});

test('menu camera waits for Use photo, supports Retake and Cancel, and never processes a rejected capture',async()=>{
 const f=await cameraFixture({confirmPhoto:true});try{
  await f.settle(()=>f.get('catalog-camera-preview').onCameraReady());await f.settle(()=>{void f.get('catalog-camera-shutter').onPress();});assert.equal(f.preview,false);assert.equal(f.calls.captured.length,0);assert.ok(f.get('catalog-camera-photo'));
  await f.settle(()=>f.get('catalog-camera-retake').onPress());await f.settle(()=>f.get('catalog-camera-preview').onCameraReady());await f.settle(()=>{void f.get('catalog-camera-shutter').onPress();});assert.equal(f.calls.captured.length,0);
  await f.settle(()=>{void f.get('catalog-camera-use').onPress();});assert.equal(f.calls.captured.length,1);assert.equal(f.calls.native,2);
 }finally{await f.close();}
 const cancelled=await cameraFixture({confirmPhoto:true});try{await cancelled.settle(()=>cancelled.get('catalog-camera-preview').onCameraReady());await cancelled.settle(()=>{void cancelled.get('catalog-camera-shutter').onPress();});await cancelled.settle(()=>cancelled.get('catalog-camera-cancel').onPress());assert.equal(cancelled.calls.captured.length,0);}finally{await cancelled.close();}
});
