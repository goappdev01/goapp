#!/usr/bin/env node
/** Remove incompatible photographic objects from estimated closures; preserve real meshes. */
import fs from 'node:fs/promises';import path from 'node:path';import {createHash,randomUUID}from'node:crypto';import{createRequire}from'node:module';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt,encodeVerifiedMeshopt}from'./space-model-meshopt.mjs';import * as T from '../../go-app-mobile/node_modules/three/build/three.module.js';
const jpeg=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url))('jpeg-js');
const[sourceArg,configArg,outArg]=process.argv.slice(2);if(!outArg)throw Error('Usage: source-model private-photo-config independent-output');
const source=path.resolve(sourceArg),out=path.resolve(outArg),config=JSON.parse((await fs.readFile(configArg,'utf8')).replace(/^\uFEFF/,''));
if(out===source||out.startsWith(source+path.sep)||source.startsWith(out+path.sep))throw Error('Independent output required');
const hash=b=>createHash('sha256').update(b).digest('hex'),meta=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(source,'model.glb'));
if(hash(bytes)!==meta.sha256||config.sourceSha256!==meta.sha256)throw Error('Source identity mismatch');
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes),root=doc.getRoot();
let baselineDoc,baselineMeta;
if(config.approvedBaseline){baselineMeta=JSON.parse(await fs.readFile(path.join(config.approvedBaseline,'manifest.json'),'utf8'));const b=await fs.readFile(path.join(config.approvedBaseline,'model.glb'));if(hash(b)!==baselineMeta.sha256||baselineMeta.sha256!==meta.provenance.shellCorrection?.sourceSha256)throw Error('Approved baseline changed');baselineDoc=await io.readBinary(b);}
const protectedGeometry=()=>JSON.stringify(root.listNodes().map(n=>({matrix:n.getWorldMatrix(),mesh:n.getMesh()?.listPrimitives().map(p=>({idx:Array.from(p.getIndices().getArray()),attributes:p.listSemantics().sort().map(key=>({key,dataHash:hash(Buffer.from(p.getAttribute(key).getArray().buffer)),normalized:p.getAttribute(key).getNormalized()})),photo:n.getExtras().geometryOrigin==='estimated'?null:hash(p.getMaterial().getBaseColorTexture().getImage())}))}))),before=protectedGeometry();
const lines=(await fs.readFile(path.join(config.calibration,'images.txt'),'utf8')).split(/\r?\n/).filter(l=>!l.startsWith('#')),row=lines.find((l,i)=>i%2===0&&l.trim().split(/\s+/).slice(9).join(' ')===config.image)?.trim().split(/\s+/);if(!row)throw Error('Unregistered photograph');
const c=(await fs.readFile(path.join(config.calibration,'cameras.txt'),'utf8')).split(/\r?\n/).find(l=>l.trim().split(/\s+/)[0]===row[8]).trim().split(/\s+/);if(c[1]!=='SIMPLE_RADIAL')throw Error('Unsupported calibration');
const[w,h,f,cx,cy,k]=c.slice(2).map(Number),photoBytes=await fs.readFile(path.join(config.images,config.image)),photo=jpeg.decode(photoBytes,{useTArray:true,maxMemoryUsageInMB:200});if(photo.width!==w||photo.height!==h)throw Error('Calibrated dimensions changed');
const q=new T.Quaternion(+row[2],+row[3],+row[4],+row[1]),translation=new T.Vector3(...row.slice(5,8).map(Number)),alignment=new T.Quaternion().fromArray(root.listScenes()[0].listChildren()[0].getRotation()).invert();
function project(p){const r=p.clone().applyQuaternion(alignment).applyQuaternion(q).add(translation);if(r.z<.05)return null;const x=r.x/r.z,y=r.y/r.z,radial=1+k*(x*x+y*y),px=cx+f*x*radial,py=cy+f*y*radial;if(px<2||px>=w-2||py<2||py>=h-2)return null;return{x:px,y:py};}
const report=[];
for(const node of root.listNodes())if(node.getMesh()&&node.getExtras().geometryOrigin==='estimated'&&node.getName().startsWith('pared-')){
 const primitive=node.getMesh().listPrimitives()[0],old=jpeg.decode(primitive.getMaterial().getBaseColorTexture().getImage(),{useTArray:true,maxMemoryUsageInMB:200}),channels=[[],[],[]];
 for(let i=0;i<old.data.length;i+=4){const rgb=old.data.subarray(i,i+3),min=Math.min(...rgb),max=Math.max(...rgb);if(min<165||max>248||(max-min)/max>.15)continue;for(let j=0;j<3;j++)channels[j].push(rgb[j]);}
 if(channels[0].length<100)throw Error('Insufficient plain paint observations');const paint=channels.map(a=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];});
 const baselineNode=baselineDoc?.getRoot().listNodes().find(n=>n.getName()===node.getName()&&n.getExtras().geometryOrigin==='estimated'),baselineImage=baselineNode?jpeg.decode(baselineNode.getMesh().listPrimitives()[0].getMaterial().getBaseColorTexture().getImage(),{useTArray:true,maxMemoryUsageInMB:200}):null;
 const width=node.getName()==='pared-entrada'?1536:baselineImage?1024:128,height=node.getName()==='pared-entrada'?1024:baselineImage?768:128,data=Buffer.alloc(width*height*4,255),pos=primitive.getAttribute('POSITION'),corner=[];
 const uv=primitive.getAttribute('TEXCOORD_0');
 for(const target of[[0,1],[1,1],[1,0],[0,0]]){let found=-1;for(let j=0;j<uv.getCount();j++){const tc=[];uv.getElement(j,tc);if(Math.hypot(tc[0]-target[0],tc[1]-target[1])<.00001){found=j;break;}}if(found<0)throw Error('Missing semantic wall corner');const v=[];pos.getElement(found,v);corner.push(new T.Vector3(...v).applyMatrix4(new T.Matrix4().fromArray(node.getWorldMatrix())));}
 let registeredPixels=0,preservedApprovedPixels=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const u=(x+.5)/width,v=1-(y+.5)/height,point=corner[0].clone().lerp(corner[1],u).lerp(corner[3].clone().lerp(corner[2],u),v),offset=(y*width+x)*4;
  let rgb=paint;
  // Only the entry closure uses recognizable pixels, from ONE calibrated view.
  // Approved side photographs retain their old world footprint, with neutral new
  // extension above. Texture corners follow UVs, not optimizer-dependent vertex order.
  if(node.getName()==='pared-entrada'){const hit=project(point);if(hit){const xx=Math.floor(hit.x),yy=Math.floor(hit.y),pixel=(yy*w+xx)*4;rgb=photo.data.subarray(pixel,pixel+3);registeredPixels++;}}
  else if(baselineImage){
   // Preserve the approved photograph at its OLD world height. Extending the
   // wall must never stretch its doors, pictures or furniture upwards.
   const bottom=corner[0].y+(corner[1].y-corner[0].y)*u,oldV=(point.y-bottom)/(baselineMeta.provenance.bounds.ceiling-bottom);
   if(oldV>=0&&oldV<=1){const px=Math.max(0,Math.min(baselineImage.width-1,u*baselineImage.width-.5)),py=Math.max(0,Math.min(baselineImage.height-1,(1-oldV)*baselineImage.height-.5)),xx=Math.floor(px),yy=Math.floor(py),fx=px-xx,fy=py-yy;
    rgb=[0,1,2].map(channel=>{const at=(dx,dy)=>baselineImage.data[(Math.min(baselineImage.height-1,yy+dy)*baselineImage.width+Math.min(baselineImage.width-1,xx+dx))*4+channel];return(at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy)+(at(0,1)*(1-fx)+at(1,1)*fx)*fy;});preservedApprovedPixels++;
   }
  }
  for(let j=0;j<3;j++)data[offset+j]=Math.round(rgb[j]);
 }
 const image=jpeg.encode({width,height,data},95).data,texture=doc.createTexture(node.getName()+': cierre corregido').setMimeType('image/jpeg').setImage(image),material=primitive.getMaterial().clone().setBaseColorTexture(texture);
 primitive.setMaterial(material);node.setExtras({...node.getExtras(),appearanceOrigin:node.getName()==='pared-entrada'?'registered-photo-on-estimated-plane':baselineImage?'approved-photo-at-original-world-height':'estimated-plain-paint',estimatedPaintColor:paint,measurementEligible:false});
 report.push({surface:node.getName(),paintObservations:channels[0].length,paintColor:paint,width,height,registeredPixels,preservedApprovedPixels,approvedWorldPlacementRetained:node.getName()!=='pared-entrada'&&!!baselineImage,textureSha256:hash(image),newObjectsFromMixedViews:false});
}
if(report.length!==4||before!==protectedGeometry())throw Error('Original geometry, transforms, UVs or photographic mesh changed');
const result=await encodeVerifiedMeshopt(io,doc),digest=hash(result.bytes),id=randomUUID(),versionId=randomUUID(),audit={id,versionId,sourceSha256:meta.sha256,sha256:digest,bytes:result.bytes.length,surfaces:report,
 sourceImage:config.image,sourcePhotoSha256:hash(photoBytes),allGeometryExact:true,originalMeshPhotographsExact:true,allUVsExact:true,furnitureLayoutChanged:false,originalIncidentsMigrated:false,paidCalls:0,visualReviewPending:true};
const next={...meta,id,versionId,name:'SALÓN — REALISTA SIMULADO · entrada mejorada',modelVersion:'hybrid-'+digest.slice(0,32),bytes:result.bytes.length,sha256:digest,createdAt:new Date().toISOString(),provenance:{...meta.provenance,parentVersionId:meta.versionId,parentModelSha256:meta.sha256,shellAppearanceCorrection:audit,compression:result.proof}};
await fs.mkdir(out,{recursive:false});for(const[name,data]of[['model.glb',result.bytes],['manifest.json',JSON.stringify(next,null,2)],['SHELL_APPEARANCE_REVIEW.json',JSON.stringify(audit,null,2)]])await fs.writeFile(path.join(out,name),data,{flag:'wx'});
if(hash(await fs.readFile(path.join(source,'model.glb')))!==meta.sha256)throw Error('Source changed');console.log(JSON.stringify(audit));
