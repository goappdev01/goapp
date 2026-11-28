import * as THREE from "three";
import type { RoomId } from "./spatialTypes";

type SurfaceMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material> & {
  userData: { roomId: RoomId; surfaceId: string };
};
export type HouseScene = {
  scene: THREE.Scene;
  surfaces: SurfaceMesh[];
  blockers: THREE.Box3[];
  isWalkable: (point: THREE.Vector3, clearance?: number) => boolean;
  roomAt: (point: THREE.Vector3) => RoomId;
};

const m = (color: number, roughness = 0.75, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });

function patterned(base: string, line: string, repeatX: number, repeatY: number, kind: "wood" | "tile") {
  const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = line; ctx.lineWidth = kind === "wood" ? 3 : 2;
  if (kind === "wood") {
    for (let y = 0; y <= 256; y += 42) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      const split = (y / 42 % 2) ? 90 : 180;
      ctx.beginPath(); ctx.moveTo(split, y); ctx.lineTo(split, y + 42); ctx.stroke();
    }
  } else {
    for (let v = 0; v <= 256; v += 64) {
      ctx.beginPath(); ctx.moveTo(v, 0); ctx.lineTo(v, 256); ctx.moveTo(0, v); ctx.lineTo(256, v); ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function textured(base: string, fleck: string, dots: number) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  let seed = 1789;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  ctx.fillStyle = fleck;
  for (let i = 0; i < dots; i++) ctx.fillRect(Math.floor(random() * 256), Math.floor(random() * 256), 1 + random() * 2, 1 + random() * 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildHouse(): HouseScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1d2738);
  scene.fog = new THREE.Fog(0x1d2738, 17, 31);
  scene.add(new THREE.HemisphereLight(0xddefff, 0x837469, 2.1));
  const sun = new THREE.DirectionalLight(0xffedcf, 2.2);
  sun.position.set(-5, 9, 11); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 27;
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 15;
  sun.shadow.camera.top = 13; sun.shadow.camera.bottom = -13;
  scene.add(sun);

  const surfaces: SurfaceMesh[] = [], blockers: THREE.Box3[] = [];
  const wall = m(0xd6d2cb), trim = m(0xf4eee4), dark = m(0x333d49),
    wood = m(0x966548), sofa = m(0x44677b), cushion = m(0xc6a785),
    stone = m(0xc4c9c6), ceramic = m(0xf1f2ed), black = m(0x131a22, 0.32),
    foliage = m(0x497c56), steel = m(0x9baab0, 0.38, 0.35);

  const box = (roomId: RoomId, id: string, x: number, y: number, z: number,
    w: number, h: number, d: number, mat: THREE.Material, collide = false) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat) as unknown as SurfaceMesh;
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData = { roomId, surfaceId: id };
    scene.add(mesh); surfaces.push(mesh);
    if (collide) blockers.push(new THREE.Box3().setFromObject(mesh));
    return mesh;
  };
  const shape = (roomId: RoomId, id: string, geometry: THREE.BufferGeometry,
    x: number, y: number, z: number, mat: THREE.Material, collide = false) => {
    const mesh = new THREE.Mesh(geometry, mat) as unknown as SurfaceMesh;
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData = { roomId, surfaceId: id }; scene.add(mesh); surfaces.push(mesh);
    if (collide) blockers.push(new THREE.Box3().setFromObject(mesh));
    return mesh;
  };
  const floor = (roomId: RoomId, x: number, z: number, w: number, d: number, material: THREE.Material) =>
    box(roomId, `${roomId}.suelo`, x, -0.09, z, w, 0.18, d, material);
  const ceiling = (roomId: RoomId, x: number, z: number, w: number, d: number) =>
    box(roomId, `${roomId}.techo`, x, 2.93, z, w, 0.12, d, trim);
  const wallX = (roomId: RoomId, id: string, x: number, z0: number, z1: number, material = wall) =>
    box(roomId, id, x, 1.43, (z0 + z1) / 2, 0.13, 2.86, z1 - z0, material, true);
  const wallZ = (roomId: RoomId, id: string, z: number, x0: number, x1: number, material = wall) =>
    box(roomId, id, (x0 + x1) / 2, 1.43, z, x1 - x0, 2.86, 0.13, material, true);
  const door = (roomId: RoomId, id: string, x: number, z: number, acrossX = true) => {
    const direction = acrossX ? 1 : 0;
    box(roomId, `${id}.marco-izq`, x - direction * 0.48, 1.1, z - (1 - direction) * 0.48,
      direction ? 0.08 : 0.16, 2.2, direction ? 0.16 : 0.08, wood);
    box(roomId, `${id}.marco-der`, x + direction * 0.48, 1.1, z + (1 - direction) * 0.48,
      direction ? 0.08 : 0.16, 2.2, direction ? 0.16 : 0.08, wood);
    box(roomId, `${id}.dintel`, x, 2.22, z, direction ? 1.04 : 0.16, 0.11, direction ? 0.16 : 1.04, wood);
    // An open leaf sits against the wall, leaving the passage genuinely traversable.
    box(roomId, `${id}.hoja`, x - direction * 0.55, 1.03, z + (1 - direction) * 0.55,
      direction ? 0.06 : 0.82, 2.0, direction ? 0.82 : 0.06, wood);
  };

  const oak = new THREE.MeshStandardMaterial({ map: patterned("#b98c63", "#84674e", 3, 4, "wood"), roughness: 0.82, side: THREE.DoubleSide });
  const tile = new THREE.MeshStandardMaterial({ map: patterned("#d6d9d5", "#aeb8b5", 3, 3, "tile"), roughness: 0.76, side: THREE.DoubleSide });
  wall.map = textured("#d6d2cb", "#c8c3bc", 2700);
  sofa.map = textured("#44677b", "#5a7890", 3600);
  wood.map = patterned("#966548", "#70462e", 2, 3, "wood");
  floor("pasillo", 6, 1, 12, 2, oak); ceiling("pasillo", 6, 1, 12, 2);
  floor("salon", 2, 4.5, 4, 5, oak); ceiling("salon", 2, 4.5, 4, 5);
  floor("cocina", 6, 4.5, 4, 5, tile); ceiling("cocina", 6, 4.5, 4, 5);
  floor("bano_principal", 9, 3.5, 2, 3, tile); ceiling("bano_principal", 9, 3.5, 2, 3);
  floor("bano_secundario", 11, 3.5, 2, 3, tile); ceiling("bano_secundario", 11, 3.5, 2, 3);
  floor("terraza", 2, 8.5, 4, 3, tile);

  // Shell, partitions and true door openings: every architectural face is raycastable.
  wallZ("pasillo", "pasillo.exterior", 0, 0, 12); wallX("pasillo", "pasillo.lado-izq", 0, 0, 2);
  wallX("pasillo", "pasillo.lado-der", 12, 0, 2);
  for (const [room, start, openingStart, openingEnd, end] of [
    ["salon", 0, 1.35, 2.35, 4], ["cocina", 4, 5.4, 6.4, 8],
    ["bano_principal", 8, 8.5, 9.5, 10], ["bano_secundario", 10, 10.5, 11.5, 12],
  ] as const) {
    wallZ(room, `${room}.entrada-izq`, 2, start, openingStart);
    wallZ(room, `${room}.entrada-der`, 2, openingEnd, end);
    door(room, `${room}.puerta`, (openingStart + openingEnd) / 2, 2);
  }
  wallX("salon", "salon.exterior-izq", 0, 2, 7);
  wallX("salon", "salon.cocina", 4, 2, 7);
  wallX("cocina", "cocina.banos", 8, 2, 7);
  wallX("bano_principal", "bano_principal.bano-secundario", 10, 2, 5);
  wallX("bano_secundario", "bano_secundario.exterior", 12, 2, 5);
  wallZ("bano_principal", "bano_principal.fondo", 5, 8, 10);
  wallZ("bano_secundario", "bano_secundario.fondo", 5, 10, 12);
  wallZ("cocina", "cocina.fondo", 7, 4, 8);
  wallZ("salon", "salon.terraza-izq", 7, 0, 1.45);
  wallZ("salon", "salon.terraza-der", 7, 2.55, 4);
  door("terraza", "terraza.acceso", 2, 7);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x91c6e8, transparent: true, opacity: 0.55,
    roughness: 0.06, metalness: 0.1, side: THREE.DoubleSide });
  for (const [room, id, x, z] of [
    ["salon", "salon.ventana", 0.08, 3.5], ["cocina", "cocina.ventana", 5.8, 6.91],
    ["bano_secundario", "bano_secundario.ventana", 11.91, 4.1],
  ] as const) {
    box(room, id, x, 1.76, z, room === "cocina" ? 1.14 : 0.04, 0.82,
      room === "cocina" ? 0.04 : 0.9, glass);
    box(room, `${id}.marco-superior`, x, 2.2, z, room === "cocina" ? 1.2 : 0.07, 0.06,
      room === "cocina" ? 0.07 : 0.95, wood);
    box(room, `${id}.marco-inferior`, x, 1.32, z, room === "cocina" ? 1.2 : 0.07, 0.06,
      room === "cocina" ? 0.07 : 0.95, wood);
  }

  // Salon: couch, cushions, coffee table, TV, shelving, dining table and chairs.
  box("salon", "sofa.base", 1.05, 0.43, 4.5, 1.6, 0.5, 0.8, sofa, true);
  box("salon", "sofa.respaldo", 1.05, 0.88, 4.85, 1.65, 0.8, 0.18, sofa, true);
  box("salon", "sofa.brazo-izq", 0.23, 0.62, 4.5, 0.18, 0.62, 0.85, sofa, true);
  box("salon", "sofa.brazo-der", 1.87, 0.62, 4.5, 0.18, 0.62, 0.85, sofa, true);
  box("salon", "sofa.cojin-1", 0.69, 0.75, 4.64, 0.43, 0.12, 0.32, cushion);
  box("salon", "sofa.cojin-2", 1.39, 0.75, 4.64, 0.43, 0.12, 0.32, cushion);
  for (const [i, x] of [0.65, 1.45].entries()) {
    const seat = shape("salon", `sofa.asiento-redondeado-${i}`, new THREE.SphereGeometry(0.5, 12, 8), x, 0.64, 4.36, sofa);
    seat.scale.set(0.89, 0.23, 0.68);
  }
  const rug = box("salon", "alfombra", 2.15, 0.014, 4.48, 1.65, 0.025, 1.35, m(0x7f8c86));
  rug.receiveShadow = true;
  box("salon", "mesa-centro.tablero", 2.2, 0.46, 4.5, 0.92, 0.09, 0.53, wood, true);
  box("salon", "mesa-centro.pie", 2.2, 0.23, 4.5, 0.16, 0.4, 0.16, steel);
  box("salon", "tv.pantalla", 3.84, 1.47, 4.5, 0.08, 0.9, 1.35,
    new THREE.MeshStandardMaterial({ color: 0x0d1824, emissive: 0x103659, emissiveIntensity: 0.48, roughness: 0.15 }), true);
  box("salon", "tv.marco", 3.78, 1.47, 4.5, 0.02, 1.01, 1.48, dark);
  box("salon", "mueble-tv", 3.55, 0.35, 4.5, 0.58, 0.7, 1.7, wood, true);
  box("salon", "mesa-comedor", 2.35, 0.73, 2.86, 1.1, 0.08, 0.76, wood, true);
  for (const [i, x, z] of [[1, 1.65, 2.85], [2, 3.05, 2.85], [3, 2.3, 2.25]] as const) {
    box("salon", `silla-${i}.asiento`, x, 0.42, z, 0.4, 0.09, 0.4, wood, true);
    box("salon", `silla-${i}.respaldo`, x, 0.73, z + 0.16, 0.4, 0.54, 0.08, wood);
  }
  box("salon", "estanteria", 0.28, 1.05, 6.35, 0.45, 2.1, 0.75, wood, true);
  for (const [i, y] of [0.48, 0.97, 1.46].entries()) {
    box("salon", `estanteria.balda-${i}`, 0.54, y, 6.35, 0.08, 0.04, 0.68, trim);
    shape("salon", `estanteria.objeto-${i}`, new THREE.CylinderGeometry(0.09, 0.08, 0.23, 10), 0.59, y + 0.13, 6.12, ceramic);
  }
  box("salon", "enchufe", 0.078, 0.44, 3.17, 0.018, 0.14, 0.13, trim);
  box("salon", "enchufe.placa", 0.09, 0.44, 3.17, 0.012, 0.055, 0.045, dark);

  // Kitchen: counters, sink, hob, cupboards, oven, refrigerator and table.
  box("cocina", "encimera", 6.0, 0.88, 6.62, 3.6, 0.12, 0.65, stone, true);
  box("cocina", "armarios-bajos", 6.0, 0.43, 6.73, 3.55, 0.8, 0.47, wood, true);
  for (let i = 0; i < 4; i++) box("cocina", `armario-alto-${i}`, 4.65 + i * 0.88, 2.15, 6.68, 0.81, 0.65, 0.48, wood);
  box("cocina", "fregadero", 5.1, 0.95, 6.55, 0.68, 0.03, 0.38, steel);
  box("cocina", "grifo", 5.1, 1.14, 6.78, 0.05, 0.37, 0.05, steel);
  const basin = shape("cocina", "fregadero.cuba", new THREE.CylinderGeometry(0.25, 0.2, 0.07, 16), 5.1, 0.925, 6.55, steel);
  basin.scale.z = 0.72;
  box("cocina", "grifo.caño", 5.1, 1.33, 6.66, 0.035, 0.035, 0.2, steel);
  for (let i = 0; i < 4; i++) {
    box("cocina", `armario-alto-${i}.tirador`, 4.65 + i * 0.88, 2.06, 6.42, 0.018, 0.18, 0.02, steel);
    box("cocina", `armario-bajo-${i}.tirador`, 4.69 + i * 0.88, 0.48, 6.47, 0.18, 0.018, 0.02, steel);
  }
  for (const [i, x] of [6.65, 7.04].entries()) for (const [j, z] of [6.45, 6.72].entries()) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 8, 20), black) as unknown as SurfaceMesh;
    ring.position.set(x, 0.96, z); ring.rotation.x = -Math.PI / 2;
    ring.userData = { roomId: "cocina", surfaceId: `placa.fuego-${i}-${j}` };
    scene.add(ring); surfaces.push(ring);
  }
  box("cocina", "horno", 7.02, 0.44, 6.31, 0.66, 0.68, 0.08, black);
  box("cocina", "frigorifico", 7.52, 1.05, 2.83, 0.73, 2.1, 0.78, steel, true);
  box("cocina", "frigorifico.division", 7.52, 0.83, 2.435, 0.66, 0.018, 0.01, dark);
  box("cocina", "frigorifico.tirador", 7.78, 1.31, 2.425, 0.025, 0.36, 0.025, dark);
  box("cocina", "mesa", 5.55, 0.72, 3.95, 1.12, 0.09, 0.65, wood, true);
  for (const [i, x] of [4.75, 6.35].entries()) box("cocina", `taburete-${i}`, x, 0.45, 3.95, 0.38, 0.9, 0.38, dark, true);

  // Two distinct bathrooms with sanitary fixtures and glazed shower screens.
  const bathroom = (room: "bano_principal" | "bano_secundario", x: number, z: number) => {
    box(room, "lavabo.mueble", x - 0.57, 0.46, z + 0.67, 0.65, 0.83, 0.48, wood, true);
    box(room, "lavabo.cuba", x - 0.57, 0.88, z + 0.67, 0.56, 0.09, 0.4, ceramic);
    const bowl = shape(room, "lavabo.cuenco", new THREE.SphereGeometry(0.25, 16, 10), x - 0.57, 0.9, z + 0.67, ceramic);
    bowl.scale.set(1, 0.2, 0.75);
    box(room, "lavabo.grifo", x - 0.57, 1.08, z + 0.83, 0.04, 0.38, 0.04, steel);
    box(room, "espejo", x - 0.57, 1.8, z + 1.32, 0.64, 0.8, 0.03, steel);
    box(room, "inodoro.base", x + 0.55, 0.34, z + 0.57, 0.52, 0.67, 0.63, ceramic, true);
    const seat = shape(room, "inodoro.asiento", new THREE.TorusGeometry(0.23, 0.038, 8, 20), x + 0.55, 0.72, z + 0.53, ceramic);
    seat.rotation.x = Math.PI / 2; seat.scale.y = 0.85;
    box(room, "inodoro.cisterna", x + 0.55, 0.73, z + 0.9, 0.5, 0.55, 0.23, ceramic);
    box(room, "ducha.plato", x, 0.06, z - 0.77, 1.65, 0.12, 0.72, ceramic, true);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xc7ebf1, transparent: true, opacity: 0.34,
      roughness: 0.05, metalness: 0, side: THREE.DoubleSide });
    box(room, "ducha.mampara", x, 1.03, z - 0.39, 1.6, 2.05, 0.025, glass, true);
    box(room, "ducha.rociador", x - 0.56, 2.14, z - 1.06, 0.34, 0.08, 0.34, steel);
    box(room, "ducha.grifo", x - 0.58, 1.06, z - 1.14, 0.19, 0.12, 0.06, steel);
  };
  bathroom("bano_principal", 9, 3.5); bathroom("bano_secundario", 11, 3.5);

  // Terrace with railing, outdoor furniture and planters.
  for (let i = 0; i <= 8; i++) {
    box("terraza", `barandilla.poste-${i}`, i * 0.5, 0.59, 10, 0.055, 1.18, 0.06, steel, true);
  }
  box("terraza", "barandilla.superior", 2, 1.2, 10, 4.1, 0.06, 0.07, steel, true);
  for (const [i, z] of [7.8, 8.4, 9.0].entries()) {
    box("terraza", `barandilla.lateral-${i}`, 0, 0.64, z, 0.06, 1.24, 0.07, steel, true);
    box("terraza", `barandilla.lateral-der-${i}`, 4, 0.64, z, 0.06, 1.24, 0.07, steel, true);
  }
  box("terraza", "mesa-exterior", 2.1, 0.66, 8.73, 0.86, 0.08, 0.86, wood, true);
  for (const [i, x] of [1.25, 2.95].entries()) {
    box("terraza", `silla-exterior-${i}.asiento`, x, 0.46, 8.73, 0.5, 0.11, 0.5, dark, true);
    box("terraza", `silla-exterior-${i}.respaldo`, x, 0.84, 8.99, 0.5, 0.7, 0.07, dark);
  }
  for (const [i, x] of [0.4, 3.6].entries()) {
    box("terraza", `maceta-${i}`, x, 0.28, 9.5, 0.44, 0.55, 0.44, wood, true);
    box("terraza", `planta-${i}`, x, 0.82, 9.5, 0.58, 0.61, 0.58, foliage);
  }

  // Baseboards and architectural cues, modelled as selectable geometry.
  for (const [room, x0, x1, z] of [
    ["salon", 0.1, 3.9, 2.1], ["cocina", 4.1, 7.9, 2.1],
    ["pasillo", 0.1, 11.9, 0.12], ["terraza", 0.1, 3.9, 9.9],
  ] as const) box(room, `${room}.rodapie`, (x0 + x1) / 2, 0.09, z, x1 - x0, 0.18, 0.05, trim);

  const roomAt = (point: THREE.Vector3): RoomId => {
    if (point.z > 7 && point.x < 4) return "terraza";
    if (point.z < 2) return "pasillo";
    if (point.x < 4) return "salon";
    if (point.x < 8) return "cocina";
    return point.x < 10 ? "bano_principal" : "bano_secundario";
  };
  const isWalkable = (point: THREE.Vector3, clearance = 0.21) => {
    // Inspection permits a closer camera while preserving collision with every blocker.
    const radius = Math.max(0.08, clearance);
    if (point.x < radius || point.x > 12 - radius || point.z < radius || point.z > 10 - radius) return false;
    if (point.z > 5.05 && point.x > 8.05) return false;
    for (const obstacle of blockers) {
      if (point.x > obstacle.min.x - radius && point.x < obstacle.max.x + radius
        && point.z > obstacle.min.z - radius && point.z < obstacle.max.z + radius) return false;
    }
    return true;
  };
  return { scene, surfaces, blockers, isWalkable, roomAt };
}
