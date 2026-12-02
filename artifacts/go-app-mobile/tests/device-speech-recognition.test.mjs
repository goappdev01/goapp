import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ts=createRequire(import.meta.url)('typescript');
function fixture({expoGo=false,present=true,available=true,onDevice=true,granted=true,platform='ios',version=34,installed=['es-ES']}={}){
 const listeners=new Map(),options=[],calls=[],events=[],timers=new Map();let timerId=0;
 const native={isRecognitionAvailable:()=>available,supportsOnDeviceRecognition:()=>onDevice,
  requestMicrophonePermissionsAsync:async()=>{calls.push('permission');return{granted,canAskAgain:false};},
  getSupportedLocales:async()=>{calls.push('locales');return{locales:['es-ES'],installedLocales:installed};},
  start:args=>{calls.push('start');options.push(args);},stop:()=>calls.push('stop'),abort:()=>calls.push('abort'),
  addListener:(name,fn)=>{listeners.set(name,fn);return{remove:()=>listeners.delete(name)};}};
 const context={exports:{},Error,setTimeout:(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),require:name=>{
  if(name==='react-native')return{Platform:{OS:platform,Version:version}};
  assert.equal(name,'expo');return{isRunningInExpoGo:()=>expoGo,requireOptionalNativeModule:name=>{assert.equal(name,'ExpoSpeechRecognition');return present?native:null;}};
 }};
 vm.runInNewContext(ts.transpileModule(readFileSync('lib/deviceSpeechRecognition.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
 const port=context.exports.createDeviceSpeechRecognition('es-ES'),callbacks={started:()=>events.push('start'),partial:text=>events.push(['partial',text]),ended:text=>events.push(['end',text]),failed:message=>events.push(['error',message])};
 return{port,available:context.exports.deviceSpeechRecognitionAvailable,support:context.exports.getDeviceSpeechRecognitionSupport,native,listeners,options,calls,events,callbacks,timers,emit:(name,event)=>listeners.get(name)?.(event),expire:()=>[...timers.values()].forEach(t=>t.fn())};
}

test('Expo Go, missing native module, recognizer and offline support expose separate dependencies without permission or capture',async()=>{
 for(const [options,reason] of [[{expoGo:true},'expo-go'],[{present:false},'native-module-missing'],[{onDevice:false},'on-device-unavailable'],[{available:false},'recognizer-unavailable']]){
  const f=fixture(options);assert.equal(f.available(),false);assert.equal(f.support().reason,reason);
  await assert.rejects(()=>f.port.start(f.callbacks),/escrib/);assert.equal(f.calls.length,0);assert.equal(f.timers.size,0);
 }
 const f=fixture();f.native.isRecognitionAvailable=()=>{throw Error('private-native-detail');};assert.equal(f.support().reason,'runtime-error');assert.doesNotMatch(f.support().message,/private-native/);
});
test('on-device permission is asked only on GO; denial cannot start capture, ask Speech network permission or use a remote fallback',async()=>{
 const f=fixture({granted:false});assert.equal(f.available(),true);assert.equal(f.calls.length,0);
 await assert.rejects(()=>f.port.start(f.callbacks),/ajustes/);assert.deepEqual(f.calls,['permission']);assert.equal(f.listeners.size,0);
 f.native.requestMicrophonePermissionsAsync=async()=>{throw Error('private-permission-detail');};await assert.rejects(()=>f.port.start(f.callbacks),e=>{assert.doesNotMatch(e.message,/private-permission/);return true;});
});
test('compiled recognizer requires on-device mode, delivers final text once and releases listeners and timeout',async()=>{
 const f=fixture();await f.port.start(f.callbacks);f.emit('start');f.emit('result',{isFinal:false,results:[{transcript:'Un mensaje'}]});
 assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==='end'),false);
 f.port.stop();f.port.stop();assert.equal(f.calls.filter(c=>c==='stop').length,1);f.emit('result',{isFinal:true,results:[{transcript:'Un mensaje final'}]});const end=f.listeners.get('end');end();end();
 assert.equal(f.events.filter(e=>Array.isArray(e)&&e[0]==='end').length,1);assert.deepEqual(f.events.at(-1),['end','Un mensaje final']);
 assert.equal(f.options[0].requiresOnDeviceRecognition,true);assert.equal(f.options[0].recordingOptions.persist,false);assert.equal(f.options[0].lang,'es-ES');assert.equal(f.listeners.size,0);assert.equal(f.timers.size,0);
 f.port.abort();assert.equal(f.calls.filter(c=>c==='abort').length,0,'released session cannot abort another owner');
});
test('Android checks the exact installed offline locale before starting and never downloads a model automatically',async()=>{
 const missing=fixture({platform:'android',installed:['es-MX']});await assert.rejects(()=>missing.port.start(missing.callbacks),/modelo/);assert.deepEqual(missing.calls,['permission','locales']);
 const f=fixture({platform:'android',installed:['es_ES']});await f.port.start(f.callbacks);f.emit('start');assert.deepEqual(f.calls,['permission','locales','start']);f.port.abort();assert.equal(f.listeners.size,0);
});
test('abort, native errors and late permissions discard partial-only and stale results',async()=>{
 const f=fixture();await f.port.start(f.callbacks);const old=f.listeners.get('end');f.port.abort();old();assert.equal(f.events.length,0);assert.equal(f.timers.size,0);
 await f.port.start(f.callbacks);f.emit('result',{isFinal:false,results:[{transcript:'No confirmado'}]});f.emit('error',{error:'network',message:'private-native-error'});f.emit('end');assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==='end'),false);assert.equal(f.listeners.size,0);assert.doesNotMatch(f.events.at(-1)[1],/private-native/);
 let release;f.native.requestMicrophonePermissionsAsync=()=>new Promise(resolve=>release=resolve);const pending=f.port.start(f.callbacks);f.port.abort();release({granted:true});await pending;assert.equal(f.listeners.size,0);assert.equal(f.timers.size,0);
});
test('native start and finalization timeouts release the microphone, reset listeners and allow a safe retry',async()=>{
 const f=fixture();await f.port.start(f.callbacks);f.expire();assert.match(f.events.at(-1)[1],/no ha empezado/);assert.equal(f.listeners.size,0);assert.equal(f.timers.size,0);
 await f.port.start(f.callbacks);f.emit('start');f.port.stop();f.expire();assert.match(f.events.at(-1)[1],/finalizar/);assert.equal(f.listeners.size,0);assert.equal(f.timers.size,0);
 await f.port.start(f.callbacks);f.emit('start');f.emit('end');assert.deepEqual(f.events.at(-1),['end','']);
});
test('no speech, occupied capture and interrupted sessions report actionable public errors without dispatching text',async()=>{
 for(const [code,expected] of [['no-speech',/detectado voz/],['audio-capture',/ocupado/],['interrupted',/interrumpido/],['language-not-supported',/modelo/]]){
  const f=fixture();await f.port.start(f.callbacks);f.emit('start');f.emit('error',{error:code,message:'native-secret'});assert.match(f.events.at(-1)[1],expected);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==='end'),false);assert.equal(f.listeners.size,0);assert.equal(f.timers.size,0);
 }
});


test('Android 12 with a native on-device recognizer does not depend on the Android 13 locale-query API',async()=>{
 const f=fixture({platform:'android',version:31,installed:[]});await f.port.start(f.callbacks);f.emit('start');assert.equal(f.calls.includes('locales'),false);assert.equal(f.options[0].requiresOnDeviceRecognition,true);f.port.abort();
});


test('an unresponsive Android model query times out before capture and leaves a safe text fallback',async()=>{
 const f=fixture({platform:'android'});f.native.getSupportedLocales=()=>new Promise(()=>{});const pending=f.port.start(f.callbacks);
 for(let i=0;i<20&&f.timers.size===0;i++)await Promise.resolve();assert.equal(f.timers.size,1);f.expire();await assert.rejects(()=>pending,/comprobar el modelo/);assert.equal(f.calls.includes('start'),false);assert.equal(f.timers.size,0);
});
