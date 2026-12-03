#!/usr/bin/env node
/** Sample actual recorded views to distinguish absent triangles from dark/untextured pixels. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { registerMeshopt } from './space-model-meshopt.mjs';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three'), jpeg=requireMobile('jpeg-js');
const [modelArg,cameraArg]=process.argv.slice(2), model=resolve(modelArg), folder=resolve(cameraArg);
const meta=JSON.parse(await readFile(join(model,'manifest.json'),'utf8'));
const doc=await (await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS))).read(join(model,'model.glb'));
const surfaces=[],meshImage=new Map();
for(const node of doc.getRoot().listNodes())if(node.getMesh())for(const primitive of node.getMesh().listPrimitives()){
  if(primitive.getMode()!==4)continue;
  const positions=primitive.getAttribute('POSITION'), indices=primitive.getIndices(), uv=primitive.getAttribute('TEXCOORD_0');
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(positions.getArray(),3,positions.getNormalized()));
  geometry.setIndex(new THREE.BufferAttribute(indices.getArray(),1));
  if(uv)geometry.setAttribute('uv',new THREE.BufferAttribute(uv.getArray(),2,uv.getNormalized()));
  const surface=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  surface.matrixAutoUpdate=false;surface.matrixWorld.fromArray(node.getWorldMatrix());surfaces.push(surface);
  const texture=primitive.getMaterial()?.getBaseColorTexture();
  if(texture?.getMimeType()==='image/jpeg')meshImage.set(surface,jpeg.decode(texture.getImage(),{useTArray:true,maxMemoryUsageInMB:400}));
}
const calibrations=new Map();
for(const line of (await readFile(join(folder,'cameras.txt'),'utf8')).split(/\r?\n/)){
  if(!line||line.startsWith('#'))continue;
  const [id,type,width,height,...parameters]=line.trim().split(/\s+/);
  if(!['SIMPLE_RADIAL','SIMPLE_PINHOLE','PINHOLE'].includes(type))throw Error('Unsupported camera for audit.');
  const [fx,fy,cx,cy]=type==='PINHOLE'?parameters.map(Number):[Number(parameters[0]),Number(parameters[0]),Number(parameters[1]),Number(parameters[2])];
  calibrations.set(id,{width:Number(width),height:Number(height),fx,fy,cx,cy,k:type==='SIMPLE_RADIAL'?Number(parameters[3]):0});
}
const cameraRows=(await readFile(join(folder,'images.txt'),'utf8')).split(/\r?\n/).filter(line=>/\.(jpg|jpeg|png)$/i.test(line));
const alignment=new THREE.Quaternion().fromArray(doc.getRoot().listScenes()[0].listChildren()[0].getRotation());
const report={version:1,modelSha256:meta.sha256,views:[],rays:0,absentGeometry:0,darkPhotoSamples:0,untexturedSamples:0,photographicSamples:0,
  completeRoomCoverageVerified:false,metricPrecisionVerified:false,
  caveat:'Nine inset rays in every fifth registered camera, with that recording\'s estimated intrinsics and radial distortion. A missing ray is absent geometry, not a texture error. Sampled dark pixels may be real shadows. This is not a full-room coverage certificate.'};
const ray=new THREE.Raycaster();
for(const [i,line]of cameraRows.entries()){
  if(i%5!==0)continue;const p=line.trim().split(/\s+/);
  const calibration=calibrations.get(p[8]);if(!calibration)throw Error('Missing recording calibration.');
  const {width,height,fx,fy,cx,cy,k}=calibration;
  const inverse=new THREE.Quaternion(+p[2],+p[3],+p[4],+p[1]).invert();
  const position=new THREE.Vector3(-p[5],-p[6],-p[7]).applyQuaternion(inverse).applyQuaternion(alignment);
  const view={name:p.at(-1),absentGeometry:0,darkPhotoSamples:0,untexturedSamples:0,photographicSamples:0,samples:[]};
  for(const x of [.2,.5,.8])for(const y of [.2,.5,.8]){
    report.rays++;const dx=(x*width-cx)/fx,dy=(y*height-cy)/fy;let ux=dx,uy=dy;
    for(let iteration=0;iteration<12&&k!==0;iteration++){
      const factor=1+k*(ux*ux+uy*uy);if(!Number.isFinite(factor)||Math.abs(factor)<.1)throw Error('Unsafe radial inverse.');
      ux=dx/factor;uy=dy/factor;
    }
    const direction=new THREE.Vector3(ux,uy,1).normalize().applyQuaternion(inverse).applyQuaternion(alignment);
    ray.set(position,direction);const hit=ray.intersectObjects(surfaces,false)[0];let category='absentGeometry';
    if(hit){category='photographicSamples';const image=meshImage.get(hit.object);
      if(image&&hit.uv){const u=Math.max(0,Math.min(image.width-1,Math.floor(hit.uv.x*image.width)));
        const v=Math.max(0,Math.min(image.height-1,Math.floor(hit.uv.y*image.height))),index=(v*image.width+u)*4;
        const [r,g,b]=image.data.subarray(index,index+3);
        if(Math.max(r,g,b)<12)category='darkPhotoSamples';
        else if(Math.abs(r-255)<15&&Math.abs(g-127)<15&&Math.abs(b-39)<15)category='untexturedSamples';
      }
    }
    view.samples.push({imageX:x,imageY:y,category});
    view[category]++;report[category]++;
  }
  report.views.push(view);
}
await writeFile(join(model,'coverage-evidence.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,views:report.views.filter(view=>view.absentGeometry>=5)},null,2));
