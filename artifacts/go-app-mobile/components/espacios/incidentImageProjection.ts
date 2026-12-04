import { incidentPresentation, INCIDENT_MARKER_SCALE } from './incidentPresentation';
export const INCIDENT_IMAGE_DIAMETER = 16 * INCIDENT_MARKER_SCALE;
export type ImageIncident = { id: string; status: string; anchor: unknown };
/** Only explicit media coordinates. Never project a mesh onto an uncalibrated image. */
export function imageIncidentPoints(rows: readonly ImageIncident[], spaceId: string, assetId: string, mode: 'photograph' | 'plan2d' | 'video', timeSeconds?: number, page = 1) {
  return rows.flatMap(row => {
    const anchor = row.anchor as { spaceId?: string; location?: { mode?: string; assetId?: string; u?: number; v?: number; page?: number; timeSeconds?: number } } | null;
    const loc = anchor?.location;
    if (!assetId || anchor?.spaceId !== spaceId || loc?.assetId !== assetId || loc.mode !== mode
      || !Number.isFinite(loc.u) || !Number.isFinite(loc.v) || loc.u! < 0 || loc.u! > 1 || loc.v! < 0 || loc.v! > 1
      || mode === 'plan2d' && loc.page !== page
      || mode === 'video' && (!Number.isFinite(timeSeconds) || !Number.isFinite(loc.timeSeconds) || loc.timeSeconds! < 0 || Math.abs(timeSeconds! - loc.timeSeconds!) > .1)) return [];
    return [{ id: row.id, u: loc.u!, v: loc.v!, ...incidentPresentation(row.status) }];
  });
}
export function containedImageRect(width: number, height: number, imageWidth: number, imageHeight: number) {
  if (![width,height,imageWidth,imageHeight].every(v => Number.isFinite(v) && v > 0)) return null;
  const scale = Math.min(width/imageWidth,height/imageHeight), w=imageWidth*scale,h=imageHeight*scale;
  return { x:(width-w)/2,y:(height-h)/2,width:w,height:h };
}
