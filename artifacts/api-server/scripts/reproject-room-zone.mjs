#!/usr/bin/env node
/** Retexture an observed zone with one registered photograph. No inference or geometry changes. */
import fs from 'node:fs/promises';import path from 'node:path';import{createHash,randomUUID}from'node:crypto';import{createRequire}from'node:module';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS,KHRMaterialsUnlit}from'@gltf-transform/extensions';
import * as T from '../../go-app-mobile/node_modules/three/build/three.module.js';
import{registerMeshopt,encodeVerifiedMeshopt}from'./space-model-meshopt.mjs';
const jpeg=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url))('jpeg-js');
const[sourceArg,configArg,outArg]=process.argv.slice(2);if(!outArg)throw Error('Usage: source-model private-zone-config independent-output');
const config=JSON.parse((await fs.readFile(configArg,'utf8')).replace(/^\uFEFF/,'')),source=path.resolve(sourceArg),out=path.resolve(outArg);
if(out===source||out.startsWith(source+path.sep)||source.startsWith(out+path.sep))throw Error('Independent output required');
const hash=b=>createHash('sha256').update(b).digest('hex'),meta=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(source,'model.glb'));
if(hash(bytes)!==meta.sha256||config.sourceSha256!==meta.sha256)throw Error('Source identity mismatch');
await fs.mkdir(out,{recursive:false});
const lines=(await fs.readFile(path.join(config.calibration,'images.txt'),'utf8')).split(/\r?\n/).filter(l=>!l.startsWith('#'));
let pose;for(let i=0;i<lines.length;i+=2){const a=lines[i].trim().split(/\s+/);if(a.slice(9).join(' ')===config.image){pose=a;break;}}
if(!pose)throw Error('Photograph is not registered');
const cameraLine=(await fs.readFile(path.join(config.calibration,'cameras.txt'),'utf8')).split(/\r?\n/).find(l=>l.trim().split(/\s+/)[0]===pose[8]);
const c=cameraLine.trim().split(/\s+/);if(c[1]!=='SIMPLE_RADIAL')throw Error('Unsupported camera model');
const[width,height,f,cx,cy,radial]=c.slice(2).map(Number),photoBytes=await fs.readFile(path.join(config.images,config.image)),photo=jpeg.decode(photoBytes,{useTArray:true,maxMemoryUsageInMB:200});
if(photo.width!==width||photo.height!==height)throw Error('Photograph does not match calibrated resolution');
const rotation=new T.Quaternion(+pose[2],+pose[3],+pose[4],+pose[1]),translation=new T.Vector3(...pose.slice(5,8).map(Number));
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes),root=doc.getRoot();
const alignment=new T.Quaternion().fromArray(root.listScenes()[0].listChildren()[0].getRotation()).invert();
const matrices=root.listNodes().map(n=>n.getWorldMatrix()),atlasHashes=root.listTextures().map(t=>hash(t.getImage()));
function project(p){const q=p.clone().applyQuaternion(alignment).applyQuaternion(rotation).add(translation),x=q.x/q.z,y=q.y/q.z,k=1+radial*(x*x+y*y);return{x:cx+f*x*k,y:cy+f*y*k,z:q.z};}
const pointLines=(await fs.readFile(config.support,'utf8')),support=JSON.parse(pointLines),errors=[];
for(const p of support.points)for(const o of p.observations)if(o.image===config.image){const r=project(new T.Vector3(...p.world));errors.push(Math.hypot(r.x-o.x,r.y-o.y));}
if(!errors.length){
 const rowIndex=lines.findIndex((l,i)=>i%2===0&&l.trim().split(/\s+/).slice(9).join(' ')===config.image),observations=lines[rowIndex+1].trim().split(/\s+/).map(Number),pixels=new Map();
 for(let i=0;i<observations.length;i+=3)if(observations[i+2]>=0)pixels.set(observations[i+2],[observations[i],observations[i+1]]);
 for(const line of(await fs.readFile(path.join(config.calibration,'points3D.txt'),'utf8')).split(/\r?\n/)){if(!line||line[0]==='#')continue;const a=line.trim().split(/\s+/),pixel=pixels.get(+a[0]);if(!pixel||+a[7]>2||(a.length-8)/2<3)continue;const p=new T.Vector3(...a.slice(1,4).map(Number)).applyQuaternion(alignment.clone().invert()),q=project(p);errors.push(Math.hypot(q.x-pixel[0],q.y-pixel[1]));}
}
if(errors.length<8||Math.max(...errors)>4)throw Error('Registered projection failed observed-track check: '+JSON.stringify({samples:errors.length,max:Math.max(...errors),mean:errors.reduce((a,b)=>a+b)/errors.length}));
const angle=config.yawDegrees*Math.PI/180,U=new T.Vector3(Math.cos(angle),0,Math.sin(angle)),V=new T.Vector3(-Math.sin(angle),0,Math.cos(angle));
const inside=(p,b)=>{const u=p.dot(U),v=p.dot(V);return u>=b.u0&&u<=b.u1&&v>=b.v0&&v<=b.v1&&p.y>=b.y0&&p.y<=b.y1;};
const planes=config.planes.map(p=>({...p,normal:new T.Vector3(...p.normal).normalize()})),entries=[];
const zw=960,zh=Math.round(height/width*zw),depth=new Float32Array(zw*zh).fill(Infinity),sx=zw/width,sy=zh/height;
function raster(a,b,c){if(Math.min(a.z,b.z,c.z)<.05)return;const x=[a.x*sx,b.x*sx,c.x*sx],y=[a.y*sy,b.y*sy,c.y*sy];
 const x0=Math.max(0,Math.floor(Math.min(...x))),x1=Math.min(zw-1,Math.ceil(Math.max(...x))),y0=Math.max(0,Math.floor(Math.min(...y))),y1=Math.min(zh-1,Math.ceil(Math.max(...y)));
 const d=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2]);if(Math.abs(d)<1e-8)return;
 for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){const u=((y[1]-y[2])*(xx+.5-x[2])+(x[2]-x[1])*(yy+.5-y[2]))/d,v=((y[2]-y[0])*(xx+.5-x[2])+(x[0]-x[2])*(yy+.5-y[2]))/d,w=1-u-v;if(Math.min(u,v,w)<0)continue;const z=1/(u/a.z+v/b.z+w/c.z),i=yy*zw+xx;if(z<depth[i])depth[i]=z;}}
let total=0;
for(const node of root.listNodes())if(node.getMesh())for(const primitive of [...node.getMesh().listPrimitives()]){
 const pos=primitive.getAttribute('POSITION'),idx=primitive.getIndices().getArray(),matrix=new T.Matrix4().fromArray(node.getWorldMatrix()),world=[],projected=[];
 for(let i=0;i<pos.getCount();i++){const p=[];pos.getElement(i,p);const v=new T.Vector3(...p).applyMatrix4(matrix);world.push(v);projected.push(project(v));}
 const entry={node,primitive,idx,world,projected,selected:[],kept:[]};entries.push(entry);total+=idx.length/3;
 // Include all observed surfaces in the visibility buffer, not only the target wall.
 if(node.getExtras().geometryOrigin!=='estimated')for(let i=0;i<idx.length;i+=3)raster(projected[idx[i]],projected[idx[i+1]],projected[idx[i+2]]);
}
const photoDigest=hash(photoBytes),texture=root.listTextures().find(t=>hash(t.getImage())===photoDigest)||doc.createTexture('Fotografía registrada: '+config.image).setMimeType('image/jpeg').setImage(photoBytes);
const material=doc.createMaterial('Zona fotográfica continua').setDoubleSided(true).setBaseColorTexture(texture).setExtension(KHRMaterialsUnlit.EXTENSION_NAME,doc.createExtension(KHRMaterialsUnlit).createUnlit());
const buffer=root.listBuffers()[0],edgeMap=new Map(),seams=[],images=new Map();let changed=0,occluded=0,interpolationRejected=0;
const getImage=t=>{if(!images.has(t))images.set(t,jpeg.decode(t.getImage(),{useTArray:true,maxMemoryUsageInMB:400}));return images.get(t);};
const color=(image,uv)=>{const x=Math.max(0,Math.min(image.width-1,Math.floor(uv[0]*image.width))),y=Math.max(0,Math.min(image.height-1,Math.floor(uv[1]*image.height))),i=(y*image.width+x)*4;return image.data[i]*.2126+image.data[i+1]*.7152+image.data[i+2]*.0722;};
for(const e of entries){if(e.node.getExtras().geometryOrigin==='estimated')continue;const oldUv=e.primitive.getAttribute('TEXCOORD_0'),oldTexture=e.primitive.getMaterial().getBaseColorTexture();
 for(let face=0;face<e.idx.length;face+=3){const ids=Array.from(e.idx.subarray(face,face+3)),p=ids.map(i=>e.world[i]),q=ids.map(i=>e.projected[i]);let selected=false;
  if(p.every(v=>inside(v,config.bounds))&&q.every(v=>v.z>.05&&v.x>6&&v.x<width-6&&v.y>6&&v.y<height-6)){
   const center=p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1/3),normal=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
   if(config.reprojectAll===true||planes.some(plane=>Math.abs(center.dot(plane.normal)-plane.distance)<plane.tolerance&&Math.abs(normal.dot(plane.normal))>.8)){
    const r=project(center),i=Math.floor(r.y*sy)*zw+Math.floor(r.x*sx),observed=depth[i];
    const interpolation=Math.hypot(r.x-(q[0].x+q[1].x+q[2].x)/3,r.y-(q[0].y+q[1].y+q[2].y)/3);
    if(config.ignoreOcclusion!==true&&Number.isFinite(observed)&&r.z>observed+Math.max(.035,observed*.012))occluded++;
    else if(interpolation>(config.maxInterpolationErrorPixels??1.8))interpolationRejected++;
    else selected=true;
   }
  }
  if(!selected){e.kept.push(...ids);continue;}
  e.selected.push({face,ids,q});changed++;
  for(let j=0;j<3;j++){const k=(j+1)%3,key=[p[j],p[k]].map(v=>v.toArray().map(x=>x.toFixed(5)).join(',')).sort().join(';'),uvA=[],uvB=[];oldUv.getElement(ids[j],uvA);oldUv.getElement(ids[k],uvB);
   const sample=uvA.map((v,l)=>(v+uvB[l])/2),other=edgeMap.get(key);if(other){seams.push(Math.abs(color(getImage(oldTexture),sample)-color(getImage(other.texture),other.uv)));}else edgeMap.set(key,{texture:oldTexture,uv:sample});
  }
 }
 if(!e.selected.length)continue;
 e.primitive.getIndices().setArray(Uint32Array.from(e.kept));
 if(config.planarPatch)continue;
 const replacement=doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(Uint32Array.from({length:e.selected.length*3},(_,i)=>i))).setExtras({appearanceOrigin:'registered-photograph',geometryOrigin:'original-corners-exact',sourceImage:config.image});
 for(const semantic of e.primitive.listSemantics()){const original=e.primitive.getAttribute(semantic),dimension=original.getElementSize();let array;
  if(semantic==='TEXCOORD_0'){array=new Float32Array(e.selected.length*6);for(let i=0;i<e.selected.length;i++)for(let j=0;j<3;j++)array.set([e.selected[i].q[j].x/width,e.selected[i].q[j].y/height],i*6+j*2);}
  else{const originalArray=original.getArray();array=new originalArray.constructor(e.selected.length*3*dimension);for(let i=0;i<e.selected.length;i++)for(let j=0;j<3;j++)for(let k=0;k<dimension;k++)array[(i*3+j)*dimension+k]=originalArray[e.selected[i].ids[j]*dimension+k];}
  replacement.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(original.getType()).setNormalized(semantic==='TEXCOORD_0'?false:original.getNormalized()).setArray(array));
 }e.node.getMesh().addPrimitive(replacement);
 if(e.kept.length+e.selected.length*3!==e.idx.length)throw Error('Triangle partition changed');
}
if(changed<100)throw Error('Insufficient supported photographic zone');
if(root.listNodes().some((n,i)=>JSON.stringify(n.getWorldMatrix())!==JSON.stringify(matrices[i]))||atlasHashes.some((h,i)=>h!==hash(root.listTextures()[i].getImage())))throw Error('Source transforms or photographs changed');
let patchTriangles=0;
if(config.planarPatch){
 const plane=planes[0];if(planes.length!==1||Math.abs(plane.normal.dot(V))<.8)throw Error('Expected one observed end-wall plane');
 const b=config.bounds,positions=[],uvs=[],indices=[],n=plane.normal;
 const get=(u,y)=>{const v=(plane.distance-n.dot(U)*u-n.y*y)/n.dot(V);return U.clone().multiplyScalar(u).addScaledVector(V,v).setY(y);};
 for(let y=b.y0;y<b.y1;y+=.08)for(let u=b.u0;u<b.u1;u+=.08){
  const p=[get(u,y),get(Math.min(b.u1,u+.08),y),get(Math.min(b.u1,u+.08),Math.min(b.y1,y+.08)),get(u,Math.min(b.y1,y+.08))],q=p.map(project);
  if(q.some(r=>r.z<.05||r.x<6||r.x>width-6||r.y<6||r.y>height-6))continue;
  const base=positions.length/3;for(let j=0;j<4;j++){positions.push(...p[j].toArray());uvs.push(q[j].x/width,q[j].y/height);}indices.push(base,base+1,base+2,base,base+2,base+3);patchTriangles+=2;
 }
 const a=(type,array)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
 const patch=doc.createPrimitive().setMaterial(material).setAttribute('POSITION',a('VEC3',new Float32Array(positions))).setAttribute('TEXCOORD_0',a('VEC2',new Float32Array(uvs))).setIndices(a('SCALAR',Uint32Array.from(indices)));
 root.listScenes()[0].addChild(doc.createNode('Pared observada: continuidad estimada').setMesh(doc.createMesh().addPrimitive(patch)).setExtras({geometryOrigin:'estimated',surfaceId:'estimated:registered-entry-wall',measurementEligible:false,sourceImage:config.image,modelPlane:config.planes[0]}));
}
const result=await encodeVerifiedMeshopt(io,doc);if(result.bytes.length>40000000)throw Error('Mobile model limit');
const digest=hash(result.bytes),id=randomUUID(),versionId=randomUUID(),{furniture,...provenance}=meta.provenance;
const report={id,versionId,sourceSha256:meta.sha256,sha256:digest,bytes:result.bytes.length,zone:config.name,sourceImage:config.image,photoSha256:hash(photoBytes),changedFaces:changed,sourceTriangles:total,
 registeredTrackChecks:errors.length,maxTrackErrorPixels:Math.max(...errors),meanTrackErrorPixels:errors.reduce((a,b)=>a+b)/errors.length,occludedFacesExcluded:occluded,interpolationRejected,
 sharedEdges:seams.length,meanOriginalEdgeLumaDifference:seams.reduce((a,b)=>a+b)/seams.length,projectedSharedEdgeUvDifference:0,geometryExact:!config.planarPatch,estimatedPatchTriangles:patchTriangles,originalAtlasesExact:true,originalTransformsExact:true,paidCalls:0,visualReviewPending:true};
const next={...meta,id,versionId,modelVersion:'hybrid-'+digest.slice(0,32),name:'SALÓN — REALISTA SIMULADO · entrada fotográfica',bytes:result.bytes.length,sha256:digest,createdAt:new Date().toISOString(),
 provenance:{...provenance,simulated:true,parentVersionId:meta.versionId,parentModelSha256:meta.sha256,photographicZone:report,compression:result.proof,originalIncidentsMigrated:false}};
await fs.writeFile(path.join(out,'model.glb'),result.bytes,{flag:'wx'});await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(next,null,2),{flag:'wx'});await fs.writeFile(path.join(out,'PROJECTION_REVIEW.json'),JSON.stringify(report,null,2),{flag:'wx'});
if(hash(await fs.readFile(path.join(source,'model.glb')))!==meta.sha256)throw Error('Source changed');console.log(JSON.stringify(report));
