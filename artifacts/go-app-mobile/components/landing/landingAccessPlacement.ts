import {placeLandingClose} from "./landingPanels";
type Rect={x:number;y:number;width:number;height:number};
type Bounds={left:number;right:number;top:number;bottom:number};
export type LandingAccess="admin"|"social";
export type LandingAccessSlot="orbital"|"lowerLeft";
/** Provisional placement only; permissions and handlers always remain attached to the ACTION. */
export const LANDING_ACCESS_SLOTS:Readonly<Record<LandingAccess,LandingAccessSlot>>={admin:"lowerLeft",social:"orbital"};
export function landingAccessRect(action:LandingAccess,slots:Record<LandingAccessSlot,Rect|null>,assignment=LANDING_ACCESS_SLOTS){return slots[assignment[action]];}
/** Independent overlay, below the existing globe and as close as possible to the safe lower-left corner.
 * Reuses GO's existing collision resolver; never moves another control or writes a preference. */
export function placeLandingAdminCorner({bounds,size,globe,obstacles}:{bounds:Bounds;size:number;globe:Rect|null;obstacles:readonly (Rect & {circular?:boolean})[]}):Rect|null{
 const gap=4,left=bounds.left,bottom=bounds.bottom-gap;
 const top=Math.max(bounds.top+gap,globe?globe.y+globe.height+gap:bounds.top+gap);
 const width=Math.min(bounds.right-left-gap,size*3+gap*2);
 const zone={x:left,y:Math.max(top,bottom-size*3-gap*2),width,height:bottom-Math.max(top,bottom-size*3-gap*2)};
 if(zone.height<size||zone.width<size)return null;
 const globeLeft=globe&&globe.x+globe.width/2<=(bounds.left+bounds.right)/2?globe.x+(globe.width-size)/2:left+gap;
 const preferred={x:Math.max(left,Math.min(left+width-size,globeLeft)),y:bottom-size,width:size,height:size};
 const near=placeLandingClose(preferred,zone,obstacles,0,true);if(near)return near;
 return placeLandingClose(preferred,{x:left,y:top,width,height:bottom-top},obstacles,0,true);
}
