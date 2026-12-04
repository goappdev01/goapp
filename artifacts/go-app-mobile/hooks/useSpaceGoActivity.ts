import {useEffect,useRef} from 'react';
import {readGoLog,subscribeGoLog,getGoLogSnapshot} from '@/lib/goLogStore';
type Incident={id:string;status:string;versionId:string;updatedAt:string;createdAt?:string};
/** Observe acknowledged GO records only. Incidents keep their existing persistence and resolution authority. */
export function useSpaceGoActivity(userId:string|null,spaceId:string|null,incidents:Incident[],onStarted:(id:string)=>Promise<boolean>,onError:()=>void){
 const signature=incidents.map(row=>[row.id,row.status,row.versionId,row.updatedAt].join(':')).sort().join('|');
 const latest=useRef({incidents,onStarted,onError});latest.current={incidents,onStarted,onError};
 useEffect(()=>{if(!userId||!spaceId)return;let live=true,running=false;const seen=new Set<string>();
 const refresh=async()=>{if(!live||running)return;running=true;
 try{for(const entry of getGoLogSnapshot()){
 const origin=entry.moduleOrigin;
 if(!origin||entry.ownerUserId!==userId||origin.userId!==userId||origin.source?.spaceId!==spaceId||entry.deleted||entry.estado==='rechazado'
 ||!['recorded_internal','channel_opened','scheduled'].includes(origin.evidence)||origin.evidence==='recorded_internal'&&entry.estado!=='aceptado'||seen.has(entry.id))continue;
 const row=latest.current.incidents.find(i=>i.id===origin.source.incidentId&&i.versionId===origin.source.versionId);
 if(!row||!Number.isFinite(entry.createdAt)||!['pendiente','asignada','reabierta'].includes(row.status)||Number.isFinite(Date.parse(row.createdAt??''))&&(entry.createdAt??0)<Date.parse(row.createdAt!))continue;
 seen.add(entry.id);if(!live)break;if(!await latest.current.onStarted(row.id)&&live)latest.current.onError();
 }}catch{if(live)latest.current.onError();}finally{running=false;}};
 const off=subscribeGoLog(()=>{void refresh();});void readGoLog().then(()=>refresh()).catch(()=>{if(live)latest.current.onError();});
 return()=>{live=false;off();};},[userId,spaceId,signature]);
}
