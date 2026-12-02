import {requireOptionalNativeModule} from "expo";
import {createAudioPlayer,type AudioPlayer,type AudioStatus} from "expo-audio";
import type {CentralSpeechPlayback} from "./centralConversation";

type SpeechAudioModule={isAvailable:()=>boolean;synthesize:(options:{text:string;language:string;voice?:string})=>Promise<{uri:string}>;dispose:(uri:string)=>Promise<void>;cancel:()=>Promise<void>};
type Callbacks={onStart:()=>void;onDone:()=>void;onError:()=>void;onPlayback?:(state:CentralSpeechPlayback)=>void};
/** A real file from the device voice is required for seconds, scrubbing and pitch-correct speed. */
export function createDeviceSpeechAudio(){
  let native:SpeechAudioModule|null=null;
  try{native=requireOptionalNativeModule<SpeechAudioModule>("GoSpeechAudio");if(!native?.isAvailable())return null;}catch{return null;}
  const synthesis=native;
  let generation=0,player:AudioPlayer|null=null,uri:string|null=null,subscription:{remove:()=>void}|null=null,callbacks:Callbacks|null=null,finished=false,desiredRate=1;
  const release=()=>{subscription?.remove();subscription=null;const previous=player;player=null;previous?.pause();previous?.remove();const file=uri;uri=null;if(file)void synthesis.dispose(file).catch(()=>{});};
  const snapshot=(status:AudioStatus):CentralSpeechPlayback=>({position:Number.isFinite(status.currentTime)?Math.max(0,status.currentTime):0,duration:Number.isFinite(status.duration)?Math.max(0,status.duration):0,playing:status.playing&&!status.isBuffering,seekable:status.isLoaded&&Number.isFinite(status.duration)&&status.duration>0});
  return{
    start(text:string,options:{language:string;voice?:string;rate:number},next:Callbacks){
      const token=++generation;release();callbacks=next;finished=false;desiredRate=options.rate;
      void synthesis.synthesize({text,language:options.language,...(options.voice?{voice:options.voice}:{})}).then(result=>{
        if(token!==generation){void synthesis.dispose(result.uri).catch(()=>{});return;}
        if(!result.uri.startsWith("file://"))throw Error("La voz del dispositivo no generó un archivo local.");
        uri=result.uri;const audio=createAudioPlayer({uri},{updateInterval:100});player=audio;audio.shouldCorrectPitch=true;audio.setPlaybackRate(desiredRate,"high");
        subscription=audio.addListener("playbackStatusUpdate",status=>{
          if(token!==generation)return;
          next.onPlayback?.(snapshot(status));
          if(status.error){generation++;callbacks=null;release();next.onError();return;}
          if(status.playing&&!status.isBuffering)next.onStart();
          if(status.didJustFinish&&!finished){finished=true;next.onDone();}
        });
        audio.play();
      }).catch(()=>{if(token===generation){release();next.onError();}});
    },
    async stop(){generation++;callbacks=null;release();await synthesis.cancel();},
    async pause(){player?.pause();},
    async resume(){const audio=player,token=generation;if(!audio)return;if(audio.duration>0&&audio.currentTime>=audio.duration-.05)await audio.seekTo(0,0,0);if(token!==generation||player!==audio)return;finished=false;audio.play();},
    async seek(seconds:number){const audio=player,token=generation;if(!audio||!audio.isLoaded||!Number.isFinite(audio.duration)||audio.duration<=0)throw Error("El audio todavía no está preparado.");const target=Math.max(0,Math.min(audio.duration,seconds));await audio.seekTo(target,0,0);if(token!==generation||player!==audio)return;finished=false;if(target<audio.duration)audio.play();else audio.pause();callbacks?.onPlayback?.(snapshot(audio.currentStatus));},
    async setRate(rate:number){desiredRate=rate;player?.setPlaybackRate(rate,"high");},
  };
}
