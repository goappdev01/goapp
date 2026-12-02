import React from "react";
import {Text,View} from "react-native";
import {Feather} from "@expo/vector-icons";
import {LandingFourthLevelShortcut} from "./LandingFourthLevelShortcut";
/** White = direct action or special access; shares ADMIN/cart/GO Espacios dimensions and finish. */
export function LandingSpecialShortcut({testID,label,icon,left,top,touchSize,visualSize,onPress}:{
  testID:string;label:string;icon:React.ComponentProps<typeof Feather>["name"];left:number;top:number;
  touchSize:number;visualSize:number;onPress:()=>void|Promise<void>;
}) {
  return <LandingFourthLevelShortcut testID={testID} label={label} left={left} top={top} touchSize={touchSize} visualSize={visualSize} onPress={onPress}>
    <View style={{alignItems:"center",justifyContent:"center",gap:1}}>
      <Feather name={icon} size={Math.round(visualSize*.3)} color="#07111F" accessible={false}/>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.85} style={{color:"#07111F",fontSize:Math.max(8,visualSize*.17),lineHeight:Math.max(10,visualSize*.21),fontFamily:"Inter_700Bold",fontWeight:"800",textAlign:"center",paddingHorizontal:1}}>{label}</Text>
    </View>
  </LandingFourthLevelShortcut>;
}
