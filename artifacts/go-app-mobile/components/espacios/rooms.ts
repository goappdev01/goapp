import type { RoomId, Vec3 } from "./spatialTypes";

export const ROOM_LABELS: Record<RoomId, string> = {
  salon: "Salón", cocina: "Cocina", bano_principal: "Baño principal",
  bano_secundario: "Segundo baño", pasillo: "Pasillo", terraza: "Terraza",
};
export const ROOM_SPAWNS: Record<RoomId, Vec3> = {
  salon: { x: 2.3, y: 1.62, z: 5.5 }, cocina: { x: 6.9, y: 1.62, z: 4.4 },
  bano_principal: { x: 8.9, y: 1.62, z: 3.35 }, bano_secundario: { x: 11.0, y: 1.62, z: 3.4 },
  pasillo: { x: 6.0, y: 1.62, z: 0.9 }, terraza: { x: 0.9, y: 1.62, z: 7.6 },
};
// Each entrance points toward that room's furnishings, not into the nearest wall.
export const ROOM_VIEW_YAW: Record<RoomId, number> = {
  salon: 0.2, cocina: 2.7, bano_principal: 2.6, bano_secundario: 2.6,
  pasillo: Math.PI, terraza: -2.4,
};
