import React,{useEffect,useMemo,useReducer,useRef,useState} from "react";
import {AppState,Text,View} from "react-native";
import {centralConversationFor,setCentralSpaceIncidentContext,setCentralBoardContext} from "@/lib/centralConversationRuntime";
import {requestCentralConsent} from "@/lib/centralConsent";
import {CentralVoiceSettings} from "./CentralVoiceSettings";
import type { LocalCommunicationReply } from "@/lib/centralCommunicationActions";
import {centralAssistantApi} from "@/lib/centralAssistant";
import {onSessionChanged} from "@/lib/sessionEvents";
import {takeCentralConsultationDraft,takeCentralPreventiveDraft,type CentralConsultationPrefill} from "@/lib/centralConsultationDraft";
import {useLanguage} from "@/contexts/LanguageContext";
import {createDeviceSpeechRecognition,getDeviceSpeechRecognitionSupport} from "@/lib/deviceSpeechRecognition";
import {createCentralVoiceDialogue,type VoiceDialogueState} from "@/lib/centralVoiceDialogue";
import {BookingAssistantScreen,type BookingAssistantProps} from "./BookingAssistantScreen";
import {Feather} from "@expo/vector-icons";
import {Platform} from "react-native";
import {GoAudioPlayer} from "@/components/ui/GoAudioPlayer";
import {centralSpeechRates} from "@/lib/centralVoicePreferences";
import {emptyBookingRequest,parseBookingRequest} from "@workspace/api-zod";
import {formatISODate} from "@/lib/time";
import {GoPressable} from "@/components/ui/GoPressable";
import {demoBookingSpeech,isDemoBookingQuestion,suggestDemoBookings,type DemoBookingSuggestion} from "@/lib/centralDemoBookings";
import type {DemoBookingRepository} from "@/data/demoBookingRepository";
import { spaceNavigationRequest, executeSpaceNavigation } from '@/components/espacios/spaceNavigationBridge';

export type CentralDemoBookingContext = {
  repository?: DemoBookingRepository;
  activityEnabled: (activity: string) => boolean;
  open: (suggestion: DemoBookingSuggestion) => void;
};

export type CentralDeviceActions = { key: string; run: (text: string, signal?:AbortSignal) => Promise<string | LocalCommunicationReply | null>; reset?: () => void };

export type PersonalGoActions = { key: string; title: string; introduction: string; run: (text: string) => Promise<string> };

/** Reuses the existing chat/composer/voice lifecycle in read-only consultation mode. */
export function CentralAssistant({userId,spaceIncidentId,spaceWorkspace,boardId,onOpenBoard,demoBookings,personal,deviceActions,onOpenCatalogueGeneration,preventiveDraftRequest,...props}:BookingAssistantProps&{userId:string;spaceIncidentId?:string|null;spaceWorkspace?:boolean;boardId?:string|null;onOpenBoard?:(id:string)=>void;demoBookings?:CentralDemoBookingContext;personal?:PersonalGoActions;deviceActions?:CentralDeviceActions;onOpenCatalogueGeneration?:()=>void;preventiveDraftRequest?:number}){
  const {locale}=useLanguage();
  const [cancelRequest,setCancelRequest]=useState(0);
  const [composerPrefill,setComposerPrefill]=useState<CentralConsultationPrefill>();
  const composerScope=useRef<string|null>(null);
  useEffect(()=>{
    if(!props.visible||personal||boardId){composerScope.current=null;setComposerPrefill(undefined);return;}
    if(preventiveDraftRequest!==undefined){
      const scope=JSON.stringify([userId,"preventive",preventiveDraftRequest]);
      if(composerScope.current!==scope){composerScope.current=scope;setComposerPrefill(undefined);}
      const draft=takeCentralPreventiveDraft(userId);
      if(draft)setComposerPrefill(draft);
      return;
    }
    if(!spaceWorkspace&&!spaceIncidentId){composerScope.current=null;setComposerPrefill(undefined);return;}
    const scope=JSON.stringify([userId,spaceIncidentId??null,!!spaceWorkspace]);
    if(composerScope.current!==scope){composerScope.current=scope;setComposerPrefill(undefined);}
    const draft=takeCentralConsultationDraft(userId,{spaceWorkspace,spaceIncidentId});
    if(draft)setComposerPrefill(draft);
  },[userId,props.visible,spaceWorkspace,spaceIncidentId,boardId,personal?.key,preventiveDraftRequest]);
  const [,render]=useReducer(n=>n+1,0),[cloudError,setCloudError]=useState("");
  const model=useMemo(()=>centralConversationFor(userId,locale),[userId,locale]);
  useEffect(()=>{
    if(personal)return;
    setCentralSpaceIncidentContext(userId,props.visible?spaceIncidentId??null:null,props.visible&&!!spaceWorkspace);
    if(boardId||props.visible)setCentralBoardContext(userId,props.visible?boardId??null:null);
    if(props.visible&&model.boardProposal?.contextId!==boardId)model.restoreBoardProposal(null);
    if(props.visible&&boardId&&model.consent){const revision=model.revision;void centralAssistantApi(userId,"/boards/proposal/current",{contextId:boardId,consent:true}).then(p=>model.restoreBoardProposal(p,revision)).catch(()=>setCloudError("No se pudo recuperar la propuesta de Tableros."));}
    return()=>{setCentralSpaceIncidentContext(userId,null);if(boardId)setCentralBoardContext(userId,null);};
  },[userId,spaceIncidentId,spaceWorkspace,boardId,props.visible,model,model.consent,model.ready,personal?.key]);
  const personalReply=useRef("");
  const contextKey = JSON.stringify([boardId, spaceIncidentId, spaceWorkspace, personal?.key]);
  const active=useRef({model,visible:props.visible,contextKey});active.current={model,visible:props.visible,contextKey};
  const demo = boardId || spaceIncidentId || spaceWorkspace ? undefined : demoBookings;
  const demoRepository = demo?.repository;
  const demoFlight = useRef<AbortController | null>(null);
  const demoScope = useRef(demoRepository);
  demoScope.current = demoRepository;
  const [demoTurn, setDemoTurn] = useState<{repository?: DemoBookingRepository; question: string; answer: string; suggestions: DemoBookingSuggestion[]; needsDate?: boolean; needsPartySize?: boolean} | null>(null);
  const localTurn = demo && demoTurn?.repository === demoRepository ? demoTurn : null;
  useEffect(() => () => { demoFlight.current?.abort(); }, [demoRepository, props.visible]);
  const [demoPending, setDemoPending] = useState(false);
  const recognitionSupport = useMemo(() => getDeviceSpeechRecognitionSupport(), []);
  const voiceEnabled = recognitionSupport.available;
  const keyboardDictation = !personal && Platform.OS === "ios" && !voiceEnabled;
  const generalConversation = !personal && !boardId && !spaceIncidentId && !spaceWorkspace;
  const dialogueEnabled = generalConversation && Platform.OS === "ios" && voiceEnabled
    && process.env.EXPO_PUBLIC_GO_VOICE_DIALOGUE_ENABLED === "true";
  const [deviceTurn,setDeviceTurn]=useState<{key:string;question:string;answer:string;speech?:string;plain?:boolean}|null>(null);
  const localDeviceTurn=!personal&&!boardId&&!spaceIncidentId&&!spaceWorkspace&&deviceTurn?.key===deviceActions?.key?deviceTurn:null;
  const localOnlyTurn=localDeviceTurn||localTurn;
  const deviceEpoch=useRef(0);
  const deviceFlight=useRef<AbortController|null>(null);
  useEffect(()=>{setDeviceTurn(null);return()=>{deviceFlight.current?.abort();deviceActions?.reset?.();deviceEpoch.current++;model.stopSpeech();};},[deviceActions?.key,props.visible,model,boardId,spaceIncidentId,spaceWorkspace,personal?.key]);
  const [devicePending,setDevicePending]=useState(false);
  const deviceScope=useRef(deviceActions?.key);deviceScope.current=deviceActions?.key;
  const [spaceRequest, setSpaceRequest] = useState<ReturnType<typeof spaceNavigationRequest>>(null);
  useEffect(() => { if (!props.visible || !spaceWorkspace) setSpaceRequest(null); }, [props.visible, spaceWorkspace]);
  const recognitionLocale=model.speech.locale??locale;
  const localRecognition=useMemo(()=>createDeviceSpeechRecognition(recognitionLocale),[model,recognitionLocale]);
  const recognitionRef = useRef(localRecognition);
  recognitionRef.current = localRecognition;
  const [dialogueState, setDialogueState] = useState<VoiceDialogueState>({ phase: "idle" });
  const dialogue = useMemo(() => createCentralVoiceDialogue({
    recognizer: () => recognitionRef.current,
    isVisible: () => active.current.visible && active.current.model === model
      && active.current.contextKey === contextKey && AppState.currentState !== "background",
    onState: setDialogueState,
    prepare: async isCurrent => {
      if (!model.ready) await model.restore();
      if (!isCurrent()) return;
      if (model.submitting) throw Error("Espera el resultado de la propuesta antes de iniciar el diálogo.");
      if (!model.consentReviewed) await requestCentralConsent(model, isCurrent);
      if (!model.consent) throw Error("Activa el envío de consultas en Preferencias → Privacidad para conversar por voz.");
    },
    respond: text => model.respond(text, { voiceDialogue: true }),
    speak: answer => model.playDialogueResponse(answer),
    stopPlayback: () => model.stopSpeech(),
    cancel: () => model.interrupt(),
  }), [contextKey, model]);
  useEffect(() => {
    if (!props.visible || !dialogueEnabled) dialogue.stop();
    return () => dialogue.stop();
  }, [dialogue, dialogueEnabled, props.visible]);
  useEffect(()=>model.subscribe(render),[model]);
  useEffect(()=>{if(!props.visible){model.interrupt();return;}let current=true;
    if(personal){void model.restore();return()=>{model.interrupt();localRecognition.abort();};}
    model.bookingContextSupported=false;
    void (model.ready?Promise.resolve():model.restore()).then(()=>current
      ? centralAssistantApi<{conversation:boolean;history:string;actions:boolean;bookingContextVersion?:number}>(userId,"/capabilities")
      : undefined).then(c=>{
      if(!current||!c)return;
      model.bookingContextSupported=c.bookingContextVersion===1;
      if(c.actions){const revision=model.revision;void centralAssistantApi<{proposal:unknown}>(userId,model.bookingContextSupported?"/proposal/current?bookingContextVersion=1":"/proposal/current").then(result=>{if(current)model.restoreProposal(result.proposal,revision);}).catch(()=>{if(current)setCloudError("No se pudo recuperar la propuesta pendiente. No se confirma ninguna reserva.");});}
      if(c.history==="account-opt-in")void model.restoreCloudPreference();
    }).catch(error=>{if(current)setCloudError("No se pudo comprobar la disponibilidad de GO IA. Inténtalo de nuevo.");});
    return()=>{current=false;if(active.current.model===model)active.current.visible=false;model.interrupt();localRecognition.abort();};
  },[model,props.visible,userId,personal?.key]);
  useEffect(() => {
    const stop = () => { dialogue.stop(); deviceFlight.current?.abort(); deviceActions?.reset?.(); setDeviceTurn(null); deviceEpoch.current++; demoFlight.current?.abort(); model.interrupt(); };
    const off = onSessionChanged(() => { if (active.current.model === model) active.current.visible = false; setDemoTurn(null); composerScope.current=null; setComposerPrefill(undefined); stop(); });
    const app = AppState.addEventListener("change", state => {
      if (state === "background" || (state === "inactive" && !dialogue.isPreparing() && !deviceFlight.current)) stop();
    });
    return () => { off(); app.remove(); stop(); };
  }, [dialogue, model, deviceActions]);
  const interruptConsultation = () => { deviceFlight.current?.abort();deviceEpoch.current++;setDevicePending(false);demoFlight.current?.abort(); model.interrupt(); };
  const interrupt = () => { interruptConsultation(); setCancelRequest(n => n + 1); };
  function showDemoReply(reply: NonNullable<typeof demoTurn>) {
    setDemoTurn(reply);
    if (model.voice) model.playLocalResponse(demoBookingSpeech(reply.answer, reply.suggestions));
    return { answer: reply.answer };
  }
  async function respond(text: string) {
    if(personal){
      model.stopSpeech();
      const answer=await personal.run(text);
      personalReply.current=answer;
      if(active.current.visible&&model.voice)model.playLocalResponse(answer);
      return {answer};
    }
    if(deviceActions&&!boardId&&!spaceIncidentId&&!spaceWorkspace){
      deviceFlight.current?.abort();const controller=new AbortController();deviceFlight.current=controller;
      const key=deviceActions.key,epoch=++deviceEpoch.current;model.interrupt();setDevicePending(true);
      let result:Awaited<ReturnType<CentralDeviceActions["run"]>>;try{result=await deviceActions.run(text,controller.signal);}finally{if(deviceFlight.current===controller){deviceFlight.current=null;setDevicePending(false);}}
      if(controller.signal.aborted||!active.current.visible||deviceScope.current!==key||deviceEpoch.current!==epoch)throw Error("Consulta interrumpida.");
      if(result!==null){
        const reply=typeof result==="string"?{answer:result,speech:undefined,plain:false}:result;
        setDemoTurn(null);setDeviceTurn({key,question:text,...reply});
        if(model.voice)model.playLocalResponse(reply.speech??reply.answer,reply.plain);
        return {answer:reply.answer};
      }
    }
    setDeviceTurn(null);
    if (spaceWorkspace) {
      const request = spaceNavigationRequest(userId, text);
      if (request) { setSpaceRequest(request); return { answer: `Puedes abrir ${request.label} con el botón de GO.` }; }
    }
    setSpaceRequest(null);
    if (localTurn && /^(?:s[ií]|vale|de acuerdo|confirmo|confirmar)[.!]?$/i.test(text.trim())) {
      const answer = localTurn.suggestions.length
        ? "Abre una de estas opciones para elegir los datos y confirmar en GO Reservas."
        : "Indícame la fecha, la actividad o el nombre del establecimiento para consultar otra opción DEMO.";
      return showDemoReply({ ...localTurn, answer });
    }
    const dateFollowUp = localTurn?.needsDate && parseBookingRequest(text, emptyBookingRequest(), formatISODate(new Date())).date;
    const partyFollowUp = localTurn?.needsPartySize && /^\s*(?:para\s+)?\d{1,2}(?:\s+comensales?)?[.! ]*$/i.test(text);
    const followUp = dateFollowUp || partyFollowUp;
    // The owner DEMO reader is an explicit consultation, not a reservation dispatcher.
    // Ordinary booking requests must reach the shared authenticated proposal engine.
    const explicitDemo=/\b(?:demo|demostraci[oó]n)\b/i.test(text)&&isDemoBookingQuestion(text);
    if (!demo || (!followUp && !explicitDemo)) {
      setDemoTurn(null);
      const current = () => active.current.model === model && active.current.visible && active.current.contextKey === contextKey;
      if (!model.ready) await model.restore();
      if (!current()) throw Error("Consulta interrumpida.");
      const revision = model.revision;
      const currentTurn = () => current() && revision === model.revision;
      if (!model.consentReviewed) await requestCentralConsent(model, currentTurn);
      if (!currentTurn()) throw Error("Consulta interrumpida.");
      return model.respond(text,{bookingActions:!boardId&&!spaceIncidentId&&!spaceWorkspace});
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
      if (controller.signal.aborted || demoScope.current !== demoRepository || !active.current.visible) throw new Error("Consulta interrumpida.");
      return showDemoReply({ repository: demoRepository, question, ...result });
    } finally {
      if (demoFlight.current === controller) { demoFlight.current = null; setDemoPending(false); }
    }
  }
  const settings=<CentralVoiceSettings model={model} recognitionMessage={voiceEnabled?undefined:recognitionSupport.message}/>;
  const rates:readonly number[]=centralSpeechRates;
  const replayDemo = () => { if (localTurn) model.playLocalResponse(demoBookingSpeech(localTurn.answer, localTurn.suggestions)); };
  const replayDevice = () => { if(localDeviceTurn) model.playLocalResponse(localDeviceTurn.speech??localDeviceTurn.answer,localDeviceTurn.plain); };
  const nextRate=async()=>{const next=rates[(rates.indexOf(model.speech.rate)+1)%rates.length];const index=model.speechMessageIndex;await model.changeSpeechRate(next);if(model.speechTimelineSupported)return;if(index==="demo-result"&&personal)model.playLocalResponse(personalReply.current);else if(index==="demo-result"&&localDeviceTurn)replayDevice();else if(index==="demo-result")replayDemo();else if(index!==null)model.playResponse(index);};
  const reading = model.speechReading;
  const firstPhrase = reading ? Math.max(0, reading.active - 1) : 0;
  const dialogueActive = dialogueEnabled && dialogueState.phase !== "idle";
  const player=!dialogueActive&&model.speechMessageIndex!==null?<View style={{marginHorizontal:16,marginBottom:8}}><GoAudioPlayer testID="central-ai-player" handedness={props.handedness} playing={model.speaking} preparing={!model.speaking&&!model.speechPaused} rate={model.speech.rate}
    position={model.speechPlayback.position} duration={model.speechPlayback.duration} onSeek={model.speechPlayback.seekable?seconds=>model.seekSpeech(seconds):undefined}
    status={model.speechRestartRequired?"Lectura detenida · vuelve a escuchar desde el principio":model.speechPaused?"En pausa":model.speaking?model.speechPlayback.seekable?"Escuchando GO":"Voz del sistema · avance por segundos no disponible":"Preparando lectura…"}
    toggleIcon={Platform.OS==="android"&&!model.speechTimelineSupported&&model.speaking?"square":undefined} rateLabel={!model.speechTimelineSupported?`Velocidad ${model.speech.rate}x; cambiar y reiniciar lectura`:undefined}
    toggleLabel={model.speechRestartRequired?"Volver a escuchar desde el principio":model.speechPaused?"Reanudar lectura":Platform.OS==="android"&&!model.speechPlayback.seekable?"Detener para volver a escuchar":"Pausar lectura"}
    onToggle={()=>model.speechPaused?model.resumeSpeech():model.pauseSpeech()} onRate={nextRate} onClose={()=>model.stopSpeech()} onActionError={()=>setCloudError("No se pudo ajustar la lectura. Puedes reintentarlo.")}/>
    {reading&&<View testID="central-ai-reading-phrases" style={{flexDirection:"row",gap:6,marginTop:4}}>
      {reading.phrases.slice(firstPhrase, reading.active + 2).map((phrase, index) => {
        const target = firstPhrase + index;
        const selected = target === reading.active;
        return <GoPressable key={phrase.offset} accessibilityRole="button" accessibilityState={{selected}}
          accessibilityLabel={`Escuchar desde «${phrase.text}»`} onPress={()=>model.playSpeechFromPhrase(target)}
          style={{flex:1,minHeight:44,padding:6,borderRadius:8,backgroundColor:selected?"#deefe4":"#f2f5f6"}}>
          <Text numberOfLines={2} style={{color:"#174D3C",fontWeight:selected?"700":"400"}}>{phrase.text}</Text>
        </GoPressable>;
      })}
    </View>}
  </View>:null;
  const conversationActions=<>{player}{!dialogueActive&&!!model.speechError&&<Text testID="central-ai-speech-error" accessibilityLiveRegion="polite" style={{fontSize:13,color:"#9B3039",paddingHorizontal:16,paddingBottom:8}}>{model.speechError}</Text>}{!dialogueActive&&(model.busy||demoPending||devicePending)&&<GoPressable testID="central-ai-interrupt" accessibilityRole="button" onPress={interrupt} style={{minHeight:48,paddingHorizontal:16,paddingVertical:10,alignItems:"center",backgroundColor:"#F1F5F9"}}><Text style={{fontSize:14,color:"#183955",flexShrink:1}}>Interrumpir respuesta</Text></GoPressable>}</>;
  const boardReview=!!boardId&&model.boardProposal&&<View testID="central-ai-board-proposal" style={{padding:12,gap:10,borderWidth:1,borderColor:"#90adc0",borderRadius:12}}>
      <Text style={{fontWeight:"700"}}>Revisar cambio de Tableros · todavía sin guardar</Text>
      <Text selectable style={{flexShrink:1}}>{model.boardProposal.summary}</Text>
      <Text>Si corriges un dato, la propuesta anterior queda invalidada. Se volverán a comprobar permisos y versiones al confirmar.</Text>
      <GoPressable testID="central-ai-board-confirm" accessibilityRole="button" disabled={!model.consent||model.busy} busy={model.submitting} onPress={()=>model.confirmBoardProposal().catch(()=>{})} style={{minHeight:48,padding:12,backgroundColor:"#d9f0df",borderRadius:10}}><Text>{model.submitting?"Comprobando en GO…":"Confirmar cambio exacto"}</Text></GoPressable>
      <GoPressable accessibilityRole="button" disabled={model.busy||model.submitting} onPress={()=>model.cancelBoardProposal().catch(e=>setCloudError((e as Error).message))} style={{minHeight:44,padding:12}}><Text>Descartar cambio</Text></GoPressable>
    </View>;
  const controls=<View testID="central-ai-conversation-status">
    {!boardId && !spaceIncidentId && !spaceWorkspace && onOpenCatalogueGeneration &&
      <GoPressable testID="central-ai-generate-catalogue" accessibilityRole="button"
        onPress={onOpenCatalogueGeneration} disabled={model.busy || model.submitting || demoPending || devicePending}
        style={{ minHeight: 48, padding: 12, marginBottom: 8, backgroundColor: "#FFF4CD", borderRadius: 12 }}>
        <Text style={{ color: "#403017", fontWeight: "700" }}>Generar mi catálogo y configurar mis ventas</Text>
      </GoPressable>}
    {!!spaceWorkspace && !!spaceRequest && <GoPressable testID="central-ai-space-open" onPress={async () => {
      try { await executeSpaceNavigation(userId, spaceRequest); props.onClose(); }
      catch (failure) { setCloudError(failure instanceof Error ? failure.message : 'No se pudo abrir esta sección.'); }
    }} style={{ minHeight: 48, padding: 14, backgroundColor: '#e7f3eb', borderRadius: 12 }}>
      <Text style={{ color: '#174d3c', fontWeight: '700' }}>{spaceRequest.label}</Text></GoPressable>}
    {!!boardId&&<Text style={{color:"#174D3C",padding:8}}>GO Tableros · contexto autorizado. Solo se consulta lo necesario. Las escrituras requieren revisar y confirmar el cambio exacto.</Text>}
    {!!spaceIncidentId&&<Text accessibilityLiveRegion="polite" style={{color:"#174D3C",paddingHorizontal:12,paddingVertical:6}}>
      GO Espacios · incidencia seleccionada. GO IA puede consultarla; sus sugerencias no modifican el registro.
    </Text>}
    {!localOnlyTurn&&!!model.notice&&<Text accessibilityLiveRegion="polite">{model.notice}</Text>}
    {!!cloudError&&<Text accessibilityLiveRegion="polite">{cloudError}</Text>}
    {!!boardId&&model.boardOpenId&&onOpenBoard&&<GoPressable accessibilityRole="button" style={{minHeight:44,padding:12}} onPress={()=>onOpenBoard(model.boardOpenId!)}><Text>Abrir tablero</Text></GoPressable>}
    {(!model.messages.length||model.messages.at(-1)?.role!=="assistant")&&boardReview}
    {!boardId&&!spaceIncidentId&&!spaceWorkspace&&!localOnlyTurn&&!demoPending&&model.proposal&&<View testID="central-ai-booking-proposal" style={{padding:10,gap:8,borderWidth:1,borderColor:"#90adc0",borderRadius:12}}>
      <Text style={{fontWeight:"700"}}>{model.proposal.state==="submitting"?"Envío pendiente de comprobar · conserva la misma referencia":"Revisar propuesta · aún sin enviar"}</Text>
      <Text>{model.proposal.summary.business} · {model.proposal.summary.services.join(", ")}</Text>
      {model.proposal.summary.professional&&<Text>Profesional · {model.proposal.summary.professional}</Text>}
      {model.proposal.summary.partySize&&<Text>Comensales · {model.proposal.summary.partySize}</Text>}
      <Text>{new Date(model.proposal.summary.startsAt).toLocaleString("es-ES",{timeZone:model.proposal.summary.timezone})} · {model.proposal.summary.timezone}</Text>
      <Text>Hasta {new Date(model.proposal.summary.endsAt).toLocaleTimeString("es-ES",{timeZone:model.proposal.summary.timezone,hour:"2-digit",minute:"2-digit"})} · {model.proposal.summary.total.toFixed(2)} {model.proposal.summary.currency}</Text>
      {model.proposal.summary.conditions?.map((condition,index)=><Text key={index}>{condition}</Text>)}
      <Text>Puedes corregir los datos escribiendo. La corrección invalida esta propuesta.</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:10}}>
        <GoPressable testID="central-ai-booking-confirm" accessibilityRole="button" disabled={!model.consent||model.busy} busy={model.submitting}
          onPress={()=>{dialogue.stop();return model.confirmProposal().catch(()=>{});}} style={{minHeight:48,padding:10,backgroundColor:"#d9f0df",borderRadius:10}}><Text>{model.submitting?"Comprobando en GO…":model.proposal.state==="submitting"?"Comprobar resultado":"Confirmar reserva"}</Text></GoPressable>
        <GoPressable testID="central-ai-booking-cancel" accessibilityRole="button" disabled={model.submitting||model.busy}
          onPress={()=>{dialogue.stop();return model.cancelProposal().catch(error=>setCloudError(error instanceof Error?error.message:"No se pudo retirar la propuesta."));}} style={{minHeight:48,padding:10}}><Text>Descartar propuesta</Text></GoPressable>
      </View>
    </View>}
  </View>;
  return <BookingAssistantScreen key={JSON.stringify([userId,personal?.key??null,boardId??null,spaceIncidentId??null,!!spaceWorkspace])} {...props} consultation={{scopeKey:"central:"+userId+(personal?":"+personal.key:""),cancelRequest,title:personal?.title??"Conversa con GO",introduction:personal?.introduction??"Conversa sobre cualquier tema. Las reservas requieren revisar y confirmar su propuesta.",navigationKey:"central-assistant",sourceText:"",composerPrefill,inputMaxLength:composerPrefill?4000:undefined,controls:personal?undefined:controls,conversationActions,settings,compactConversation:true,speaking:model.speaking,completed:model.completed,
    messages:personal?undefined:localDeviceTurn ? [{id:"device-query",role:"user",text:localDeviceTurn.question,plain:localDeviceTurn.plain},{id:"device-result",role:"assistant",text:localDeviceTurn.answer,plain:localDeviceTurn.plain}] : localTurn ? [{id:"demo-query",role:"user",text:localTurn.question},{id:"demo-result",role:"assistant",text:localTurn.answer}] : model.messages.map((m,i)=>({...m,id:i})),
    messageAction:personal||dialogueActive?undefined:message=>message.id==="device-result" ? <GoPressable testID="central-ai-replay-device" accessibilityRole="button" accessibilityLabel="Escuchar de nuevo esta respuesta" onPress={replayDevice} style={{minWidth:48,minHeight:48,alignSelf:"flex-start",justifyContent:"center"}}><Feather name="volume-2" size={22} color="#174D3C"/></GoPressable> : message.id==="demo-result" ? <View style={{gap:8}}>{localTurn?.suggestions.map(suggestion=><GoPressable key={suggestion.businessId}
      testID={`central-ai-demo-booking-${suggestion.businessId}`} accessibilityRole="button" disabled={demoPending} onPress={()=>demo?.open(suggestion)} style={{padding:12,borderWidth:1,borderColor:"#a9ceb5",borderRadius:10}}>
      <Text style={{fontWeight:"700"}}>{suggestion.business}</Text>
      <Text>{suggestion.service} · {suggestion.startsAt.slice(11,16)}{suggestion.partySize ? ` · ${suggestion.partySize} comensales` : ""}</Text>
      <Text style={{color:"#174D3C"}}>Abrir GO Reservas</Text>
    </GoPressable>)}<GoPressable testID="central-ai-replay-demo" accessibilityRole="button" accessibilityLabel="Escuchar de nuevo esta respuesta" disabled={demoPending} onPress={replayDemo} style={{minWidth:44,minHeight:44,alignSelf:"flex-start",justifyContent:"center"}}><Feather name="volume-2" size={18} color="#174D3C"/></GoPressable></View> : (message.role==="assistant"?<View style={{gap:8}}>{Number(message.id)===model.messages.length-1&&boardReview}<GoPressable testID={`central-ai-replay-${message.id}`} accessibilityRole="button" accessibilityLabel="Escuchar de nuevo esta respuesta" onPress={()=>model.playResponse(Number(message.id))} style={{minWidth:44,minHeight:44,alignSelf:"flex-start",justifyContent:"center"}}><Feather name="volume-2" size={18} color="#174D3C"/></GoPressable></View>:null),
    respond,errorMessage:error=>error instanceof Error?error.message:"No se pudo completar la consulta. Conservamos el texto.",onInterrupt:interruptConsultation,
    voiceOptions:{localRecognition},voiceEnabled,keyboardDictation,reviewVoiceText:true,
    voiceDialogue: dialogueEnabled ? {state: dialogueState, start: () => {
      setDeviceTurn(null);
      setDemoTurn(null);
      deviceFlight.current?.abort();
      deviceEpoch.current++;
      demoFlight.current?.abort();
      dialogue.start();
    }, interrupt: dialogue.interrupt, stop: () => dialogue.stop()} : undefined,
    voiceDialogueUnavailable: generalConversation && recognitionSupport.reason === "expo-go",
  }}/>;
}
