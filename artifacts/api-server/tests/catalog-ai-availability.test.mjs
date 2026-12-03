import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
test('catalogue availability distinguishes account, budget, disabled and connection without exposing technical configuration or inferring',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-catalog-status-')),before={...process.env},original=globalThis.fetch;
 try{
  await build({entryPoints:['src/lib/catalogPipeline.ts'],outfile:path.join(dir,'api.mjs'),bundle:true,format:'esm',platform:'node'});
  const {catalogCapabilities,catalogExtraction}=await import(pathToFileURL(path.join(dir,'api.mjs')));
  Object.assign(process.env,{SUPABASE_URL:'https://synthetic.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',GO_CENTRAL_AI_ENABLED:'true',GO_CENTRAL_AI_TEST_MODE:'true',GO_CENTRAL_AI_MODEL:'gpt-5.4-mini',GO_CENTRAL_AI_LEDGER_SECRET:'x'.repeat(64),OPENAI_API_KEY:'synthetic',OPENAI_PROJECT_ID:'proj_synthetic',OPENAI_ORGANIZATION_ID:'org-synthetic'});
  let mode='account',calls=0;
  globalThis.fetch=async url=>{
   assert.match(String(url),/^https:\/\/synthetic.invalid\/rest\/v1\/rpc\/go_ai_test_control$/,'no provider inference');calls++;
   if(mode==='account')return Response.json({message:'AI_ACCESS_DENIED'},{status:403});
   if(mode==='unavailable')throw Error('network');
   return Response.json({enabled:mode!=='disabled',remainingMicroUsd:mode==='budget'?100:3858175});
  };
  for(const reason of ['account','budget','disabled','unavailable']){
   mode=reason;const c=await catalogCapabilities('Bearer fixture',true);assert.equal(c.goAi,false);assert.equal(c.goAiReason,reason);
   assert.deepEqual(Object.keys(c).sort(),['goAi','goAiReason','image','pdf','url']);
  }
  mode='available';assert.equal((await catalogCapabilities('Bearer fixture',true)).goAi,true);
  const count=calls;process.env.GO_CENTRAL_AI_ENABLED='false';
  assert.equal((await catalogCapabilities('Bearer fixture',true)).goAiReason,'disabled');assert.equal(calls,count);
  const reply={statusCode:0,setHeader(){},status(code){this.statusCode=code;return this;},json(body){this.body=body;}};
  await catalogExtraction({},reply,'fixture',false);assert.equal(reply.statusCode,410);assert.equal(reply.body.code,'CATALOG_READER_RETIRED');assert.equal(calls,count);
 }finally{globalThis.fetch=original;for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);await rm(dir,{recursive:true,force:true});}
});
