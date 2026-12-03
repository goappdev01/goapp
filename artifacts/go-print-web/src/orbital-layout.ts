// Bounds of the actual circles, in ring-width units. Empty positions never
// reserve height; the lowest visible circle rests above the safe area.
export function clientOrbitLayout(count: number) {
  const radius = 0.335, nodeRadius = 0.15, coreRadius = 0.1825;
  const points = Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / Math.max(1, count);
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  const top = Math.min(-coreRadius, ...points.map(p => p.y * radius - nodeRadius));
  const bottom = Math.max(coreRadius, ...points.map(p => p.y * radius + nodeRadius));
  return { points, height: bottom - top, originY: -top };
}
