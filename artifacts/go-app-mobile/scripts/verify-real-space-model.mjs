#!/usr/bin/env node
/** Geometry-only verification of a private REAL output; never calls a provider or writes the source. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const directory = resolve(process.argv[2] ?? '');
const metadata = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
const bytes = await readFile(join(directory, 'model.glb'));
const sha256 = value => createHash('sha256').update(value).digest('hex');
assert.equal(sha256(bytes), metadata.sha256); assert.equal(bytes.length, metadata.bytes);
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
gltf.scene.updateMatrixWorld(true);
const surfaces = [], clouds = [];
gltf.scene.traverse(node => { if (node.isMesh) surfaces.push(node); if (node.isPoints) clouds.push(node); });
assert.ok(surfaces.length); assert.equal(clouds.length, 1);
assert.deepEqual(clouds[0].matrixWorld.elements, surfaces[0].matrixWorld.elements);
let minimum = Infinity, maximum = -Infinity;
const colour = clouds[0].geometry.getAttribute('color');
assert.equal(clouds[0].material.vertexColors, true);
for (let i = 0; i < colour.count; i++) for (let k = 0; k < 3; k++) {
  const value = colour.getComponent(i, k); assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
  minimum = Math.min(minimum, value); maximum = Math.max(maximum, value);
}
const initial = metadata.initialCamera, camera = new THREE.PerspectiveCamera(60, 390 / 760, .0001, 10000);
camera.position.set(initial.position.x, initial.position.y, initial.position.z);
camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(initial.yaw) * Math.cos(initial.pitch),
  Math.sin(initial.pitch), Math.cos(initial.yaw) * Math.cos(initial.pitch)))); camera.updateMatrixWorld();
const ray = new THREE.Raycaster(), hits = [];
for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) {
  ray.setFromCamera(new THREE.Vector2(x / 5, y / 5), camera);
  const hit = ray.intersectObjects(surfaces, false)[0];
  if (!hit?.face) continue;
  const normal = hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
  const anchor = { spaceId: metadata.spaceId, versionId: metadata.versionId, location: {
    mode: 'mesh3d', frameId: metadata.versionId, surfaceId: 'mesh-0', point: hit.point.toArray(), normal: normal.toArray(),
    camera: initial, calibratedMeters: false } };
  assert.deepEqual(JSON.parse(JSON.stringify(anchor)), anchor); hits.push(anchor);
}
assert.ok(hits.length >= 2); assert.notDeepEqual(hits[0].location.point, hits[1].location.point);
assert.equal(sha256(await readFile(join(directory, 'model.glb'))), metadata.sha256);
console.log(JSON.stringify({ realModel: true, modelSha256: metadata.sha256, versionId: metadata.versionId, bytes: bytes.length,
  densePoints: clouds[0].geometry.getAttribute('position').count, triangles: surfaces.reduce((n, mesh) => n + mesh.geometry.index.count / 3, 0),
  sharedCoordinateTransform: true, colourRange: [minimum, maximum], raycastHits: hits.length, testedRays: 81,
  exactJsonRoundTrip: true, sourceUnchanged: true, calibratedMeters: false, physicalAccuracyTested: false }, null, 2));
