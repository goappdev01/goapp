import React,{useEffect,useMemo,useRef,useState} from "react";
import {Text,TextInput,View} from "react-native";
import {Feather} from "@expo/vector-icons";
import {GoPressable} from "@/components/ui/GoPressable";
import {GoNoteDatePicker} from "@/components/notes/GoNoteDatePicker";
import {useBookingVoice} from "@/hooks/useBookingVoice";
import {createDeviceSpeechRecognition} from "@/lib/deviceSpeechRecognition";
import {prepareGoNote} from "@/lib/goNotePreparation";
import {useLanguage} from "@/contexts/LanguageContext";
export type GoReminderDraft={title:string;content:string;dateISO:string;time:string};
/** Fields for the EXISTING reminder sheet. Preparing never saves a note or schedules a notification. */
export function GoReminderFields({visible,identity,draft,onChange,onOpenClock,onOpenAi}:{visible:boolean;identity:string;draft:GoReminderDraft;onChange:(draft:GoReminderDraft)=>void;onOpenClock:()=>void;onOpenAi:()=>void}){
 const {locale}=useLanguage(),[request,setRequest]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[dates,setDates]=useState(false),[timeChoices,setTimeChoices]=useState<string[]>([]);
 const current=useRef({visible,identity,draft,onChange});current.current={visible,identity,draft,onChange};const sequence=useRef(0);
 const localRecognition=useMemo(()=>createDeviceSpeechRecognition(locale),[locale]);
 const prepare=async(text:string)=>{if(!text.trim()||busy)return;const epoch=++sequence.current,owner=identity,base=JSON.stringify(current.current.draft);setBusy(true);setError("");try{
   const {patch,timeChoices=[]}=await prepareGoNote(text,{localOnly:true});
   if(epoch!==sequence.current||!current.current.visible||current.current.identity!==owner)return;
   if(JSON.stringify(current.current.draft)!==base){setError("Conservamos tus cambios manuales. Revisa los campos antes de confirmar.");return;}
   setTimeChoices(timeChoices);const d=current.current.draft;current.current.onChange({...d,title:patch.title||d.title||text,content:patch.content||text,dateISO:patch.dateISO||d.dateISO,time:patch.time||d.time});
  }catch{if(epoch===sequence.current)setError("No se pudo preparar el recordatorio. Puedes completar los campos.");}finally{if(epoch===sequence.current)setBusy(false);}};
 const voice=useBookingVoice(text=>{if(!current.current.visible)return;setRequest(text);void prepare(text);},{localRecognition});
 useEffect(()=>{sequence.current++;voice.abort();setBusy(false);setDates(false);setRequest("");setError("");setTimeChoices([]);return()=>{sequence.current++;voice.abort();};},[visible,identity]);
 const field={color:"#fff",minHeight:44,borderWidth:1,borderColor:"#737b89",borderRadius:12,padding:10} as const;
 return <View testID="go-reminder-fields" style={{gap:8}}>
  <View style={{flexDirection:"row",gap:8,alignItems:"center"}}><TextInput testID="reminder-request" accessibilityLabel="Pídelo a GO" placeholder="Recuérdame mañana a las diez…" placeholderTextColor="#adb4bf" value={request} onChangeText={setRequest} style={{...field,flex:1}} multiline/>
   <GoPressable testID="reminder-voice" accessibilityRole="button" accessibilityLabel={voice.status==="listening"?"Terminar dictado":"Hablar con GO"} onPress={()=>voice.status==="listening"?voice.stop():voice.start()} style={{width:56,height:56,borderRadius:28,backgroundColor:"#facc15",alignItems:"center",justifyContent:"center"}}><Feather name={voice.status==="listening"?"square":"mic"} size={26} color="#111827"/></GoPressable></View>
  {!!voice.error&&<Text accessibilityRole="alert" style={{color:"#fde68a"}}>{voice.error.includes("Expo Go")?"En Expo Go usa el dictado del teclado. El dictado directo requiere la app nativa.":voice.error}</Text>}
  {!!voice.transcript&&<Text style={{color:"#fff"}}>{voice.transcript}</Text>}
  <GoPressable testID="reminder-prepare" accessibilityRole="button" onPress={()=>prepare(request)} busy={busy} style={{minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fde047",fontWeight:"700"}}>Preparar con GO</Text></GoPressable>
  {!!timeChoices.length&&<View><Text style={{color:"#fde68a"}}>Elige la hora:</Text><View style={{flexDirection:"row",gap:8}}>{timeChoices.map(time=><GoPressable key={time} testID={"reminder-time-choice-"+time} accessibilityRole="button" onPress={()=>{onChange({...draft,time});setTimeChoices([]);}} style={{...field,flex:1,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fff"}}>{time}</Text></GoPressable>)}</View></View>}
  <TextInput testID="reminder-title" accessibilityLabel="Título del recordatorio" placeholder="Título" placeholderTextColor="#adb4bf" value={draft.title} onChangeText={title=>onChange({...draft,title})} maxLength={200} style={field}/>
  <TextInput testID="reminder-content" accessibilityLabel="Contenido del recordatorio" placeholder="Contenido" placeholderTextColor="#adb4bf" value={draft.content} onChangeText={content=>onChange({...draft,content})} maxLength={4000} multiline style={field}/>
  <View style={{flexDirection:"row",gap:8}}><GoPressable testID="reminder-date" accessibilityRole="button" onPress={()=>setDates(v=>!v)} style={{...field,flex:1,justifyContent:"center"}}><Text style={{color:"#fff"}}>{draft.dateISO||"Fecha"}</Text></GoPressable>
   <GoPressable testID="reminder-time" accessibilityRole="button" onPress={onOpenClock} style={{...field,flex:1,justifyContent:"center"}}><Text style={{color:"#fff"}}>{draft.time||"Hora"}</Text></GoPressable></View>
  {dates&&<View style={{height:310}}><GoNoteDatePicker compact value={draft.dateISO} onChange={dateISO=>{onChange({...draft,dateISO});setDates(false);}}/></View>}
  {!!error&&<Text accessibilityRole="alert" style={{color:"#fca5a5"}}>{error}</Text>}
  <GoPressable testID="go-reminder-ai" accessibilityRole="button" onPress={()=>{if(voice.status!=="idle")voice.abort();onOpenAi();}} style={{minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fde047",fontWeight:"700"}}>GO IA</Text></GoPressable>
 </View>;
}
