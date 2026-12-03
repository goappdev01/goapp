import assert from 'node:assert/strict';
import test from 'node:test';
import { colmapCameraAlignment } from '../scripts/space-colmap-camera.mjs';

test('a rolled recording cannot invert the shared up direction or the initial upright visit',()=>{
  // COLMAP world-to-camera: the reference camera looks along +Z with +Y up.
  // The other recording is rolled 180 degrees at the same measured position.
  const rows=[
    '9 1 0 0 0 0 0 0 2 rolled/frame-00001.jpg',
    '2 0 0 0 1 1 2 -3 1 upright/frame-00002.jpg',
    '1 0 0 0 1 1 2 -3 1 upright/frame-00001.jpg',
  ].join('\n');
  const result=colmapCameraAlignment(rows,'upright/');
  assert.equal(result.upReferenceSamples,2);assert.equal(result.cameraCount,3);
  assert.ok(result.rotation.every((v,i)=>Math.abs(v-[0,0,0,1][i])<1e-12));
  assert.deepEqual(result.initialCamera.position,{x:1,y:2,z:3});
  assert.equal(result.initialCamera.yaw,0);assert.equal(result.initialCamera.pitch,0);
  assert.throws(()=>colmapCameraAlignment(rows,'unavailable/'),/orientation/);
});

test('opposing up estimates without an explicit valid reference are rejected',()=>{
  assert.throws(()=>colmapCameraAlignment([
    '1 1 0 0 0 0 0 0 1 one.jpg',
    '2 0 0 0 1 0 0 0 2 two.jpg',
  ].join('\n')),/orientation/);
});
