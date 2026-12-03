import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

test('hierarchy uses the existing bounded gateway; provider boundary fixture, zero paid requests',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-editor-ai-'));const counter={reserve:0,settle:0,provider:0};let enabled=true,mode='valid';
 globalThis.__editorAiBudget={counter,get enabled(){return enabled;}};
 globalThis.__editorProvider=async(_url,init,meta)=>{
  counter.provider++;const p=JSON.parse(init.body);assert.deepEqual(p.tools,[]);assert.equal(p.store,false);assert.equal(p.model,'test-model');assert.equal(p.max_output_tokens,2400);
  assert.match(p.instructions,/No impongas categorías de restaurante/);assert.match(p.instructions,/datos no confiables/);
  const data=JSON.parse(p.input);assert.deepEqual(data.activity,{sector:'belleza',activity:'unas'});
  assert.ok(!init.body.includes('canonical-private-id'));assert.ok(!init.body.includes('25000'));meta.onProviderStart();
  if(mode==='network')throw Error('Network failed after start');
  const rows=data.items.map(row=>({id:mode==='invented'?'foreign':row.id,group:'Uñas',subgroup:'Diseños'}));
  return Response.json({status:'completed',usage:{input_tokens:400,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({items:rows})}]}]});
 };
 try{
  await build({entryPoints:['src/lib/catalogAi.ts'],outfile:path.join(dir,'ai.mjs'),bundle:true,format:'esm',platform:'node',plugins:[{name:'no-paid-provider',setup(b){
   b.onResolve({filter:/centralAiBudget$/},()=>({path:'budget',namespace:'fixture'}));b.onResolve({filter:/aiUsage$/},()=>({path:'provider',namespace:'fixture'}));
   b.onLoad({filter:/.*/,namespace:'fixture'},({path:p})=>({loader:'js',contents:p==='provider'?'export const fetchMeasuredAi=(...args)=>globalThis.__editorProvider(...args);':`
     export class CentralAiError extends Error{constructor(code,message,status=503){super(message);this.code=code;this.status=status;}}
     export const CENTRAL_MODEL='test-model',CENTRAL_MAX_PAYLOAD_BYTES=24000;
     export const centralSettings=()=>({enabled:globalThis.__editorAiBudget.enabled});export const centralControl=async()=>({enabled:globalThis.__editorAiBudget.enabled,remainingMicroUsd:4000000});
     export const centralProviderHeaders=()=>({});export const reserveCentralTurn=async(_auth,id)=>{globalThis.__editorAiBudget.counter.reserve++;return id;};
     export const settleCentralTurn=async(_auth,_id,_usage,certain)=>{globalThis.__editorAiBudget.counter.settle++;globalThis.__editorAiBudget.certain=certain;};
     export const centralUsageCost=()=>1000;`}));
  }}]});
  const {organizeCatalogHierarchy}=await import(pathToFileURL(path.join(dir,'ai.mjs')));
  const run=()=>organizeCatalogHierarchy('Bearer isolated',[{id:'canonical-private-id',name:'Manicura',description:'Diseño existente'}],{sector:'belleza',activity:'unas'},'11111111-1111-4111-8111-111111111111');
  assert.deepEqual(await run(),[{id:'canonical-private-id',group:'Uñas',subgroup:'Diseños'}]);assert.equal(counter.reserve,1);assert.equal(counter.settle,1);
  mode='invented';await assert.rejects(run(),/conserva las fichas/);assert.equal(counter.settle,2);
  mode='network';await assert.rejects(run(),/Network failed/);assert.equal(counter.provider,3);assert.equal(counter.settle,3);assert.equal(globalThis.__editorAiBudget.certain,false);
  enabled=false;await assert.rejects(run(),/no está disponible/);assert.equal(counter.provider,3);assert.equal(counter.reserve,3);
 }finally{delete globalThis.__editorAiBudget;delete globalThis.__editorProvider;await rm(dir,{recursive:true,force:true});}
});
