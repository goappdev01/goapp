import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('../../go-app-mobile/node_modules/typescript');
const context={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/openAiPrivacy.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
const {prepareOpenAiTransfer:guard}=context.exports;
test('private incidental context cannot leave through optional planners even with a generic consent flag',()=>{
 for(const purpose of ['booking-interpretation','go-plan']){
  assert.equal(guard(purpose,undefined).allowed,false);
  assert.equal(guard(purpose,true).allowed,false);
 }
});
test('a specific consent is required for text and both voice routes',()=>{
 for(const purpose of ['central-conversation','central-transcription','booking-transcription']){
  assert.equal(guard(purpose,false,[{role:'user',text:'synthetic'}]).allowed,false);
 }
 assert.equal(guard('central-transcription',true).allowed,true);
 assert.equal(guard('booking-transcription',true).allowed,true);
});
test('central conversation sends only the current exchange and immediate prior turn',()=>{
 const messages=[{role:'user',text:'Private synthetic old context'},{role:'assistant',text:'old reply'},{role:'user',text:'current question'},{role:'assistant',text:'context reply'},{role:'user',text:'follow-up'}];
 const result=guard('central-conversation',true,messages);
 assert.equal(result.allowed,true);
 assert.equal(result.messages.length,3);
 assert.ok(!JSON.stringify(result.messages).includes('Private synthetic old context'));
 assert.equal(guard('central-conversation',true,[{role:'assistant',text:'not a request'}]).allowed,false);
});
