import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React, createRoot, document, evaluate, rn, req} = lifecycle;
const settle = async fn => React.act(async () => { await fn?.(); for (let i=0;i<12;i++) await Promise.resolve(); });
const deferred = () => { let resolve,reject; const promise=new Promise((yes,no)=>{resolve=yes;reject=no;}); return {promise,resolve,reject}; };
const flatten = style => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const core = evaluate('components/espacios/captureGuideCore.ts');
const session = evaluate('components/espacios/captureGuideSession.ts', {'./captureGuideCore':core});
const evidence = evaluate('components/espacios/nativeCaptureGuideEvidence.ts', {'./captureGuideSession':session});

// Native hardware is isolated here; the actual mounted screen, lifecycle, permission and recording handlers run.
async function fixture({width=390,height=844,hand='right',os='ios',cameraGranted=true,
  cameraRequest, sensorGranted=true, canAskAgain=true, sensorAvailable=true, save}={}) {
  const controls = new Map(), calls={cameraPermission:0,motionPermission:0,motionCheck:0,subscribe:0,remove:0,record:0,stop:0,saves:[],speech:[]};
  const dimensions={width,height}, navigation={setOptions(){}}, clip=deferred();
  const permission={granted:cameraGranted,canAskAgain:true};
  let sensor, cameraProps, props={visible:true,onClose:()=>{calls.closed=(calls.closed??0)+1;},onVideo:async (...args)=>{calls.saves.push(args);return save?.(...args);}};
  function host(type) { return p => {
    if(p.accessibilityLabel) controls.set(p.accessibilityLabel,p);
    if(p.testID) controls.set(p.testID,p);
    return React.createElement('div',{'data-native':type},p.children);
  }; }
  const native={...rn,View:host('View'),Text:host('Text'),ScrollView:host('ScrollView'),Pressable:host('GoPressable'),
    ActivityIndicator:()=>null,Modal:p=>p.visible?p.children:null,Platform:{OS:os},useWindowDimensions:()=>dimensions};
  const cameraHandle={recordAsync:()=>{calls.record++;return clip.promise;},stopRecording:()=>{calls.stop++;clip.resolve({uri:'file:///original.mp4'});},takePictureAsync:async()=>{throw Error('not used');}};
  function Camera(p) {cameraProps=p;React.useImperativeHandle(p.ref,()=>cameraHandle,[]);return React.createElement('div',{'data-camera-mode':p.mode});}
  const imports={
    'react-native':native,'@/components/ui/GoPressable':{GoPressable:native.Pressable},
    '@/components/ui/GoNavigationHand':{GoNavigationHand:React.createContext(hand)},
    'expo-router':{useNavigation:()=>navigation},
    'expo-camera':{CameraView:Camera,useCameraPermissions:()=>[permission,async()=>{calls.cameraPermission++;const result=cameraRequest?await cameraRequest():{granted:true};Object.assign(permission,result);return result;}]},
    'expo-sensors':{DeviceMotion:{isAvailableAsync:async()=>sensorAvailable,getPermissionsAsync:async()=>{calls.motionCheck++;return{granted:sensorGranted,canAskAgain};},requestPermissionsAsync:async()=>{calls.motionPermission++;return{granted:true};},setUpdateInterval(){},addListener:cb=>{calls.subscribe++;sensor=cb;return{remove(){calls.remove++;sensor=null;}};}}},
    'expo-image-manipulator':{},'expo-file-system/legacy':{getInfoAsync:async()=>({exists:true,size:250000}),deleteAsync:async()=>{}},
    'expo-speech':{stop:async()=>{},isSpeakingAsync:async()=>false,speak:text=>calls.speech.push(text)},
    '@expo/vector-icons':{Feather:()=>null},'react-native-svg':{__esModule:true,default:host('Svg'),Path:()=>null},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34,left:0,right:0})},
    'base64-js':{toByteArray(){}},'jpeg-js':{decode(){}},
    './captureGuideCore':core,'./captureGuideSession':session,'./nativeCaptureGuideEvidence':evidence,
    '../../modules/go-space-capture-native/src':{nativeFrameAnalysisProps:()=>({})}
  };
  const {GuidedRoomCapture}=evaluate('components/espacios/GuidedRoomCapture.tsx',imports,{Error});
  const container=document.createElement('div'), root=createRoot(container);
  const render=async()=>settle(()=>{controls.clear();root.render(React.createElement(GuidedRoomCapture,props));});
  await render();
  return {calls,controls,container,get camera(){return cameraProps;},get sensor(){return sensor;},clip,
    async press(label){const p=controls.get(label);assert.ok(p,`missing ${label}`);assert.ok(!p.disabled,`${label} disabled`);await settle(()=>p.onPress());},
    async resize(w,h){Object.assign(dimensions,{width:w,height:h});await render();},
    async visible(visible){props={...props,visible};await render();},
    async nativeOrientation(orientation){await settle(()=>cameraProps.onResponsiveOrientationChanged({orientation}));},
    async ready(){await settle(()=>cameraProps.onCameraReady());},
    async close(){await settle(()=>root.unmount());},render};
}

for(const hand of ['left','right'])for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024]])
 test(`${width}x${height}/${hand}: concise intro, circular start, safe inset and configured action side`,async()=>{
  const f=await fixture({width,height,hand});try{
    assert.match(f.container.textContent,/Pon el móvil en horizontal para grabar el vídeo/);
    assert.match(f.container.textContent,/Déjate guiar/);
    assert.doesNotMatch(f.container.textContent,/Recorre la estancia|Rojo:|3D|reconstrucciones|vistas comprobadas/);
    const start=f.controls.get('Iniciar guía'),style=flatten(start.style);
    assert.equal(flatten(f.controls.get('capture-guide-intro-actions').style).alignSelf,hand==='left'?'flex-start':'flex-end');
    assert.equal(style.width,style.height);assert.equal(style.borderRadius,style.width/2);assert.ok(style.width>=108);
    assert.equal(f.calls.motionCheck,0);assert.equal(f.calls.cameraPermission,0);assert.equal(f.calls.subscribe,0);
    await f.press('Información de la captura');assert.match(f.container.textContent,/El verde no garantiza cobertura 3D/);
    await f.press('Volver a la captura');assert.doesNotMatch(f.container.textContent,/El verde no garantiza cobertura 3D/);
    await f.press('Iniciar guía');await f.ready();
    const actions=flatten(f.controls.get('capture-guide-record-actions').style);
    assert.equal(actions.flexDirection,hand==='left'?'row':'row-reverse');
    assert.ok(actions.bottom>=34);assert.ok(actions.left>=18);assert.ok(actions.right>=18);
  }finally{await f.close();}
 });

test('native permission requested only by starting, prior grant is reused and rapid double press cannot reopen camera',async()=>{
 const pending=deferred(),f=await fixture({cameraGranted:false,cameraRequest:()=>pending.promise});
 try{
  const p=f.controls.get('Iniciar guía');let first,second;
  await settle(()=>{first=p.onPress();second=p.onPress();});
  assert.equal(f.calls.cameraPermission,1);assert.equal(f.controls.get('Iniciar guía').busy,true);assert.equal(f.calls.motionCheck,0);
  await settle(async()=>{pending.resolve({granted:true});await first;await second;});
  assert.equal(f.calls.motionCheck,1);assert.equal(f.calls.motionPermission,0);assert.equal(f.calls.subscribe,1);assert.ok(f.camera);
 }finally{await f.close();}assert.equal(f.calls.remove,1);
});

test('undetermined motion asks natively; permanent denial or unavailable sensor retains manual guide without fake readings',async()=>{
 for(const options of [{sensorGranted:false},{sensorGranted:false,canAskAgain:false},{sensorAvailable:false}]){
  const f=await fixture(options);try{
   await f.press('Iniciar guía');await f.ready();
   assert.equal(f.calls.motionPermission,options.canAskAgain===false||options.sensorAvailable===false?0:1);
   if(options.canAskAgain===false||options.sensorAvailable===false){
    assert.equal(f.calls.subscribe,0);await f.nativeOrientation('landscapeLeft');assert.match(f.container.textContent,/Guía manual/);
   }
  }finally{await f.close();}
 }
});

test('camera denial is contextual and a late permission result after closure cannot activate hardware',async()=>{
 const denied=await fixture({cameraGranted:false,cameraRequest:async()=>({granted:false})});
 try{await denied.press('Iniciar guía');assert.match(denied.container.textContent,/Permite el acceso a la cámara/);assert.equal(denied.calls.motionCheck,0);assert.equal(denied.camera,undefined);}finally{await denied.close();}
 const pending=deferred(),f=await fixture({cameraGranted:false,cameraRequest:()=>pending.promise});
 try{let start;await settle(()=>{start=f.controls.get('Iniciar guía').onPress();});await f.visible(false);
  await settle(async()=>{pending.resolve({granted:true});await start;});assert.equal(f.calls.motionCheck,0);assert.equal(f.camera,undefined);
 }finally{await f.close();}
});

test('real orientation gates recording, rechecks camera remount and warns on rotation while preserving a saved original',async()=>{
 const f=await fixture();try{
  await f.press('Iniciar guía');await f.ready();
  assert.equal(f.controls.get('Gira el móvil para grabar').disabled,true);assert.equal(f.calls.record,0);
  await f.nativeOrientation('landscapeLeft');await f.press('Empezar a grabar la estancia');
  // Native camera remount can finish after the phone has returned to portrait.
  await f.nativeOrientation('portrait');await f.ready();assert.equal(f.calls.record,0);
  await f.nativeOrientation('landscapeRight');await f.ready();await f.press('Empezar a grabar la estancia');await f.ready();
  assert.equal(f.calls.record,1);assert.equal(f.controls.get('Información de la captura').disabled,true);
  await f.nativeOrientation('portrait');assert.match(f.container.textContent,/Gira el móvil/);
  assert.equal(f.calls.stop,0,'rotation does not discard or stop the actual original');
  await f.press('Terminar grabación');
  assert.equal(f.calls.saves.length,1);assert.equal(f.calls.saves[0][0],'file:///original.mp4');
  assert.match(f.container.textContent,/Vídeo guardado/);assert.ok(f.controls.get('Terminar captura'));
 }finally{await f.close();}
});

test('Android native window rotation permits the same guide and failed persistence never reports a saved video',async()=>{
 const f=await fixture({os:'android',save:async()=>{throw Error('Guardado pendiente: conserva el original');}});
 try{
  await f.press('Iniciar guía');await f.ready();assert.equal(f.controls.get('Gira el móvil para grabar').disabled,true);
  await f.resize(844,390);await f.press('Empezar a grabar la estancia');await f.ready();await f.press('Terminar grabación');
  assert.equal(f.calls.record,1);assert.match(f.container.textContent,/Guardado pendiente/);assert.doesNotMatch(f.container.textContent,/Vídeo guardado/);
  assert.equal(f.controls.has('Terminar captura'),false);
 }finally{await f.close();}
});

test('installed native config plugin emits the approved Spanish motion usage without health permissions',async()=>{
 const app=JSON.parse(readFileSync('app.json','utf8')).expo;
 const entry=app.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-sensors');assert.ok(entry);
 assert.equal(entry[1].motionPermission,'GO necesita detectar el movimiento de tu móvil para guiarte durante la grabación');
 const loaded=req('expo-sensors/app.plugin.js'),plugin=loaded.default??loaded;
 const config=plugin({name:app.name,slug:app.slug},entry[1]);
 const result=await config.mods.ios.infoPlist({...config,modResults:{}});
 assert.equal(result.modResults.NSMotionUsageDescription,entry[1].motionPermission);
 assert.equal(Object.keys(result.modResults).some(k=>/Health/i.test(k)),false);
});


test('web never starts native camera or movement permissions and explains the supported mobile entry',async()=>{
 const f=await fixture({os:'web',cameraGranted:false});try{
  await f.press('Iniciar guía');assert.match(f.container.textContent,/Expo Go en un dispositivo móvil/);
  assert.equal(f.calls.cameraPermission,0);assert.equal(f.calls.motionCheck,0);assert.equal(f.camera,undefined);
 }finally{await f.close();}
});
