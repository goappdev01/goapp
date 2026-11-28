type Rect = { x: number; y: number; width: number; height: number };
type Circle = Rect & { key?: string };

/** Add one secondary orbit in the exterior SETTINGS–CHAT corner. Existing orbits never move. */
export function placeLandingAdmin({ circles, obstacles, bounds, size, mirrored }: {
  circles: readonly Circle[]; obstacles: readonly Rect[];
  bounds: { left: number; right: number; top: number; bottom: number };
  size: number; mirrored: boolean;
}): Rect | null {
  const settings = circles.find(c => c.key === "settings"), chat = circles.find(c => c.key === "messages"), go = circles.find(c => c.key === "GO");
  if (!settings || !go || !Number.isFinite(size) || size < 44) return null;
  const sx = settings.x + settings.width / 2, sy = settings.y + settings.height / 2;
  const gx = go.x + go.width / 2, gy = go.y + go.height / 2;
  // USER presentation can hide CHAT; its geometric reference grants no privilege or hitbox.
  const cx = chat ? chat.x + chat.width / 2 : gx + (mirrored ? 1 : -1) * (sy - gy);
  const cy = chat ? chat.y + chat.height / 2 : gy + Math.abs(sx - gx);
  const preferred = { x: sx - size / 2, y: cy - size / 2 };
  const candidates: { rect: Rect; distance: number }[] = [];
  const clear = (r: Rect) => circles.every(c => Math.hypot(r.x + size / 2 - c.x - c.width / 2,
    r.y + size / 2 - c.y - c.height / 2) >= (size + c.width) / 2 + 2)
    && obstacles.every(o => r.x + size + 2 <= o.x || o.x + o.width + 2 <= r.x
      || r.y + size + 2 <= o.y || o.y + o.height + 2 <= r.y);
  for (let y = bounds.top; y + size <= bounds.bottom; y += 2) {
    for (let x = bounds.left; x + size <= bounds.right; x += 2) {
      const centerX = x + size / 2;
      if (mirrored ? centerX <= gx : centerX >= gx) continue;
      const rect = { x, y, width: size, height: size };
      const distance = Math.hypot(x - preferred.x, y - preferred.y);
      // On constrained screens the QR control can occupy the requested corner.
      // Preserve every existing control; only the new ADMIN circle uses the nearest safe exterior slot.
      const requestedSector = y + size / 2 > sy && (mirrored ? centerX > cx : centerX < cx);
      if (clear(rect)) candidates.push({ rect, distance: distance + (requestedSector ? 0 : 10000) });
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance)[0]?.rect ?? null;
}
