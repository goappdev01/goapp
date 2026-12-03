#!/usr/bin/env node
/** Preserve and package the real COLMAP/OpenMVS output for the authorised PC1 development adapter. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises';
import { join, resolve, basename } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three');
const { PLYLoader } = await import(pathToFileURL(requireMobile.resolve('three/examples/jsm/loaders/PLYLoader.js')).href);
const [folderArg, spaceId] = process.argv.slice(2), folder = resolve(folderArg ?? '');
const flipTextureV = process.argv.includes('--flip-texture-v');
const pointCloud = process.argv.includes('--point-cloud');
if (!folderArg || !/^[a-f0-9-]{36}$/i.test(spaceId ?? '')) throw Error('Usage: prepared-folder private-space-uuid');
const hash = data => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
if (hash(await readFile(manifest.inputVideo)) !== manifest.sourceSha256) throw Error('Source video hash changed.');
const sourceFile = join(folder, 'salon_textured.glb'), sourceBytes = await readFile(sourceFile);
const cameraFile = join(folder, 'camera-text', 'images.txt'), cameraBytes = await readFile(cameraFile);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(sourceFile);
const textureHashes = doc.getRoot().listTextures().map(texture => hash(texture.getImage()));
const geometryHashes = (document = doc) => document.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives().filter(p => p.getMode() === 4).map(primitive => {
  const positions = primitive.getAttribute('POSITION').getArray(), indices = primitive.getIndices().getArray();
  return hash(Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength))
    + hash(Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength));
}));
const originalGeometry = geometryHashes();
let cloudGeometry = null, cloudBytes = null;
if (pointCloud) {
  cloudBytes = await readFile(join(folder, 'salon_dense.ply'));
  cloudGeometry = new PLYLoader().parse(cloudBytes.buffer.slice(cloudBytes.byteOffset, cloudBytes.byteOffset + cloudBytes.byteLength));
  if (!cloudGeometry.getAttribute('position') || !cloudGeometry.getAttribute('color')) throw Error('Dense cloud has no measured colours.');
  for (const material of doc.getRoot().listMaterials())
    material.setBaseColorTexture(null).setBaseColorFactor([1, 1, 1, 0]).setAlphaMode('BLEND');
  for (const texture of doc.getRoot().listTextures()) texture.dispose();
}
if (flipTextureV) for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const uv = primitive.getAttribute('TEXCOORD_0'); if (!uv) continue;
  const values = uv.getArray(); for (let i = 1; i < values.length; i += 2) values[i] = 1 - values[i];
}
const signature = hash('preserve-materials-v5-normalised-colour:' + flipTextureV + pointCloud + (cloudBytes ? hash(cloudBytes) : '')
  + manifest.sourceSha256 + hash(sourceBytes) + textureHashes.join('') + hash(cameraBytes));
const makeUuid = value => `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-8${value.slice(17, 20)}-${value.slice(20, 32)}`;
const id = makeUuid(hash('asset' + signature)), versionId = makeUuid(hash('version' + signature));
const outputDir = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'GO Espacios', 'models', id);
try { await access(join(outputDir, 'manifest.json')); console.log(JSON.stringify({ alreadyPreserved: true, id, outputDir })); process.exit(0); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const up = new THREE.Vector3(), poses = [];
for (const line of cameraBytes.toString('utf8').split(/\r?\n/)) {
  const p = line.trim().split(/\s+/);
  if (line.startsWith('#') || p.length < 10 || !/^\d+$/.test(p[0]) || !/\.(jpg|png|jpeg)$/i.test(p.at(-1))
    || !p.slice(1, 9).every(n => Number.isFinite(Number(n)))) continue;
  const inverse = new THREE.Quaternion(+p[2], +p[3], +p[4], +p[1]).invert();
  const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(inverse);
  const position = new THREE.Vector3(-p[5], -p[6], -p[7]).applyQuaternion(inverse);
  up.add(new THREE.Vector3(0, -1, 0).applyQuaternion(inverse)); poses.push({ position, direction });
}
if (!poses.length || up.length() < poses.length * .5) throw Error('Inconsistent camera orientation; preserve unmodified source for review.');
const rotation = new THREE.Quaternion().setFromUnitVectors(up.normalize(), new THREE.Vector3(0, 1, 0));
const sourceScene = doc.getRoot().listScenes()[0], roots = [...sourceScene.listChildren()];
if (roots.some(node => !node.getWorldMatrix().every((n, i) => Math.abs(n - (i % 5 === 0 ? 1 : 0)) < 1e-6)))
  throw Error('Source has an additional coordinate transform requiring review.');
const aligned = doc.createNode('Orientación estimada a partir de las cámaras').setRotation(rotation.toArray());
for (const node of roots) { sourceScene.removeChild(node); aligned.addChild(node); }
if (pointCloud) {
  for (const node of roots) node.setExtras({ ...node.getExtras(), inspectionGeometry: true });
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer('Puntos medidos');
  const positions = cloudGeometry.getAttribute('position').array, colourAttribute = cloudGeometry.getAttribute('color');
  // PLYLoader retains byte colour attributes with normalized=true. Copying its raw
  // array into a FLOAT accessor would saturate 0..255 values instead of preserving 0..1.
  const colours = new Float32Array(colourAttribute.count * 3);
  for (let i = 0; i < colourAttribute.count; i++) {
    colours.set([colourAttribute.getX(i), colourAttribute.getY(i), colourAttribute.getZ(i)], i * 3);
  }
  const primitive = doc.createPrimitive().setMode(0)
    .setAttribute('POSITION', doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(Float32Array.from(positions)))
    .setAttribute('COLOR_0', doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(Float32Array.from(colours)))
    .setMaterial(doc.createMaterial('Colores medidos').setExtension(KHRMaterialsUnlit.EXTENSION_NAME,
      doc.createExtension(KHRMaterialsUnlit).createUnlit()));
  aligned.addChild(doc.createNode('Nube densa real').setMesh(doc.createMesh('Puntos reales').addPrimitive(primitive)));
}
sourceScene.addChild(aligned);
const first = poses[0], cameraPosition = first.position.applyQuaternion(rotation), facing = first.direction.applyQuaternion(rotation).normalize();
const initialCamera = { position: { x: cameraPosition.x, y: cameraPosition.y, z: cameraPosition.z },
  yaw: Math.atan2(facing.x, facing.z), pitch: Math.asin(facing.y) };
let triangles = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives())
  if (primitive.getMode() === 4) triangles += (primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION')?.getCount() ?? 0) / 3;
if (!triangles || !textureHashes.length) throw Error('No textured reconstructed surfaces.');
const provenance = { provider: 'colmap-openmvs', sourceVideoSha256: manifest.sourceSha256,
  originalGlbSha256: hash(sourceBytes), originalTextureSha256: textureHashes, cameras: poses.length,
  triangleCount: triangles, cameraUpAlignment: 'estimated', calibratedMeters: false, holesFilled: false,
  textureVCorrection: flipTextureV, originalGeometryHashes: originalGeometry,
  representation: pointCloud ? 'measured-colour-cloud-with-inspection-mesh' : 'textured-mesh',
  measuredPoints: cloudGeometry?.getAttribute('position').count ?? 0 };
aligned.setExtras(provenance);
doc.getRoot().listTextures().forEach((texture, i) => texture.setName(`Textura ${i + 1}`));
const bytes = await io.writeBinary(doc);
const readback = await io.readBinary(bytes);
if (bytes.length > 40_000_000 || readback.getRoot().listTextures().length !== (pointCloud ? 0 : textureHashes.length))
  throw Error('Prepared GLB exceeds safe mobile limit or loses a texture.');
if (!pointCloud && !readback.getRoot().listTextures().every((texture, i) => hash(texture.getImage()) === textureHashes[i]))
  throw Error('Texture pixels changed.');
if (JSON.stringify(geometryHashes(readback)) !== JSON.stringify(originalGeometry)) throw Error('Source geometry changed.');
for (const mesh of readback.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const colours = primitive.getAttribute('COLOR_0')?.getArray();
  if (colours && [...colours].some(value => !Number.isFinite(value) || value < 0 || value > 1))
    throw Error('Measured colours are outside the glTF linear colour range.');
}
await mkdir(join(outputDir, 'source'), { recursive: true });
for (const name of ['salon_textured.glb', 'salon_textured_0.png', 'salon_mesh.ply', 'salon_dense.ply', 'manifest.json'])
  await copyFile(join(folder, name), join(outputDir, 'source', basename(name)));
await writeFile(join(outputDir, 'model.glb'), bytes, { flag: 'wx' });
const model = { version: 1, id, versionId, spaceId, modelVersion: `colmap-${signature.slice(0, 32)}`,
  name: 'SALÓN', provider: 'colmap-openmvs', calibratedMeters: false, partial: true,
  bytes: bytes.length, sha256: hash(bytes), initialCamera, provenance, createdAt: new Date().toISOString() };
await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(model, null, 2), { flag: 'wx' });
if (hash(await readFile(manifest.inputVideo)) !== manifest.sourceSha256 || hash(await readFile(sourceFile)) !== hash(sourceBytes))
  throw Error('An original changed during preservation.');
console.log(JSON.stringify({ id, versionId, outputDir, bytes: bytes.length, triangles, cameras: poses.length,
  embeddedTextures: pointCloud ? 0 : textureHashes.length, measuredPoints: cloudGeometry?.getAttribute('position').count ?? 0,
  originalVideoPreserved: true, calibratedMeters: false }));
