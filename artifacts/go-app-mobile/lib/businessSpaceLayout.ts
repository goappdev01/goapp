export type BusinessControlRect = { x: number; y: number; width: number; height: number };

/** Native points: the number stays compact on tablets; accessibility text can enlarge it. */
export function businessSpaceMetrics(fontScale = 1) {
  const scale = Math.max(1, Number.isFinite(fontScale) ? fontScale : 1);
  return { numberWidth: Math.ceil(76 * scale), fieldHeight: Math.max(38, Math.ceil(20 * scale + 12)),
    labelHeight: Math.ceil(28 * scale), maxWidth: 640, gap: 8 };
}

/** Scroll content around the actual floating controls. Never changes or persists their chosen position. */
export function businessControlScrollDelta(viewport: BusinessControlRect, control: BusinessControlRect, floating?: BusinessControlRect, gap = 12) {
  const top = viewport.y + gap, bottom = viewport.y + viewport.height - gap;
  let delta = control.y < top ? control.y - top : control.y + control.height > bottom ? control.y + control.height - bottom : 0;
  const y = control.y - delta;
  if (!floating || control.x + control.width <= floating.x || control.x >= floating.x + floating.width
    || y + control.height <= floating.y - gap || y >= floating.y + floating.height + gap) return delta;
  const candidates = [floating.y - gap - control.height, floating.y + floating.height + gap]
    .filter(target => target >= top && target + control.height <= bottom)
    .map(target => control.y - target).sort((a,b) => Math.abs(a) - Math.abs(b));
  return candidates[0] ?? delta;
}
