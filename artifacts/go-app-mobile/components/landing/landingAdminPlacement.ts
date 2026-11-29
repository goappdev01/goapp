import { placeLandingExteriorSatellite } from "./landingEspaciosPlacement";

type Rect = { x: number; y: number; width: number; height: number };
type Circle = Rect & { key?: string };

/** Place ADMIN in the exterior AJUSTES–COMPRAS gap. GO Espacios uses the
 * neighbouring AJUSTES–DEPORTE gap with the same clearance geometry. */
export function placeLandingAdmin({ circles, obstacles, bounds, size }: {
  circles: readonly Circle[]; obstacles: readonly Rect[];
  bounds: { left: number; right: number; top: number; bottom: number };
  size: number; mirrored: boolean;
}): Rect | null {
  const settings = circles.find(c => c.key === "settings");
  const shopping = circles.find(c => c.key === "orbit-6");
  const go = circles.find(c => c.key === "GO");
  if (!settings || !shopping || !go || !Number.isFinite(size) || size < 44) return null;
  return placeLandingExteriorSatellite(settings, shopping, go, size, bounds,
    [...circles, ...obstacles]);
}
