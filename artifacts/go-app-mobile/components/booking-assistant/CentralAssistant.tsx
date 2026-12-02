import React,{useEffect,useMemo,useReducer,useRef,useState} from "react";
import {AppState,Text,TouchableOpacity,View} from "react-native";
import {centralConversationFor,setCentralSpaceIncidentContext,setCentralBoardContext} from "@/lib/centralConversationRuntime";
import {requestCentralConsent} from "@/lib/centralConsent";
import {CentralVoiceSettings} from "./CentralVoiceSettings";
import {centralAssistantApi} from "@/lib/centralAssistant";
import {onSessionChanged} from "@/lib/sessionEvents";
import {useLanguage} from "@/contexts/LanguageContext";
import {createDeviceSpeechRecognition,deviceSpeechRecognitionAvailable} from "@/lib/deviceSpeechRecognition";
import {BookingAssistantScreen,type BookingAssistantProps} from "./BookingAssistantScreen";
import {useCentralNotice} from "@/hooks/useCentralNotice";
import {Feather} from "@expo/vector-icons";
import {Platform} from "react-native";
import {emptyBookingRequest,parseBookingRequest} from "@workspace/api-zod";
import {formatISODate} from "@/lib/time";
import {GoPressable} from "@/components/ui/GoPressable";
import {isDemoBookingQuestion,suggestDemoBookings,type DemoBookingSuggestion} from "@/lib/centralDemoBookings";
import type {DemoBookingRepository} from "@/data/demoBookingRepository";
import { spaceNavigationRequest, executeSpaceNavigation } from '@/components/espacios/spaceNavigationBridge';

export type CentralDemoBookingContext = {
  repository?: DemoBookingRepository;
  activityEnabled: (activity: string) => boolean;
  open: (suggestion: DemoBookingSuggestion) => void;
};

/** Reuses the existing chat/composer/voice lifecycle in read-only consultation mode. */
export function CentralAssistant({userId,spaceIncidentId,spaceWorkspace,boardId,onOpenBoard,demoBookings,...props}:BookingAssistantProps&{userId:string;spaceIncidentId?:string|null;spaceWorkspace?:boolean;boardId?:string|null;onOpenBoard?:(id:string)=>void;demoBookings?:CentralDemoBookingContext}){
  const {locale}=useLanguage();
  const [cancelRequest,setCancelRequest]=useState(0);
  const [,render]=useReducer(n=>n+1,0),[cloudError,setCloudError]=useState("");
  const model=useMemo(()=>centralConversationFor(userId,locale),[userId,locale]);
  useEffect(()=>{
    setCentralSpaceIncidentContext(userId,props.visible?spaceIncidentId??null:null);
    if(boardId||props.visible)setCentralBoardContext(userId,props.visible?boardId??null:null);
    if(props.visible&&model.boardProposal?.contextId!==boardId)model.restoreBoardProposal(null);
    if(props.visible&&boardId&&model.consent){const revision=model.revision;void centralAssistantApi(userId,"/boards/proposal/current",{contextId:boardId,consent:true}).then(p=>model.restoreBoardProposal(p,revision)).catch(()=>setCloudError("No se pudo recuperar la propuesta de Tableros."));}
    return()=>{setCentralSpaceIncidentContext(userId,null);if(boardId)setCentralBoardContext(userId,null);};
  },[userId,spaceIncidentId,boardId,props.visible,model,model.consent,model.ready]);
  const noticeVisible=useCentralNotice(userId,props.visible);
  const active=useRef({model,visible:props.visible});active.current={model,visible:props.visible};
  const demo = boardId || spaceIncidentId ? undefined : demoBookings;
  const demoRepository = demo?.repository;
  const demoFlight = useRef<AbortController | null>(null);
  const demoScope = useRef(demoRepository);
  demoScope.current = demoRepository;
  const [demoTurn, setDemoTurn] = useState<{repository?: DemoBookingRepository; question: string; answer: string; suggestions: DemoBookingSuggestion[]; needsDate?: boolean; needsPartySize?: boolean} | null>(null);
  const localTurn = demo && demoTurn?.repository === demoRepository ? demoTurn : null;
  useEffect(() => () => { demoFlight.current?.abort(); }, [demoRepository, props.visible]);
  const [demoPending, setDemoPending] = useState(false);
  const [spaceRequest, setSpaceRequest] = useState<ReturnType<typeof spaceNavigationRequest>>(null);
  useEffect(() => { if (!props.visible || !spaceWorkspace) setSpaceRequest(null); }, [props.visible, spaceWorkspace]);
  const voiceEnabled = useMemo(() => deviceSpeechRecognitionAvailable(), []);
  const recognitionLocale=model.speech.locale??locale;
  const localRecognition=useMemo(()=>createDeviceSpeechRecognition(recognitionLocale),[model,recognitionLocale]);
  function requestConsent(){return requestCentralConsent(model,()=>active.current.model===model&&active.current.visible);}
  useEffect(()=>model.subscribe(render),[model]);
  useEffect(()=>{if(!props.visible){model.interrupt();return;}let current=true;
    void (model.ready?Promise.resolve():model.restore()).then(()=>{if(current&&!model.consentReviewed)void requestConsent().catch(()=>{});return centralAssistantApi<{conversation:boolean;history:string;actions:boolean}>(userId,"/capabilities");}).then(c=>{
      if(!current)return;
      if(c.actions){const revision=model.revision;void centralAssistantApi<{proposal:unknown}>(userId,"/proposal/current").then(result=>{if(current)model.restoreProposal(result.proposal,revision);}).catch(()=>{if(current)setCloudError("No se pudo recuperar la propuesta pendiente. No se confirma ninguna reserva.");});}
      if(c.history==="account-opt-in")void model.restoreCloudPreference();
    }).catch(error=>{if(current)setCloudError("No se pudo comprobar la disponibilidad de GO IA. Inténtalo de nuevo.");});
    return()=>{current=false;if(active.current.model===model)active.current.visible=false;model.interrupt();localRecognition.abort();};
  },[model,props.visible,userId]);
  useEffect(()=>{const stop=()=>{demoFlight.current?.abort();model.interrupt();};const off=onSessionChanged(()=>{if(active.current.model===model)active.current.visible=false;setDemoTurn(null);stop();}),app=AppState.addEventListener("change",state=>{if(state!=="active")stop();});return()=>{off();app.remove();stop();};},[model]);
  const interruptConsultation = () => { demoFlight.current?.abort(); model.interrupt(); };
  const interrupt = () => { interruptConsultation(); setCancelRequest(n => n + 1); };
  async function respond(text: string) {
    if (spaceWorkspace) {
      const request = spaceNavigationRequest(userId, text);
      if (request) { setSpaceRequest(request); return { answer: `Puedes abrir ${request.label} con el botón de GO.` }; }
    }
    setSpaceRequest(null);
    if (localTurn && /^(?:s[ií]|vale|de acuerdo|confirmo|confirmar)[.!]?$/i.test(text.trim())) {
      const answer = localTurn.suggestions.length
        ? "Abre una de estas opciones para elegir los datos y confirmar en GO Reservas."
        : "Indícame la fecha, la actividad o el nombre del establecimiento para consultar otra opción DEMO.";
      setDemoTurn({ ...localTurn, answer });
      return { answer };
    }
    const dateFollowUp = localTurn?.needsDate && parseBookingRequest(text, emptyBookingRequest(), formatISODate(new Date())).date;
    const partyFollowUp = localTurn?.needsPartySize && /^\s*(?:para\s+)?\d{1,2}(?:\s+comensales?)?[.! ]*$/i.test(text);
    const followUp = dateFollowUp || partyFollowUp;
    if (!demo || (!followUp && !isDemoBookingQuestion(text))) {
      setDemoTurn(null);
      return model.respond(text);
    }
    if (!demoRepository || demoRepository.ownerUserId !== userId) throw new Error("El catálogo DEMO todavía no está disponible. Inténtalo de nuevo.");
    const controller = new AbortController();
    model.interrupt();
    demoFlight.current?.abort();
    demoFlight.current = controller;
    setDemoPending(true);
    try {
      const question = followUp && localTurn ? `${localTurn.question} ${partyFollowUp && /^\s*\d/.test(text) ? "para " : ""}${text}` : text;
      const result = await suggestDemoBookings(demoRepository, question, demo.activityEnabled, controller.signal);
      if (demoScope.current !== demoRepository || !active.current.visible) throw new Error("Consulta interrumpida.");
      setDemoTurn({ repository: demoRepository, question, ...result });
      return { answer: result.answer };
    } finally {
      if (demoFlight.current === controller) { demoFlight.current = null; setDemoPending(false); }
    }
  }
  const settings=<CentralVoiceSettings model={model}/>;
  const rates=[.75,1,1.25,1.5,2];
  const nextRate=()=>{const next=rates[(rates.indexOf(model.speech.rate)+1)%rates.length];const index=model.speechMessageIndex;model.setSpeech({rate:next});if(index!==null)model.playResponse(index);};
  const player=model.speechMessageIndex!==null?<View testID="central-ai-player" style={{marginHorizontal:16,marginBottom:6,paddingHorizontal:8,minHeight:48,flexDirection:props.handedness==="left"?"row-reverse":"row",alignItems:"center",justifyContent:"space-between",borderRadius:12,backgroundColor:"#E7F3EB",borderWidth:1,borderColor:"#A9CEB5"}}>
    <TouchableOpacity testID="central-ai-player-toggle" accessibilityRole="button" accessibilityState={{disabled:!model.speechPaused&&!model.speaking}} disabled={!model.speechPaused&&!model.speaking} accessibilityLabel={model.speechPaused?"Reanudar lectura":Platform.OS==="android"?"Detener lectura":"Pausar lectura"} onPress={()=>{if(model.speechPaused)void model.resumeSpeech();else if(Platform.OS==="android")model.stopSpeech();else void model.pauseSpeech();}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Feather name={model.speechPaused?"play":Platform.OS==="android"?"square":"pause"} size={20} color="#174D3C"/></TouchableOpacity>
    <Text style={{color:"#174D3C",fontSize:13,fontWeight:"600",flexShrink:1}}>{model.speechPaused?"En pausa":model.speaking?"Escuchando GO":"Preparando lectura…"}</Text>
    <TouchableOpacity testID="central-ai-player-rate" accessibilityRole="button" accessibilityLabel={`Velocidad ${model.speech.rate}x; cambiar y reiniciar lectura`} onPress={nextRate} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{fontWeight:"700",color:"#174D3C"}}>{model.speech.rate}×</Text></TouchableOpacity>
    <TouchableOpacity testID="central-ai-player-stop" accessibilityRole="button" accessibilityLabel="Detener lectura" onPress={()=>model.stopSpeech()} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Feather name="x" size={19} color="#174D3C"/></TouchableOpacity>
  </View>:null;
  const conversationActions=<>{player}{(model.busy||demoPending)&&<TouchableOpacity testID="central-ai-interrupt" accessibilityRole="button" onPress={interrupt} style={{minHeight:44,paddingHorizontal:16,paddingVertical:10,alignItems:"center",backgroundColor:"#F1F5F9"}}><Text style={{fontSize:14,color:"#183955",flexShrink:1}}>Interrumpir respuesta</Text></TouchableOpacity>}</>;
  const boardReview=!!boardId&&model.boardProposal&&<View testID="central-ai-board-proposal" style={{padding:12,gap:10,borderWidth:1,borderColor:"#90adc0",borderRadius:12}}>
      <Text style={{fontWeight:"700"}}>Revisar cambio de Tableros · todavía sin guardar</Text>
      <Text selectable style={{flexShrink:1}}>{model.boardProposal.summary}</Text>
      <Text>Si corriges un dato, la propuesta anterior queda invalidada. Se volverán a comprobar permisos y versiones al confirmar.</Text>
      <TouchableOpacity testID="central-ai-board-confirm" accessibilityRole="button" disabled={!model.consent||model.busy||model.submitting} onPress={()=>void model.confirmBoardProposal().catch(()=>{})} style={{minHeight:48,padding:12,backgroundColor:"#d9f0df",borderRadius:10}}><Text>{model.submitting?"Comprobando en GO…":"Confirmar cambio exacto"}</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={model.busy||model.submitting} onPress={()=>void model.cancelBoardProposal().catch(e=>setCloudError((e as Error).message))} style={{minHeight:44,padding:12}}><Text>Descartar cambio</Text></TouchableOpacity>
    </View>;
  const controls=<View testID="central-ai-conversation-status">
    {!!spaceWorkspace && !!spaceRequest && <GoPressable testID="central-ai-space-open" onPress={async () => {
      try { await executeSpaceNavigation(userId, spaceRequest); props.onClose(); }
      catch (failure) { setCloudError(failure instanceof Error ? failure.message : 'No se pudo abrir esta sección.'); }
    }} style={{ minHeight: 48, padding: 14, backgroundColor: '#e7f3eb', borderRadius: 12 }}>
      <Text style={{ color: '#174d3c', fontWeight: '700' }}>{spaceRequest.label}</Text></GoPressable>}
    {!!boardId&&<Text style={{color:"#174D3C",padding:8}}>GO Tableros · contexto autorizado. Solo se consulta lo necesario. Las escrituras requieren revisar y confirmar el cambio exacto.</Text>}
    {!!spaceIncidentId&&<Text accessibilityLiveRegion="polite" style={{color:"#174D3C",paddingHorizontal:12,paddingVertical:6}}>
      GO Espacios · incidencia seleccionada. GO IA puede consultarla; sus sugerencias no modifican el registro.
    </Text>}
    {!localTurn&&!!model.notice&&<Text accessibilityLiveRegion="polite">{model.notice}</Text>}
    {!!cloudError&&<Text accessibilityLiveRegion="polite">{cloudError}</Text>}
    {!!model.speechError&&<Text accessibilityLiveRegion="polite">{model.speechError}</Text>}
    {!!boardId&&model.boardOpenId&&onOpenBoard&&<TouchableOpacity accessibilityRole="button" style={{minHeight:44,padding:12}} onPress={()=>onOpenBoard(model.boardOpenId!)}><Text>Abrir tablero</Text></TouchableOpacity>}
    {(!model.messages.length||model.messages.at(-1)?.role!=="assistant")&&boardReview}
    {!localTurn&&!demoPending&&model.proposal&&<View testID="central-ai-booking-proposal" style={{padding:10,gap:8,borderWidth:1,borderColor:"#90adc0",borderRadius:12}}>
      <Text style={{fontWeight:"700"}}>{model.proposal.state==="submitting"?"Envío pendiente de comprobar · conserva la misma referencia":"Revisar propuesta · aún sin enviar"}</Text>
      <Text>{model.proposal.summary.business} · {model.proposal.summary.services.join(", ")}</Text>
      {model.proposal.summary.professional&&<Text>Profesional · {model.proposal.summary.professional}</Text>}
      {model.proposal.summary.partySize&&<Text>Comensales · {model.proposal.summary.partySize}</Text>}
      <Text>{new Date(model.proposal.summary.startsAt).toLocaleString("es-ES",{timeZone:model.proposal.summary.timezone})} · {model.proposal.summary.timezone}</Text>
      <Text>Hasta {new Date(model.proposal.summary.endsAt).toLocaleTimeString("es-ES",{timeZone:model.proposal.summary.timezone,hour:"2-digit",minute:"2-digit"})} · {model.proposal.summary.total.toFixed(2)} {model.proposal.summary.currency}</Text>
      <Text>Puedes corregir los datos escribiendo. La corrección invalida esta propuesta.</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:10}}>
        <GoPressable testID="central-ai-booking-confirm" accessibilityRole="button" disabled={!model.consent||model.busy} busy={model.submitting}
          onPress={()=>model.confirmProposal().catch(()=>{})} style={{minHeight:48,padding:10,backgroundColor:"#d9f0df",borderRadius:10}}><Text>{model.submitting?"Comprobando en GO…":model.proposal.state==="submitting"?"Comprobar resultado":"Confirmar reserva"}</Text></GoPressable>
        <GoPressable testID="central-ai-booking-cancel" accessibilityRole="button" disabled={model.submitting||model.busy}
          onPress={()=>model.cancelProposal().catch(error=>setCloudError(error instanceof Error?error.message:"No se pudo retirar la propuesta."))} style={{minHeight:48,padding:10}}><Text>Descartar propuesta</Text></GoPressable>
      </View>
    </View>}
  </View>;
  return <BookingAssistantScreen {...props} consultation={{scopeKey:"central:"+userId,cancelRequest,title:"Conversa con GO",introduction:"Conversa sobre cualquier tema. Las reservas requieren revisar y confirmar su propuesta.",navigationKey:"central-assistant",sourceText:"",controls,conversationActions,settings,compactConversation:true,speaking:model.speaking,completed:model.completed,noticeVisible,
    messages:localTurn ? [{id:"demo-query",role:"user",text:localTurn.question},{id:"demo-result",role:"assistant",text:localTurn.answer}] : model.messages.map((m,i)=>({...m,id:i})),
    messageAction:message=>message.id==="demo-result" ? <View style={{gap:8}}>{localTurn?.suggestions.map(suggestion=><GoPressable key={suggestion.businessId}
      testID={`central-ai-demo-booking-${suggestion.businessId}`} accessibilityRole="button" disabled={demoPending} onPress={()=>demo?.open(suggestion)} style={{padding:12,borderWidth:1,borderColor:"#a9ceb5",borderRadius:10}}>
      <Text style={{fontWeight:"700"}}>{suggestion.business}</Text>
      <Text>{suggestion.service} · {suggestion.startsAt.slice(11,16)}{suggestion.partySize ? ` · ${suggestion.partySize} comensales` : ""}</Text>
      <Text style={{color:"#174D3C"}}>Abrir GO Reservas</Text>
    </GoPressable>)}</View> : (message.role==="assistant"?<View style={{gap:8}}>{Number(message.id)===model.messages.length-1&&boardReview}<TouchableOpacity testID={`central-ai-replay-${message.id}`} accessibilityRole="button" accessibilityLabel="Escuchar de nuevo esta respuesta" onPress={()=>model.playResponse(Number(message.id))} style={{minWidth:44,minHeight:44,alignSelf:"flex-start",justifyContent:"center"}}><Feather name="volume-2" size={18} color="#174D3C"/></TouchableOpacity></View>:null),
    respond,errorMessage:error=>error instanceof Error?error.message:"No se pudo completar la consulta. Conservamos el texto.",onInterrupt:interruptConsultation,
    voiceOptions:{localRecognition,beforeStart:requestConsent},voiceEnabled,
  }}/>;
}
