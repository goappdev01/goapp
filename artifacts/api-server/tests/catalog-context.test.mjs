import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import express from 'express';

test('owner GO IA classifies from saved company context; retired readers never run',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'go-catalog-context-')),original=globalThis.fetch,env={...process.env};let sector='restauracion',sub='restaurante',allowed=true,engineCalls=0;
 globalThis.__contextExtract=async()=>{engineCalls++;return{method:'ocr',services:[{name:'Entrada independiente',price:8.5,duration:null,description:'',category:'Entrantes'}]};};
 await build({entryPoints:['src/routes/ownerCatalog.ts'],outfile:path.join(dir,'owner.mjs'),bundle:true,platform:'node',format:'esm',plugins:[{name:'native-fixture',setup(b){b.onResolve({filter:/catalogAi$/},()=>({path:'native',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:'export const interpretCatalog=async(...args)=>(await globalThis.__contextExtract(...args)).services;export const catalogAiStatus=async()=>({available:true});export const organizeCatalogCategories=async()=>{throw Error("Not used");};export const organizeCatalogHierarchy=organizeCatalogCategories;'}));}}]});
 const {registerOwnerCatalog}=await import(pathToFileURL(path.join(dir,'owner.mjs')));let serial=0;
 const app=express();app.use(express.json());app.use((req,res,next)=>{res.locals.adminUserId='isolated-'+serial++;next();});
 registerOwnerCatalog(app,(_req,res,next)=>allowed?next():res.status(403).json({error:'Denied'}));
 Object.assign(process.env,{SUPABASE_URL:'https://synthetic.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture'});
 globalThis.fetch=async(url,init)=>String(url).startsWith('https://synthetic.invalid')?Response.json([{payload:{config:{sectorId:sector,subId:sub}}}]):original(url,init);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const url=`http://127.0.0.1:${server.address().port}/business-documents/legacy/catalog-import/ai/interpret`;
 const post=()=>original(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:'image',mime:'image/jpeg',content_base64:'isolated-fixture'})});
 try{
  for(const activity of ['restaurante','terraza','heladeria']){sub=activity;const response=await post();assert.equal(response.status,200);assert.equal((await response.json()).services[0].kind,'product');}
  sector='belleza';sub='peluqueria';assert.equal((await(await post()).json()).services[0].kind,'service');
  allowed=false;assert.equal((await post()).status,403);assert.equal(engineCalls,4);
 }finally{await new Promise(r=>server.close(r));globalThis.fetch=original;delete globalThis.__contextExtract;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);await rm(dir,{recursive:true,force:true});}
});
