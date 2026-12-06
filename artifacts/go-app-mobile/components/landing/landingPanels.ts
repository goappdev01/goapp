import type { LandingFrame } from "./landingResponsiveLayout";
import type { HumanityRect } from "./humanityPlacement";

/** Classify by stable record type, never by translated labels or names. */
export function splitLandingAppointments<T extends { g: { type?: string } }>(items: readonly T[]) {
  const task = (item: T) => item.g.type === "TAREA" || item.g.type === "TAREA_INTERNA";
  return { visit: items.filter(item => !task(item)), task: items.filter(task) };
}

/** One fixed card region shared by all panels; opening never moves other controls. */
export function landingPanelFrames({ frame, screenHeight, insets }: {
  frame: LandingFrame; screenHeight: number; insets: { left: number; right: number };
}) {
  const left = Math.max(18, insets.left + 18), right = Math.max(18, insets.right + 18);
  const width = Math.max(1, frame.width - left - right);
  const commandHeight = 46;
  const bottom = frame.virtual ? frame.height - commandHeight - 8 : screenHeight - frame.baseline;
  const available = Math.max(0, frame.virtual ? bottom : frame.height);
  const region: HumanityRect = { x: left, y: bottom - available, width, height: available };
  return { commands: { x: left, y: bottom + 8, width, height: commandHeight }, region, next: region, changes: region };
}

/** Keep readable labels and 46pt touch targets in a narrow fixed side column. */
export function landingCommandSlots(frame: HumanityRect) {
  const columns = 3;
  const width = (frame.width - (columns - 1) * 8) / columns;
  return Array.from({ length: 3 }, (_, index) => ({
    x: index % columns * (width + 8), y: frame.height >= 100 ? 0 : Math.max(0, frame.height - 46),
    width, height: 46,
  }));
}

export const LANDING_COMMAND_ORDER = ["changes", "visit", "task"] as const;

/** Prefer the frozen close position, changing only the minimum needed for its touch area. */
export function placeLandingClose(preferred: HumanityRect, bounds: HumanityRect, obstacles: readonly (HumanityRect & { circular?: boolean })[], hitSlop = 8, circular = false) {
  const valid = (rect: HumanityRect) => {
    const touch = { x: rect.x - hitSlop, y: rect.y - hitSlop, width: rect.width + hitSlop * 2, height: rect.height + hitSlop * 2 };
    if (touch.x < bounds.x || touch.y < bounds.y || touch.x + touch.width > bounds.x + bounds.width || touch.y + touch.height > bounds.y + bounds.height) return false;
    return !obstacles.some(o => {
      if (!circular) return touch.x < o.x + o.width + 2 && touch.x + touch.width + 2 > o.x && touch.y < o.y + o.height + 2 && touch.y + touch.height + 2 > o.y;
      const cx=touch.x+touch.width/2,cy=touch.y+touch.height/2,radius=touch.width/2;
      if(o.circular)return Math.hypot(cx-o.x-o.width/2,cy-o.y-o.height/2)<radius+o.width/2+2-.001;
      const dx=cx-Math.max(o.x,Math.min(cx,o.x+o.width)),dy=cy-Math.max(o.y,Math.min(cy,o.y+o.height));
      return Math.hypot(dx,dy)<radius+2-.001;
    });
  };
  if (valid(preferred)) return preferred;
  let best: HumanityRect | null = null, bestScore = Infinity;
  for (let dx = -160; dx <= 160; dx += 4) for (let dy = -160; dy <= 160; dy += 4) {
    const score = dx * dx + dy * dy;
    if (score >= bestScore) continue;
    const candidate = { ...preferred, x: preferred.x + dx, y: preferred.y + dy };
    if (valid(candidate)) { best = candidate; bestScore = score; }
  }
  if (best) return best;
  // Defensive fallback for unusual aspect ratios; retain the same control, not a new route.
  for (let x = bounds.x + hitSlop; x <= bounds.x + bounds.width - preferred.width - hitSlop; x += 8)
    for (let y = bounds.y + hitSlop; y <= bounds.y + bounds.height - preferred.height - hitSlop; y += 8) {
      const candidate = { ...preferred, x, y }, score = (x - preferred.x) ** 2 + (y - preferred.y) ** 2;
      if (score < bestScore && valid(candidate)) { best = candidate; bestScore = score; }
    }
  return best;
}

/** Read-only current data for operations, including legacy records moved to a proposed slot.
 * A pending proposal never authorizes applying its new date, place, duration or payment state. */
export function landingCurrentEntry<T extends {
  estado?: string; dateISO?: string; date?: string; time?: string; duration?: string; place?: string;
  changeProposal?: { originalDateISO?: string; originalDate?: string; originalTime?: string;
    originalDuration?: string; originalPlace?: string } | null;
}>(entry: T): T {
  const proposal = entry.changeProposal;
  if (!proposal || (entry.estado !== "propuesto" && entry.estado !== "propuesta_pendiente")) return entry;
  return { ...entry, dateISO: proposal.originalDateISO ?? entry.dateISO,
    date: proposal.originalDate ?? entry.date, time: proposal.originalTime ?? entry.time,
    duration: proposal.originalDuration ?? entry.duration, place: proposal.originalPlace ?? entry.place };
}

/** Shared safe space for changes, visits and tasks; only real side controls reserve space. */
export function landingAdaptivePanelSpace({ panel, frame, insets, titleBottom, controls }: {
  panel: HumanityRect; frame: LandingFrame; insets: { top: number };
  titleBottom: number; controls: readonly HumanityRect[];
}) {
  const panelFloor = panel.y + panel.height;
  const panelCeiling = frame.virtual ? 0 : Math.max(insets.top, titleBottom);
  const headerObstacles = controls.map(rect => ({
    x: rect.x - (frame.virtual ? frame.left : 0) - panel.x,
    y: rect.y - (frame.virtual ? frame.top : 0) - panelCeiling,
    width: rect.width, height: rect.height,
  })).filter(rect => rect.x < panel.width && rect.x + rect.width > 0 && rect.y + rect.height > 0);
  return { availableHeight: Math.max(0, panelFloor - panelCeiling), width: panel.width, headerObstacles };
}

/** The lower anchor is fixed; the old panel/virtual-frame top is not a ceiling.
 * Headers can use the free lane beside upper controls. Full-width bodies stop below them. */
export function landingScrollPanelSpace({ panel, frame, insets, titleBottom, controls, offsetY = 0,
  confirmationHeight = 0, confirmationGap = 16 }: {
  panel: HumanityRect; frame: LandingFrame; insets: { top: number };
  titleBottom: number; controls: readonly HumanityRect[]; offsetY?: number;
  confirmationHeight?: number; confirmationGap?: number;
}) {
  const x = panel.x + (frame.virtual ? frame.left : 0);
  const floor = panel.y + panel.height + (frame.virtual ? frame.top : 0) + offsetY;
  const top = Math.max(insets.top + 4, titleBottom > 0 ? titleBottom + 4 : 0)
    + (confirmationHeight > 0 ? confirmationHeight + confirmationGap : 0);
  const headerObstacles = controls.filter(rect => rect.x < x + panel.width && rect.x + rect.width > x
    && rect.y < floor && rect.y + rect.height > top).map(rect => ({
      x: rect.x - x, y: rect.y - top, width: rect.width, height: rect.height,
    }));
  const bodyTop = Math.max(top, ...headerObstacles.map(rect => top + rect.y + rect.height + 8));
  return { availableHeight: Math.max(1, floor - top), bodyAvailableHeight: Math.max(1, floor - bodyTop),
    width: panel.width, headerObstacles };
}

/** A second selector row uses only the information area; orbital geometry is untouched. */
export function landingActionPanelFrames(panels: ReturnType<typeof landingPanelFrames>, safeBottom = panels.commands.y+panels.commands.height, secondRow = true) {
 const bottom=safeBottom;
 const height=secondRow?100:46;
 const commands={...panels.commands,y:bottom-height,height};
 const region={...panels.region,height:Math.max(1,commands.y-8-panels.region.y)};
 return {commands,region,next:region,changes:region};
}

/** Reuse the free outer lane beside NOTA; never move a satellite to make room. */
export function landingActionsBesideNote(nodes: readonly (HumanityRect & {key:string})[], bounds:{left:number;right:number;top:number;bottom:number}, mirrored=false): HumanityRect | null {
 const note=nodes.find(n=>n.key==='bell');if(!note)return null;
 const gap=6,height=44;
 const available=mirrored?bounds.right-note.x-note.width-gap:note.x-Math.max(18,bounds.left)-gap;
 const width=Math.min(104,available);if(width<64)return null;
 const rect={x:mirrored?bounds.right-width:Math.max(18,bounds.left),y:note.y+(note.height-height)/2,width,height};
 const clear = () => rect.y>=bounds.top && rect.y+height<=bounds.bottom && !nodes.some(n=>{const cx=n.x+n.width/2,cy=n.y+n.height/2;
  const dx=cx-Math.max(rect.x,Math.min(cx,rect.x+width)),dy=cy-Math.max(rect.y,Math.min(cy,rect.y+height));
  return Math.hypot(dx,dy)<n.width/2+gap-0.01;});
 // Stay beside NOTA, raising only enough to clear the neighbouring upper orbit.
 for(let lift=0;lift<=height/2;lift++){rect.y=note.y+(note.height-height)/2-lift;if(clear())return {...rect};}
 return null;
}

/** One lower anchor for all present/future upper panels. Inputs and frozen controls are never moved. */
export function landingBellPanelFrames(panels: ReturnType<typeof landingPanelFrames>, {bell,frame,screenHeight,keyboardHeight=0,safeTop,controls=[],offsetY=0,gap=6}:{bell:HumanityRect;frame:LandingFrame;screenHeight:number;keyboardHeight?:number;safeTop:number;controls?:readonly HumanityRect[];offsetY?:number;gap?:number}) {
 const originX=frame.virtual?frame.left:0,originY=(frame.virtual?frame.top:0)+offsetY;
 const left=originX+panels.region.x,right=left+panels.region.width;
 const floor=Math.min(bell.y-gap,screenHeight-Math.max(0,keyboardHeight)-gap);
 const top=Math.max(safeTop,...controls.filter(r=>r.x<right&&r.x+r.width>left&&r.y<floor&&r.y+r.height>safeTop).map(r=>r.y+r.height+gap));
 const commands={...panels.commands,y:floor-originY-panels.commands.height};
 const region={...panels.region,y:top-originY,height:Math.max(0,commands.y-gap-(top-originY))};
 return {commands,region,next:region,changes:region};
}

/** Paint bounds of the real reminder, including its saved orbital translation. NOTA is not the bell. */
export function landingPaintedBell(tools: readonly (HumanityRect & {key:string})[], visualSize:number, position:{x:number;y:number}):HumanityRect|null {
 const bell=tools.find(tool=>tool.key==="reminder");
 return bell?{x:bell.x+(bell.width-visualSize)/2+position.x,y:bell.y+(bell.height-visualSize)/2+position.y,width:visualSize,height:visualSize}:null;
}
