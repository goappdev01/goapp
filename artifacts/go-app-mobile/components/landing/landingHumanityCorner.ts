import {fitLandingScale,type LandingInsets} from "./landingResponsiveLayout";
/** One upper-left window anchor and the established large globe, independent of the selected orbital preset/drag. */
export function landingHumanityCorner(surface:{x:number;y:number;width:number;height:number},viewport:{width:number;height:number},insets:LandingInsets){
  const scale=fitLandingScale("grande",surface.width,surface.height,insets,true);
  const globe=Math.round(56*scale),width=Math.max(62,Math.round(52*scale)+10);
  return {x:Math.max(0,insets.left-surface.x)+8,y:Math.max(0,insets.top-surface.y),width,height:globe+20,globe};
}
