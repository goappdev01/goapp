#!/usr/bin/env node
/** Read actual SfM evidence, not a coverage percentage inferred from time or orientation. */
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three');
const root = resolve(process.argv[2] || ''), component = process.argv[3] || '1';
const data = await readFile(join(root, 'sparse-final', component, 'images.bin'));
let cursor = 0;
const u32 = bytes => { const n = bytes.readUInt32LE(cursor); cursor += 4; return n; };
const u64 = bytes => { const n = Number(bytes.readBigUInt64LE(cursor)); cursor += 8; return n; };
const double = bytes => { const n = bytes.readDoubleLE(cursor); cursor += 8; return n; };
const cameras = new Map(), nCameras = u64(data);
for (let i = 0; i < nCameras; i++) {
  const id = u32(data), q = [double(data), double(data), double(data), double(data)];
  const translation = new THREE.Vector3(double(data), double(data), double(data)); u32(data);
  const inverse = new THREE.Quaternion(q[1], q[2], q[3], q[0]).invert();
  const position = translation.negate().applyQuaternion(inverse), end = data.indexOf(0, cursor);
  const name = data.toString('utf8', cursor, end); cursor = end + 1;
  const features = u64(data); cursor += features * 24;
  cameras.set(id, { id, name, position, tracked: 0 });
}
const points = await readFile(join(root, 'sparse-final', component, 'points3D.bin'));
cursor = 0; const nPoints = u64(points), errors = [], angles = [], trackLengths = [];
for (let i = 0; i < nPoints; i++) {
  u64(points);
  const point = new THREE.Vector3(double(points), double(points), double(points)); cursor += 3;
  errors.push(double(points)); const length = u64(points), directions = [];
  for (let j = 0; j < length; j++) {
    const camera = cameras.get(u32(points)); u32(points);
    if (camera) { camera.tracked++; if (j % Math.max(1, Math.ceil(length / 24)) === 0) directions.push(camera.position.clone().sub(point).normalize()); }
  }
  let minimumCosine = 1;
  for (let j = 0; j < directions.length; j++) for (let k = j + 1; k < directions.length; k++)
    minimumCosine = Math.min(minimumCosine, directions[j].dot(directions[k]));
  angles.push(Math.acos(Math.max(-1, Math.min(1, minimumCosine))) * 180 / Math.PI); trackLengths.push(length);
}
const sorted = values => [...values].sort((a,b)=>a-b), percentile = (values, fraction) => sorted(values)[Math.floor((values.length - 1) * fraction)];
let frames;
try { frames = JSON.parse(await readFile(join(root, 'recordings.json'), 'utf8')); }
catch(error) { if(error.code!=='ENOENT')throw error; frames=JSON.parse(await readFile(join(root,'frames.json'),'utf8')); }
const recordings=frames.recordings||[frames], selected=recordings.flatMap(record=>record.selected);
const views = [...cameras.values()].map(({position,...camera}) => ({ ...camera,
  timeSeconds: selected.find(frame => frame.name === camera.name)?.time ?? null }));
const result = { version: 1, sourceSha256: frames.sourceSha256, room: frames.room, cameras: nCameras, sparsePoints: nPoints,
  selectedFrames: selected.length, allSelectedRegistered: nCameras === selected.length,
  recordings:recordings.map(record=>({sourceId:record.sourceId||null,sourceSha256:record.sourceSha256,
    selected:record.selected.length,registered:views.filter(view=>record.selected.some(frame=>frame.name===view.name)).length})),
  meanReprojectionErrorPixels: errors.reduce((a,b)=>a+b,0)/errors.length,
  medianReprojectionErrorPixels: percentile(errors,.5), medianTrackLength: percentile(trackLengths,.5),
  medianSampledMaximumTriangulationAngleDegrees: percentile(angles,.5),
  pointsWithSampledAngleBelow1Degree: angles.filter(a=>a<1).length,
  pointsWithSampledAngleBelow2Degrees: angles.filter(a=>a<2).length,
  lowSupportViews: [...views].sort((a,b)=>a.tracked-b.tracked).slice(0,15), views,
  fullSurfaceCoverageVerified: false, metricPrecisionVerified: false,
  caveat: 'Sparse tracks assess feature support and parallax; they do not prove complete surfaces or texture quality. Maximum angle samples up to 24 camera observations per track.' };
await writeFile(join(root, 'geometric-evidence.json'), JSON.stringify(result,null,2));
console.log(JSON.stringify({ ...result, views: undefined, lowSupportViews: result.lowSupportViews.slice(0,5) },null,2));
