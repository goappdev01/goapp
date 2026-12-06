import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useAssistantZoneScope } from "@/hooks/useAssistantZoneScope";
import { useOwnerBusinessDemo } from "@/contexts/OwnerBusinessDemoContext";
import { createDemoBookingRepository, createDemoCatalogBookingRepository } from "@/data/demoBookingRepository";
import type { GoEntry } from "@/components/AgendaOperativa";
import { subscribeCompletions,getCompletionDocument,readCompletionDocument,updateCompletionDocument,
 setCompletionSource,clearCompletionSource,getCompletionSource,decideCompletion,discardCompletionEntry,retireCompletionEntry,onCompletionFocus } from "@/lib/goActionCompletionStore";
import { awaitingCompletion,pendingCompletion,completionDecision,completionDiscarded,completionRetired,personalTrashEntries,completionKey,ownedCompletionEntry,positiveMinutes,
 nextCompletionReminder,
 completionStorageKey,completionSchedule,sameCompletionScope as sameScope,type CompletionEntry,type CompletionScope,type CompletionPreferences } from "@/lib/goActionCompletion";
import { refreshActiveNativeTaskReminders,refreshNativeTaskReminders,registerActionCompletionRuntime,
 subscribeNativeReminderReports,getNativeReminderReports } from "@/lib/goTaskReminderRuntime";
import { completionNotificationPolicy } from "@/lib/goActionCompletionNotifications";
import { detectCalendarOverlapProposals, recordPreventiveRejection, visiblePreventiveProposals,
 findUnassessedCalendarActivities,prunePreventiveRejections,type PreventiveDecisionDocument } from "@/lib/goPreventiveActions";

type CompletionWrite = {
 id:string; scope:CompletionScope; entry:CompletionEntry; status:"done"|"pending"; explicit?:boolean; currentEntry?:()=>CompletionEntry|undefined;
 at:number; phase:"saving"|"failed"; message:string; promise?:Promise<void>;
};
const writeKey=(scope:CompletionScope,entry:CompletionEntry)=>JSON.stringify([completionStorageKey(scope),completionKey(entry),completionSchedule(entry)]);

/** Scope is presentation + verified identity, never a new permission system. */
export function useCompletionDocument() {
 const identity=useAssistantZoneScope(),scope=identity.ready?identity.scope:null;
 const [error,setError]=useState("");
 const key=JSON.stringify(scope),active=useRef(key);active.current=key;
 const doc=useSyncExternalStore(subscribeCompletions,()=>scope?getCompletionDocument(scope):null,()=>null);
 useEffect(()=>{if(doc)setError("");},[doc]);
 useEffect(()=>{setError("");if(scope)void readCompletionDocument(scope).catch(e=>{if(active.current===key)setError(String(e.message));});},[key]);
 return {scope,doc,error,active:(expected:CompletionScope)=>active.current===JSON.stringify(expected)};
}
export function useActionCompletion(entries:GoEntry[]) {
 const state=useCompletionDocument(),demo=useOwnerBusinessDemo();
 const [revision,render]=useState(0),[now,setNow]=useState(Date.now),[selected,setSelected]=useState<string|null>(null);
 const [feedback,setFeedback]=useState(""),[busy,setBusy]=useState(false);
 const reports=useSyncExternalStore(subscribeNativeReminderReports,()=>getNativeReminderReports(state.scope),()=>getNativeReminderReports(null));
 const alarmStatus=(entry:CompletionEntry)=>{
   if(!state.doc || !state.active(state.scope!))return "Alarma no activada";
   const at=nextCompletionReminder(entry,state.doc,Date.now());
   const own=reports.filter(report=>report.taskId===entry.id && report.minutes===0 && report.completion?.key===completionKey(entry)
     && report.completion.schedule===completionSchedule(entry) && report.at===at);
   return at!==null && at>Date.now() && own.length===1 && ["scheduled","quiet"].includes(own[0].status)
     && !reports.some(report=>!report.taskId && report.status==="failed") ? "Alarma activa" : "Alarma no activada";
 };
 // UI transitions are per action. The existing store still commits before publishing.
 const writes=useRef(new Map<string,CompletionWrite>());
 const [writeRevision,renderWrites]=useState(0);
 const repo=useMemo(()=>state.scope?.context==="demo:USER" && demo.demo?.ownerUserId===state.scope.userId
   ?demo.catalog?createDemoCatalogBookingRepository(demo.catalog):createDemoBookingRepository(demo.demo):null,
   [state.scope?.userId,state.scope?.context,demo.demo,demo.catalog]);
 useEffect(()=>{
   const subscriptions=[repo?.store.subscribe(()=>render(n=>n+1)),demo.demo?.subscribe(()=>render(n=>n+1))];
   return()=>subscriptions.forEach(fn=>fn?.());
 },[repo,demo.demo]);
 const candidates=useMemo(()=>{
   const s=state.scope;if(!s)return [];
   const extras:GoEntry[]=s.context==="demo:USER"?repo?.getCustomerEntries() || []
    :s.context.startsWith("demo:BUSINESS:") && demo.demo?.ownerUserId===s.userId
      && s.context==="demo:BUSINESS:"+demo.demo.businessId?demo.demo.getSnapshot().entries:[];
   const owned=entries.filter(e=>ownedCompletionEntry(e as CompletionEntry,s));
   const byKey=new Map<string,CompletionEntry>();
   for(const e of [...owned,...extras]){
    if(!e.id)continue;
    if(!ownedCompletionEntry(e,s))continue;
    const key=completionKey(e);if(!byKey.has(key))byKey.set(key,e);
   }
   return [...byKey.values()];
 },[entries,state.scope?.userId,state.scope?.context,repo,demo.demo,revision]);
 const preventiveCandidatesRef=useRef(candidates);preventiveCandidatesRef.current=candidates;
 const preventiveDocumentRef=useRef(state.doc);preventiveDocumentRef.current=state.doc;
 const preventiveProposals=useMemo(()=>{
   const scope=state.scope;if(!scope||!state.doc)return[];
   return visiblePreventiveProposals(detectCalendarOverlapProposals(candidates,scope,now,state.doc),state.doc as PreventiveDecisionDocument);
 },[candidates,state.scope?.userId,state.scope?.context,state.doc,now]);
 const preventiveUnassessed=useMemo(()=>state.scope?findUnassessedCalendarActivities(candidates,state.scope,now,state.doc??undefined):[],
  [candidates,state.scope?.userId,state.scope?.context,now,state.doc]);
 useEffect(()=>{
   const scope=state.scope,doc=state.doc as PreventiveDecisionDocument|null;
   if(!scope||!doc?.preventiveReviews)return;
   const pruned=prunePreventiveRejections(doc,Date.now());if(pruned===doc)return;
   void updateCompletionDocument(scope,()=>state.active(scope),current=>prunePreventiveRejections(current as PreventiveDecisionDocument,Date.now())).catch(()=>{});
 },[state.scope?.userId,state.scope?.context,state.doc]);
 const rejectPreventiveProposal=async(id:string)=>{
   const scope=state.scope;if(!scope||!state.active(scope))throw new Error("La cuenta o el calendario han cambiado.");
   const current=(document=preventiveDocumentRef.current)=>detectCalendarOverlapProposals(preventiveCandidatesRef.current,scope,Date.now(),document??undefined).some(proposal=>proposal.id===id);
   if(!current())throw new Error("El conflicto cambió o caducó. Revisa de nuevo la agenda.");
   await updateCompletionDocument(scope,()=>state.active(scope),doc=>{
     if(!current(doc))throw new Error("El conflicto cambió o caducó. No se ha guardado la decisión.");
     return recordPreventiveRejection(doc as PreventiveDecisionDocument,id,Date.now());
   });
 };
 useEffect(()=>{
   const s=state.scope;if(!s)return;
   setCompletionSource(s,candidates);
   void refreshNativeTaskReminders(s).catch(()=>{if(state.active(s))setFeedback("Alarma no activada");});
   return()=>clearCompletionSource(s);
 },[state.scope?.userId,state.scope?.context,candidates]);
 useEffect(()=>registerActionCompletionRuntime(completionNotificationPolicy),[]);
 useEffect(()=>{
   const tick=()=>{setNow(Date.now());void refreshActiveNativeTaskReminders().catch(()=>{});};const timer=setInterval(tick,30000);
   const app=AppState.addEventListener("change",s=>{if(s==="active")tick();});
   const stop=onCompletionFocus(id=>setSelected(id));
   return()=>{clearInterval(timer);app.remove();stop();};
 },[]);
 useEffect(()=>{setSelected(null);setFeedback("");setBusy(false);},[state.scope?.userId,state.scope?.context]);
 const scopeKey=state.scope?completionStorageKey(state.scope):null;
 const currentWrites=[...writes.current.values()].filter(job=>scopeKey===completionStorageKey(job.scope));
 const jobFor=(entry:CompletionEntry)=>state.scope?writes.current.get(writeKey(state.scope,entry)):undefined;
 const unresolved=state.doc?candidates.filter(e=>awaitingCompletion(e,state.doc!,now) && !jobFor(e)):[];
 const pending=state.doc?candidates.filter(e=>pendingCompletion(e,state.doc!) || jobFor(e)?.phase==="saving" && jobFor(e)?.status==="pending"):[];
 const decide=(entry:CompletionEntry,status:"done"|"pending",explicit = false,currentEntry?:()=>CompletionEntry|undefined):Promise<void>=>{
   const scope=state.scope;if(!scope || !state.active(scope))return Promise.resolve();
   const id=writeKey(scope,entry),previous=writes.current.get(id);
   if(previous?.phase==="saving")return previous.promise!;
   const job:CompletionWrite={id,scope:{...scope},entry:{...entry},status,explicit,currentEntry,at:previous?.at ?? Date.now(),phase:"saving",message:""};
   writes.current.set(id,job);renderWrites(n=>n+1);
   // Capture the task, participant and schedule before any asynchronous work.
   const rows=unresolved.some(row=>row.id===entry.id)?unresolved:pending;
   const index=rows.findIndex(row=>row.id===entry.id);
   if(index>=0)setSelected(rows.length>1?rows[(index+1)%rows.length].id:null);
   job.promise=decideCompletion(job.scope,job.entry,status,()=>state.active(job.scope),job.at,explicit,currentEntry).then(()=>{
     if(writes.current.get(id)===job)writes.current.delete(id);
   }).catch(error=>{
     if(writes.current.get(id)===job){job.phase="failed";job.message=error instanceof Error?error.message:"No se pudo guardar la decisión.";}
   }).finally(()=>{
     renderWrites(n=>n+1);
     // One notification refresh after the current batch drains. It never blocks the next action.
     if(state.active(job.scope) && ![...writes.current.values()].some(other=>sameScope(other.scope,job.scope) && other.phase==="saving")){
       void refreshActiveNativeTaskReminders().catch(()=>{if(state.active(job.scope))setFeedback("Alarma no activada");});
     }
   });
   return job.promise;
 };
 const retryDecision=(id:string)=>{
   const job=writes.current.get(id);
   return job?.phase==="failed" && state.scope && sameScope(job.scope,state.scope)?decide(job.entry,job.status,job.explicit,job.currentEntry):Promise.resolve();
 };
 const isSaving=(entry:CompletionEntry)=>jobFor(entry)?.phase==="saving";
 const failedDecisions=currentWrites.filter(job=>job.phase==="failed");
 const savingCount=currentWrites.filter(job=>job.phase==="saving").length;
 const configure=async(preferences:Partial<CompletionPreferences>,entry?:CompletionEntry,minutes?:number,alerts?:boolean)=>{
   const s=state.scope;if(!s)return;setBusy(true);setFeedback("");
   try{
    if(minutes!==undefined && !positiveMinutes(minutes))throw new Error("Indica un intervalo positivo en horas o minutos.");
    await updateCompletionDocument(s,()=>state.active(s),doc=>{
     const prefs={...doc.preferences,...preferences};
     if(!positiveMinutes(prefs.defaultDurationMinutes)||!positiveMinutes(prefs.reminderMinutes))throw new Error("Indica una duración y un intervalo válidos.");
     const key=entry?completionKey(entry):null,old=key?doc.records[key] || {history:[]}:null;
     return {...doc,preferences:prefs,records:key?{...doc.records,[key]:{...old!,...(minutes!==undefined?{reminderMinutes:minutes,remindAt:Date.now()+minutes*60000}:{}),...(alerts!==undefined?{alerts}:{})}}:doc.records};
    });
    await refreshNativeTaskReminders(s,true);
    if(state.active(s))setFeedback("");
   }catch{if(state.active(s))setFeedback("No se pudo guardar la configuración o activar la alarma.");}
   finally{if(state.active(s))setBusy(false);}
 };
 const discard=async(entry:GoEntry,currentEntry:()=>GoEntry|undefined)=>{
   const scope=state.scope;if(!scope || !state.active(scope))throw new Error("La cuenta o el calendario han cambiado.");
   await discardCompletionEntry(scope,entry,()=>state.active(scope),currentEntry);
   await refreshNativeTaskReminders(scope).catch(()=>{if(state.active(scope))setFeedback("Ficha descartada. Revisa los avisos del teléfono.");});
 };
 const retire=async(entry:GoEntry,currentEntry:()=>GoEntry|undefined)=>{
   const scope=state.scope;if(!scope || !state.active(scope))throw new Error("La cuenta o el calendario han cambiado.");
   await retireCompletionEntry(scope,entry,()=>state.active(scope),currentEntry);
   void refreshNativeTaskReminders(scope).catch(()=>{});
 };
 const isRetired=useCallback((entry:GoEntry)=>!!state.doc && completionRetired(entry,state.doc),[state.doc]);
 const trashEntries=useMemo(()=>state.doc?personalTrashEntries(candidates,state.doc):[],[candidates,state.doc]);
 const isDiscarded=useCallback((entry:GoEntry)=>!!state.doc && completionDiscarded(entry,state.doc),[state.doc]);
 const status=useCallback((e:GoEntry)=>{
   const job=state.scope?writes.current.get(writeKey(state.scope,e)):undefined;
   return job?.phase==="saving"?job.status:state.doc?completionDecision(e,state.doc)?.status:undefined;
 },[state.doc,scopeKey,writeRevision]);
 return {...state,now,candidates,unresolved,pending,selected,setSelected,decide,discard,retire,isRetired,trashEntries,isDiscarded,configure,status,alarmStatus,busy,feedback,isSaving,savingCount,failedDecisions,retryDecision,
  preventiveProposals,preventiveUnassessed,rejectPreventiveProposal};
}
