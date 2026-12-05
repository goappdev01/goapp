import React, { useState } from "react";
import { View, Text, Switch, TextInput, TouchableOpacity } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { BoardCard } from "@workspace/api-zod";
import { reminderTaskInstant } from "@/lib/goTaskReminders";
import type { GoEntry } from "@/components/AgendaOperativa";
import { BoardInstructionReview } from "./BoardInstructionReview";
export function BoardTaskExtras({ card, owner, onChange, uuid }: { card: BoardCard; owner: string; onChange: (card: BoardCard) => void; uuid: () => string }) {
  const [instructions,setInstructions]=useState(""),[notice,setNotice]=useState("");
  const [result,setResult]=useState(""),[commit,setCommit]=useState("");
  const development=card.development;
  const field=(label:string,value:string,change:(s:string)=>void,multiline=false)=><View style={{gap:5}}><Text style={{color:"#bdcbe1"}}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} multiline={multiline} style={{color:"white",borderColor:"#5b6b86",borderWidth:1,borderRadius:12,padding:10,minHeight:multiline?100:46,textAlignVertical:multiline?"top":"center"}}/></View>;
  const button=(label:string,fn:()=>void)=><TouchableOpacity accessibilityRole="button" onPress={fn} style={{minHeight:44,padding:12,borderWidth:1,borderColor:"#5b6b86",borderRadius:12}}><Text style={{color:"#fff"}}>{label}</Text></TouchableOpacity>;
  return <View style={{gap:12}}>
    <Text style={{color:"#fff",fontWeight:"700"}}>Avisos optativos</Text>
    <View style={{flexDirection:"row",alignItems:"center",gap:8}}><Text style={{color:"#bdcbe1",flex:1}}>Avisarme en este dispositivo (necesita fecha y hora)</Text>
      <Switch accessibilityLabel="Activar recordatorio de esta tarea" value={card.entry.notificationsEnabled===true} disabled={!card.entry.dateISO||!card.entry.time}
        onValueChange={enabled=>onChange({...card,entry:{...card.entry,notificationsEnabled:enabled,reminders:enabled&&!(card.entry.reminders?.length)?[15]:(card.entry.reminders||[])}})}/></View>
    {card.entry.notificationsEnabled===true&&<>
      <Text style={{color:"#bdcbe1"}}>Anticipación: {(card.entry.reminders||[]).join(", ")} minutos. Se respetan el modo de alerta y descanso de GO. No se promete entrega remota.</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{[5,15,30,60].map(minutes=><React.Fragment key={minutes}>{button(`${minutes} min`,()=>onChange({...card,entry:{...card.entry,reminders:[minutes],snoozeUntil:undefined}}))}</React.Fragment>)}</View>
      {button("Posponer aviso 10 minutos",()=>{try{const at=reminderTaskInstant(card.entry as GoEntry)-(card.entry.reminders?.[0]||15)*60000;
        onChange({...card,entry:{...card.entry,snoozeUntil:Math.max(Date.now(),at,card.entry.snoozeUntil||0)+10*60000}});
      }catch(e){setNotice((e as Error).message);}})}
      {button("Cancelar aviso",()=>onChange({...card,entry:{...card.entry,notificationsEnabled:false,reminders:[],snoozeUntil:undefined}}))}
    </>}
    <View style={{flexDirection:"row",alignItems:"center",gap:8}}><Text style={{color:"#fff",fontWeight:"700",flex:1}}>Ficha de desarrollo (opcional)</Text><Switch accessibilityLabel="Añadir metadatos de desarrollo" value={!!development} onValueChange={enabled=>onChange({...card,development:enabled?{repository:"",branch:"",agent:"",state:"draft",versions:[],receipts:[]}:undefined})}/></View>
    {!!development&&<>
      <Text style={{color:"#bdcbe1"}}>Solo documentación y copia manual. Cambiar de columna o completar no ejecuta código, push, despliegues ni fábrica. No existe envío conectado a Codex.</Text>
      {field("Repositorio",development.repository,repository=>onChange({...card,development:{...development,repository}}))}
      {field("Rama",development.branch,branch=>onChange({...card,development:{...development,branch}}))}
      {field("Agente",development.agent,agent=>onChange({...card,development:{...development,agent}}))}
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["draft","review","approved","in_progress","done"] as const).map(state=><React.Fragment key={state}>{button((development.state===state?"✓ ":"")+({draft:"Borrador",review:"Revisión",approved:"Aprobada",in_progress:"En curso",done:"Terminada"})[state],()=>onChange({...card,development:{...development,state}}))}</React.Fragment>)}</View>
      {field("Nueva versión de instrucciones",instructions,setInstructions,true)}
      {button("Guardar versión en la ficha",()=>{if(!instructions.trim())return;onChange({...card,development:{...development,versions:[...development.versions,{id:uuid(),instructions:instructions.trim(),author:owner,at:Date.now()}]}});setInstructions("");})}
      {development.versions.map((version,i)=><View key={version.id} style={{gap:6}}><Text style={{color:"#bdcbe1"}}>Versión {i+1} · {new Date(version.at).toLocaleString()}</Text><Text selectable style={{color:"#fff"}}>{version.instructions}</Text>
        {button("Copiar versión "+(i+1),()=>{void Clipboard.setStringAsync(version.instructions).then(()=>setNotice("Copiada al portapapeles; no enviada ni ejecutada.")).catch(()=>setNotice("No se pudo copiar."));})}
        <BoardInstructionReview owner={owner} instructions={version.instructions} />
      </View>)}
      {!!development.versions.length&&<>
        {field("Resultado manual (no confirma envío ni ejecución desde GO)",result,setResult,true)}
        {field("Commit de referencia (opcional)",commit,setCommit)}
        {button("Anotar resultado manual",()=>{if(!result.trim())return;onChange({...card,development:{...development,receipts:[...development.receipts,{at:Date.now(),author:owner,versionId:development.versions.at(-1)!.id,agent:development.agent,branch:development.branch,result:result.trim(),commit:commit.trim()}]}});setResult("");setCommit("");})}
        {development.receipts.map((r,i)=><Text key={i} style={{color:"#bdcbe1"}}>Registro manual · {new Date(r.at).toLocaleString()} · {r.agent} · {r.branch}{"\n"}{r.result}{r.commit?`\nCommit: ${r.commit}`:""}</Text>)}
      </>}
    </>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:"#ffe0a5"}}>{notice}</Text>}
  </View>;
}
