#!/usr/bin/env node
/** CPU-only independent presentation derivatives. Inputs are never overwritten.
 * This is photo-referenced modelling, NOT a new measured reconstruction.
 * SALÓN profile was reviewed against the recovered photographs and existing mesh.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import * as THREE from '../../go-app-mobile/node_modules/three/build/three.module.js';
import { RoundedBoxGeometry } from '../../go-app-mobile/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { registerMeshopt, encodeVerifiedMeshopt } from './space-model-meshopt.mjs';

const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const jpeg = requireMobile('jpeg-js');
const [modelArg, evidenceArg, outputArg, profileArg] = process.argv.slice(2);
if (!modelArg || !evidenceArg || !outputArg || !profileArg || profileArg.startsWith('--')) throw Error('Usage: original-model-directory prepared-camera-evidence independent-output reviewed-private-profile.json [--rapid-only]');
const modelDir = path.resolve(modelArg), evidence = path.resolve(evidenceArg), out = path.resolve(outputArg);
if ([modelDir, evidence].some(source => out === source || source.startsWith(out + path.sep))) throw Error('Independent output required');
try { await fs.mkdir(out, { recursive: false }); }
catch(error) { if(error.code!=='EEXIST')throw error; }
const hash = value => createHash('sha256').update(value).digest('hex');
const read = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const original = await read(path.join(modelDir, 'manifest.json')), originalBytes = await fs.readFile(path.join(modelDir, 'model.glb'));
const profile = JSON.parse((await fs.readFile(path.resolve(profileArg),'utf8')).replace(/^\uFEFF/,''));
const variants = process.argv.includes('--rapid-only') ? ['rapid'] : ['hybrid'];
if(variants.includes('rapid') && (profile.layoutEvidenceStatus!=='verified-multiview'
  || [...(profile.furniture||[]),...(profile.boxes||[]),...(profile.chairs||[])].some(item=>item.positionVerified!==true
    || item.orientationVerified!==true || !Array.isArray(item.observations) || new Set(item.observations.map(row=>row.image)).size<2)))
  throw Error('Rapid layout is not verified: preserve furniture and openings until their position and orientation have multi-view evidence.');
if (hash(originalBytes) !== original.sha256 || profile.sourceModelSha256 !== original.sha256 || profile.spaceId !== original.spaceId
  || profile.coordinateFrame !== original.versionId || profile.calibratedMeters !== false || !Array.isArray(profile.furniture)
  || profile.furniture.length>100 || !profile.floorPlane || !profile.bounds) throw Error('Wrong or unreviewed private profile/source');
const io = await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS));
const sourceDoc = await io.readBinary(originalBytes), alignment = new THREE.Quaternion().fromArray(sourceDoc.getRoot().listScenes()[0].listChildren()[0].getRotation());
const inverseAlignment = alignment.clone().invert();
const recordings = await read(path.join(evidence, 'recordings.json'));
const yaw = profile.yawDegrees * Math.PI / 180, U = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), V = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
// Approximate envelope inferred from the supported outer walls, not a survey.
const bounds = profile.bounds, floor = profile.floorPlane;
if(![bounds.u0,bounds.u1,bounds.v0,bounds.v1,bounds.ceiling,profile.yawDegrees,floor.distance,floor.outwardOffset,...floor.normal].every(Number.isFinite)
  || bounds.u0>=bounds.u1 || bounds.v0>=bounds.v1 || floor.normal[1]<.5)throw Error('Invalid approximate envelope');
for(const item of profile.furniture)if(!['sofa','table','cabinet'].includes(item.type)||![item.u,item.v,item.width,item.depth,item.color,item.yaw||0].every(Number.isFinite)
  || item.width<=0 || item.depth<=0 || item.width>100 || item.depth>100 || !/^[a-zA-Z0-9_.+-]{1,60}$/.test(item.id)
  || item.type!=='sofa'&&(!Number.isFinite(item.height)||item.height<=0))throw Error('Invalid reviewed furniture');
if((profile.chairs||[]).length>100||(profile.boxes||[]).length>500)throw Error('Too many approximate fixtures');
for(const item of profile.boxes||[])if(![item.u,item.y,item.v,item.width,item.height,item.depth,item.color,item.yaw||0,item.round||0].every(Number.isFinite)
  || !/^[a-zA-Z0-9_.+-]{1,90}$/.test(item.id) || Math.min(item.width,item.height,item.depth)<=0)throw Error('Invalid approximate fixture');
const floorY = (x, z) => (floor.distance-floor.normal[0]*x-floor.normal[2]*z)/floor.normal[1]+floor.outwardOffset;
const world = (u, y, v) => U.clone().multiplyScalar(u).addScaledVector(V, v).add(new THREE.Vector3(0, y, 0));
const floorPoint = (u, v) => { const p = world(u, 0, v); p.y = floorY(p.x, p.z); return p; };
const estimated = id => ({ surfaceId: `estimated:${id}`, geometryOrigin: 'estimated', measurementEligible: false,
  method: 'photo-referenced-procedural', metricAccuracyVerified: false });
// Home photographs and the reviewed scene profile stay outside the repository.
// This tool does not pretend to infer furniture automatically from uncalibrated photos.
try { await fs.writeFile(path.join(out, 'scene-profile.json'), JSON.stringify(profile, null, 2), { flag: 'wx' }); }
catch(error) { if(error.code!=='EEXIST'||(await read(path.join(out,'scene-profile.json'))).sourceModelSha256!==original.sha256)throw error; }
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const planScale=65,planWidth=(bounds.u1-bounds.u0)*planScale+80,planHeight=(bounds.v1-bounds.v0)*planScale+120;
const planBoxes=profile.furniture.map(f=>{const x=(f.u-bounds.u0)*planScale+40,y=(bounds.v1-f.v)*planScale+70;
 return `<g transform="translate(${x} ${y}) rotate(${(f.yaw||0)*180/Math.PI})"><rect x="${-f.width*planScale/2}" y="${-f.depth*planScale/2}" width="${f.width*planScale}" height="${f.depth*planScale}" rx="9" fill="#${f.color.toString(16).padStart(6,'0')}" stroke="#423c34"/><text text-anchor="middle" font-size="12" fill="#111" y="${f.depth*planScale/2+17}">${escape(f.id)}</text></g>`;
}).join('');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${planWidth}" height="${planHeight}" viewBox="0 0 ${planWidth} ${planHeight}"><rect width="100%" height="100%" fill="white"/><text x="40" y="25" font-family="sans-serif" font-size="18">${escape(profile.name)}</text><text x="40" y="47" font-family="sans-serif" font-size="12">Distribución estimada · sin escala métrica validada</text><rect x="40" y="70" width="${(bounds.u1-bounds.u0)*planScale}" height="${(bounds.v1-bounds.v0)*planScale}" fill="#f2eadc" stroke="#48443d" stroke-width="6"/>${planBoxes}</svg>`;
try{await fs.writeFile(path.join(out,'floorplan-estimated.svg'),svg,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}

const calibrations = new Map();
for (const line of (await fs.readFile(path.join(evidence, 'camera-full/cameras.txt'), 'utf8')).split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const [id, type, width, height, ...p] = line.trim().split(/\s+/), a = p.map(Number);
  if (!['SIMPLE_RADIAL','PINHOLE','SIMPLE_PINHOLE'].includes(type)) throw Error('Unsupported camera');
  calibrations.set(id, { width: +width, height: +height, fx: a[0], fy: type === 'PINHOLE' ? a[1] : a[0],
    cx: a[type === 'PINHOLE' ? 2 : 1], cy: a[type === 'PINHOLE' ? 3 : 2], k: type === 'SIMPLE_RADIAL' ? a[3] : 0 });
}
const cameras = [];
for (const line of (await fs.readFile(path.join(evidence, 'camera-full/images.txt'), 'utf8')).split(/\r?\n/)) {
  if (!/\.(jpg|jpeg|png)$/i.test(line)) continue;
  const p = line.trim().split(/\s+/), q = new THREE.Quaternion(+p[2], +p[3], +p[4], +p[1]), t = new THREE.Vector3(+p[5], +p[6], +p[7]);
  cameras.push({ name: p.at(-1), q, t, ...calibrations.get(p[8]), center: t.clone().negate().applyQuaternion(q.clone().invert()).applyQuaternion(alignment) });
}
function project(point, c) {
  const p = point.clone().applyQuaternion(inverseAlignment).applyQuaternion(c.q).add(c.t); if (p.z < .08) return null;
  const x = p.x / p.z, y = p.y / p.z, factor = 1 + c.k * (x * x + y * y);
  const px = c.fx * x * factor + c.cx, py = c.fy * y * factor + c.cy;
  return px > 3 && py > 3 && px < c.width - 4 && py < c.height - 4 ? { x: px / c.width, y: py / c.height, z: p.z } : null;
}
const sampleFile = path.join(path.dirname(evidence), 'salon-next-method-20261203/HYBRID_SURFACE_SAMPLES.json');
const samples = (await read(sampleFile)).map(row => new THREE.Vector3(...row.p));
const cache = new Map();
async function prepareCamera(c) {
  if (cache.has(c.name)) return cache.get(c.name);
  const full = jpeg.decode(await fs.readFile(path.join(evidence, 'photographic-linear1000', c.name)), { useTArray: true, maxMemoryUsageInMB: 400 });
  const width = Math.round(full.width * Math.min(1, 800 / Math.max(full.width, full.height))), height = Math.round(full.height * width / full.width);
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const src = (Math.floor(y / height * full.height) * full.width + Math.floor(x / width * full.width)) * 4, dst = (y * width + x) * 4;
    for (let k = 0; k < 4; k++) data[dst + k] = full.data[src + k];
  }
  const dw = Math.round(width / 3), dh = Math.round(height / 3), depth = new Float32Array(dw * dh).fill(Infinity);
  for (const point of samples) { const projected = project(point, c); if (!projected) continue;
    const x = Math.floor(projected.x * dw), y = Math.floor(projected.y * dh);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < dw && yy < dh) depth[yy * dw + xx] = Math.min(depth[yy * dw + xx], projected.z); }
  }
  const image = { width, height, data, dw, dh, depth }; cache.set(c.name, image); return image;
}
const corner = (u,v,top) => top ? world(u,bounds.ceiling,v) : floorPoint(u,v);
const shell = [
  { id:'pared-izquierda', corners:[corner(bounds.u0,bounds.v0,false),corner(bounds.u0,bounds.v1,false),corner(bounds.u0,bounds.v1,true),corner(bounds.u0,bounds.v0,true)], normal:U.clone() },
  { id:'pared-derecha', corners:[corner(bounds.u1,bounds.v1,false),corner(bounds.u1,bounds.v0,false),corner(bounds.u1,bounds.v0,true),corner(bounds.u1,bounds.v1,true)], normal:U.clone().negate() },
  { id:'pared-entrada', corners:[corner(bounds.u0,bounds.v1,false),corner(bounds.u1,bounds.v1,false),corner(bounds.u1,bounds.v1,true),corner(bounds.u0,bounds.v1,true)], normal:V.clone().negate() },
  { id:'pared-cortinas', corners:[corner(bounds.u1,bounds.v0,false),corner(bounds.u0,bounds.v0,false),corner(bounds.u0,bounds.v0,true),corner(bounds.u1,bounds.v0,true)], normal:V.clone() },
  { id:'suelo', corners:[corner(bounds.u0,bounds.v0,false),corner(bounds.u1,bounds.v0,false),corner(bounds.u1,bounds.v1,false),corner(bounds.u0,bounds.v1,false)], normal:new THREE.Vector3(0,1,0) },
  { id:'techo', corners:[corner(bounds.u0,bounds.v1,true),corner(bounds.u1,bounds.v1,true),corner(bounds.u1,bounds.v0,true),corner(bounds.u0,bounds.v0,true)], normal:new THREE.Vector3(0,-1,0) },
];
const position = (s,x,y) => s.corners[0].clone().lerp(s.corners[1],x).lerp(s.corners[3].clone().lerp(s.corners[2],x),y);
const textures = [];
let cachedTextures=null;
try{cachedTextures=await read(path.join(out,'surface-provenance.json'));}catch(error){if(error.code!=='ENOENT')throw error;}
for (const s of shell) {
  if(cachedTextures){const receipt=cachedTextures.find(r=>r.surface===s.id);if(!receipt)throw Error('Missing prepared texture receipt');textures.push({...receipt,bytes:await fs.readFile(path.join(out,s.id+'.jpg'))});continue;}
  const center=position(s,.5,.5), perSource=new Map(), eligible=[];
  for (const c of cameras) { const dir=c.center.clone().sub(center), facing=dir.clone().normalize().dot(s.normal);
    if(facing<.15)continue;let count=0;for(const x of [.2,.5,.8])for(const y of [.2,.5,.8])if(project(position(s,x,y),c))count++;
    if(count)eligible.push({c,score:count*(.5+facing)/(1+dir.length()*.05)}); }
  eligible.sort((a,b)=>b.score-a.score);const chosen=[];
  if (!['suelo','techo'].includes(s.id)) for (const {c} of eligible) { const id=c.name.split('/')[0];if((perSource.get(id)||0)>=2)continue;
    chosen.push(c);perSource.set(id,(perSource.get(id)||0)+1);if(chosen.length===12)break; }
  for(const c of chosen)await prepareCamera(c);
  const width=512, height=s.id.startsWith('pared')?384:768,data=Buffer.alloc(width*height*4,255);let photoPixels=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=position(s,(x+.5)/width,1-(y+.5)/height), offset=(y*width+x)*4;
    let rgb=s.id==='suelo'?[195,183,158]:s.id==='techo'?[234,231,222]:[224,220,207],best=-Infinity;
    if(s.id==='suelo'){const u=p.dot(U),v=p.dot(V),noise=Math.sin(u*19+Math.sin(v*9))*1.6+Math.sin(u*95+v*75)*.6,grout=Math.min(Math.abs((u/1.24+.5)%1),Math.abs((v/1.24+.5)%1))<.007?-11:0;rgb=rgb.map(k=>k+noise+grout);}
    for(const c of chosen){const hit=project(p,c);if(!hit)continue;const image=cache.get(c.name),depth=image.depth[Math.min(image.dh-1,Math.floor(hit.y*image.dh))*image.dw+Math.min(image.dw-1,Math.floor(hit.x*image.dw))];
      if(hit.z>depth+.4)continue;const pixel=(Math.min(image.height-1,Math.floor(hit.y*image.height))*image.width+Math.min(image.width-1,Math.floor(hit.x*image.width)))*4;
      const color=[...image.data.subarray(pixel,pixel+3)],central=1-Math.hypot(hit.x-.5,hit.y-.5),facing=c.center.clone().sub(p).normalize().dot(s.normal),score=facing*central/(1+.08*hit.z);
      if(score>best){best=score;rgb=color;}
    }
    if(best>-Infinity)photoPixels++;for(let k=0;k<3;k++)data[offset+k]=Math.max(0,Math.min(255,Math.round(rgb[k])));
  }
  const bytes=jpeg.encode({data,width,height},91).data;await fs.writeFile(path.join(out,s.id+'.jpg'),bytes,{flag:'wx'});
  textures.push({surface:s.id,bytes,photoPixels,totalPixels:width*height,sourceFrames:chosen.map(c=>c.name)});
  console.log(JSON.stringify({stage:'surface-texture',surface:s.id,photoFraction:photoPixels/(width*height)}));
}
if(!cachedTextures)await fs.writeFile(path.join(out,'surface-provenance.json'),JSON.stringify(textures.map(({bytes,...rest})=>rest),null,2),{flag:'wx'});

function addGeometry(doc,scene,geometry,name,material,transform=null,extras=estimated(name)){
  const buffer=doc.getRoot().listBuffers()[0]||doc.createBuffer();
  const attribute=(name,type)=>{const a=geometry.getAttribute(name);return a&&doc.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(a.array));};
  const p=doc.createPrimitive().setAttribute('POSITION',attribute('position','VEC3')).setMaterial(material);
  if(geometry.getAttribute('normal'))p.setAttribute('NORMAL',attribute('normal','VEC3'));
  if(geometry.getAttribute('uv'))p.setAttribute('TEXCOORD_0',attribute('uv','VEC2'));
  p.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(geometry.index?Uint32Array.from(geometry.index.array):Uint32Array.from({length:geometry.getAttribute('position').count},(_,i)=>i)));
  const node=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)).setExtras(extras);if(transform)node.setMatrix(transform.toArray());scene.addChild(node);geometry.dispose();return node;
}
function shellInto(doc,scene,kind){
  for(const [i,s]of shell.entries()){
    const t=doc.createTexture(s.id).setImage(textures[i].bytes).setMimeType('image/jpeg'),m=doc.createMaterial(s.id).setDoubleSided(true).setBaseColorTexture(t)
      .setExtension(KHRMaterialsUnlit.EXTENSION_NAME,doc.createExtension(KHRMaterialsUnlit).createUnlit());
    if(kind==='rapid'&&s.id.startsWith('pared')&&s.id!=='pared-entrada')m.setBaseColorTexture(null).setBaseColorFactor([...new THREE.Color(0xe4dfd2).toArray(),1]);
    const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(s.corners.flatMap(p=>p.toArray()),3)).setAttribute('uv',new THREE.Float32BufferAttribute([0,1,1,1,1,0,0,0],2));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();addGeometry(doc,scene,g,s.id,m);
  }
}
function furnitureInto(doc,scene){
 const materials=new Map();const mat=color=>{if(!materials.has(color)){const c=new THREE.Color(color);materials.set(color,doc.createMaterial('material-'+color.toString(16)).setBaseColorFactor([...c.toArray(),1]).setRoughnessFactor(.83).setMetallicFactor(0).setDoubleSided(true));}return materials.get(color);};
 const base=new THREE.Matrix4().makeBasis(U,new THREE.Vector3(0,1,0),V);
 const box=(id,u,y,v,w,h,d,color,angle=0,round=.05)=>{
  const transform=base.clone().multiply(new THREE.Matrix4().makeTranslation(u,y,v)).multiply(new THREE.Matrix4().makeRotationY(angle));
  addGeometry(doc,scene,round?new RoundedBoxGeometry(w,h,d,2,Math.min(round,w/3,h/3,d/3)):new THREE.BoxGeometry(w,h,d),id,mat(color),transform);
 };
 for(const f of profile.furniture){const ground=floorPoint(f.u,f.v).y;
  const part=(name,x,y,z,w,h,d,color=f.color,round=.05)=>{const c=Math.cos(f.yaw||0),s=Math.sin(f.yaw||0);box(f.id+'.'+name,f.u+x*c+z*s,ground+y,f.v-x*s+z*c,w,h,d,color,f.yaw||0,round);};
  if(f.type==='sofa'){
   part('base',0,.52,0,f.width,.65,f.depth);part('respaldo',0,1.30,f.depth*.36,f.width,1.3,.32);
   part('brazo-izq',-f.width/2+.18,.95,0,.35,1.04,f.depth);part('brazo-der',f.width/2-.18,.95,0,.35,1.04,f.depth);
   for(let j=0;j<3;j++){const x=(j-1)*(f.width-.6)/3;part('asiento-'+j,x,.92,-.12,(f.width-.65)/3,.30,1.07);part('cojin-'+j,x,1.32,.37,(f.width-.7)/3,.7,.21);}
   for(const [j,x]of[-f.width*.27,f.width*.27].entries())part('almohadon-'+j,x,1.28,-.05,.62,.65,.25,f.cushionColor||0xe9d9bb,.13);
  }else if(f.type==='table'){
   part('tablero',0,f.height,0,f.width,.14,f.depth,f.color,.035);
   if(f.glassInset)part('cristal-central',0,f.height+.08,0,f.width*.75,.025,f.depth*.76,0xb7b5a0,.01);
   for(const x of [-1,1])for(const z of[-1,1])part('pata-'+x+'-'+z,x*(f.width/2-.18),f.height/2,z*(f.depth/2-.18),.13,f.height,.13,0x42322b,.01);
  }else{
   part('cuerpo',0,f.height/2,0,f.width,f.height,f.depth,f.color,.025);
   for(const z of[-.28,.28])part('puerta-'+z,f.width/2+.018,f.height*.51,z*f.depth,.035,f.height*.8,f.depth*.42,0xc1b48d,.01);
  }
 }
 for(const chair of profile.chairs||[]){
   const {side,u,v,id}=chair,g=floorPoint(u,v).y;
   box(id+'.asiento',u,g+.88,v,.8,.15,.8,0x392c27);box(id+'.respaldo',u+side*.31,g+1.35,v,.12,1.0,.79,0x392c27);
   for(const du of[-.27,.27])for(const dv of[-.27,.27])box(id+'.pata-'+du+dv,u+du,g+.4,v+dv,.09,.8,.09,0x392c27,0,.01);
 }
 for(const b of profile.boxes||[])box(b.id,b.u,b.y,b.v,b.width,b.height,b.depth,b.color,b.yaw||0,b.round??.05);
}
const products=[];
for(const kind of variants){
 const ready=[];for(const entry of await fs.readdir(out,{withFileTypes:true})){if(!entry.isDirectory())continue;const dir=path.join(out,entry.name);let m;try{m=await read(path.join(dir,'manifest.json'));}catch(error){if(error.code==='ENOENT')continue;throw error;}
  if(m.provenance.sourceModelSha256===original.sha256&&m.provenance.representation===(kind==='hybrid'?'hybrid-photo-mesh-and-estimated-shell':'photo-referenced-procedural-room')){if(hash(await fs.readFile(path.join(dir,'model.glb')))!==m.sha256)throw Error('Changed prepared candidate');ready.push({kind,id:m.id,versionId:m.versionId,directory:dir,sha256:m.sha256,bytes:m.bytes});}}
 if(ready.length>1)throw Error('Ambiguous prepared candidates');if(ready.length){products.push(ready[0]);console.log(JSON.stringify({...ready[0],reused:true}));continue;}
 const doc=kind==='hybrid'?await io.readBinary(originalBytes):new Document();
 const scene=doc.getRoot().listScenes()[0]||doc.createScene();doc.getRoot().setDefaultScene(scene);
 for(const node of doc.getRoot().listNodes())if(node.getMesh())node.setExtras({ ...node.getExtras(),geometryOrigin:'reconstructed-unverified',measurementEligible:false });
 shellInto(doc,scene,kind);if(kind==='rapid')furnitureInto(doc,scene);
 scene.setExtras({ name:profile.name,representation:kind==='hybrid'?'hybrid-photo-mesh-and-estimated-shell':'photo-referenced-procedural-room',simulated:true,calibratedMeters:false,sourceModelSha256:original.sha256 });
 const {bytes,proof}=await encodeVerifiedMeshopt(io,doc);if(bytes.length>40000000)throw Error('Local viewer size limit');
 const digest=hash(bytes),id=randomUUID(),versionId=randomUUID(),directory=path.join(out,id);await fs.mkdir(directory);
 const meta={version:1,id,versionId,spaceId:original.spaceId,provider:'go-hybrid',modelVersion:'hybrid-'+digest.slice(0,32),
   name:kind==='hybrid'?profile.name:'SALÓN — GENERACIÓN RÁPIDA ESTIMADA',calibratedMeters:false,partial:true,bytes:bytes.length,sha256:digest,createdAt:new Date().toISOString(),
   initialCamera:original.initialCamera,provenance:{...profile,representation:scene.getExtras().representation,simulated:true,
     sourceVersionId:original.versionId,originalAnchorsMigrated:false,surfaceMetadata:'GLB node extras and estimated: surface IDs',compression:proof,
     geometryEvidence:'Source mesh preserved in hybrid. Added shell/furniture are estimates, not measured surfaces.',processingStartedAt:process.env.GO_HYBRID_STARTED_AT||null}};
 await fs.writeFile(path.join(directory,'model.glb'),bytes,{flag:'wx'});await fs.writeFile(path.join(directory,'manifest.json'),JSON.stringify(meta,null,2),{flag:'wx'});
 products.push({kind,id,versionId,directory,sha256:digest,bytes:bytes.length});console.log(JSON.stringify(products.at(-1)));
}
if(hash(await fs.readFile(path.join(modelDir,'model.glb')))!==original.sha256)throw Error('Original changed');
try{await fs.writeFile(path.join(out,'RESULT.json'),JSON.stringify({products,sourceModelUnchanged:true,providerCalls:0,incidentsMigrated:false},null,2),{flag:'wx'});}
catch(error){if(error.code!=='EEXIST')throw error;const prior=await read(path.join(out,'RESULT.json'));
 if(JSON.stringify(prior.products.map(p=>[p.id,p.sha256]))!==JSON.stringify(products.map(p=>[p.id,p.sha256])))throw Error('Different existing result; preserve both in separate outputs');}
