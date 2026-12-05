import { fromByteArray } from 'base64-js';

/** Small synthetic DEV fixture, unrelated to any customer, captured room or measured space. */
export const REALISTIC_BOOKING_DEV_ASSET = 'test-room-v1' as const;
export const REALISTIC_BOOKING_DEV_SPACE_ID = 'dev-booking-test-room';
export const REALISTIC_BOOKING_DEV_VERSION_ID = 'dev-booking-test-room-v1';

let cached: string | null = null;
export function realisticBookingDevSourceUrl(): string {
  if (cached) return cached;
  const positions = new Float32Array([
    -.5, -.5, -.5, .5, -.5, -.5, .5, .5, -.5, -.5, .5, -.5,
    -.5, -.5, .5, .5, -.5, .5, .5, .5, .5, -.5, .5, .5,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3,
  ]);
  const binary = new Uint8Array(positions.byteLength + indices.byteLength);
  binary.set(new Uint8Array(positions.buffer)); binary.set(new Uint8Array(indices.buffer), positions.byteLength);
  const json = JSON.stringify({
    asset: { version: '2.0', generator: 'GO synthetic DEV resource fixture; not a reconstruction' },
    scene: 0, scenes: [{ nodes: [0, 1, 2, 3, 4, 5, 6] }],
    nodes: [
      { name: 'DEV floor', mesh: 0, translation: [0, -.1, 0], scale: [8, .2, 7] },
      { name: 'DEV back wall', mesh: 1, translation: [0, 1.65, -3.5], scale: [8, 3.5, .15] },
      { name: 'DEV side wall', mesh: 1, translation: [-4, 1.65, 0], scale: [.15, 3.5, 7] },
      { name: 'DEV resource A', mesh: 2, translation: [-1.4, .75, .3], scale: [1.4, .12, 1.2] },
      { name: 'DEV resource B', mesh: 2, translation: [1.4, .75, .3], scale: [1.4, .12, 1.2] },
      { name: 'DEV support A', mesh: 2, translation: [-1.4, .36, .3], scale: [.15, .72, .15] },
      { name: 'DEV support B', mesh: 2, translation: [1.4, .36, .3], scale: [.15, .72, .15] },
    ],
    meshes: [0, 1, 2].map(material => ({ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material }] })),
    materials: [[.66, .72, .76, 1], [.9, .88, .8, 1], [.24, .45, .68, 1]].map(baseColorFactor =>
      ({ doubleSided: true, pbrMetallicRoughness: { baseColorFactor, metallicFactor: 0, roughnessFactor: .85 } })),
    buffers: [{ byteLength: binary.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3',
      min: [-.5, -.5, -.5], max: [.5, .5, .5] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR', min: [0], max: [7] }],
  });
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const data = new Uint8Array(12 + 8 + jsonLength + 8 + binary.byteLength);
  const header = new DataView(data.buffer);
  header.setUint32(0, 0x46546c67, true); header.setUint32(4, 2, true); header.setUint32(8, data.length, true);
  header.setUint32(12, jsonLength, true); header.setUint32(16, 0x4e4f534a, true);
  data.fill(32, 20, 20 + jsonLength); data.set(Uint8Array.from(json, character => character.charCodeAt(0)), 20);
  header.setUint32(20 + jsonLength, binary.length, true); header.setUint32(24 + jsonLength, 0x004e4942, true);
  data.set(binary, 28 + jsonLength);
  cached = `data:model/gltf-binary;base64,${fromByteArray(data)}`;
  return cached;
}
