/** Stroke follows the measured rounded rectangle, from top centre clockwise. */
export function adminCardPerimeter(width: number, height: number, percent: number | null, radius = 16, stroke = 2) {
  if (![width, height, radius, stroke].every(Number.isFinite) || width <= stroke || height <= stroke) return null;
  const inset = stroke / 2, w = width - stroke, h = height - stroke;
  const r = Math.max(0, Math.min(radius - inset, w / 2, h / 2));
  const left = inset, top = inset, right = width - inset, bottom = height - inset;
  const path = `M ${width / 2} ${top} H ${right - r} A ${r} ${r} 0 0 1 ${right} ${top + r} V ${bottom - r} A ${r} ${r} 0 0 1 ${right - r} ${bottom} H ${left + r} A ${r} ${r} 0 0 1 ${left} ${bottom - r} V ${top + r} A ${r} ${r} 0 0 1 ${left + r} ${top} H ${width / 2} Z`;
  const perimeter = 2 * (w + h - 4 * r) + 2 * Math.PI * r;
  const fraction = percent === null || !Number.isFinite(percent) ? null : Math.max(0, Math.min(100, percent)) / 100;
  return { path, perimeter, dashOffset: fraction === null ? perimeter : perimeter * (1 - fraction), fraction };
}
