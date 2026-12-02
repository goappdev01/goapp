export type OrbitPoint = { x: number; y: number };
export type OrbitRect = OrbitPoint & { width: number; height: number };
export type OrbitBounds = { left: number; right: number; top: number; bottom: number };
export type OrbitDragLayout = {
  center: OrbitPoint; footprint: OrbitRect; bounds: OrbitBounds; paintedBottom?: number;
  viewport: { width: number; height: number }; surface: OrbitRect;
  alignment: "left" | "right" | "center"; preset: string;
};
export type OrbitPosition = {
  version: 1; center: OrbitPoint; translation: OrbitPoint; footprint: OrbitRect;
  viewport: { width: number; height: number }; surface: OrbitRect;
  alignment: OrbitDragLayout["alignment"]; preset: string; savedAt: string;
};
export const LANDING_ORBIT_POSITION_KEY = "go_landing_orbit_position_v1";
export function landingOrbitPositionKey(account: string | null, alignment: OrbitDragLayout["alignment"], preset?: string) {
  return account ? `${LANDING_ORBIT_POSITION_KEY}:${encodeURIComponent(account)}:${alignment}${preset ? ":" + encodeURIComponent(preset) : ""}` : null;
}
/** The union includes actual touch areas, including every white orbital shortcut, never external controls. */
export function landingOrbitFootprint(rects: readonly OrbitRect[]): OrbitRect {
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
  return { x, y, width: Math.max(...rects.map(r => r.x + r.width)) - x,
    height: Math.max(...rects.map(r => r.y + r.height)) - y };
}
/** Manual Landing only: reclaim the bottom system inset without changing automatic or other screen bounds. */
export function landingOrbitManualBounds(safeBounds: OrbitBounds, viewport: { height: number }, surface: { y: number }): OrbitBounds {
  return { ...safeBounds, bottom: viewport.height - surface.y };
}
/** Invisible touch padding must not leave a gap between the last painted circle and the physical edge. */
export function landingOrbitPaintedBottom(rects: readonly (OrbitRect & { visualSize: number })[]) {
  return Math.max(...rects.map(rect => rect.y + (rect.height + rect.visualSize) / 2));
}
export function landingOrbitDragLimits(layout: OrbitDragLayout) {
  const { bounds: b, footprint: r } = layout;
  return { minX: b.left - r.x, maxX: b.right - r.x - r.width,
    minY: b.top - r.y, maxY: b.bottom - (layout.paintedBottom ?? r.y + r.height) };
}
export function clampLandingOrbitOffset(point: OrbitPoint, limits: ReturnType<typeof landingOrbitDragLimits>): OrbitPoint {
  "worklet";
  return { x: Math.max(limits.minX, Math.min(limits.maxX, point.x)),
    y: Math.max(limits.minY, Math.min(limits.maxY, point.y)) };
}
export function recordLandingOrbitPosition(layout: OrbitDragLayout, point: OrbitPoint, now = new Date()): OrbitPosition {
  const translation = clampLandingOrbitOffset(point, landingOrbitDragLimits(layout));
  return { version: 1, center: { x: layout.center.x + translation.x, y: layout.center.y + translation.y },
    translation, footprint: { ...layout.footprint, x: layout.footprint.x + translation.x, y: layout.footprint.y + translation.y },
    viewport: { ...layout.viewport }, surface: { ...layout.surface }, alignment: layout.alignment,
    preset: layout.preset, savedAt: now.toISOString() };
}
export function restoreLandingOrbitOffset(record: OrbitPosition | null, layout: OrbitDragLayout): OrbitPoint {
  const point = record ? {
    x: (record.center.x + record.surface.x) * layout.viewport.width / record.viewport.width - layout.surface.x - layout.center.x,
    y: (record.center.y + record.surface.y) * layout.viewport.height / record.viewport.height - layout.surface.y - layout.center.y,
  } : { x: 0, y: 0 };
  return clampLandingOrbitOffset(point, landingOrbitDragLimits(layout));
}
export function parseLandingOrbitPosition(raw: string | null): OrbitPosition | null {
  try {
    const r = JSON.parse(raw || "null");
    const point = (p: OrbitPoint) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
    const size = (p: { width: number; height: number }) => p && Number.isFinite(p.width) && p.width > 0 && Number.isFinite(p.height) && p.height > 0;
    return r?.version === 1 && point(r.center) && point(r.translation) && size(r.viewport) && point(r.surface) && size(r.surface)
      && point(r.footprint) && size(r.footprint) && ["left", "right", "center"].includes(r.alignment)
      && typeof r.preset === "string" && typeof r.savedAt === "string" && Number.isFinite(Date.parse(r.savedAt)) ? r : null;
  } catch { return null; }
}
/** Serialized writes prevent an older, slower drop from overwriting a later one. Read waits for pending saves. */
export function createLandingOrbitPositionStore(storage: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }) {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    read(key: string) { return queue.then(async () => parseLandingOrbitPosition(await storage.getItem(key))); },
    write(key: string, record: OrbitPosition) {
      const serialized = JSON.stringify(record);
      const next = queue.then(() => storage.setItem(key, serialized));
      queue = next.catch(() => {});
      return next;
    },
  };
}
