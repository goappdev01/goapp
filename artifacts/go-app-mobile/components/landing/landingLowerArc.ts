import { LANDING_SATELLITE_DEGREES } from "./landingResponsiveLayout";
import { placeLandingExteriorSatellite } from "./landingEspaciosPlacement";
type Rect = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
type Node = Point & { key: string; radius: number };
type Bounds = { left: number; right: number; top: number; bottom: number };
type Input = {
  center: Point; bounds: Bounds; goSize: number;
  orbitRadius: number; orbitSize: number; orbitCount: number; orbitVisible: boolean;
  satelliteRadius: number; satelliteSize: number;
  satellites: readonly { key: string; degrees: number }[];
  /** Geometry-only reference; omitted satellite slots never create controls or hitboxes. */
  anchorSatelliteDegrees?: readonly number[];
};

/** Anchor the complete concentric system at the supplied viewport floor.
 * All angles, radii and sizes are immutable: only ONE shared vertical translation is allowed.
 * The close button is placed separately by its existing full-touch-area resolver.
 */
export function landingOrbitNodes(input: Omit<Input, "bounds">) {
  const { center } = input;
  const nodes: Node[] = [{ key: 'GO', ...center, radius: input.goSize / 2 }];
  const add = (key: string, degrees: number, radius: number, size: number) => {
    const angle = degrees * Math.PI / 180;
    nodes.push({ key, x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius,
      radius: Math.max(44, size) / 2 });
  };
  if (input.orbitVisible) for (let i = 0; i < input.orbitCount; i++)
    add(`orbit-${i}`, -90 + i * 360 / input.orbitCount, input.orbitRadius, input.orbitSize);
  for (const satellite of input.satellites) add(satellite.key, satellite.degrees, input.satelliteRadius, input.satelliteSize);
  return nodes;
}

export function redistributeLandingLowerArc(input: Input) {
  const { center, bounds } = input;
  const nodes = landingOrbitNodes(input);
  // The caller supplies the Landing edge gap; independent navigation keeps its own safe bounds.
  // The approved ADMIN ring is a shared geometric anchor, independent of profile visibility.
  // Reference angles affect only the center; obstacles still contain actual controls only.
  const anchorBottom = Math.max(...nodes.map(node => node.y + node.radius),
    ...(input.anchorSatelliteDegrees ?? []).map(degrees => center.y
      + Math.sin(degrees * Math.PI / 180) * input.satelliteRadius + Math.max(44, input.satelliteSize) / 2));
  const offsetY = Math.max(0, bounds.bottom - anchorBottom);
  const translated = nodes.map(node => ({ ...node, y: node.y + offsetY }));
  const fitted = translated.every(node => node.x - node.radius >= bounds.left - 0.001
    && node.x + node.radius <= bounds.right + 0.001 && node.y - node.radius >= bounds.top - 0.001
    && node.y + node.radius <= bounds.bottom + 0.001);
  const offsets: Record<string, Point> = Object.fromEntries(nodes.map(node => [node.key, { x: 0, y: 0 }]));
  const obstacles: Rect[] = (fitted ? translated : nodes).map(node => ({
    x: node.x - node.radius, y: node.y - node.radius, width: node.radius * 2, height: node.radius * 2 }));
  return { offsetY: fitted ? offsetY : 0, offsets, fitted, obstacles };
}


/** Window safe edges expressed in the measured Landing surface coordinates.
 * A navigator may already exclude an inset: never subtract it a second time.
 * Defaults to the safe floor. The explicitly authorized portrait calibration
 * may descend further, retaining an 8pt physical edge clearance. */
export function landingOrbitSafeBounds({ surface, viewport, insets, calibration = 0 }: {
  calibration?: number; surface: Rect; viewport: { width: number; height: number };
  insets: { left: number; right: number; top: number; bottom: number };
}): Bounds {
  return {
    left: Math.max(0, insets.left - surface.x),
    right: Math.min(surface.width, viewport.width - insets.right - surface.x),
    top: Math.max(0, insets.top - surface.y) + 4,
    bottom: Math.min(surface.height - (calibration ? 8 : 0), viewport.height - surface.y - (calibration ? 8 : 0), viewport.height - insets.bottom - surface.y + calibration),
  };
}

/** Keep the existing rings. In the functional Landing, RESERVAS occupies the
 * former help corner and AYUDA uses the exterior USUARIO–OTRO gap. Mirror the
 * complete composition as a unit; labels and icons are never flipped. */
export function compactLandingOrbit(input: Omit<Input, "center" | "bounds"> & {
  functional?: boolean; directTools?: boolean; helpSize: number; alignment: "left" | "center" | "right"; bounds: Bounds; obstacles?: readonly Rect[]; preferredCenterX?: number;
}) {
  const gap = 2;
  const canonical = landingOrbitNodes({ ...input, center: { x: 0, y: 0 } });
  const travel = canonical.find(n => n.key === "orbit-3")!;
  const reservations = canonical.find(n => n.key === "calendar")!;
  const booking = { x: travel.x + travel.radius + gap,
    y: reservations.y + reservations.radius + gap, width: Math.max(44, input.helpSize), height: Math.max(44, input.helpSize) };
  const mirrored = input.alignment === "left";
  const user=canonical.find(n=>n.key==="mas"),other=canonical.find(n=>n.key==="orbit-7"),go=canonical[0];
  const rect=(n:Node)=>({key:n.key,x:n.x-n.radius,y:n.y-n.radius,width:n.radius*2,height:n.radius*2});
  const localReach=Math.max(input.satelliteRadius+input.satelliteSize/2,
    input.orbitRadius+input.orbitSize/2,input.goSize/2)+booking.width*2;
  const upperHelp=input.functional&&user&&other ? placeLandingExteriorSatellite(rect(user),rect(other),rect(go),booking.width,
    {left:-localReach,right:localReach,top:-localReach,bottom:localReach},canonical.map(n=>({...rect(n),key:undefined}))) : null;
  const help=upperHelp??{...booking};
  if (mirrored) {help.x=-help.x-help.width;booking.x=-booking.x-booking.width;}
  const nodes = mirrored ? canonical.map(n => ({ ...n, x: -n.x })) : canonical;
  const relative = nodes.map(n => ({ key: n.key, x: n.x - n.radius, y: n.y - n.radius,
    width: n.radius * 2, height: n.radius * 2 }));
  const all = [...relative, help,...(upperHelp?[{...booking,key:"reservations"}]:[])];
  const left = Math.min(...all.map(r => r.x)), right = Math.max(...all.map(r => r.x + r.width));
  const top = Math.min(...all.map(r => r.y)), bottom = Math.max(...all.map(r => r.y + r.height));
  // Keep the existing side breathing room when it fits. On narrow surfaces
  // consume only that decorative margin before changing any circle's size.
  const sideGap = Math.max(0, Math.min(4, (input.bounds.right-input.bounds.left-(right-left))/2));
  const bounds = { ...input.bounds, left: input.bounds.left+sideGap, right: input.bounds.right-sideGap };
  const center = { x: input.alignment === "left" ? bounds.left - left
    : input.alignment === "right" ? bounds.right - right
    : (input.preferredCenterX ?? (bounds.left + bounds.right) / 2) - (left + right) / 2,
    y: bounds.bottom - bottom };
  const preferred = { ...center }, fixed = input.obstacles ?? [];
  const minCx = bounds.left - left, maxCx = bounds.right - right;
  const minCy = bounds.top - top, maxCy = bounds.bottom - bottom;
  const clear = (cx: number, cy: number) => all.every(r => fixed.every(o =>
    cx + r.x + r.width + gap <= o.x + .001 || cx + r.x >= o.x + o.width + gap - .001
    || cy + r.y + r.height + gap <= o.y + .001 || cy + r.y >= o.y + o.height + gap - .001));
  const xs = [...new Set([center.x, minCx, maxCx, ...fixed.flatMap(o => all.flatMap(r =>
    [o.x - gap - r.x - r.width, o.x + o.width + gap - r.x]))])].filter(x => x >= minCx && x <= maxCx)
    .sort((a,b) => Math.abs(a-preferred.x)-Math.abs(b-preferred.x));
  const ys = [...new Set([center.y, ...fixed.flatMap(o => all.map(r => o.y-gap-r.y-r.height))])]
    .filter(y => y >= minCy && y <= maxCy).sort((a,b) => b-a);
  let found = false;
  // Keep the bottom anchor first; only real fixed controls can require a minimal correction.
  for (const cy of ys) { for (const cx of xs) if (clear(cx,cy)) {
    center.x=cx; center.y=cy; found=true; break;
  } if (found) break; }
  const move = <T extends Rect>(r: T): T => ({ ...r, x: r.x + center.x, y: r.y + center.y });
  // Refine only AYUDA/RESERVAS after the approved shared anchor is fixed.
  // Clearance uses painted circle radii, never bounding-square corners or
  // minimum-touch padding. Keeping this out of the envelope calculation
  // preserves every other sphere's position, size and safe-area anchor.
  const painted = nodes.map(n => {
    const size = n.key === "GO" ? input.goSize : n.key.startsWith("orbit-") ? input.orbitSize : input.satelliteSize;
    return { key: n.key, x: n.x + center.x - size / 2, y: n.y + center.y - size / 2, width: size, height: size };
  });
  const anchored = (firstKey: string, secondKey: string, fallback: Rect): Rect => {
    const first = painted.find(n => n.key === firstKey), second = painted.find(n => n.key === secondKey);
    if (!input.functional || !first || !second) return fallback;
    const visual = placeLandingExteriorSatellite(first, second, painted[0], input.helpSize, bounds, painted);
    if (!visual) return fallback;
    const padding = (fallback.width - visual.width) / 2;
    return { x: visual.x - padding, y: visual.y - padding, width: fallback.width, height: fallback.height };
  };
  const anchoredHelp = anchored("mas", "orbit-7", move(help));
  const anchoredBooking = anchored("orbit-3", "calendar", move(booking));
  // Retain the published placement guides for other satellites and floats.
  // Render only the refined anchors: they fit safely inside the same envelope
  // without triggering a re-layout of ADMIN, GO Espacios, cart or navigation.
  const base = { center, help: move(help), reservations:upperHelp?move(booking):undefined,
    anchored: { help: anchoredHelp, reservations: upperHelp ? anchoredBooking : undefined },
    helpVisualSize: input.helpSize, obstacles: [...relative,...(upperHelp?[{...booking,key:"reservations"}]:[])].map(move), mirrored, gap, fixedObstacles: fixed, bounds,
    fitted: found && right - left <= bounds.right - bounds.left + .001
      && bottom - top <= bounds.bottom - bounds.top + .001,
    frame: { x: center.x + left, y: center.y + top, width: right - left, height: bottom - top } };
  if (!input.directTools) return { ...base, directTools: [] as (Rect & { key:string })[], espacios: undefined as Rect | undefined, translation: {x:0,y:0} };
  // New exterior controls share the existing circle-intersection engine.
  // No diameter or angle changes: only the authorized minimal common translation.
  const reach=localReach*2, unconstrained={left:center.x-reach,right:center.x+reach,top:center.y-reach,bottom:center.y+reach};
  const exterior=(key:string,firstKey:string,secondKey:string)=>{
    // A hidden slot may anchor geometry, but never becomes a control or hitbox.
    const reference=(key:string)=>{
      const existing=painted.find(n=>n.key===key);if(existing)return existing;
      const degrees=LANDING_SATELLITE_DEGREES[key];if(degrees===undefined)return undefined;
      const radians=degrees*Math.PI/180,size=input.satelliteSize;
      return {key,x:center.x+(mirrored?-1:1)*Math.cos(radians)*input.satelliteRadius-size/2,
        y:center.y+Math.sin(radians)*input.satelliteRadius-size/2,width:size,height:size};
    };
    const first=reference(firstKey),second=reference(secondKey);
    if(!first||!second)return null;
    const visual=placeLandingExteriorSatellite(first,second,painted[0],input.helpSize,unconstrained,painted);
    if(!visual)return null;
    const pad=(Math.max(44,input.helpSize)-input.helpSize)/2;
    return {key,x:visual.x-pad,y:visual.y-pad,width:visual.width+2*pad,height:visual.height+2*pad};
  };
  const previousReminder=exterior("reminder","bell","orbit-0");
  const reminder={...base.anchored.help,key:"reminder"};
  const directTools=[reminder,exterior("calculator","contacts","orbit-4"),exterior("torch","orbit-2","map")]
    .filter((r):r is Rect & {key:string}=>!!r);
  const espacios=exterior("espacios","messages","orbit-5");
  // Keep the old envelope stable while the bell moves to AYUDA's former slot.
  // The old reminder point is layout-only: it is not returned as a hit target.
  const footprint=[...base.obstacles,base.anchored.help,...directTools,...(previousReminder?[previousReminder]:[]),...(espacios?[espacios]:[])];
  const minX=Math.min(...footprint.map(r=>r.x)),maxX=Math.max(...footprint.map(r=>r.x+r.width));
  const minY=Math.min(...footprint.map(r=>r.y)),maxY=Math.max(...footprint.map(r=>r.y+r.height));
  const dx=maxX>bounds.right?bounds.right-maxX:minX<bounds.left?bounds.left-minX:0;
  const dy=Math.min(0,bounds.bottom-maxY);
  const translate=<T extends Rect>(r:T):T=>({...r,x:r.x+dx,y:r.y+dy});
  return {...base,center:{x:center.x+dx,y:center.y+dy},help:translate(base.help),reservations:base.reservations?translate(base.reservations):undefined,
    anchored:{help:translate(base.anchored.help),reservations:base.anchored.reservations?translate(base.anchored.reservations):undefined},
    obstacles:[...base.obstacles.map(translate),...directTools.map(translate)],directTools:directTools.map(translate),espacios:espacios?translate(espacios):undefined,
    translation:{x:dx,y:dy},frame:{x:minX+dx,y:minY+dy,width:maxX-minX,height:maxY-minY},
    fitted:base.fitted&&minX+dx>=bounds.left-.001&&maxX+dx<=bounds.right+.001&&minY+dy>=bounds.top-.001};
}
