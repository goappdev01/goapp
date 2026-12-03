import assert from 'node:assert/strict';
import test from 'node:test';
import { isOpenMvsPlaceholderFace } from '../scripts/openmvs-texture-evidence.mjs';
const pixel=rgb=>({width:1,height:1,data:Uint8Array.from([...rgb,255])});
const flat=[[.002441,.999756],[.002441,.999756],[.002441,.999756]];
test('the actual JPEG-altered empty patch is excluded without requiring pure magenta',()=>{
  for(const rgb of [[211,41,164],[221,32,187],[255,0,253]])assert.equal(isOpenMvsPlaceholderFace(flat,pixel(rgb)),true);
});
test('real photographic purple faces and flat neutral pixels are preserved',()=>{
  assert.equal(isOpenMvsPlaceholderFace([[0,0],[1,0],[0,1]],pixel([211,41,164])),false);
  for(const rgb of [[160,160,160],[255,0,0],[50,15,55],[220,180,180]])assert.equal(isOpenMvsPlaceholderFace(flat,pixel(rgb)),false);
  assert.throws(()=>isOpenMvsPlaceholderFace([[NaN,0],[1,0],[0,1]],pixel([255,0,255])),/Invalid/);
});
