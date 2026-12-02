import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

test('vision is opt-in, shares the cumulative ledger and sends sanitized selected pixels without tools or retries (provider fixture)',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-vision-contract-')),original=globalThis.fetch,env={...process.env};
 let images=0,provider=0,reserve=0;let pdf=false;const settlements=[];let failure=false;
 globalThis.__catalogPrepare=async(mime,encoded)=>{images++;assert.equal(mime,'image/jpeg');assert.equal(encoded,'selected-private-photo');return 'data:image/jpeg;base64,c2FuaXRpemVk';};
 await build({entryPoints:['src/lib/catalogAi.ts'],outfile:path.join(dir,'ai.mjs'),bundle:true,platform:'node',format:'esm',plugins:[{
  name:'document-contract',setup(b){b.onResolve({filter:/^\.\/catalogDocument$/},()=>({path:'document',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const catalogVisionImage=(...v)=>globalThis.__catalogPrepare(...v); export const catalogVisionPdf=async()=>["data:image/jpeg;base64,c2FuaXRpemVk","data:image/jpeg;base64,cGFnZTI="]; export const extractCatalogDocument=()=>{throw Error("classic OCR forbidden");};',loader:'js'}));}
 }]});
 const {interpretCatalog}=await import(pathToFileURL(path.join(dir,'ai.mjs')));
 Object.assign(process.env,{SUPABASE_URL:'https://synthetic.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',GO_CENTRAL_AI_ENABLED:'true',GO_CENTRAL_AI_TEST_MODE:'true',GO_CENTRAL_AI_MODEL:'gpt-5.4-mini',GO_CENTRAL_AI_LEDGER_SECRET:'x'.repeat(64),OPENAI_API_KEY:'fixture',OPENAI_PROJECT_ID:'proj_fixture',OPENAI_ORGANIZATION_ID:'org-fixture'});
 globalThis.fetch=async(url,init)=>{
  if(String(url).includes('/go_ai_test_control')){const {p_operation:op,p_payload:p}=JSON.parse(init.body);if(op==='status')return Response.json({enabled:true,remainingMicroUsd:4000000});if(op==='reserve'){reserve++;assert.equal(p.maximum,200000);return Response.json({});}if(op==='settle'){settlements.push(p);return Response.json({});}}
  provider++;const body=JSON.parse(init.body);assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(body.model,'gpt-5.4-mini');assert.equal(body.store,false);assert.deepEqual(body.tools,[]);assert.equal(body.max_output_tokens,4800);
  assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,c2FuaXRpemVk');assert.equal(body.input[0].content[1].detail,'high');assert.ok(!init.body.includes('selected-private-photo'));if(pdf){assert.equal(body.input[0].content.length,3);assert.equal(body.input[0].content[2].image_url,'data:image/jpeg;base64,cGFnZTI=');}
  if(failure) return Response.json({},{status:503});
  return Response.json({status:'completed',usage:{input_tokens:4000,output_tokens:1000},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({services:[{name:'Producto leído',price:null,duration:null,description:'',category:'',variant:''}]})}]}]});
 };
 try{
  const body={source:'image',mime:'image/jpeg',content_base64:'selected-private-photo',text:'',consent:false,requestId:'11111111-1111-4111-8111-111111111111'};
  await assert.rejects(interpretCatalog('Bearer fixture',body),/Autoriza/);assert.equal(images,0);assert.equal(provider,0);
  const result=await interpretCatalog('Bearer fixture',{...body,consent:true});assert.equal(result[0].price,null);assert.equal(result[0].needsReview,true);assert.equal(settlements[0].cost,7500);assert.equal(settlements[0].certain,true);
  failure=true;await assert.rejects(interpretCatalog('Bearer fixture',{...body,consent:true,requestId:'22222222-2222-4222-8222-222222222222'}),/No se repetirá/);
  assert.equal(provider,2);assert.equal(reserve,2);assert.equal(settlements[1].certain,false);
  pdf=true;failure=false;await interpretCatalog('Bearer fixture',{...body,source:'pdf',mime:'application/pdf',content_base64:'selected-private-pdf',consent:true,requestId:'33333333-3333-4333-8333-333333333333'});assert.equal(provider,3);assert.equal(reserve,3);assert.equal(settlements[2].certain,true);
 }finally{globalThis.fetch=original;delete globalThis.__catalogPrepare;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);await rm(dir,{recursive:true,force:true});}
});

test('AI-only capabilities never start the classic OCR/PDF probes; shared legacy capability contract remains available',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-ai-capability-'));let native=0;globalThis.__nativeProbe=()=>{native++;return{image:true,pdf:true};};
 try{await build({entryPoints:['src/lib/catalogPipeline.ts'],outfile:path.join(dir,'pipeline.mjs'),bundle:true,platform:'node',format:'esm',plugins:[{name:'capabilities',setup(b){b.onResolve({filter:/^\.\/catalog(?:Document|Ai)$/},args=>({path:args.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'js',contents:args.path.endsWith('Document')?'export const catalogDocumentCapabilities=()=>globalThis.__nativeProbe();export const extractCatalogDocument=()=>{throw Error("No OCR");};':'export const catalogAiAvailable=async()=>true;export const interpretCatalog=()=>{throw Error("No inference");};'}));}}]});
 const {catalogCapabilities}=await import(pathToFileURL(path.join(dir,'pipeline.mjs')));assert.deepEqual(await catalogCapabilities('Bearer fixture',true),{url:false,image:false,pdf:false,goAi:true});assert.equal(native,0);assert.equal((await catalogCapabilities('Bearer fixture')).image,true);assert.equal(native,1);
 }finally{delete globalThis.__nativeProbe;await rm(dir,{recursive:true,force:true});}
});
