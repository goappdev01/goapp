import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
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
