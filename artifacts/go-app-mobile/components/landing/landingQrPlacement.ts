import type { HumanityRect } from "./humanityPlacement";

/** Pair the two existing targets in the lower hand-side gap. Decorative orbit shells are excluded by the caller. */
export function placeLandingHelpQr({ width, height, insets, handedness, helpSize, qrSize, qrHit, obstacles }: {
  width: number; height: number; insets: { top: number; bottom: number; left: number; right: number };
  handedness: "left" | "right"; helpSize: number; qrSize: number; qrHit: number;
  obstacles: readonly (HumanityRect & { circular?: boolean })[];
}): { help: HumanityRect; qr: { x: number; y: number } } | null {
  const qrTouch = qrSize + 2 * qrHit;
  // Prefer the thumb zone because the scan starts at the safe bottom. Only if
  // every lower position is blocked may it rise above the screen midpoint.
  const minY = insets.top + 8;
  const maxY = height - Math.max(insets.bottom, 8) - helpSize;
  const gap = 2;
  const minX = insets.left + 8 + qrTouch + gap;
  const maxX = width - insets.right - 8 - helpSize;
  const middleX = Math.floor(width / 2);
  const xs: number[] = [];
  // Prefer the configured hand side, then use the other half only if that
  // corner has no safe pair because of the actual Landing controls.
  if (handedness === "right") {
    for (let x = maxX; x >= Math.max(minX, middleX); x--) xs.push(x);
    for (let x = Math.min(maxX, middleX - 1); x >= minX; x--) xs.push(x);
  } else {
    for (let x = minX; x <= Math.min(maxX, middleX); x++) xs.push(x);
    for (let x = Math.max(minX, middleX + 1); x <= maxX; x++) xs.push(x);
  }
  const obstacleClearance = 2;
  const clear = (rect: HumanityRect) => obstacles.every(other => other.circular
    ? Math.hypot(rect.x + rect.width / 2 - other.x - other.width / 2,
        rect.y + rect.height / 2 - other.y - other.height / 2) >= (rect.width + other.width) / 2 + obstacleClearance
    : rect.x + rect.width + obstacleClearance <= other.x || rect.x >= other.x + other.width + obstacleClearance
      || rect.y + rect.height + obstacleClearance <= other.y || rect.y >= other.y + other.height + obstacleClearance);
  for (let y = maxY; y >= minY; y--) {
    for (const x of xs) {
      const help = { x, y, width: helpSize, height: helpSize };
      const touch = { x: x - qrTouch - gap,
        y: y + Math.floor((helpSize - qrTouch) / 2), width: qrTouch, height: qrTouch };
      if (touch.x < insets.left + 8 || touch.x + touch.width > width - insets.right - 8
        || touch.y < insets.top + 8 || touch.y + touch.height > height - insets.bottom
        || !clear(help) || !clear(touch)) continue;
      // Lower each control independently, preserving its touch area and an 8pt physical edge margin.
      const safeBottom = height - Math.max(insets.bottom, 8);
      let helpDrop = Math.min(10, Math.max(0, safeBottom - help.y - helpSize));
      while (helpDrop > 0 && !clear({ ...help, y: help.y + helpDrop })) helpDrop--;
      let qrDrop = Math.min(27, Math.max(0, safeBottom - touch.y - qrTouch));
      while (qrDrop > 0 && !clear({ ...touch, y: touch.y + qrDrop })) qrDrop--;
      return { help: { ...help, y: help.y + helpDrop }, qr: { x: touch.x + qrHit, y: touch.y + qrHit + qrDrop } };
    }
  }
  return null;
}

/** Place the existing QR target beside AYUDA when a safe shared gap exists. */
export function placeLandingQr({ company: _company, size, hitSlop, bounds, obstacles, handedness = "right", companion }: {
  company: HumanityRect; size: number; hitSlop: number;
  bounds: HumanityRect; obstacles: readonly HumanityRect[];
  handedness?: "left" | "right";
  companion?: HumanityRect;
}): { x: number; y: number } | null {
  const clearance = 2;
  const hand = handedness;
  const preferred = companion ? {x: hand === "right" ? companion.x - size - 2 * hitSlop - 8 : companion.x + companion.width + hitSlop + 8,
    y: companion.y + (companion.height - size) / 2} : { x: hand === "right"
      ? bounds.x + bounds.width - size - hitSlop
      : bounds.x + hitSlop,
    y: bounds.y + bounds.height - size - hitSlop };
  const valid = ({ x, y }: { x: number; y: number }) => {
    const left = x - hitSlop, top = y - hitSlop;
    const right = x + size + hitSlop, bottom = y + size + hitSlop;
    return left >= bounds.x && top >= bounds.y && right <= bounds.x + bounds.width
      && bottom <= bounds.y + bounds.height
      && !obstacles.some(o => left < o.x + o.width + clearance - 0.001 && right + clearance > o.x + 0.001
        && top < o.y + o.height + clearance - 0.001 && bottom + clearance > o.y + 0.001);
  };
  if (valid(preferred)) return preferred;
  // Candidate edges retain the nearest free position without moving any other control.
  const xs = [preferred.x, companion?.x, ...(companion ? Array.from({length:25},(_,i)=>preferred.x-48+i*4) : []), hand === "right" ? bounds.x + hitSlop : bounds.x + bounds.width - size - hitSlop, ...obstacles.flatMap(o =>
    [o.x - clearance - size - hitSlop, o.x + o.width + clearance + hitSlop])];
  const ys = [preferred.y, companion?.y, ...(companion ? Array.from({length:46},(_,i)=>companion.y-120+i*4) : []), companion ? companion.y - size - 2 * hitSlop - 8 : undefined,
    companion ? companion.y + companion.height + hitSlop + 8 : undefined, bounds.y + hitSlop, ...obstacles.flatMap(o =>
    [o.y - clearance - size - hitSlop, o.y + o.height + clearance + hitSlop])];
  let best: { x: number; y: number } | null = null, distance = Infinity;
  for (const x of xs) for (const y of ys) {
    if(x===undefined||y===undefined)continue;
    if (x < bounds.x + hitSlop || x + size + hitSlop > bounds.x + bounds.width) continue;
    if (y < bounds.y + hitSlop || y + size + hitSlop > bounds.y + bounds.height) continue;
    const score = (x - preferred.x) ** 2 + (y - preferred.y) ** 2;
    if (score < distance && valid({ x, y })) { best = { x, y }; distance = score; }
  }
  return best;
}


/** AYUDA is a lower satellite of the effective orbit. Only a shared vertical
 * translation is permitted; every existing orbital offset and size is retained. */
export function anchorLandingHelp({ center, radius, size, hand, bounds, orbit }: {
  center: { x: number; y: number }; radius: number; size: number; hand: "left" | "right";
  bounds: HumanityRect; orbit: readonly HumanityRect[];
}): { help: HumanityRect; lift: number } | null {
  const gap = 4, right = bounds.x + bounds.width, bottom = bounds.y + bounds.height;
  const preferredX = center.x + (hand === "right" ? 1 : -1) * radius * Math.SQRT1_2 - size / 2;
  const minX = hand === "right" ? Math.max(bounds.x, center.x - size / 2) : bounds.x;
  const maxX = hand === "right" ? right - size : Math.min(right - size, center.x - size / 2);
  const overlap = (a: HumanityRect, b: HumanityRect) => a.x < b.x + b.width + gap - .001
    && a.x + a.width + gap > b.x + .001 && a.y < b.y + b.height + gap - .001 && a.y + a.height + gap > b.y + .001;
  const xs = [Math.max(minX, Math.min(maxX, preferredX)), minX, maxX,
    ...orbit.flatMap(o => [o.x - gap - size, o.x + o.width + gap])];
  let best: { help: HumanityRect; lift: number } | null = null, score = Infinity;
  for (const x of xs) {
    if (x < minX || x > maxX) continue;
    const y = Math.max(center.y + radius * Math.SQRT1_2 - size / 2,
      ...orbit.filter(o => x < o.x + o.width + gap && x + size + gap > o.x).map(o => o.y + o.height + gap));
    for (const target of [Math.min(y, bottom - size)]) {
      const lift = Math.max(0, y - target, ...orbit.map(o => o.y + o.height - bottom)), help = { x, y: y - lift, width: size, height: size };
      if (help.y < bounds.y || help.y + size > bottom || help.y + size / 2 < center.y - lift) continue;
      const moved = orbit.map(o => ({ ...o, y: o.y - lift }));
      if (moved.some(o => o.y < bounds.y || o.y + o.height > bottom)) continue;
      if (moved.some(o => overlap(help, o))) continue;
      const cost = lift * lift + (x - preferredX) ** 2;
      if (cost < score) { best = { help, lift }; score = cost; }
    }
  }
  return best;
}
