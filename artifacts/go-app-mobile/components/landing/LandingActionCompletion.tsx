import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import { GoPageTurnFrame, useGoPageTurn } from "./GoPageTurn";
import React,{useEffect,useState,useRef} from "react";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {PanResponder, KeyboardAvoidingView, PixelRatio, Platform, ScrollView, Switch, Text, TextInput, TouchableOpacity, View} from "react-native";
import type {useActionCompletion} from "@/hooks/useActionCompletion";
import type {CompletionEntry} from "@/lib/goActionCompletion";
import {GoCloseButton} from "@/components/ui/GoCloseButton";
import {GoPressable} from "@/components/ui/GoPressable";
import {completionKey} from "@/lib/goActionCompletion";
import type {PreventiveCalendarProposal} from "@/lib/goPreventiveActions";
import {GO_DONE_ACTION_GREEN,GO_FOLLOW_UP_UNSELECTED_FINISH,GO_PENDING_ACTION_YELLOW,GO_PENDING_ACTION_TEXT_SHADOW} from "@/constants/colors";
type Model=ReturnType<typeof useActionCompletion>;
export type CompletionFrame={x:number;y:number;width:number;height:number};
/** Clear separation from the rendered global outline, independent of text and UI scale. */
export const LANDING_COMPLETION_PANEL_GAP=16;
/** Horizontal free header lane; vertical placement belongs to the actual panel, not a cached height. */
export function completionPanelFrame(input:{panelX:number;panelWidth:number;width:number;left:number;right:number;edgeWidth:number;controls:readonly CompletionFrame[]}):CompletionFrame{
 const left=input.left+input.edgeWidth,right=input.width-input.right-input.edgeWidth;
 let lanes=[{left,right}];
 for(const control of input.controls){
  const start=control.x-8,end=control.x+control.width+8;
  lanes=lanes.flatMap(lane=>end<=lane.left || start>=lane.right?[lane]:[
   {left:lane.left,right:Math.min(lane.right,start)},{left:Math.max(lane.left,end),right:lane.right},
  ].filter(part=>part.right-part.left>=44));
 }
 const overlap=(lane:{left:number;right:number})=>Math.max(0,Math.min(lane.right,input.panelX+input.panelWidth)-Math.max(lane.left,input.panelX));
 const lane=lanes.sort((a,b)=>overlap(b)-overlap(a)||(b.right-b.left)-(a.right-a.left))[0] ?? {left,right};
 const width=Math.min(input.panelWidth,Math.max(44,lane.right-lane.left));
 const x=Math.max(lane.left,Math.min(input.panelX+(input.panelWidth-width)/2,lane.right-width));
 return {x:x-input.panelX,y:0,width,height:44};
}
export function completionFrame(input:{width:number;safeTop:number;commandsTop:number;openHeight:number;open:boolean;left:number;right:number;header?:CompletionFrame}):CompletionFrame{
 const x=Math.max(18,input.left+18),width=Math.max(44,input.width-x-Math.max(18,input.right+18));
 const floor=Math.max(input.safeTop,input.commandsTop-8-(input.open?input.openHeight:0));
 const available=Math.max(0,floor-input.safeTop),height=Math.min(available,280);
 // An exceptionally tall open card may consume the information area. Reuse only
 // an independently measured free header lane; never overlap or resize that card.
 if(height<44 && input.header)return {...input.header,height:44};
 return {x,y:input.open?input.safeTop:floor-height,width,height};
}
/** Only the decision area adapts to large text; the surrounding Landing geometry stays fixed. */
export function completionDecisionLayout(width:number,fontScale=1){
 const columns=3,gap=Math.max(0,Math.min(8,(width-132)/2));
 return {columns,gap,side:Math.max(44,(width-gap*2)/columns),height:Math.max(48,Math.round(48*Math.min(1.5,Math.max(1,fontScale))))};
}
/** This is a separate absolute information layer. It never participates in orbital/card layout. */
export function LandingActionCompletion({model,frame,onPropose,onPendingList,onAskAi,lang="es",availableWidth,anchorAbove=false,onCompactHeight,visible}:{
 visible?:boolean;
 model:Model;frame:CompletionFrame;onPropose:(e:CompletionEntry)=>boolean|void;onPendingList:()=>void;onAskAi?:(proposal:PreventiveCalendarProposal)=>void;lang?:string;availableWidth?:number;anchorAbove?:boolean;onCompactHeight?:(height:number)=>void;
}){
 const insets=useSafeAreaInsets();
 const [tab,setTab]=useState<"unresolved"|"pending">("unresolved"),[settings,setSettings]=useState(false),[expanded,setExpanded]=useState(false);
 const proposalAfterDismiss=useRef<CompletionEntry|null>(null);
 const [inlineContentHeight,setInlineContentHeight]=useState(0);
 const [hours,setHours]=useState("24"),[actionHours,setActionHours]=useState("24"),[duration,setDuration]=useState("60");
 const [preventiveError,setPreventiveError]=useState("");
 const preventive=model.preventiveProposals??[];
 const unassessed=model.preventiveUnassessed??[];
 const en=lang==="en",label=(es:string,english:string)=>en?english:es;
 const rows=tab==="pending"?model.pending:model.unresolved;
 const index=Math.max(0,rows.findIndex(e=>e.id===model.selected)),entry=rows[index];
 useEffect(()=>{if(!model.unresolved.length && model.pending.length)setTab("pending");},[model.unresolved.length,model.pending.length]);
 useEffect(()=>{if(model.selected && model.pending.some(e=>e.id===model.selected))setTab("pending");},[model.selected]);
 useEffect(()=>{if(model.doc){setDuration(String(model.doc.preferences.defaultDurationMinutes));setHours(String(model.doc.preferences.reminderMinutes/60));}},[model.doc?.preferences]);
 useEffect(()=>{if(entry && model.doc)setActionHours(String((model.doc.records[completionKey(entry)]?.reminderMinutes ?? model.doc.preferences.reminderMinutes)/60));},[entry?.id,model.doc]);
 const navigationRef=useRef({rows,index,select:model.setSelected});navigationRef.current={rows,index,select:model.setSelected};
 const compact=visible === undefined && (anchorAbove || frame.height<180);
 const pageTurn=useGoPageTurn({threshold:20,state:()=>({index:navigationRef.current.index,total:navigationRef.current.rows.length,
  key:(model.scope?.userId??"")+":"+(model.scope?.context??"")+":"+tab+":"+navigationRef.current.rows.map(row=>row.id).join("|"),enabled:visible!==false&&!!model.doc&&!!model.scope&&(!compact||expanded)}),
  select:next=>{const n=navigationRef.current;if(n.rows[next])n.select(n.rows[next].id);}});
 const [swipe]=useState(()=>PanResponder?.create?.({
  onMoveShouldSetPanResponder:(_e,g)=>navigationRef.current.rows.length>1&&Math.abs(g.dx)>8&&Math.abs(g.dx)>Math.abs(g.dy)*1.4,
  onPanResponderGrant:()=>pageTurn.begin(),onPanResponderMove:(_e,g)=>pageTurn.move(g.dx),
  onPanResponderRelease:(_e,g)=>pageTurn.finish(g.dx),onPanResponderTerminate:()=>pageTurn.cancel(),
 }));
 if(visible===false)return null;
 const document=model.doc;
 const position=anchorAbove?{bottom:"100%" as const,marginBottom:LANDING_COMPLETION_PANEL_GAP}:{top:frame.y};
 if(model.scope && model.error && !document)return <View pointerEvents="box-none" onLayout={event=>{if(anchorAbove)onCompactHeight?.(event.nativeEvent.layout.height);}} style={{position:"absolute",left:frame.x,...position,width:frame.width,zIndex:90}}>
  <Text accessibilityLiveRegion="polite" style={{color:"#facc15",fontSize:12}}>{label("No se pudieron leer las confirmaciones. No se ha modificado ningún dato.","Confirmations could not be read. No data has been changed.")}</Text>
 </View>;
 if(!document || !model.scope || !model.unresolved.length && !model.pending.length && !model.savingCount && !model.failedDecisions?.length && !preventive.length && !unassessed.length)return null;
 const fontScale=Math.max(1,PixelRatio?.getFontScale?.() ?? 1);
 const modalPadding=Math.max(18,insets.left,insets.right);
 const modalWidth=(availableWidth ?? frame.width)+insets.left+insets.right-modalPadding*2;
 const {side,gap:decisionGap,height:decisionHeight}=completionDecisionLayout(expanded?modalWidth-26:frame.width-18,fontScale);
 const card={backgroundColor:"#0e1624",borderColor:"rgba(251,146,60,0.48)",borderWidth:1,borderRadius:18};
 const button={minHeight:44,paddingHorizontal:8,justifyContent:"center" as const,flexShrink:1};
 const text={color:"#ffffff",fontSize:12,fontWeight:"700" as const};
 const controls=(showSettings=false)=> <GoPageTurnFrame turn={pageTurn} motionActive={expanded ? showSettings : !showSettings} testID="action-completion-controls" {...swipe?.panHandlers} style={{gap:6}}>
  <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:4}}>
   <TouchableOpacity style={button} onPress={()=>setTab("unresolved")}><Text style={{...text,color:tab==="unresolved"?"#ffffff":"#aeb7c6"}}>{label("Por confirmar","To confirm")} · {model.unresolved.length}</Text></TouchableOpacity>
   <TouchableOpacity style={button} onPress={()=>setTab("pending")}><Text style={{...text,color:tab==="pending"?"#facc15":"#aeb7c6"}}>{label("Pendientes","Pending")} · {model.pending.length}</Text></TouchableOpacity>
   <View testID="completion-pagination" style={{flexDirection:"row",alignItems:"center"}}>
    <Text testID="completion-counter" accessibilityLabel={(index+1)+" / "+rows.length} style={{color:"#fff",fontSize:11}}>{index+1}º</Text>
    <TouchableOpacity accessibilityLabel={label("Acción anterior","Previous action")} disabled={index===0} onPress={()=>model.setSelected(rows[index-1].id)} style={{minHeight:44,width:22,alignItems:"center",justifyContent:"center",opacity:index===0?0.3:1}}><Text style={text}>‹</Text></TouchableOpacity>
    <TouchableOpacity accessibilityLabel={label("Acción siguiente","Next action")} disabled={index>=rows.length-1} onPress={()=>model.setSelected(rows[index+1].id)} style={{minHeight:44,width:22,alignItems:"center",justifyContent:"center",opacity:index>=rows.length-1?0.3:1}}><Text style={text}>›</Text></TouchableOpacity>
   </View>
  </View>
  {!!preventive.length&&<View testID="preventive-proposal-list" style={{gap:7,padding:8,borderRadius:12,borderWidth:1,borderColor:"rgba(250,204,21,0.55)",backgroundColor:"rgba(120,83,10,0.16)"}}>
   <Text style={{...text,color:"#fde68a",fontSize:12}}>{label("AVISO PREVENTIVO · ","PREVENTIVE ALERT · ")}{preventive.length}</Text>
   {preventive.map(proposal=><View key={proposal.id} testID="preventive-proposal" style={{gap:5,paddingVertical:5,borderTopWidth:1,borderColor:"rgba(250,204,21,0.2)"}}>
    <Text style={{...text,fontSize:13}}>{proposal.affectedEntry.notes||proposal.affectedEntry.intentLabel||label("Actividad","Activity")}</Text>
    <Text style={{color:"#e5e7eb",fontSize:12,lineHeight:17}}>{proposal.reason} {label("Dato exacto de Agenda GO, revisado ahora.","Exact GO Calendar fact, checked now.")}</Text>
    <Text style={{color:"#cbd5e1",fontSize:11,lineHeight:16}}>{proposal.consequence} {label("El desplazamiento no se estima sin ruta y modo autorizados.","Travel is not estimated without an authorized route and mode.")}</Text>
    <Text style={{color:"#cbd5e1",fontSize:11,lineHeight:16}}>{label("Alternativa: revisar el horario habitual; no se cambia nada hasta confirmar.","Alternative: review the existing schedule; nothing changes until confirmed.")}</Text>
    <Text style={{color:"#94a3b8",fontSize:10}}>{label("Fuente: Agenda GO · válido hasta que empiece la actividad · se recalcula al cambiar el horario.","Source: GO Calendar · valid until the activity starts · recalculated when the schedule changes.")}</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
     <GoPressable testID="preventive-review-change" accessibilityRole="button" accessibilityLabel={label("Revisar cambio de horario","Review schedule change")}
      style={{...button,minHeight:44,borderRadius:9,borderWidth:1,borderColor:"#f59e0b",backgroundColor:"rgba(245,158,11,0.18)"}}
      onPress={()=>{if(expanded&&Platform.OS==="ios"){proposalAfterDismiss.current=proposal.affectedEntry;setExpanded(false);}
       else if(onPropose(proposal.affectedEntry)!==false)setExpanded(false);}}>
      <Text style={{...text,color:"#fde68a"}}>{label("Revisar cambio","Review change")}</Text>
     </GoPressable>
     {onAskAi&&<GoPressable testID="preventive-ask-ai" accessibilityRole="button" accessibilityLabel={label("Pedir alternativa a GO IA","Ask GO AI for an alternative")}
      style={{...button,minHeight:44,borderRadius:9,borderWidth:1,borderColor:"#60a5fa"}} onPress={()=>onAskAi(proposal)}>
      <Text style={text}>{label("Pedir alternativa","Ask for an alternative")}</Text>
     </GoPressable>}
     <GoPressable testID="preventive-reject" accessibilityRole="button" accessibilityLabel={label("No volver a sugerir este conflicto","Do not suggest this conflict again")}
      style={{...button,minHeight:44,borderRadius:9,borderWidth:1,borderColor:"#64748b"}}
      onPress={()=>model.rejectPreventiveProposal(proposal.id)} onActionError={error=>setPreventiveError(error instanceof Error?error.message:label("No se guardó la decisión. Reintenta.","The decision was not saved. Retry."))}>
      <Text style={text}>{label("No sugerir","Dismiss")}</Text>
     </GoPressable>
    </View>
   </View>)}
   {!!preventiveError&&<Text accessibilityLiveRegion="polite" style={{color:"#facc15",fontSize:12}}>{preventiveError}</Text>}
  </View>}
  {!!unassessed.length&&<Text testID="preventive-unassessed" accessibilityLiveRegion="polite" style={{color:"#fde68a",fontSize:11,lineHeight:16}}>
   {label("Sin comprobar ","Not checked ")}{unassessed.length}{label(" actividad(es): falta duración u hora final guardada. No se estiman."," activity/activities: stored duration or end time is missing. No estimate was made.")}
  </Text>}
  {entry?<><View key={entry.id} testID="completion-action-details" style={{gap:4,flexShrink:0}}>
    <Text testID="completion-action-identity" style={{...text,fontSize:13,lineHeight:18}}>{entry.notes || entry.intentLabel || label("Acción","Action")}{entry.contactName?" · "+entry.contactName:""}</Text>
    <Text style={{color:"#cbd5e1",fontSize:12,lineHeight:17}}>{entry.dateISO} · {entry.time}{entry.professionalName?" · "+entry.professionalName:""}</Text>
   </View>
   <View style={{flexDirection:"row",justifyContent:"space-between",gap:decisionGap}}>
    {([{status:"change",color:"#FF8C00",background:"#FF8C00",ink:"#ffffff",es:"PROPONER\nCAMBIO",en:"PROPOSE\nCHANGE"}, {status:"pending",color:"#f2ce6c",background:GO_PENDING_ACTION_YELLOW,ink:"#ffffff",es:"PENDIENTE",en:"PENDING"}, {status:"done",color:"#43b77a",background:GO_DONE_ACTION_GREEN,ink:"#ffffff",es:"REALIZADO",en:"DONE"}] as const).map(action=>{const followUp=model.status?.(entry),selected=action.status!=="change"&&followUp===action.status,inactive=action.status!=="change"&&!selected;return <TouchableOpacity key={action.status}
      accessibilityRole="button" accessibilityLabel={(en?action.en:action.es).replace("\n"," ")} disabled={model.isSaving?.(entry) ?? false}
      onPress={()=>{if(action.status==="change"){
        if(proposalAfterDismiss.current)return;
        // iOS cannot present the next native flow while this modal is dismissing.
        if(expanded && Platform.OS==="ios"){proposalAfterDismiss.current=entry;setExpanded(false);}
        else if(onPropose(entry)!==false)setExpanded(false);
      }else void model.decide(entry,action.status);}}
      style={{width:side,height:decisionHeight,minWidth:44,minHeight:44,borderRadius:14,borderWidth:selected?1.5:1,borderColor:selected?"#ffffff":action.color,
       backgroundColor:action.background,alignItems:"center",justifyContent:"center",padding:4,opacity:model.isSaving?.(entry)?0.45:1}}>
      {inactive&&<View pointerEvents="none" accessible={false} style={{...GO_FOLLOW_UP_UNSELECTED_FINISH,borderRadius:13}}/>}
      <Text numberOfLines={action.status==="change"?2:1} adjustsFontSizeToFit minimumFontScale={0.85} style={{width:"100%",maxWidth:"100%",color:action.ink,fontSize:12,fontWeight:"700",textAlign:"center",...(action.status==="pending"||action.status==="change"?GO_PENDING_ACTION_TEXT_SHADOW:{})}}>{en?action.en:action.es}</Text>
     </TouchableOpacity>})}
   </View>

  </>:<Text style={text}>{label("No hay acciones en este grupo.","No actions in this group.")}</Text>}
  <View style={{flexDirection:"row",justifyContent:"space-between"}}>
   <TouchableOpacity style={button} onPress={()=>{if(visible!==undefined){setSettings(true);setExpanded(true);}else{setSettings(!settings);if(compact)setExpanded(true);}}}><Text style={text}>{label("Recordatorios y duración","Reminders and duration")}</Text></TouchableOpacity>
   <TouchableOpacity style={button} onPress={()=>{setExpanded(false);onPendingList();}}><Text style={text}>{label("Ver listado","Open list")}</Text></TouchableOpacity>
  </View>
  {settings && (showSettings || visible===undefined) && <View style={{gap:8}}>
   <Text style={text}>{label("Siguiente aviso para esta acción","Next reminder for this action")}</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{[1,2,17,24].map(h=><TouchableOpacity key={h} style={{...button,borderWidth:1,borderColor:"#64748b",borderRadius:8}} onPress={()=>{if(entry)void model.configure({},entry,h*60);}}><Text style={text}>{h}h</Text></TouchableOpacity>)}</View>
   {!!entry&&<>
    <Text style={text}>{label("Siguiente aviso de esta acción (horas; admite decimales)","Next reminder for this action (hours; decimals allowed)")}</Text>
    <TextInput value={actionHours} onChangeText={setActionHours} keyboardType="decimal-pad" accessibilityLabel={label("Siguiente aviso en horas","Next reminder in hours")} style={{color:"#ffffff",borderWidth:1,borderColor:"#64748b",borderRadius:8,minHeight:44,padding:8}}/>
   </>}
   <Text style={text}>{label("Intervalo por defecto (horas; admite decimales)","Default interval (hours; decimals allowed)")}</Text>
   <TextInput value={hours} onChangeText={setHours} keyboardType="decimal-pad" accessibilityLabel={label("Intervalo de recordatorio en horas","Reminder interval in hours")} style={{color:"#ffffff",borderWidth:1,borderColor:"#64748b",borderRadius:8,minHeight:44,padding:8}}/>
   <Text style={text}>{label("Duración predeterminada sin duración (minutos)","Default unscheduled duration (minutes)")}</Text>
   <TextInput value={duration} onChangeText={setDuration} keyboardType="decimal-pad" accessibilityLabel={label("Duración predeterminada en minutos","Default duration in minutes")} style={{color:"#ffffff",borderWidth:1,borderColor:"#64748b",borderRadius:8,minHeight:44,padding:8}}/>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={text}>{label("Avisar de acciones PENDIENTES","Remind me about PENDING actions")}</Text><Switch value={document.preferences.pendingAlerts} onValueChange={pendingAlerts=>void model.configure({pendingAlerts})}/></View>
   {entry&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={text}>{label("Avisos de esta acción","Reminders for this action")}</Text><Switch value={document.records[completionKey(entry)]?.alerts!==false} onValueChange={alerts=>void model.configure({},entry,undefined,alerts)}/></View>}
   <TouchableOpacity disabled={model.busy} style={{...button,borderWidth:1,borderColor:"#ffffff",borderRadius:8}} onPress={()=>void model.configure({defaultDurationMinutes:Number(duration.replace(",",".")),reminderMinutes:Number(hours.replace(",","."))*60},entry,Number(actionHours.replace(",","."))*60)}><Text style={text}>{label("GUARDAR","SAVE")}</Text></TouchableOpacity>
   {!!entry && !!document.records[completionKey(entry)]?.history.length && <View style={{gap:4}}>
    <Text style={text}>{label("Historial personal","Your response history")}</Text>
    {document.records[completionKey(entry)].history.map((d,i)=><Text key={i} style={{color:"#cbd5e1",fontSize:11}}>
     {new Date(d.at).toLocaleString(en?"en-GB":"es-ES")} · {d.status==="done"?label("REALIZADO","DONE"):label("PENDIENTE","PENDING")}
    </Text>)}
   </View>}
  </View>}
  {!!model.savingCount&&<Text testID="completion-saving" accessibilityLiveRegion="polite" style={{color:"#cbd5e1",fontSize:12}}>{label("Guardando decisiones: ","Saving decisions: ")}{model.savingCount}</Text>}
  {!!model.failedDecisions?.length&&<View testID="completion-write-errors" style={{gap:6}}>
   {model.failedDecisions.map(failure=><View key={failure.id} style={{gap:4}}>
    <Text accessibilityLiveRegion="polite" style={{color:"#facc15",fontSize:12}}>{label("No se guardó: ","Not saved: ")}{failure.entry.notes || failure.entry.intentLabel || failure.entry.id}{" · "}{failure.entry.dateISO}{" · "}{failure.entry.time}{" · "}{failure.status==="done"?label("REALIZADO","DONE"):label("PENDIENTE","PENDING")}{". "}{failure.message}</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label("Reintentar guardado de ","Retry saving ")+(failure.entry.notes || failure.entry.intentLabel || failure.entry.id)} style={button} onPress={()=>void model.retryDecision(failure.id)}><Text style={text}>{label("Reintentar guardado","Retry save")}</Text></TouchableOpacity>
   </View>)}
  </View>}
  {!!entry&&<Text testID="completion-alarm-status" accessibilityLiveRegion="polite" style={{color:"#cbd5e1",fontSize:12}}>{model.alarmStatus?.(entry) ?? "Alarma no activada"}</Text>}
  {!!model.error&&<Text accessibilityLiveRegion="polite" style={{color:"#facc15",fontSize:12}}>{model.error}</Text>}
  {!!model.feedback&&<Text accessibilityLiveRegion="polite" style={{color:"#facc15",fontSize:12}}>{model.feedback}</Text>}
 </GoPageTurnFrame>;
 return <>
  <View testID="landing-action-completion" pointerEvents="box-none" onLayout={event=>{if(anchorAbove)onCompactHeight?.(event.nativeEvent.layout.height);}} style={{position:"absolute",left:frame.x,...position,width:frame.width,...(anchorAbove?{minHeight:44}:{height:Math.max(0,frame.height),justifyContent:"flex-end"}),zIndex:90}}>
   {compact?<TouchableOpacity accessibilityRole="button" style={{...button,minHeight:44,backgroundColor:"#141b29",borderColor:"#fb923c",borderWidth:1,borderRadius:12}}
     onPress={()=>setExpanded(true)}><Text style={text}>{label("Centro de acciones","Action center")} · {model.unresolved.length+model.pending.length+preventive.length}</Text></TouchableOpacity>
    :<ScrollView testID="completion-inline-card" bounces={false} nestedScrollEnabled scrollEnabled={inlineContentHeight>frame.height+0.5} showsVerticalScrollIndicator={inlineContentHeight>frame.height+0.5} onContentSizeChange={(_width,height)=>setInlineContentHeight(old=>old===height?old:height)} style={{...card,maxHeight:frame.height,flexGrow:0}} contentContainerStyle={{padding:8}}>{controls()}</ScrollView>}
  </View>
  <Modal transparent visible={expanded} animationType="fade" onRequestClose={()=>setExpanded(false)} onDismiss={()=>{
    const entry=proposalAfterDismiss.current;proposalAfterDismiss.current=null;
    if(entry && onPropose(entry)===false)setExpanded(true);
  }}>
   <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,backgroundColor:"rgba(0,0,0,0.6)",justifyContent:"center",paddingHorizontal:modalPadding,paddingTop:insets.top+8,paddingBottom:insets.bottom+8}}>
    <View testID="completion-expanded-card" style={{...card,padding:12,height:"100%",maxHeight:520,gap:8}}>
     <GoCloseButton level="panel" accessibilityLabel={label("Cerrar confirmación","Close confirmation")} onPress={()=>setExpanded(false)}/>
     <ScrollView style={{flexGrow:0,flexShrink:1,minHeight:0}} keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{paddingBottom:12}}>{controls(true)}</ScrollView>
    </View>
   </KeyboardAvoidingView>
  </Modal>
 </>;
}
