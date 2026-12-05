import type { HostedModelIncident } from './goSpaceGateway';
import type { SpatialAnchorV2 } from './spaceAssetContract';
import { validSpatialAnchor } from './spaceAssetContract';
/** Old records remain intact. Missing UI collections are read as empty, never fabricated history. */
export function compatibleIncident<T extends {history?:unknown;attachments?:unknown;comments?:unknown}>(record:T):T {
  return {...record,history:record.history??[],attachments:record.attachments??[],comments:record.comments??[]};
}
export function legacyModelAnchorValid(anchor:any):boolean {
  const vec=(v:any)=>v&&[v.x,v.y,v.z].every(Number.isFinite);
  return !!anchor && typeof anchor.modelVersion==='string' && vec(anchor.point)&&vec(anchor.normal)
    && Math.hypot(anchor.normal.x,anchor.normal.y,anchor.normal.z)>0 && vec(anchor.camera?.position)
    && Number.isFinite(anchor.camera?.yaw)&&Number.isFinite(anchor.camera?.pitch);
}
/** Recover only an exact registered model-version match. Never guess a model or coordinates. */
export function compatibleModelIncident(row:HostedModelIncident,models:readonly {spaceId:string;versionId:string;modelVersion:string}[]):HostedModelIncident {
 const record=compatibleIncident(row.record);
 if(validSpatialAnchor(record.spatialAnchor))return {...row,record};
 if(record.spatialAnchor!=null||!legacyModelAnchorValid(record.anchor))return {...row,record};
 const matches=models.filter(m=>m.spaceId===row.space_id&&m.modelVersion===record.anchor.modelVersion);
 if(matches.length!==1)return {...row,record};
 const a=record.anchor;
 const spatialAnchor:SpatialAnchorV2={spaceId:row.space_id,versionId:matches[0].versionId,roomId:null,
  location:{mode:'mesh3d',frameId:a.modelVersion,surfaceId:a.surfaceId??null,point:a.point,normal:a.normal,camera:a.camera,calibratedMeters:false}};
 return {...row,record:{...record,spatialAnchor}};
}
