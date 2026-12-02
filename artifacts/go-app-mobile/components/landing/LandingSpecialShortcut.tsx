import React from "react";
import {Text,View} from "react-native";
import {Feather} from "@expo/vector-icons";
import {LandingFourthLevelShortcut} from "./LandingFourthLevelShortcut";
/** White = direct action or special access; shares ADMIN/cart/GO Espacios dimensions and finish. */
export function LandingSpecialShortcut({testID,label,icon,left,top,touchSize,visualSize,onPress}:{
  testID:string;label:string;icon?:React.ComponentProps<typeof Feather>["name"];left:number;top:number;
  touchSize:number;visualSize:number;onPress:()=>void|Promise<void>;
}) {
  return <LandingFourthLevelShortcut testID={testID} label={label} left={left} top={top} touchSize={touchSize} visualSize={visualSize} onPress={onPress}>
    <View style={{width:visualSize-(icon ? 6 : 2),alignItems:"center",justifyContent:"center",gap:1}}>
      {icon && <Feather name={icon} size={Math.round(visualSize*.3)} color="#07111F" accessible={false}/>}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={icon ? .85 : .65} style={{color:"#07111F",fontSize:Math.max(8,visualSize*(icon ? .17 : .21)),lineHeight:Math.max(10,visualSize*(icon ? .21 : .26)),fontFamily:"Inter_700Bold",fontWeight:"800",textAlign:"center",paddingHorizontal:icon ? 1 : 0}}>{label}</Text>
    </View>
  </LandingFourthLevelShortcut>;
}
