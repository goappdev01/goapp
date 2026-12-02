#!/usr/bin/env node
/** Sample actual recorded views to distinguish absent triangles from dark/untextured pixels. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three'), jpeg=requireMobile('jpeg-js');
const [modelArg,cameraArg]=process.argv.slice(2), model=resolve(modelArg), folder=resolve(cameraArg);
const meta=JSON.parse(await readFile(join(model,'manifest.json'),'utf8'));
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(model,'model.glb'));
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
const calibration=(await readFile(join(folder,'cameras.txt'),'utf8')).split(/\r?\n/).find(line=>line&&!line.startsWith('#')).trim().split(/\s+/);
const [id,type,widthText,heightText,...parameters]=calibration,width=Number(widthText),height=Number(heightText);
if(!['SIMPLE_RADIAL','SIMPLE_PINHOLE','PINHOLE'].includes(type))throw Error('Unsupported camera for audit.');
const [fx,fy,cx,cy]=type==='PINHOLE'?parameters.map(Number):[Number(parameters[0]),Number(parameters[0]),Number(parameters[1]),Number(parameters[2])];
const cameraRows=(await readFile(join(folder,'images.txt'),'utf8')).split(/\r?\n/).filter(line=>/\.(jpg|jpeg|png)$/i.test(line));
const alignment=new THREE.Quaternion().fromArray(doc.getRoot().listScenes()[0].listChildren()[0].getRotation());
const report={version:1,modelSha256:meta.sha256,views:[],rays:0,absentGeometry:0,darkPhotoSamples:0,untexturedSamples:0,photographicSamples:0,
  completeRoomCoverageVerified:false,metricPrecisionVerified:false,
  caveat:'Nine inset rays in every fifth registered camera. A missing ray is absent geometry, not a texture error. Sampled dark pixels may be real shadows. Lens distortion is not corrected in this diagnostic.'};
const ray=new THREE.Raycaster();
for(const [i,line]of cameraRows.entries()){
  if(i%5!==0)continue;const p=line.trim().split(/\s+/);if(p[8]!==id)throw Error('Multiple camera intrinsics require per-camera audit.');
  const inverse=new THREE.Quaternion(+p[2],+p[3],+p[4],+p[1]).invert();
  const position=new THREE.Vector3(-p[5],-p[6],-p[7]).applyQuaternion(inverse).applyQuaternion(alignment);
  const view={name:p.at(-1),absentGeometry:0,darkPhotoSamples:0,untexturedSamples:0,photographicSamples:0};
  for(const x of [.2,.5,.8])for(const y of [.2,.5,.8]){
    report.rays++;const direction=new THREE.Vector3((x*width-cx)/fx,(y*height-cy)/fy,1).normalize().applyQuaternion(inverse).applyQuaternion(alignment);
    ray.set(position,direction);const hit=ray.intersectObjects(surfaces,false)[0];let category='absentGeometry';
    if(hit){category='photographicSamples';const image=meshImage.get(hit.object);
      if(image&&hit.uv){const u=Math.max(0,Math.min(image.width-1,Math.floor(hit.uv.x*image.width)));
        const v=Math.max(0,Math.min(image.height-1,Math.floor(hit.uv.y*image.height))),index=(v*image.width+u)*4;
        const [r,g,b]=image.data.subarray(index,index+3);
        if(Math.max(r,g,b)<12)category='darkPhotoSamples';
        else if(Math.abs(r-255)<15&&Math.abs(g-127)<15&&Math.abs(b-39)<15)category='untexturedSamples';
      }
    }
    view[category]++;report[category]++;
  }
  report.views.push(view);
}
await writeFile(join(model,'coverage-evidence.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,views:report.views.filter(view=>view.absentGeometry>=5)},null,2));
