import React from "react";
import {MaterialCommunityIcons} from "@expo/vector-icons";
import {View} from "react-native";
import {LandingFourthLevelShortcut} from "./LandingFourthLevelShortcut";
export function LandingQuickTool({kind,label,left,top,touchSize,visualSize,onPress,onAskAi,active=false,busy}:{kind:"reminder"|"calculator"|"torch";label:string;left:number;top:number;touchSize:number;visualSize:number;onPress:()=>void|Promise<void>;active?:boolean;busy?:boolean;onAskAi:()=>void}){
 const icons={reminder:"bell-outline",calculator:"calculator",torch:"flashlight"} as const;
 return <LandingFourthLevelShortcut testID={"landing-"+kind} label={label} left={left} top={top} touchSize={touchSize} visualSize={visualSize} onPress={onPress} busy={busy} onLongPress={onAskAi} hint="GO IA: pulsación prolongada">
  <View style={{width:visualSize-4,height:visualSize-4,borderRadius:visualSize/2,backgroundColor:active?"#fde047":"transparent",alignItems:"center",justifyContent:"center"}}>
   <MaterialCommunityIcons name={icons[kind]} size={Math.round(visualSize*.53)} color="#07111F" accessible={false}/>
  </View>
 </LandingFourthLevelShortcut>;
}
