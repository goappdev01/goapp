import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,rn,evaluate}=require('./tests/helpers/react-lifecycle.cjs');

import {reviewFixture} from './helpers/catalog-review-fixture.mjs';

test('legacy source flags cannot restore OCR; the common GO IA consent precedes source acceptance',async()=>{
 const rows=[{name:'Producto interpretado',price:8,duration:null,description:''}],f=await reviewFixture({rows,isAi:false,automaticMenu:false,sourceFile:null});try{
  assert.equal(f.calls.ai,0);assert.equal(f.calls.ocr,0);assert.doesNotMatch(f.container.textContent,/OpenAI|presupuesto|créditos/);
  await f.settle(()=>f.get('catalog-ai-privacy').onPress());assert.match(f.container.textContent,/OpenAI/);assert.equal(f.calls.ai,0);
  await f.render({sourceFile:{source:'image',mime:'image/jpeg',content_base64:'selected'},selectionId:'11111111-1111-4111-8111-111111111111'});
  assert.equal(f.calls.ai,1);assert.equal(f.calls.ocr,0);assert.equal(f.calls.saved.length,0);
 }finally{await f.close();}
});

test('AI operational errors hide internal provider/budget names and retain the support reference; OCR diagnostics remain intact',()=>{
 const {catalogImportErrorMessage}=evaluate('data/catalogImportError.ts');
 const ref='11111111-1111-4111-8111-111111111111',error={message:'OpenAI budget exhausted',code:'GO_CENTRAL_AI_BUDGET_EXHAUSTED',requestId:ref};
 const visible=catalogImportErrorMessage(error,true);assert.doesNotMatch(visible,/OpenAI|budget|BUDGET/);assert.match(visible,/GO IA/);assert.ok(visible.includes(ref));
 assert.match(catalogImportErrorMessage({message:'El lector no está instalado',code:'CATALOG_ENGINE_MISSING'}),/CATALOG_ENGINE_MISSING/);
});
