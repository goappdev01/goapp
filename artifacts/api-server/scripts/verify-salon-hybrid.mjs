#!/usr/bin/env node
/** Validate independent estimated derivatives; never persists real incidents or calls a service. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from '../../go-app-mobile/node_modules/three/build/three.module.js';
import { registerMeshopt, geometryFingerprint } from './space-model-meshopt.mjs';
const [sourceArg, ...args] = process.argv.slice(2),source=path.resolve(sourceArg);
if(!args.length)throw Error('Usage: original-model independent-candidate ...');
const hash=b=>createHash('sha256').update(b).digest('hex'),read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS));
const original=await read(path.join(source,'manifest.json')),oldBytes=await fs.readFile(path.join(source,'model.glb'));
assert.equal(hash(oldBytes),original.sha256);const originalDoc=await io.readBinary(oldBytes),before=JSON.parse(geometryFingerprint(originalDoc)),reports=[];
for(const arg of args){const folder=path.resolve(arg),meta=await read(path.join(folder,'manifest.json')),bytes=await fs.readFile(path.join(folder,'model.glb'));
 assert.equal(hash(bytes),meta.sha256);assert.equal(bytes.length,meta.bytes);assert.ok(bytes.length<40000000);
 assert.equal(meta.provider,'go-hybrid');assert.equal(meta.provenance.simulated,true);assert.equal(meta.calibratedMeters,false);
 assert.notEqual(meta.versionId,original.versionId);assert.equal(meta.spaceId,original.spaceId);
 const doc=await io.readBinary(bytes),surfaces=[];let estimated=0,triangles=0;
 for(const node of doc.getRoot().listNodes())if(node.getMesh())for(const p of node.getMesh().listPrimitives()){
  const pos=p.getAttribute('POSITION'),index=p.getIndices();assert.ok(index);triangles+=index.getCount()/3;
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(pos.getArray(),3,pos.getNormalized()));
  geometry.setIndex(new THREE.BufferAttribute(index.getArray(),1));const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
  mesh.matrixAutoUpdate=false;mesh.matrixWorld.fromArray(node.getWorldMatrix());mesh.userData=node.getExtras();surfaces.push(mesh);
  if(node.getExtras().geometryOrigin==='estimated'){estimated++;assert.ok(node.getExtras().surfaceId.startsWith('estimated:'));assert.equal(node.getExtras().measurementEligible,false);}
 }
 assert.ok(estimated>=6);if(meta.provenance.representation==='hybrid-photo-mesh-and-estimated-shell'){
   const after=JSON.parse(geometryFingerprint(doc));assert.deepEqual(after.meshes.slice(0,before.meshes.length),before.meshes);
   assert.deepEqual(after.nodes.slice(0,before.nodes.length),before.nodes);assert.deepEqual(after.textures.slice(0,before.textures.length),before.textures);
 }else assert.equal(estimated,surfaces.length);
 const saved=meta.initialCamera,camera=new THREE.PerspectiveCamera(60,390/760,.0001,1000);
 camera.position.set(saved.position.x,saved.position.y,saved.position.z);
 camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(saved.yaw)*Math.cos(saved.pitch),Math.sin(saved.pitch),Math.cos(saved.yaw)*Math.cos(saved.pitch))));camera.updateMatrixWorld();
 const ray=new THREE.Raycaster(),anchors=[];let missing=0;
 for(let x=-4;x<=4;x++)for(let y=-4;y<=4;y++){
  ray.setFromCamera(new THREE.Vector2(x/5,y/5),camera);const hit=ray.intersectObjects(surfaces,false)[0];if(!hit){missing++;continue;}
  const normal=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
  const anchor={spaceId:meta.spaceId,versionId:meta.versionId,roomId:null,location:{mode:'mesh3d',frameId:meta.versionId,surfaceId:hit.object.userData.surfaceId||'source-geometry',point:{x:hit.point.x,y:hit.point.y,z:hit.point.z},normal:{x:normal.x,y:normal.y,z:normal.z},camera:saved,calibratedMeters:false}};
  assert.deepEqual(JSON.parse(JSON.stringify(anchor)),anchor);anchors.push(anchor);
 }
 assert.equal(missing,0);assert.notDeepEqual(anchors[0].location.point,anchors[1].location.point);
 const cardinal=[];for(const direction of[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){ray.set(camera.position,new THREE.Vector3(...direction));const hit=ray.intersectObjects(surfaces,false)[0];assert.ok(hit);cardinal.push({direction,distance:hit.distance,surface:hit.object.userData.surfaceId||'reconstructed'});}
 const report={checkedAt:new Date().toISOString(),id:meta.id,versionId:meta.versionId,sha256:meta.sha256,bytes:meta.bytes,surfaces:surfaces.length,estimatedSurfaces:estimated,triangles,
   testedRays:81,raycastHits:anchors.length,cardinalDirections:cardinal,actualAnchorExample:anchors[0],exactAnchorJsonRoundTrip:true,originalMeshPreserved:meta.provenance.representation==='hybrid-photo-mesh-and-estimated-shell',
   originalAnchorsMigrated:false,metricAccuracyVerified:false,commercialQualityVerified:false,physicalIPhonePending:true};
 await fs.writeFile(path.join(folder,'quality-check.json'),JSON.stringify(report,null,2),{flag:'wx'});reports.push({...report,cardinalDirections:undefined,actualAnchorExample:undefined});
}
assert.equal(hash(await fs.readFile(path.join(source,'model.glb'))),original.sha256);console.log(JSON.stringify({reports,originalUnchanged:true,providerCalls:0},null,2));
