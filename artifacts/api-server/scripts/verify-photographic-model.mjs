#!/usr/bin/env node
/** Validate an actual private photographic asset, including quantised geometry. */
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { registerMeshopt } from './space-model-meshopt.mjs';
const requireMobile=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url));
const THREE=requireMobile('three');
const directory=resolve(process.argv[2]||'');
const metadata=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
const bytes=await readFile(join(directory,'model.glb'));
const hash=value=>createHash('sha256').update(value).digest('hex');
assert.equal(hash(bytes),metadata.sha256);assert.equal(bytes.length,metadata.bytes);
const document=await (await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS))).readBinary(bytes);
const surfaces=[],textures=new Set();let triangles=0;
for(const node of document.getRoot().listNodes())if(node.getMesh())for(const primitive of node.getMesh().listPrimitives()){
  assert.equal(primitive.getMode(),4);
  const positions=primitive.getAttribute('POSITION'),indices=primitive.getIndices(),uv=primitive.getAttribute('TEXCOORD_0');
  assert.ok(uv&&indices&&positions);
  const material=primitive.getMaterial(),texture=material?.getBaseColorTexture();
  assert.ok(texture?.getImage()?.length);assert.equal(texture.getMimeType(),'image/jpeg');
  assert.ok(material.getExtension('KHR_materials_unlit'));textures.add(texture);
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(positions.getArray(),3,positions.getNormalized()));
  geometry.setIndex(new THREE.BufferAttribute(indices.getArray(),1));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv.getArray(),2,uv.getNormalized()));
  for(let i=0;i<positions.getCount();i++)for(let axis=0;axis<3;axis++)assert.ok(Number.isFinite(geometry.attributes.position.getComponent(i,axis)));
  const surface=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  surface.matrixAutoUpdate=false;surface.matrixWorld.fromArray(node.getWorldMatrix());
  surfaces.push(surface);triangles+=indices.getCount()/3;
}
assert.equal(triangles,metadata.provenance.triangleCount);assert.ok(triangles>0);
const initial=metadata.initialCamera,camera=new THREE.PerspectiveCamera(60,390/760,.0001,10000);
camera.position.set(initial.position.x,initial.position.y,initial.position.z);
const direction=new THREE.Vector3(Math.sin(initial.yaw)*Math.cos(initial.pitch),Math.sin(initial.pitch),Math.cos(initial.yaw)*Math.cos(initial.pitch));
camera.lookAt(camera.position.clone().add(direction));camera.updateMatrixWorld();
const ray=new THREE.Raycaster(),anchors=[];
for(let x=-4;x<=4;x++)for(let y=-4;y<=4;y++){
  ray.setFromCamera(new THREE.Vector2(x/5,y/5),camera);
  const hit=ray.intersectObjects(surfaces,false)[0];if(!hit?.face)continue;
  const normal=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
  assert.ok(normal.toArray().every(Number.isFinite));
  const anchor={spaceId:metadata.spaceId,versionId:metadata.versionId,location:{mode:'mesh3d',frameId:metadata.versionId,
    surfaceId:'mesh-'+surfaces.indexOf(hit.object),point:hit.point.toArray(),normal:normal.toArray(),camera:initial,calibratedMeters:false}};
  assert.deepEqual(JSON.parse(JSON.stringify(anchor)),anchor);anchors.push(anchor);
}
assert.ok(anchors.length>=2,'The initial recorded viewpoint cannot reach enough real surfaces.');
assert.notDeepEqual(anchors[0].location.point,anchors[1].location.point);
assert.equal(hash(await readFile(join(directory,'model.glb'))),metadata.sha256);
const result={version:1,modelSha256:metadata.sha256,modelVersionId:metadata.versionId,bytes:bytes.length,triangles,
  photographicAtlases:textures.size,surfaceChunks:surfaces.length,raycastHits:anchors.length,testedRays:81,exactAnchorJsonRoundTrip:true,
  sourceUnchanged:true,calibratedMeters:false,physicalAccuracyTested:false,previousIncidentsMigrated:false,
  caveat:'Actual geometry and photographs verified; JSON round-trip does not replace physical quality or metric calibration.'};
await writeFile(join(directory,'photographic-verification.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
