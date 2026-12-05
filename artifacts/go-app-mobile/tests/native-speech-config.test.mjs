import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url),{withNativeSpeechRecognition}=require('../scripts/native-speech-config.cjs');
test('Expo Go config remains resolvable before the optional recognizer package is installed',()=>{
 const config={name:'GO App',plugins:['expo-router']};assert.equal(withNativeSpeechRecognition(config,{resolvePackage:()=>{throw Error('missing');},required:false}),config);
 assert.throws(()=>withNativeSpeechRecognition(config,{resolvePackage:()=>{throw Error('missing');},required:true}),/58\.0\.1.*independiente/);
});
test('an installed recognizer configures native microphone permissions and Android speech service visibility once',()=>{
 const config={name:'GO App',plugins:['expo-router']},resolvePackage=name=>{assert.equal(name,'expo-speech-recognition/package.json');return '/installed/package.json';};
 const native=withNativeSpeechRecognition(config,{resolvePackage});assert.equal(native.name,config.name);assert.equal(config.plugins.length,1);
 const plugin=native.plugins.at(-1);assert.equal(plugin[0],'expo-speech-recognition');assert.match(plugin[1].microphonePermission,/pulsar/);assert.ok(plugin[1].androidSpeechServicePackages.includes('com.google.android.as'));
 assert.equal(withNativeSpeechRecognition(native,{resolvePackage}),native);
});

const eas = require('../eas.json');
const app = require('../app.json').expo;
const identity = {
 GO_VOICE_EAS_OWNER:'approved-team',
 GO_VOICE_EAS_SLUG:'go-voice-sample',
 GO_VOICE_EAS_PROJECT_ID:'11111111-1111-4111-8111-111111111111',
 GO_VOICE_IOS_BUNDLE_IDENTIFIER:'com.example.go.voice.dev',
};
const devApi='https://api-dev.example.invalid/api';
const voiceEnv = {...eas.build['voice-ios-dev'].env,...identity,GO_AUTHORIZED_DEV_API_URL:devApi,EXPO_PUBLIC_API_URL:devApi,EXPO_PUBLIC_DOMAIN:'api-dev.example.invalid'};
function resolveApp(env, hasRecognizer = true) {
 const context = {
  module:{exports:{}}, process:{env}, URL,
  require:name=>{
   if(name==='node:os')return {hostname:()=>''};
   assert.equal(name,'./scripts/native-speech-config.cjs');
   return {withNativeSpeechRecognition:(config,options)=>withNativeSpeechRecognition(config,{
    ...options,resolvePackage:()=>{if(!hasRecognizer)throw Error('missing');return 'installed';},
   })};
  },
 };
 runInNewContext(readFileSync(new URL('../app.config.js',import.meta.url),'utf8'),context);
 return context.module.exports({config:app});
}

test('voice EAS produces its own iOS app and scheme with a bundled client and the DEV API',()=>{
 const profile=eas.build['voice-ios-dev'];
 assert.equal(profile.distribution,'internal');
 assert.equal(profile.developmentClient,false);
 assert.equal(profile.ios.simulator,false);
 assert.equal(profile.ios.buildConfiguration,'Release');
 assert.equal(profile.env.EXPO_PUBLIC_API_URL,undefined);
 assert.equal(profile.env.EXPO_PUBLIC_DOMAIN,undefined);
 const config=resolveApp(voiceEnv);
 assert.equal(config.ios.bundleIdentifier,identity.GO_VOICE_IOS_BUNDLE_IDENTIFIER);
 assert.equal(config.scheme,'go-app-voice-dev');
 assert.equal(config.extra.eas.projectId,identity.GO_VOICE_EAS_PROJECT_ID);
 assert.equal(config.updates.enabled,false);
 assert.equal(config.plugins.at(-1)[0],'expo-speech-recognition');
});

test('voice EAS rejects production, conflicting native profiles, missing signing identity and missing speech',()=>{
 for(const env of [
  {...voiceEnv,EXPO_PUBLIC_API_URL:'https://production.example.invalid/api'},
  {...voiceEnv,EXPO_PUBLIC_DOMAIN:'production.example.invalid'},
  {...voiceEnv,GO_SPACES_NATIVE_CAPTURE:'1'},
  {EAS_BUILD_PROFILE:'voice-ios-dev'},
 ])assert.throws(()=>resolveApp(env),/perfil voice-ios-dev/);
 assert.throws(()=>resolveApp({...voiceEnv,GO_VOICE_IOS_BUNDLE_IDENTIFIER:'com.example.go'}),/\.voice\.dev/);
 assert.throws(()=>resolveApp(voiceEnv,false),/Falta expo-speech-recognition/);
});

test('Expo Go and the existing Espacios profile retain their identity and native setup',()=>{
 const expoGo=resolveApp({RCT_METRO_PORT:'8088'},false);
 assert.equal(expoGo.scheme,app.scheme);
 assert.equal(expoGo.ios.bundleIdentifier,app.ios.bundleIdentifier);
 const spaces=resolveApp(eas.build['spaces-development'].env);
 assert.equal(spaces.scheme,app.scheme);
 assert.equal(spaces.plugins.at(-1),'./modules/go-space-capture-native/plugin/index.cjs');
});
