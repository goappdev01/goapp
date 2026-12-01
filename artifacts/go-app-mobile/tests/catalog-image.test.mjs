import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {evaluate}=require('./tests/helpers/react-lifecycle.cjs');
test('camera/gallery share one native JPEG preparation, bound dimensions and never transmit a local URI (adapter fixture)',async()=>{
 const calls=[];let bytes='/9j/selected';
 const {prepareCatalogImage}=evaluate('data/catalogImage.ts',{'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},manipulateAsync:async(...args)=>{calls.push(args);return {base64:bytes};}}});
 const large=await prepareCatalogImage({uri:'file://selected.HEIC',width:8064,height:6048});
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['file://selected.HEIC',[{resize:{width:2600}}],{compress:.85,format:'jpeg',base64:true}]);
 assert.equal(large.mime,'image/jpeg');assert.equal(large.content_base64,bytes);assert.ok(!JSON.stringify(large).includes('file://'));
 await prepareCatalogImage({uri:'file://selected.png',width:1200,height:1800});assert.equal(calls[1][1].length,0);
 await prepareCatalogImage({uri:'file://selected.jpg',width:3000,height:4000});assert.equal(calls[2][1][0].resize.height,2600);
 bytes='invalid';await assert.rejects(prepareCatalogImage({uri:'file://x',width:300,height:300}),/preparar/);
 bytes='/9j/'+'A'.repeat(7_000_000);await assert.rejects(prepareCatalogImage({uri:'file://x',width:300,height:300}),/5 MB/);
 await assert.rejects(prepareCatalogImage({uri:'',width:0,height:0}),/dimensiones/);
});
