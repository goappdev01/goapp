#!/usr/bin/env node
/* Convert the measured OpenMVS OBJ's per-corner UVs without changing its surface.
 * Private files remain outside Git; new versions never overwrite previous models. */
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const jpeg = requireMobile('jpeg-js');
const folder = resolve(process.argv[2] || ''), previous = resolve(process.argv[3] || '');
if (process.argv.length !== 4) throw Error('Usage: OBJ-directory previous-model-directory');
const hash = data => createHash('sha256').update(data).digest('hex');
const metadata = JSON.parse(await readFile(join(previous, 'manifest.json'), 'utf8'));
const previousBytes = await readFile(join(previous, 'model.glb'));
if (hash(previousBytes) !== metadata.sha256) throw Error('Previous model changed.');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), old = await io.readBinary(previousBytes);
const source = await readFile(join(folder, 'salon-reference.obj'), 'utf8');
const photo = await readFile(join(folder, 'salon-reference_material_00_map_Kd.jpg'));
const image = jpeg.decode(photo, { useTArray: true, maxMemoryUsageInMB: 400 });
const v = [], vt = [], positions = [], uvs = [], indices = [], vertices = new Map();
let faces = 0, dark = 0, measured = 0;
for (const line of source.split('\n')) {
  if (line.startsWith('v ')) v.push(line.trim().split(/\s+/).slice(1).map(Number));
  else if (line.startsWith('vt ')) vt.push(line.trim().split(/\s+/).slice(1).map(Number));
  else if (line.startsWith('f ')) {
    const corners = line.trim().split(/\s+/).slice(1);
    if (corners.length !== 3) throw Error('Non-triangle reference.');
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
const doc = new Document(), buffer = doc.createBuffer();
const accessor = (type, array) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
const texture = doc.createTexture('Fotografías originales proyectadas por OpenMVS').setMimeType('image/jpeg').setImage(photo);
const material = doc.createMaterial('Fotografía').setDoubleSided(true).setBaseColorTexture(texture)
  .setExtension(KHRMaterialsUnlit.EXTENSION_NAME, doc.createExtension(KHRMaterialsUnlit).createUnlit());
const primitive = doc.createPrimitive().setAttribute('POSITION', accessor('VEC3', Float32Array.from(positions)))
  .setAttribute('TEXCOORD_0', accessor('VEC2', Float32Array.from(uvs)))
  .setIndices(accessor('SCALAR', Uint32Array.from(indices))).setMaterial(material);
const node = doc.createNode('Superficies medidas con textura fotográfica').setMesh(doc.createMesh('SALÓN').addPrimitive(primitive));
const alignment = old.getRoot().listScenes()[0].listChildren()[0].getRotation();
doc.createScene().addChild(doc.createNode('Orientación conservada').setRotation(alignment).addChild(node));
const bytes = await io.writeBinary(doc);
if (bytes.length > 40000000 || faces !== metadata.provenance.triangleCount) throw Error('Unsafe size or geometry mismatch.');
const digest = hash(bytes), uuid = digest => `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
const id = uuid(hash('OBJ-asset-' + digest)), versionId = uuid(hash('OBJ-version-' + digest));
// Candidates are staged outside the served catalogue until visually reviewed.
const outputDir = join(folder, 'candidates', id);
await mkdir(outputDir, { recursive: true });
const result = { ...metadata, id, versionId, modelVersion: 'colmap-' + digest.slice(0, 32), name: 'SALÓN · texturas',
  bytes: bytes.length, sha256: digest, createdAt: new Date().toISOString(), provenance: {
    ...metadata.provenance, representation: 'phototextured-mesh-obj-reference',
    objSha256: hash(source), photographicAtlasSha256: hash(photo), measuredPoints: undefined,
    coordinateAlignment: 'same COLMAP geometry and identical orientation; no anchor migration',
    vertices: positions.length / 3, uvCentroidBlackFraction: dark / measured,
  } };
await writeFile(join(outputDir, 'model.glb'), bytes, { flag: 'wx' });
await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
if (hash(await readFile(join(previous, 'model.glb'))) !== metadata.sha256) throw Error('Previous model changed.');
console.log(JSON.stringify({ outputDir, bytes: bytes.length, triangles: faces, uniqueCorners: vertices.size,
  uvCentroidBlackFraction: dark / measured, previousPreserved: true }, null, 2));
