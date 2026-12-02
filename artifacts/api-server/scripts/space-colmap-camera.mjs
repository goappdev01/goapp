import { createRequire } from 'node:module';
const requireMobile = createRequire(new URL('../../go-app-mobile/package.json', import.meta.url));
const THREE = requireMobile('three');

/** COLMAP world-to-camera poses; an estimated up direction is not metric calibration. */
export function colmapCameraAlignment(text, referencePrefix = null) {
  const up = new THREE.Vector3(), poses = []; let upSamples=0;
  for (const line of text.split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (line.startsWith('#') || p.length < 10 || !/^\d+$/.test(p[0]) || !/\.(jpg|png|jpeg)$/i.test(p.at(-1))
      || !p.slice(1, 9).every(n => Number.isFinite(Number(n)))) continue;
    const inverse = new THREE.Quaternion(+p[2], +p[3], +p[4], +p[1]).invert();
    const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(inverse);
    const position = new THREE.Vector3(-p[5], -p[6], -p[7]).applyQuaternion(inverse);
    if(!referencePrefix||p.at(-1).startsWith(referencePrefix)){
      up.add(new THREE.Vector3(0, -1, 0).applyQuaternion(inverse));upSamples++;
    }
    poses.push({ position, direction, name: p.at(-1) });
  }
  if (!poses.length || !upSamples || up.length() < upSamples * .5) throw Error('Inconsistent camera orientation.');
  const rotation = new THREE.Quaternion().setFromUnitVectors(up.normalize(), new THREE.Vector3(0, 1, 0));
  const first = referencePrefix ? poses.filter(pose=>pose.name.startsWith(referencePrefix)).sort((a,b)=>a.name.localeCompare(b.name))[0] : poses[0];
  const position = first.position.clone().applyQuaternion(rotation), facing = first.direction.clone().applyQuaternion(rotation).normalize();
  return { rotation: rotation.toArray(), cameraCount: poses.length, upReferenceSamples:upSamples,
    initialCamera: { position: { x: position.x, y: position.y, z: position.z },
      yaw: Math.atan2(facing.x, facing.z), pitch: Math.asin(facing.y) },
    poses: poses.map(pose => ({ name: pose.name, position: pose.position.toArray(), direction: pose.direction.toArray() })) };
}
