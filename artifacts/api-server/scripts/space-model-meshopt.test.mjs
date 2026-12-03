import test from 'node:test';
import assert from 'node:assert/strict';
import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {reorderVerifiedMesh,encodeVerifiedMeshopt,geometryFingerprint} from './space-model-meshopt.mjs';

test('lossless storage reorder retains winding, duplicate faces, UV seams and photographs through codec roundtrip',async()=>{
 const doc=new Document(),buffer=doc.createBuffer();
 const attr=(type,array)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
 const position=attr('VEC3',new Uint16Array([0,0,0, 100,0,0, 0,100,0, 100,100,0, 0,0,0])).setNormalized(true);
 const uv=attr('VEC2',new Uint16Array([0,0, 65535,0, 0,65535, 65535,65535, 100,100])).setNormalized(true);
 const indices=attr('SCALAR',new Uint32Array([3,2,1, 0,1,2, 4,1,2, 0,1,2]));
 const image=new Uint8Array([0,1,2,3]),texture=doc.createTexture().setMimeType('image/png').setImage(image);
 const material=doc.createMaterial().setBaseColorTexture(texture);
 const primitive=doc.createPrimitive().setAttribute('POSITION',position).setAttribute('TEXCOORD_0',uv).setIndices(indices).setMaterial(material);
 const node=doc.createNode('measured surface').setMesh(doc.createMesh().addPrimitive(primitive)).setTranslation([1,2,3]);
 doc.createScene().addChild(node);
 const matrix=node.getWorldMatrix();
 const proof=await reorderVerifiedMesh(doc);
 assert.equal(proof.triangles,4);assert.equal(proof.vertices,5);assert.equal(proof.trianglesRemoved,0);
 assert.strictEqual(primitive.getMaterial(),material);assert.deepEqual(texture.getImage(),image);assert.deepEqual(node.getWorldMatrix(),matrix);
 const before=geometryFingerprint(doc),io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
 const result=await encodeVerifiedMeshopt(io,doc);
 assert.equal(result.proof.storedAttributesExact,true);
 assert.equal(geometryFingerprint(await io.readBinary(result.bytes)),before);
});

test('unused vertices are rejected rather than silently removed',async()=>{
 const doc=new Document(),buffer=doc.createBuffer();
 const positions=doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array(12));
 const indices=doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint32Array([0,1,2]));
 doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION',positions).setIndices(indices));
 await assert.rejects(reorderVerifiedMesh(doc),/remove or add vertices/);
 assert.deepEqual(Array.from(indices.getArray()),[0,1,2]);
});
