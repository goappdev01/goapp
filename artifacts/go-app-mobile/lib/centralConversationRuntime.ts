import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import {CentralConversation,type CentralReply} from "./centralConversation";
import {centralAssistantApi} from "./centralAssistant";
import {createDeviceSpeechAudio} from "./deviceSpeechAudio";
import {centralSpeechOptions,deviceVoices} from "./centralVoicePreferences";
import {notifyBookingUpdated} from "@/data/booking";

/** One existing conversation model per account, shared by chat and general privacy controls. */
const conversations=new Map<string,{model:CentralConversation;locale:string;spaceIncidentId:string|null;spaceWorkspace:boolean;boardId:string|null}>();
let speechOwner: string | null = null;
let speechOperations = Promise.resolve();

/** Expo Speech owns one native queue for the app. Serialize commands across account models. */
function runSpeechOperation<T>(operation: () => T | Promise<T>) {
  const result = speechOperations.then(operation);
  speechOperations = result.then(() => {}, () => {});
  return result;
}
export function setCentralBoardContext(userId:string,boardId:string|null){const session=conversations.get(userId);if(session)session.boardId=boardId&&/^[0-9a-f-]{36}$/i.test(boardId)?boardId:null;}
export function setCentralSpaceIncidentContext(userId:string,incidentId:string|null,spaceWorkspace=false){
  const session=conversations.get(userId);
  if(session){session.spaceIncidentId=incidentId&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(incidentId)?incidentId:null;session.spaceWorkspace=spaceWorkspace;}
}
export function centralConversationFor(userId:string,locale="es-ES"){
  const existing=conversations.get(userId);if(existing){existing.locale=locale;return existing.model;}
  const state={locale,speechEpoch:0,spaceIncidentId:null as string|null,spaceWorkspace:false,boardId:null as string|null,model:null as unknown as CentralConversation};
  const timed=createDeviceSpeechAudio();
  let stopping: Promise<void> | undefined;
  state.model=new CentralConversation(userId,{
    read:key=>AsyncStorage.getItem(key),write:(key,value)=>AsyncStorage.setItem(key,value),remove:key=>AsyncStorage.removeItem(key),
    respond:(messages,signal)=>centralAssistantApi<CentralReply>(userId,"/respond",{messages,requestId:globalThis.crypto?.randomUUID?.(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,consent:true,
      ...(state.spaceIncidentId?{spaceIncidentId:state.spaceIncidentId}:{}),...(state.boardId?{boardId:state.boardId,boardContextConsent:true}:{}),
      ...(state.spaceWorkspace&&state.model.bookingContextSupported?{spaceWorkspace:true}:{}),
      ...(!state.boardId&&!state.spaceIncidentId&&!state.spaceWorkspace&&state.model.bookingContextSupported?{bookingContextVersion:1,...(state.model.bookingContext?{bookingContext:state.model.bookingContext}:{})}:{})},signal),
    confirm:async id=>{const result=await centralAssistantApi<{bookingId:string;status:string}>(userId,"/proposal/confirm",{id,confirmed:true,consent:true});
      if(typeof result.bookingId==="string"&&result.bookingId.trim()&&["PENDING","CONFIRMED"].includes(result.status))notifyBookingUpdated();return result;},
    cancelProposal:()=>centralAssistantApi(userId,"/proposal/cancel",{consent:true}),
    confirmBoard:id=>centralAssistantApi(userId,"/boards/proposal/confirm",{id,confirmed:true,consent:true}),
    cancelBoard:()=>centralAssistantApi(userId,"/boards/proposal/cancel",{consent:true}),
    cloud:{read:()=>centralAssistantApi(userId,"/history"),write:(revision,messages)=>centralAssistantApi(userId,"/history",{consent:true,revision,messages},undefined,"PUT")},
    speak:(text,onStart,onDone,onError,onPlayback,onReading,startAt=0,literal=false)=>{const prefs={...state.model.speech},epoch=++state.speechEpoch;
      if (speechOwner && speechOwner !== userId) conversations.get(speechOwner)?.model.stopSpeech();
      speechOwner = userId;
      const current = () => speechOwner === userId && epoch === state.speechEpoch;
      const finish = (callback: () => void) => {
        if (!current()) return;
        speechOwner = null;
        callback();
      };
      void Speech.getAvailableVoicesAsync().then(voices=>centralSpeechOptions(deviceVoices(voices),prefs,state.locale))
        .catch(()=>({language:prefs.locale??state.locale,rate:prefs.rate})).then(options=>runSpeechOperation(async()=>{
          if(!current())return;
          const spoken=literal?text:text.replace(/```[^\n]*\n?/g,"").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1")
            .replace(/(?:\*\*|__|\*|_|`)/g,"").replace(/^\s{0,3}#{1,6}\s+/gm,"").replace(/^\s*[-+]\s+/gm,"").trim();
          if (!spoken) { finish(onDone); return; }
          await Speech.stop();
          if(!current())return;
          if(timed){timed.start(spoken,{...options,rate:state.model.speech.rate},{onStart:()=>{if(current())onStart();},onDone:()=>{if(current())onDone();},onError:()=>finish(onError),onPlayback:status=>{if(current())onPlayback?.(status);}});return;}
          const phrases = typeof Intl.Segmenter === "function"
            ? Array.from(new Intl.Segmenter(options.language, {granularity:"sentence"}).segment(spoken), part => ({
              offset: part.index,
              text: part.segment.trim(),
            })).filter(part => part.text)
            : [];
          Speech.speak(spoken.slice(startAt),{...options,onStart:()=>{if(current())onStart();},
            onBoundary:(event:unknown)=>{
              if (!current() || !onReading || !event || typeof event !== "object" || !("charIndex" in event)) return;
              const { charIndex } = event;
              if (typeof charIndex !== "number" || !Number.isInteger(charIndex) || charIndex < 0) return;
              const active = phrases.findLastIndex(phrase => phrase.offset <= startAt + charIndex);
              if (active >= 0) onReading({phrases,active});
            },
            onDone:()=>finish(onDone),onStopped:()=>finish(onError),onError:()=>finish(onError)});
        })).catch(()=>finish(onError));
    },
    stop:()=>{
      state.speechEpoch++;
      if (speechOwner !== userId) return stopping;
      speechOwner = null;
      const stopped=timed?.stop().catch(()=>{});
      stopping = runSpeechOperation(async()=>{await stopped;await Speech.stop();});
      const currentStop = stopping;
      void currentStop.catch(()=>{}).then(()=>{if(stopping===currentStop)stopping=undefined;});
      return currentStop;
    },
    timedSpeech:!!timed,
    pause:()=>{const epoch=state.speechEpoch;return runSpeechOperation(async()=>{
      if(speechOwner!==userId||epoch!==state.speechEpoch)return;
      if(timed){await timed.pause();return;}
      try{await Speech.pause();}catch{
        if(speechOwner!==userId||epoch!==state.speechEpoch)return;
        // Android has no system pause. Stop honestly and offer a full replay.
        state.speechEpoch++;speechOwner=null;await Speech.stop();return "restart" as const;
      }
    });},
    resume:()=>{const epoch=state.speechEpoch;return runSpeechOperation(()=>{if(speechOwner===userId&&epoch===state.speechEpoch)return timed?timed.resume():Speech.resume();});},
    seek:seconds=>runSpeechOperation(()=>{if(speechOwner===userId)return timed?.seek(seconds);}),
    setRate:rate=>runSpeechOperation(()=>{if(speechOwner===userId)return timed?.setRate(rate);}),
  });conversations.set(userId,state);return state.model;
}
