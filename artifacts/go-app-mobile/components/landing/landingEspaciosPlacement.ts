type Rect = { x: number; y: number; width: number; height: number; key?: string };
type Bounds = { left: number; right: number; top: number; bottom: number };
const center = (rect: Rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** Place an exterior fourth-level satellite at the outer intersection of the
 * clearance circles around AJUSTES and its requested neighbouring orbit. */
export function placeLandingExteriorSatellite(settings: Rect, neighbour: Rect, go: Rect,
  size: number, bounds: Bounds, obstacles: readonly Rect[]): Rect | null {
  const a = center(settings), b = center(neighbour), g = center(go);
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
  const radius = size / 2, gap = 2;
  const first = settings.width / 2 + radius + gap;
  const second = neighbour.width / 2 + radius + gap;
  const intersect = distance >= 0.001 && distance <= first + second && distance >= Math.abs(first - second);
  const along = intersect ? (first * first - second * second + distance * distance) / (2 * distance) : 0;
  const across = intersect ? Math.sqrt(Math.max(0, first * first - along * along)) : 0;
  const mx = intersect ? a.x + along * dx / distance : (a.x + b.x) / 2;
  const my = intersect ? a.y + along * dy / distance : (a.y + b.y) / 2;
  const candidates = (intersect ? [
    { x: mx - across * dy / distance, y: my + across * dx / distance },
    { x: mx + across * dy / distance, y: my - across * dx / distance },
  ] : [{ x: mx, y: my }]).sort((left, right) => Math.hypot(right.x - g.x, right.y - g.y) - Math.hypot(left.x - g.x, left.y - g.y));
  const clear = (point: { x: number; y: number }) => {
    const rect = { x: point.x - radius, y: point.y - radius, width: size, height: size };
    if (rect.x < bounds.left || rect.y < bounds.top || rect.x + size > bounds.right || rect.y + size > bounds.bottom) return false;
    return obstacles.every(other => {
      if (other.key || other === settings || other === neighbour) {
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
  // ADMIN or another orbit can occupy the exact tangent. First sample the
  // nearby gap finely; only then search farther, without moving any control.
  const preferred = candidates[0];
  const maxDistance = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top);
  const search = (start: number, end: number, stride: number, steps: number): Rect | null => {
    for (let distanceFromPreferred = start; distanceFromPreferred <= end; distanceFromPreferred += stride) {
      for (let step = 0; step < steps; step++) {
        const angle = step * 2 * Math.PI / steps;
        const point = { x: preferred.x + Math.cos(angle) * distanceFromPreferred,
          y: preferred.y + Math.sin(angle) * distanceFromPreferred };
        if (clear(point)) return { x: point.x - radius, y: point.y - radius, width: size, height: size };
      }
    }
    return null;
  };
  const nearby = Math.min(96, maxDistance);
  const found = search(2, nearby, 2, 64) ?? search(nearby + 8, maxDistance, 8, 32);
  if (!found) return null;
  // A narrow free wedge can fall between polar samples. Refine only around the
  // first safe point, retaining the nearest feasible position to the tangent.
  let best = found;
  let bestDistance = Math.hypot(found.x + radius - preferred.x, found.y + radius - preferred.y);
  for (let dx = -16; dx <= 16; dx += 1) for (let dy = -16; dy <= 16; dy += 1) {
    const point = { x: found.x + dx + radius, y: found.y + dy + radius };
    const distanceToPreferred = Math.hypot(point.x - preferred.x, point.y - preferred.y);
    if (distanceToPreferred < bestDistance && clear(point)) {
      best = { x: point.x - radius, y: point.y - radius, width: size, height: size };
      bestDistance = distanceToPreferred;
    }
  }
  return best;
}

export const landingEspaciosPlacement = placeLandingExteriorSatellite;
