#!/usr/bin/env node
/** Independent decoded-world-geometry and anchor audit. No network or real incident writes. */
import assert from'node:assert/strict';import fs from'node:fs/promises';import path from'node:path';import{createHash}from'node:crypto';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt}from'./space-model-meshopt.mjs';import * as T from '../../go-app-mobile/node_modules/three/build/three.module.js';
const[sourceArg,candidateArg]=process.argv.slice(2);if(!candidateArg)throw Error('Usage: approved-model independent-candidate');
const source=path.resolve(sourceArg),candidate=path.resolve(candidateArg);assert.notEqual(source,candidate);
const hash=b=>createHash('sha256').update(b).digest('hex'),io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS));
async function load(folder){const meta=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(folder,'model.glb'));assert.equal(hash(bytes),meta.sha256);assert.equal(bytes.length,meta.bytes);return{meta,doc:await io.readBinary(bytes)};}
const approved=await load(source),review=await load(candidate);assert.equal(review.meta.spaceId,approved.meta.spaceId);assert.notEqual(review.meta.versionId,approved.meta.versionId);assert.equal(review.meta.provider,'go-hybrid');assert.equal(review.meta.calibratedMeters,false);assert.equal(review.meta.provenance.simulated,true);
function observedTriangles(doc){const digests=[],scratch=Buffer.alloc(72);let triangles=0;
 for(const node of doc.getRoot().listNodes())if(node.getMesh()&&node.getExtras().geometryOrigin!=='estimated')for(const p of node.getMesh().listPrimitives()){
  const pos=p.getAttribute('POSITION'),idx=p.getIndices().getArray(),matrix=new T.Matrix4().fromArray(node.getWorldMatrix()),world=new Float64Array(pos.getCount()*3);
  for(let i=0;i<pos.getCount();i++){const xyz=[];pos.getElement(i,xyz);const v=new T.Vector3(...xyz).applyMatrix4(matrix);world.set(v.toArray(),i*3);}
  const less=(a,b)=>{for(let k=0;k<3;k++)if(world[a*3+k]!==world[b*3+k])return world[a*3+k]<world[b*3+k];return false;};
  for(let f=0;f<idx.length;f+=3){const v=[idx[f],idx[f+1],idx[f+2]];let first=less(v[1],v[0])?1:0;if(less(v[2],v[first]))first=2;
   for(let j=0;j<3;j++)for(let k=0;k<3;k++)scratch.writeDoubleLE(world[v[(first+j)%3]*3+k],(j*3+k)*8);
   digests.push(createHash('sha256').update(scratch).digest('hex').slice(0,32));triangles++;
  }
 }digests.sort();const digest=createHash('sha256');for(const d of digests)digest.update(d);return{triangles,orientedWorldTriangleMultisetSha256:digest.digest('hex')};
}
const baselineGeometry=observedTriangles(approved.doc),candidateGeometry=observedTriangles(review.doc);assert.deepEqual(candidateGeometry,baselineGeometry);
const oldPhotos=approved.doc.getRoot().listNodes().filter(n=>n.getMesh()&&n.getExtras().geometryOrigin!=='estimated').flatMap(n=>n.getMesh().listPrimitives().map(p=>hash(p.getMaterial().getBaseColorTexture().getImage()))),newPhotos=new Set(review.doc.getRoot().listTextures().map(t=>hash(t.getImage())));assert.ok(oldPhotos.every(h=>newPhotos.has(h)));
const surfaces=[];let estimated=0,triangles=0;const textures=new Set();
for(const node of review.doc.getRoot().listNodes())if(node.getMesh())for(const p of node.getMesh().listPrimitives()){
 const pos=p.getAttribute('POSITION'),idx=p.getIndices();assert.ok(idx.getCount()>0);triangles+=idx.getCount()/3;
 const g=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(pos.getArray(),3,pos.getNormalized())).setIndex(new T.BufferAttribute(idx.getArray(),1)),mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.matrixAutoUpdate=false;mesh.matrixWorld.fromArray(node.getWorldMatrix());mesh.userData=node.getExtras();surfaces.push(mesh);
 if(node.getExtras().geometryOrigin==='estimated'){estimated++;assert.equal(node.getExtras().measurementEligible,false);assert.ok(node.getExtras().surfaceId.startsWith('estimated:'));}
 textures.add(p.getMaterial().getBaseColorTexture());
}
const saved=review.meta.initialCamera,camera=new T.PerspectiveCamera(60,390/760,.0001,1000);camera.position.set(saved.position.x,saved.position.y,saved.position.z);camera.lookAt(camera.position.clone().add(new T.Vector3(Math.sin(saved.yaw)*Math.cos(saved.pitch),Math.sin(saved.pitch),Math.cos(saved.yaw)*Math.cos(saved.pitch))));camera.updateMatrixWorld();
const ray=new T.Raycaster(),anchors=[];for(let x=-4;x<=4;x++)for(let y=-4;y<=4;y++){
 ray.setFromCamera(new T.Vector2(x/5,y/5),camera);const hit=ray.intersectObjects(surfaces,false)[0];assert.ok(hit,'Missing selectable surface');const normal=hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
 const anchor={spaceId:review.meta.spaceId,versionId:review.meta.versionId,location:{mode:'mesh3d',frameId:review.meta.versionId,surfaceId:hit.object.userData.surfaceId||'reconstructed-unverified',point:{x:hit.point.x,y:hit.point.y,z:hit.point.z},normal:{x:normal.x,y:normal.y,z:normal.z},camera:saved,calibratedMeters:false}};assert.deepEqual(JSON.parse(JSON.stringify(anchor)),anchor);anchors.push(anchor);
}
const cardinal=[];for(const direction of[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){ray.set(camera.position,new T.Vector3(...direction));const hit=ray.intersectObjects(surfaces,false)[0];assert.ok(hit,'Open envelope');cardinal.push({direction,distance:hit.distance,surface:hit.object.userData.surfaceId||'reconstructed-unverified'});}
assert.notDeepEqual(anchors[0].location.point,anchors[1].location.point);assert.equal(hash(await fs.readFile(path.join(source,'model.glb'))),approved.meta.sha256);
const report={checkedAt:new Date().toISOString(),id:review.meta.id,versionId:review.meta.versionId,sha256:review.meta.sha256,bytes:review.meta.bytes,baselineId:approved.meta.id,baselineVersionId:approved.meta.versionId,baselineSha256:approved.meta.sha256,baselineGeometry,candidateGeometry,originalPhotographicAtlasBytesRetained:true,estimatedSurfaces:estimated,triangles,renderPrimitives:surfaces.length,distinctReferencedTextures:textures.size,raycastHits:anchors.length,testedRays:81,cardinalDirections:cardinal,actualAnchorExample:anchors[0],exactAnchorJsonRoundTrip:true,originalIncidentsMigrated:false,metricAccuracyVerified:false,commercialQualityVerified:false,physicalIPhonePending:true,providerCalls:0};
await fs.writeFile(path.join(candidate,'quality-check.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({...report,actualAnchorExample:undefined,cardinalDirections:undefined}));
