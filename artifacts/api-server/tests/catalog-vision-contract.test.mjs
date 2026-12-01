import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

test('vision is opt-in, shares the cumulative ledger and sends sanitized selected pixels without tools or retries (provider fixture)',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-vision-contract-')),original=globalThis.fetch,env={...process.env};
 let images=0,provider=0,reserve=0;const settlements=[];let failure=false;
 globalThis.__catalogPrepare=async(mime,encoded)=>{images++;assert.equal(mime,'image/jpeg');assert.equal(encoded,'selected-private-photo');return 'data:image/jpeg;base64,c2FuaXRpemVk';};
 await build({entryPoints:['src/lib/catalogAi.ts'],outfile:path.join(dir,'ai.mjs'),bundle:true,platform:'node',format:'esm',plugins:[{
  name:'document-contract',setup(b){b.onResolve({filter:/^\.\/catalogDocument$/},()=>({path:'document',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const catalogVisionImage=(...v)=>globalThis.__catalogPrepare(...v); export const extractCatalogDocument=()=>{throw Error("image must reach vision, not OCR text");};',loader:'js'}));}
 }]});
 const {interpretCatalog}=await import(pathToFileURL(path.join(dir,'ai.mjs')));
 Object.assign(process.env,{SUPABASE_URL:'https://synthetic.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',GO_CENTRAL_AI_ENABLED:'true',GO_CENTRAL_AI_TEST_MODE:'true',GO_CENTRAL_AI_MODEL:'gpt-5.4-mini',GO_CENTRAL_AI_LEDGER_SECRET:'x'.repeat(64),OPENAI_API_KEY:'fixture',OPENAI_PROJECT_ID:'proj_fixture',OPENAI_ORGANIZATION_ID:'org-fixture'});
 globalThis.fetch=async(url,init)=>{
  if(String(url).includes('/go_ai_test_control')){const {p_operation:op,p_payload:p}=JSON.parse(init.body);if(op==='status')return Response.json({enabled:true,remainingMicroUsd:4000000});if(op==='reserve'){reserve++;assert.equal(p.maximum,200000);return Response.json({});}if(op==='settle'){settlements.push(p);return Response.json({});}}
  provider++;const body=JSON.parse(init.body);assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(body.model,'gpt-5.4-mini');assert.equal(body.store,false);assert.deepEqual(body.tools,[]);assert.equal(body.max_output_tokens,4800);
  assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,c2FuaXRpemVk');assert.equal(body.input[0].content[1].detail,'high');assert.ok(!init.body.includes('selected-private-photo'));
  if(failure) return Response.json({},{status:503});
  return Response.json({status:'completed',usage:{input_tokens:4000,output_tokens:1000},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({services:[{name:'Producto leído',price:null,duration:null,description:'',category:'',variant:''}]})}]}]});
 };
 try{
  const body={source:'image',mime:'image/jpeg',content_base64:'selected-private-photo',text:'',consent:false,requestId:'11111111-1111-4111-8111-111111111111'};
  await assert.rejects(interpretCatalog('Bearer fixture',body),/Autoriza/);assert.equal(images,0);assert.equal(provider,0);
  const result=await interpretCatalog('Bearer fixture',{...body,consent:true});assert.equal(result[0].price,null);assert.equal(result[0].needsReview,true);assert.equal(settlements[0].cost,7500);assert.equal(settlements[0].certain,true);
  failure=true;await assert.rejects(interpretCatalog('Bearer fixture',{...body,consent:true,requestId:'22222222-2222-4222-8222-222222222222'}),/No se repetirá/);
  assert.equal(provider,2);assert.equal(reserve,2);assert.equal(settlements[1].certain,false);
 }finally{globalThis.fetch=original;delete globalThis.__catalogPrepare;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);await rm(dir,{recursive:true,force:true});}
});
