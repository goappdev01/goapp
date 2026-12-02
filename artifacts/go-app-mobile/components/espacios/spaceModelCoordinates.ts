import * as THREE from 'three';

/** Preserve the yaw/pitch convention already stored by the private mesh viewer. */
export function savedCameraDirection(yaw: number, pitch: number): THREE.Vector3 {
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) throw Error('Orientación de cámara inválida.');
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch)).normalize();
}

/** Normals use the inverse transpose, unlike positions/directions under nonuniform scaling. */
export function worldSurfaceNormal(localNormal: THREE.Vector3, worldMatrix: THREE.Matrix4): THREE.Vector3 {
  return localNormal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(worldMatrix)).normalize();
}
