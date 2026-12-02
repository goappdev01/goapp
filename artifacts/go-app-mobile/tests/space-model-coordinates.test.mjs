import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const compiled = await build({
  entryPoints: [fileURLToPath(new URL('../components/espacios/spaceModelCoordinates.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { interiorLookAfterDrag, savedCameraDirection, worldSurfaceNormal } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('horizontal direct drag looks right for a left swipe, from every saved camera heading',()=>{
  for(const yaw of [-3,-1.5,0,1.5,3]){
    const facing=savedCameraDirection(yaw,.2),right=new THREE.Vector3().crossVectors(facing,new THREE.Vector3(0,1,0)).normalize();
    const leftSwipe=interiorLookAfterDrag(yaw,.2,-80,0),rightSwipe=interiorLookAfterDrag(yaw,.2,80,0);
    assert.ok(savedCameraDirection(leftSwipe.yaw,leftSwipe.pitch).dot(right)>0);
    assert.ok(savedCameraDirection(rightSwipe.yaw,rightSwipe.pitch).dot(right)<0);
    assert.equal(leftSwipe.pitch,.2);
  }
  assert.equal(interiorLookAfterDrag(0,0,0,-1000).pitch,1.45);
  assert.equal(interiorLookAfterDrag(0,0,0,1000).pitch,-1.45);
});

test('persisted private-viewer yaw/pitch recover camera orientation, including off-centre picks', () => {
  for (const direction of [new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, .2, -2).normalize(),
    new THREE.Vector3(-3, -.4, 1).normalize()]) {
    const yaw = Math.atan2(direction.x, direction.z), pitch = Math.asin(direction.y);
    const restored = savedCameraDirection(yaw, pitch);
    assert.ok(restored.distanceTo(direction) < 1e-12);
    const camera = new THREE.Vector3(1, 2, 3), point = new THREE.Vector3(4, 4, -5);
    const target = camera.clone().addScaledVector(restored, camera.distanceTo(point));
    assert.ok(target.sub(camera).normalize().distanceTo(direction) < 1e-12);
  }
  assert.throws(() => savedCameraDirection(NaN, 0), /inválida/);
});

test('surface normal remains perpendicular after nonuniform model scale and rotation', () => {
  const normal = new THREE.Vector3(1, 1, 1).normalize();
  const tangent = new THREE.Vector3(1, -1, 0).normalize();
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(5, 6, 7),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, -.7, .2)), new THREE.Vector3(2, 5, .4));
  const transformedTangent = tangent.clone().transformDirection(matrix);
  const correct = worldSurfaceNormal(normal, matrix);
  assert.ok(Math.abs(correct.dot(transformedTangent)) < 1e-12);
  assert.ok(Math.abs(correct.length() - 1) < 1e-12);
  assert.ok(Math.abs(normal.clone().transformDirection(matrix).dot(transformedTangent)) > .1,
    'legacy direction transform would distort this real normal');
});
