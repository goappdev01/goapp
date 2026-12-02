import React,{useState} from "react";
import {Text,View,useWindowDimensions,type GestureResponderEvent,type DimensionValue} from "react-native";
import {Feather} from "@expo/vector-icons";
import {GoPressable} from "./GoPressable";

export type GoAudioPlayerProps={
  testID?:string;handedness?:"left"|"right";appearance?:"light"|"dark";
  playing:boolean;busy?:boolean;preparing?:boolean;rate:number;position?:number;duration?:number;status?:string;toggleLabel?:string;toggleIcon?:React.ComponentProps<typeof Feather>["name"];rateLabel?:string;
  onToggle:()=>void|Promise<unknown>;onRate:()=>void|Promise<unknown>;onClose:()=>void|Promise<unknown>;
  onSeek?:(seconds:number)=>void|Promise<unknown>;onActionError?:(error:unknown)=>void;
};
export const formatAudioTime=(value:number)=>{const seconds=Math.floor(Number.isFinite(value)?Math.max(0,value):0);return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");};
/** Shared controls for a real timed source; direct system speech deliberately has no invented timeline. */
export function GoAudioPlayer({testID="go-audio-player",handedness="right",appearance="light",playing,busy=false,preparing=false,rate,position=0,duration=0,status,toggleLabel,toggleIcon,rateLabel,onToggle,onRate,onClose,onSeek,onActionError}:GoAudioPlayerProps){
  const {width,height}=useWindowDimensions(),size=width<360?48:56,landscape=width>height;
  const [trackWidth,setTrackWidth]=useState(0),[preview,setPreview]=useState<number|null>(null);
  const timed=!!onSeek&&Number.isFinite(duration)&&duration>0;
  const clamp=(seconds:number)=>Math.max(0,Math.min(duration,seconds));
  const current=preview??(timed?clamp(position):0),dark=appearance==="dark",color=dark?"#FFFFFF":"#174D3C",button=dark?"#334155":"#D3EBDD";
  const seek=(seconds:number)=>onSeek?.(clamp(seconds));
  const fromTouch=(event:GestureResponderEvent)=>clamp((event.nativeEvent.locationX/Math.max(1,trackWidth))*duration);
  const runSeek=(seconds:number)=>Promise.resolve().then(()=>seek(seconds)).catch(error=>onActionError?.(error));
  const commitSeek=(event:GestureResponderEvent)=>{const target=fromTouch(event);setPreview(target);void runSeek(target).finally(()=>setPreview(null));};
  const percent=(String(current/duration*100)+"%") as DimensionValue;
  const thumbLeft=Math.max(0,Math.min(Math.max(0,trackWidth-18),timed?current/duration*trackWidth-9:0));
  const control=(id:string,label:string,icon:React.ComponentProps<typeof Feather>["name"],press:()=>void|Promise<unknown>,extra?:React.ReactNode)=><GoPressable testID={testID+"-"+id} accessibilityRole="button" accessibilityLabel={label} disabled={busy||(id==="toggle"&&preparing)} onPress={press} onActionError={onActionError} style={{width:size,height:size,borderRadius:size/2,backgroundColor:button,alignItems:"center",justifyContent:"center",flexShrink:0}}><Feather name={icon} size={extra?21:26} color={color}/>{extra}</GoPressable>;
  return <View testID={testID} style={{padding:8,gap:4,borderRadius:16,backgroundColor:dark?"#182A35":"#E7F3EB",borderWidth:1,borderColor:dark?"#6A8291":"#A9CEB5"}}>
    {!!status&&!landscape&&<Text accessibilityLiveRegion="polite" style={{color,fontSize:14,fontWeight:"600",flexShrink:1}}>{status}</Text>}
    {timed&&<View>
      <Text testID={testID+"-time"} style={{color,fontSize:14,textAlign:"center"}}>{formatAudioTime(current)} / {formatAudioTime(duration)}</Text>
      <View testID={testID+"-progress"} accessible accessibilityRole="adjustable" accessibilityLabel="Posición del audio" accessibilityValue={{min:0,max:Math.round(duration),now:Math.round(current),text:formatAudioTime(current)+" de "+formatAudioTime(duration)}} accessibilityActions={[{name:"increment",label:"Avanzar 15 segundos"},{name:"decrement",label:"Retroceder 15 segundos"}]}
        onAccessibilityAction={event=>{void runSeek(position+(event.nativeEvent.actionName==="increment"?15:-15));}}
        onLayout={event=>setTrackWidth(event.nativeEvent.layout.width)} onStartShouldSetResponder={()=>!busy&&trackWidth>0} onMoveShouldSetResponder={()=>!busy&&trackWidth>0} onResponderGrant={event=>setPreview(fromTouch(event))} onResponderMove={event=>setPreview(fromTouch(event))} onResponderRelease={commitSeek} onResponderTerminationRequest={()=>false} onResponderTerminate={()=>setPreview(null)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:0}}>
        <View pointerEvents="none" style={{height:6,borderRadius:3,backgroundColor:dark?"#63788B":"#ABC8B6"}}><View style={{height:6,borderRadius:3,backgroundColor:color,width:percent}}/></View>
        <View testID={testID+"-thumb"} pointerEvents="none" style={{position:"absolute",left:thumbLeft,width:18,height:18,borderRadius:9,backgroundColor:color}}/>
      </View>
    </View>}
    <View testID={testID+"-controls"} style={{flexDirection:handedness==="left"?"row-reverse":"row",alignSelf:handedness==="left"?"flex-start":"flex-end",alignItems:"center",gap:4}}>
      {control("stop","Cerrar reproductor y detener audio","x",onClose)}
      <GoPressable testID={testID+"-rate"} accessibilityRole="button" accessibilityLabel={rateLabel??("Velocidad "+rate+"x; cambiar velocidad")} disabled={busy} onPress={onRate} onActionError={onActionError} style={{width:size,height:size,borderRadius:size/2,backgroundColor:button,alignItems:"center",justifyContent:"center",flexShrink:0}}><Text allowFontScaling maxFontSizeMultiplier={1.2} style={{color,fontSize:17,fontWeight:"700"}}>{rate}×</Text></GoPressable>
      {timed&&control("back","Retroceder 15 segundos","rotate-ccw",()=>seek(position-15),<Text style={{color,fontSize:11,fontWeight:"700"}}>15</Text>)}
      {timed&&control("forward","Avanzar 15 segundos","rotate-cw",()=>seek(position+15),<Text style={{color,fontSize:11,fontWeight:"700"}}>15</Text>)}
      {control("toggle",toggleLabel??(playing?"Pausar audio":"Reproducir audio"),toggleIcon??(playing?"pause":"play"),onToggle)}
    </View>
  </View>;
}
