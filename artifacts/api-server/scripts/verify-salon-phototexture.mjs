#!/usr/bin/env node
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three');
const [previous, candidate] = process.argv.slice(2).map(value => resolve(value));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const read = async folder => {
  const meta = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
  const bytes = await readFile(join(folder, 'model.glb'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), meta.sha256);
  return { meta, doc: await io.readBinary(bytes) };
};
const a = await read(previous), b = await read(candidate);
assert.notEqual(a.meta.versionId, b.meta.versionId);
assert.equal(a.meta.spaceId, b.meta.spaceId);
assert.deepEqual(a.meta.initialCamera, b.meta.initialCamera);
const surface = doc => doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives()).find(p => p.getMode() === 4);
const p = surface(a.doc), q = surface(b.doc);
const positions = primitive => primitive.getAttribute('POSITION').getArray();
const av = positions(p), bv = positions(q), ai = p.getIndices().getArray(), bi = q.getIndices().getArray();
assert.equal(ai.length, bi.length);
let maxCoordinateDifference = 0;
for (let i = 0; i < ai.length; i++) for (let k = 0; k < 3; k++)
  maxCoordinateDifference = Math.max(maxCoordinateDifference, Math.abs(av[ai[i] * 3 + k] - bv[bi[i] * 3 + k]));
assert.ok(maxCoordinateDifference < 0.000002, 'The independently exported geometry does not match; do not migrate anchors.');
const ar = a.doc.getRoot().listScenes()[0].listChildren()[0].getRotation();
const br = b.doc.getRoot().listScenes()[0].listChildren()[0].getRotation();
assert.deepEqual(ar, br);
assert.equal(b.doc.getRoot().listTextures().length, 1);
assert.ok(q.getAttribute('TEXCOORD_0'));
assert.ok(q.getMaterial().getExtension('KHR_materials_unlit'));
const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(bv, 3));
geometry.setIndex(new THREE.BufferAttribute(bi, 1));
const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
mesh.quaternion.fromArray(br); mesh.updateMatrixWorld(true);
const initial = b.meta.initialCamera, camera = new THREE.PerspectiveCamera(60, 390 / 760, .0001, 10000);
camera.position.set(initial.position.x, initial.position.y, initial.position.z);
camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(initial.yaw) * Math.cos(initial.pitch),
  Math.sin(initial.pitch), Math.cos(initial.yaw) * Math.cos(initial.pitch)))); camera.updateMatrixWorld();
const ray = new THREE.Raycaster(), hits = [];
for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) {
  ray.setFromCamera(new THREE.Vector2(x / 5, y / 5), camera);
  const hit = ray.intersectObject(mesh, false)[0];
  if (!hit?.face) continue;
  const anchor = { spaceId: b.meta.spaceId, versionId: b.meta.versionId, location: { mode: 'mesh3d',
    frameId: b.meta.versionId, surfaceId: 'mesh-0', point: hit.point.toArray(),
    normal: hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize().toArray(),
    camera: initial, calibratedMeters: false } };
  assert.deepEqual(JSON.parse(JSON.stringify(anchor)), anchor); hits.push(anchor);
}
assert.ok(hits.length >= 2); assert.notDeepEqual(hits[0].location.point, hits[1].location.point);
const result = { version: 1, previousVersionId: a.meta.versionId, candidateVersionId: b.meta.versionId,
  candidateSha256: b.meta.sha256, triangles: bi.length / 3, maxCoordinateDifferenceModelUnits: maxCoordinateDifference,
  identicalOrientation: true, exactIncidentJsonRoundTrip: true, rays: 81, surfaceHits: hits.length,
  photoTextureEmbedded: true, originalVersionRetained: true, incidentsMigrated: false, metricPrecisionVerified: false };
await writeFile(join(candidate, 'verification.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
