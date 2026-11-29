type Rect = { x: number; y: number; width: number; height: number; key?: string };
type Bounds = { left: number; right: number; top: number; bottom: number };
const center = (rect: Rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** Place the ADMIN-only secondary button at the outer intersection of the
 * clearance circles around AJUSTES and the yellow COMPRAS orbit. */
export function landingEspaciosPlacement(settings: Rect, shopping: Rect, go: Rect,
  size: number, bounds: Bounds, obstacles: readonly Rect[]): Rect | null {
  const a = center(settings), b = center(shopping), g = center(go);
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
  const radius = size / 2, gap = 2;
  const first = settings.width / 2 + radius + gap;
  const second = shopping.width / 2 + radius + gap;
  if (distance < 0.001 || distance > first + second || distance < Math.abs(first - second)) return null;
  const along = (first * first - second * second + distance * distance) / (2 * distance);
  const across = Math.sqrt(Math.max(0, first * first - along * along));
  const mx = a.x + along * dx / distance, my = a.y + along * dy / distance;
  const candidates = [
    { x: mx - across * dy / distance, y: my + across * dx / distance },
    { x: mx + across * dy / distance, y: my - across * dx / distance },
  ].sort((left, right) => Math.hypot(right.x - g.x, right.y - g.y) - Math.hypot(left.x - g.x, left.y - g.y));
  const clear = (point: { x: number; y: number }) => {
    const rect = { x: point.x - radius, y: point.y - radius, width: size, height: size };
    if (rect.x < bounds.left || rect.y < bounds.top || rect.x + size > bounds.right || rect.y + size > bounds.bottom) return false;
    return obstacles.every(other => {
      if (other.key || other === settings || other === shopping) {
        const c = center(other);
        return Math.hypot(point.x - c.x, point.y - c.y) >= radius + other.width / 2 + gap - 0.001;
      }
      return rect.x + size + gap <= other.x || other.x + other.width + gap <= rect.x
        || rect.y + size + gap <= other.y || other.y + other.height + gap <= rect.y;
    });
  };
  for (const candidate of candidates) {
    if (clear(candidate)) return { x: candidate.x - radius, y: candidate.y - radius, width: size, height: size };
  }
  return null;
}
