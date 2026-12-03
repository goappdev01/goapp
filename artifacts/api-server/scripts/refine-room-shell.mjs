#!/usr/bin/env node
/** Correct only an estimated closing envelope, retaining all original geometry and photographs. */
import fs from 'node:fs/promises';import path from 'node:path';import {createHash,randomUUID}from'node:crypto';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt,encodeVerifiedMeshopt}from'./space-model-meshopt.mjs';
const[sourceArg,outArg,heightArg]=process.argv.slice(2),height=Number(heightArg);if(!outArg||!Number.isFinite(height))throw Error('Usage: source-model independent-output estimated-ceiling-height');
const source=path.resolve(sourceArg),out=path.resolve(outArg);if(out===source||out.startsWith(source+path.sep)||source.startsWith(out+path.sep))throw Error('Independent output required');
const hash=b=>createHash('sha256').update(b).digest('hex'),meta=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(source,'model.glb'));
if(hash(bytes)!==meta.sha256||meta.provider!=='go-hybrid'||meta.provenance.simulated!==true)throw Error('Source identity mismatch');
const oldHeight=meta.provenance.bounds.ceiling;if(height<=oldHeight||height-oldHeight>1.5)throw Error('Estimate outside bounded correction');
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes),fingerprint=()=>JSON.stringify(doc.getRoot().listNodes().filter(n=>n.getMesh()&&n.getExtras().geometryOrigin!=='estimated').map(n=>({matrix:n.getWorldMatrix(),primitives:n.getMesh().listPrimitives().map(p=>({idx:Array.from(p.getIndices().getArray()),attributes:p.listSemantics().sort().map(key=>({key,dataHash:hash(Buffer.from(p.getAttribute(key).getArray().buffer)),normalized:p.getAttribute(key).getNormalized()})),texture:hash(p.getMaterial().getBaseColorTexture().getImage())}))}))),original=fingerprint();
let verticesChanged=0;const changedNodes=[];
for(const node of doc.getRoot().listNodes())if(node.getMesh()&&node.getExtras().geometryOrigin==='estimated'&&node.getName()!=='suelo'){
 let changed=false;for(const p of node.getMesh().listPrimitives()){const a=p.getAttribute('POSITION'),v=a.getArray().slice();for(let i=1;i<v.length;i+=3)if(Math.abs(v[i]-oldHeight)<.00001){v[i]=height;verticesChanged++;changed=true;}a.setArray(v);}
 if(changed){changedNodes.push(node.getName());node.setExtras({...node.getExtras(),estimatedCeilingHeight:height,previousEstimatedCeilingHeight:oldHeight,measurementEligible:false});}
}
if(verticesChanged!==12||changedNodes.length!==5||original!==fingerprint())throw Error('Unexpected envelope or original geometry changed');
const result=await encodeVerifiedMeshopt(io,doc),digest=hash(result.bytes),id=randomUUID(),versionId=randomUUID(),{furniture,...provenance}=meta.provenance;
const report={id,versionId,sourceSha256:meta.sha256,sha256:digest,bytes:result.bytes.length,previousEstimatedCeilingHeight:oldHeight,estimatedCeilingHeight:height,units:'uncalibrated-model-units',verticesChanged,changedNodes,originalGeometryExact:true,originalTextureBytesExact:true,originalFurniturePositionsExact:true,originalIncidentsMigrated:false,paidCalls:0,visualReviewPending:true};
const next={...meta,id,versionId,name:'SALÓN — REALISTA SIMULADO · continuidad superior',bytes:result.bytes.length,sha256:digest,modelVersion:'hybrid-'+digest.slice(0,32),createdAt:new Date().toISOString(),provenance:{...provenance,parentVersionId:meta.versionId,parentModelSha256:meta.sha256,bounds:{...provenance.bounds,ceiling:height},shellCorrection:report,compression:result.proof}};
await fs.mkdir(out,{recursive:false});for(const[name,data]of[['model.glb',result.bytes],['manifest.json',JSON.stringify(next,null,2)],['SHELL_REVIEW.json',JSON.stringify(report,null,2)]])await fs.writeFile(path.join(out,name),data,{flag:'wx'});
if(hash(await fs.readFile(path.join(source,'model.glb')))!==meta.sha256)throw Error('Source changed');console.log(JSON.stringify(report));
