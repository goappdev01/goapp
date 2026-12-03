#!/usr/bin/env node
/* Convert the measured OpenMVS OBJ's per-corner UVs without changing its surface.
 * Private files remain outside Git; new versions never overwrite previous models. */
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit, KHRMeshQuantization } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { colmapCameraAlignment } from './space-colmap-camera.mjs';
import { isOpenMvsPlaceholderFace } from './openmvs-texture-evidence.mjs';
import { encodeVerifiedMeshopt, registerMeshopt, reorderVerifiedMesh } from './space-model-meshopt.mjs';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const jpeg = requireMobile('jpeg-js');
const folder = resolve(process.argv[2] || ''), previous = resolve(process.argv[3] || '');
const newScene = process.argv.includes('--new-scene');
if (process.argv.length !== (newScene ? 5 : 4)) throw Error('Usage: OBJ-directory previous-model-directory | prepared-scene-directory --new-scene');
const hash = data => createHash('sha256').update(data).digest('hex');
async function hashFile(file) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await registerMeshopt(io);
let metadata, alignment;
if (newScene) {
  let frames;
  try { frames = JSON.parse(await readFile(join(previous, 'recordings.json'), 'utf8')); }
  catch(error) { if(error.code!=='ENOENT')throw error; frames=JSON.parse(await readFile(join(previous,'frames.json'),'utf8')); }
  if (frames.room !== 'SALÓN') throw Error('Wrong room.');
  const sources = frames.recordings || [{source:frames.source,sourceSha256:frames.sourceSha256}];
  if(frames.awaitingAudits?.length)throw Error('Some recordings are not analysed yet.');
  for(const record of sources)if(hash(await readFile(record.source))!==record.sourceSha256)throw Error('Changed source.');
  // The original landscape recording has been visually checked upright. Other
  // sessions include camera roll; they must not cancel the shared up estimate.
  const upReference=frames.recordings?.find(record=>record.sourceId==='mx4m3g1g-u67nvvn4kq')?.sourceId;
  const cameras = colmapCameraAlignment(await readFile(join(previous, 'camera-full', 'images.txt'), 'utf8'),upReference?upReference+'/':null);
  alignment = cameras.rotation;
  metadata = { version: 1, spaceId: '5111d445-783c-44e4-be07-0360014ae4af', provider: 'colmap-openmvs',
    calibratedMeters: false, partial: true, initialCamera: cameras.initialCamera, provenance: {
      sourceVideoSha256: sources.length===1?sources[0].sourceSha256:undefined,
      sourceVideoHashes:sources.map(source=>source.sourceSha256), recordingCount:sources.length,
      cameras: cameras.cameraCount, cameraUpAlignment: 'estimated',
      upReferenceRecording:upReference||null,upReferenceSamples:cameras.upReferenceSamples,
      holesFilled: false, decimation: false, metricPrecisionVerified: false } };
} else {
  metadata = JSON.parse(await readFile(join(previous, 'manifest.json'), 'utf8'));
  const previousBytes = await readFile(join(previous, 'model.glb'));
  if (hash(previousBytes) !== metadata.sha256) throw Error('Previous model changed.');
  alignment = (await io.readBinary(previousBytes)).getRoot().listScenes()[0].listChildren()[0].getRotation();
}
// Full-resolution rooms can exceed V8's maximum string length. Stream the OBJ
// without changing its vertices, UVs, face ordering or source hash.
const sourceFile = join(folder, 'salon-reference.obj'), sourceHash = await hashFile(sourceFile);
let texturePreparation=null;
try{texturePreparation=JSON.parse(await readFile(join(folder,'texture-preparation.json'),'utf8'));
 if(texturePreparation.version!==1||texturePreparation.objSha256!==sourceHash)throw Error('Different source geometry.');
}catch(error){if(error.code!=='ENOENT')throw error;}
const materials = new Map(); let currentMaterial;
for (const line of (await readFile(join(folder,'salon-reference.mtl'),'utf8')).split(/\r?\n/)) {
  if (line.startsWith('newmtl ')) { currentMaterial = line.slice(7).trim(); materials.set(currentMaterial, {}); }
  if (line.startsWith('map_Kd ')) {
    const name = line.slice(7).trim();
    if (!currentMaterial || !/^[a-zA-Z0-9_.-]+\.jpg$/.test(name)) throw Error('Unsupported or unsafe photographic atlas path.');
    const photo = await readFile(join(folder,name));
    let evidenceImage;
    if(texturePreparation){const receipt=texturePreparation.atlases.find(row=>row.name===name);
      if(!receipt||receipt.preparedSha256!==hash(photo))throw Error('Changed mobile atlas.');
      const original=await readFile(join(texturePreparation.sourceDirectory,name));
      if(receipt.sourceSha256!==hash(original))throw Error('Changed original atlas.');
      evidenceImage=jpeg.decode(original,{useTArray:true,maxMemoryUsageInMB:400});
    }
    const image=jpeg.decode(photo,{useTArray:true,maxMemoryUsageInMB:400});
    materials.set(currentMaterial,{ photo, image, evidenceImage:evidenceImage||image });
  }
}
const v = [], vt = [], groups = new Map();
let faces = 0, dark = 0, measured = 0, excludedUntexturedFaces=0;
for await (const line of createInterface({ input: createReadStream(sourceFile), crlfDelay: Infinity })) {
  if (line.startsWith('v ')) v.push(line.trim().split(/\s+/).slice(1).map(Number));
  else if (line.startsWith('vt ')) vt.push(line.trim().split(/\s+/).slice(1).map(Number));
  else if (line.startsWith('usemtl ')) currentMaterial = line.slice(7).trim();
  else if (line.startsWith('f ')) {
    const material = materials.get(currentMaterial);
    if (!material?.image) throw Error('Face has no photographic atlas.');
    const { image } = material;
    const corners = line.trim().split(/\s+/).slice(1);
    if (corners.length !== 3) throw Error('Non-triangle reference.');
    if(newScene){
      // New exports explicitly use --empty-color 16711935 (magenta), never a
      // photographed texture, for unseen faces. Preserve the raw OBJ, but do
      // not offer these estimated/unobserved faces as inspectable surfaces.
      const faceUv=corners.map(corner=>vt[Number(corner.split('/')[1])-1]);
      if(faceUv.some(uv=>!uv))throw Error('Missing face UV.');
      const unseen=isOpenMvsPlaceholderFace(faceUv,material.evidenceImage);
      if(unseen){excludedUntexturedFaces++;continue;}
    }
    let group = groups.get(currentMaterial);
    if (!group) { group = {positions:[],uvs:[],indices:[],vertices:new Map()}; groups.set(currentMaterial,group); }
    const {positions,uvs,indices,vertices} = group;
    let u = 0, vv = 0;
    for (const corner of corners) {
      const [vi, ti] = corner.split('/').map(Number), p = v[vi - 1], uv = vt[ti - 1];
      if (!p || !uv || ![...p, ...uv].every(Number.isFinite)) throw Error('Invalid OBJ reference.');
      // OBJ V is bottom-up; glTF image V is top-down. Preserve the documented convention.
      const tc = [Math.fround(uv[0]), Math.fround(1 - uv[1])];
      const key = `${vi}/${tc[0]}/${tc[1]}`;
      let idx = vertices.get(key);
      if (idx === undefined) { idx = positions.length / 3; vertices.set(key, idx); positions.push(...p); uvs.push(...tc); }
      indices.push(idx); u += tc[0] / 3; vv += tc[1] / 3;
    }
    if (faces++ % 31 === 0) {
      const x = Math.max(0, Math.min(image.width - 1, Math.floor(u * image.width)));
      const y = Math.max(0, Math.min(image.height - 1, Math.floor(vv * image.height)));
      const pixel = (y * image.width + x) * 4;
      if (Math.max(...image.data.subarray(pixel, pixel + 3)) < 12) dark++;
      measured++;
    }
  }
}
if (await hashFile(sourceFile) !== sourceHash) throw Error('Source OBJ changed during packaging.');
const doc = new Document(), buffer = doc.createBuffer();
const accessor = (type, array) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
const mesh = doc.createMesh('SALÓN'), textureHashes=[]; let uniqueCorners=0;
for (const [name,{positions,uvs,indices,vertices}] of groups) {
const { photo } = materials.get(name); textureHashes.push(hash(photo)); uniqueCorners += vertices.size;
const texture = doc.createTexture(name).setMimeType('image/jpeg').setImage(photo);
const material = doc.createMaterial(name).setDoubleSided(true).setBaseColorTexture(texture)
  .setExtension(KHRMaterialsUnlit.EXTENSION_NAME, doc.createExtension(KHRMaterialsUnlit).createUnlit());
const primitive = doc.createPrimitive().setAttribute('POSITION', accessor('VEC3', Float32Array.from(positions)))
  .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(uvs)))
  .setIndices(accessor('SCALAR', Uint32Array.from(indices))).setMaterial(material);
mesh.addPrimitive(primitive);
}
const node = doc.createNode('Superficies medidas con textura fotográfica').setMesh(mesh);
doc.createScene().addChild(doc.createNode('Orientación conservada').setRotation(alignment).addChild(node));
let bytes = await io.writeBinary(doc), quantization = null;
if (bytes.length > 40000000) {
  // Keep every triangle. Quantisation reduces storage, never fabricates surfaces.
  const minimum=[Infinity,Infinity,Infinity], maximum=[-Infinity,-Infinity,-Infinity];
  for(const primitive of mesh.listPrimitives()){
    const positions=primitive.getAttribute('POSITION').getArray();
    for(let i=0;i<positions.length;i++){minimum[i%3]=Math.min(minimum[i%3],positions[i]);maximum[i%3]=Math.max(maximum[i%3],positions[i]);}
  }
  const span=maximum.map((v,i)=>v-minimum[i]||1);let maxError=0;
  for(const primitive of mesh.listPrimitives()){
    const accessor=primitive.getAttribute('POSITION'), original=accessor.getArray(), packed=new Uint16Array(original.length);
    for(let i=0;i<original.length;i++){
      packed[i]=Math.round((original[i]-minimum[i%3])/span[i%3]*65535);
      maxError=Math.max(maxError,Math.abs(original[i]-(minimum[i%3]+packed[i]/65535*span[i%3])));
    }
    accessor.setArray(packed).setNormalized(true);
    const uv=primitive.getAttribute('TEXCOORD_0'), values=uv.getArray(), coordinates=new Uint16Array(values.length);
    for(let i=0;i<values.length;i++){
      if(values[i]<0||values[i]>1)throw Error('UV outside the atlas; do not silently clamp.');
      coordinates[i]=Math.round(values[i]*65535);
    }
    uv.setArray(coordinates).setNormalized(true);
  }
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  node.setTranslation(minimum).setScale(span);
  quantization={bits:16,maxCoordinateErrorModelUnits:maxError,trianglesRemoved:0,texturePixelsChanged:false,metricPrecisionVerified:false};
  bytes=await io.writeBinary(doc);
}
let compression=null;
if(bytes.length>40000000){const result=await encodeVerifiedMeshopt(io,doc);bytes=result.bytes;compression=result.proof;}
if(bytes.length>40000000){
  const storageReorder=await reorderVerifiedMesh(doc),result=await encodeVerifiedMeshopt(io,doc);
  bytes=result.bytes;compression={...result.proof,storageReorder};
}
if (bytes.length > 40000000 || !newScene && faces !== metadata.provenance.triangleCount) throw Error(`Unsafe size or geometry mismatch: ${bytes.length} bytes, ${faces} triangles.`);
const digest = hash(bytes), uuid = digest => `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
const id = uuid(hash('OBJ-asset-' + digest)), versionId = uuid(hash('OBJ-version-' + digest));
// Candidates are staged outside the served catalogue until visually reviewed.
const outputDir = join(folder, 'candidates', id);
await mkdir(outputDir, { recursive: true });
const result = { ...metadata, id, versionId, modelVersion: 'colmap-' + digest.slice(0, 32), name: newScene ? 'SALÓN · nueva reconstrucción' : 'SALÓN · texturas',
  bytes: bytes.length, sha256: digest, createdAt: new Date().toISOString(), provenance: {
    ...metadata.provenance, representation: 'phototextured-mesh-obj-reference',
    objSha256: sourceHash, photographicAtlasSha256: textureHashes, measuredPoints: undefined,
    coordinateAlignment: newScene ? 'new COLMAP coordinate frame; previous anchors stay in their original versions'
      : 'same COLMAP geometry and identical orientation; no anchor migration', triangleCount: faces,
    vertices: uniqueCorners, uvCentroidBlackFraction: dark / measured,
    mobileTexturePreparation:texturePreparation?{...texturePreparation,sourceDirectory:undefined}:null,
    excludedUntexturedFaces, rawTriangleCount:faces+excludedUntexturedFaces,
    quantization, compression,
  } };
await writeFile(join(outputDir, 'model.glb'), bytes, { flag: 'wx' });
await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
if (!newScene && hash(await readFile(join(previous, 'model.glb'))) !== metadata.sha256) throw Error('Previous model changed.');
console.log(JSON.stringify({ outputDir, bytes: bytes.length, triangles: faces, uniqueCorners, photographicAtlases: textureHashes.length,
  uvCentroidBlackFraction: dark / measured, previousPreserved: true }, null, 2));
