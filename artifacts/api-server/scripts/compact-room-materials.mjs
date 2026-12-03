#!/usr/bin/env node
/** Compact an appearance-only derivative without changing any vertex attribute or triangle. */
import fs from 'node:fs/promises';import path from 'node:path';import {createHash,randomUUID}from'node:crypto';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt,encodeVerifiedMeshopt}from'./space-model-meshopt.mjs';
const[sourceArg,outArg]=process.argv.slice(2);if(!outArg)throw Error('Usage: prepared-model independent-output');
const source=path.resolve(sourceArg),out=path.resolve(outArg);if(out===source||out.startsWith(source+path.sep)||source.startsWith(out+path.sep))throw Error('Independent output required');
const hash=b=>createHash('sha256').update(b).digest('hex'),meta=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(source,'model.glb'));
if(hash(bytes)!==meta.sha256)throw Error('Source changed');
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes),root=doc.getRoot(),buffer=root.listBuffers()[0],matrices=root.listNodes().map(n=>n.getWorldMatrix());
let beforePrimitives=0,afterPrimitives=0,triangles=0,checkedCorners=0,verticesBefore=0,verticesAfter=0;
for(const mesh of root.listMeshes()){
 const groups=new Map();for(const p of [...mesh.listPrimitives()]){
  beforePrimitives++;verticesBefore+=p.getAttribute('POSITION').getCount();if(p.getMode()!==4||p.listTargets().length)throw Error('Only static triangles supported');
  if(p.getIndices().getCount()===0){mesh.removePrimitive(p);p.dispose();continue;}
  const m=p.getMaterial();if(m.listExtensions().some(e=>e.extensionName!=='KHR_materials_unlit'))throw Error('Material extension requires explicit review');
  const key=JSON.stringify({photo:hash(m.getBaseColorTexture().getImage()),color:m.getBaseColorFactor(),doubleSided:m.getDoubleSided(),alpha:m.getAlphaMode(),cutoff:m.getAlphaCutoff(),extensions:m.listExtensions().map(e=>e.extensionName),attributes:p.listSemantics().sort().map(k=>{const a=p.getAttribute(k);return[k,a.getType(),a.getNormalized(),a.getArray().constructor.name];})});
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);
 }
 for(const group of groups.values()){
  const semantics=group[0].listSemantics().sort(),arrays=semantics.map(()=>[]),unique=new Map(),index=[];
  for(const p of group){const accessors=semantics.map(s=>p.getAttribute(s)),sourceArrays=accessors.map(a=>a.getArray()),remap=new Int32Array(accessors[0].getCount()).fill(-1);
   for(const v of p.getIndices().getArray()){
    let target=remap[v];if(target<0){const tuple=sourceArrays.flatMap((a,k)=>Array.from(a.subarray(v*accessors[k].getElementSize(),(v+1)*accessors[k].getElementSize()))),key=tuple.join(',');target=unique.get(key);
     if(target===undefined){target=unique.size;unique.set(key,target);for(let k=0;k<sourceArrays.length;k++){const size=accessors[k].getElementSize();for(let j=0;j<size;j++)arrays[k].push(sourceArrays[k][v*size+j]);}}
     remap[v]=target;
    }
    for(let k=0;k<sourceArrays.length;k++){const size=accessors[k].getElementSize();for(let j=0;j<size;j++)if(!Object.is(sourceArrays[k][v*size+j],arrays[k][target*size+j]))throw Error('Compaction changed an attribute');}
    index.push(target);checkedCorners++;
   }
  }
  const p=doc.createPrimitive().setMaterial(group[0].getMaterial()).setExtras({...group[0].getExtras(),storageCompacted:true}).setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(Uint32Array.from(index)));
  for(let k=0;k<semantics.length;k++){const a=group[0].getAttribute(semantics[k]);p.setAttribute(semantics[k],doc.createAccessor().setBuffer(buffer).setType(a.getType()).setNormalized(a.getNormalized()).setArray(new(a.getArray().constructor)(arrays[k])));}
  for(const old of group){mesh.removePrimitive(old);old.dispose();}mesh.addPrimitive(p);triangles+=index.length/3;afterPrimitives++;verticesAfter+=unique.size;
 }
}
for(const list of[root.listAccessors(),root.listMaterials(),root.listTextures()])for(const property of list){const parents=property.listParents();if(parents.length===1&&parents[0]===root)property.dispose();}
if(root.listNodes().some((n,i)=>JSON.stringify(n.getWorldMatrix())!==JSON.stringify(matrices[i]))||checkedCorners!==triangles*3)throw Error('Transforms or triangle accounting changed');
const result=await encodeVerifiedMeshopt(io,doc),digest=hash(result.bytes),id=randomUUID(),versionId=randomUUID();
const report={id,versionId,sourceSha256:meta.sha256,sha256:digest,bytes:result.bytes.length,beforePrimitives,afterPrimitives,verticesBefore,verticesAfter,triangles,checkedCorners,everyIndexedAttributeExact:true,originalTriangleOrderWithinMaterialExact:true,worldTransformsExact:true,trianglesRemoved:0,texturePixelsChanged:false,paidCalls:0,physicalIPhonePending:true};
if(result.bytes.length>40000000)throw Error('Mobile model size limit');
const next={...meta,id,versionId,name:'SALÓN — REALISTA SIMULADO · entrada mejorada',modelVersion:'hybrid-'+digest.slice(0,32),bytes:result.bytes.length,sha256:digest,createdAt:new Date().toISOString(),provenance:{...meta.provenance,parentVersionId:meta.versionId,parentModelSha256:meta.sha256,appearanceStorage:report,compression:result.proof}};
await fs.mkdir(out,{recursive:false});for(const[name,data]of[['model.glb',result.bytes],['manifest.json',JSON.stringify(next,null,2)],['COMPACTION_REVIEW.json',JSON.stringify(report,null,2)]])await fs.writeFile(path.join(out,name),data,{flag:'wx'});
if(hash(await fs.readFile(path.join(source,'model.glb')))!==meta.sha256)throw Error('Source changed');console.log(JSON.stringify(report));
