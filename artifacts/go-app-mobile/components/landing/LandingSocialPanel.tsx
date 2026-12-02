import React,{useState} from "react";
import {Linking,Platform,Text,useWindowDimensions,View} from "react-native";
import {FontAwesome6} from "@expo/vector-icons";
import {GoPressable} from "@/components/ui/GoPressable";
import {GO_SOCIAL_NETWORKS,openGoSocial} from "@/data/socialLinks";
import {openNativeGoApplication} from "@/lib/goDeviceTools";
/** Direct bottom sheet contents; no login/permissions flow or nested menus. */
export function LandingSocialPanel({handedness="right",lang="es"}:{handedness?:"left"|"right";lang?:string}){
 const {width,fontScale}=useWindowDimensions(),columns=width<350||fontScale>1.3?2:4;
 const [error,setError]=useState("");
 return <View testID="landing-social-panel" style={{width:"100%",maxWidth:420,alignSelf:handedness==="left"?"flex-start":"flex-end",gap:10}}>
  {Array.from({length:Math.ceil(GO_SOCIAL_NETWORKS.length/columns)},(_,row)=><View key={row} style={{flexDirection:"row",gap:8}}>
   {GO_SOCIAL_NETWORKS.slice(row*columns,(row+1)*columns).map(network=><GoPressable key={network.id} testID={"social-"+network.id} accessibilityRole="button" accessibilityLabel={(lang==="en"?"Open ":"Abrir ")+network.label}
    onPress={async()=>{setError("");try{await openGoSocial(network.id,{platform:Platform.OS,openURL:url=>Linking.openURL(url),openApplication:openNativeGoApplication});}catch{setError(lang==="en"?`Could not open ${network.label}. Try again.`:`No se pudo abrir ${network.label}. Inténtalo otra vez.`);}}}
    style={{flex:1,minHeight:80,paddingVertical:8,alignItems:"center",justifyContent:"center",gap:6,borderRadius:18,backgroundColor:"#222735"}}>
     <View style={{width:48,height:48,borderRadius:24,backgroundColor:"#fff",alignItems:"center",justifyContent:"center"}}><FontAwesome6 brand name={network.icon} size={29} color={network.color} accessible={false}/></View>
     <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.85} style={{color:"#fff",fontSize:13,fontWeight:"600",textAlign:"center"}}>{network.label}</Text>
   </GoPressable>)}
  </View>)}
  {!!error&&<Text accessibilityRole="alert" style={{color:"#fca5a5",fontSize:14}}>{error}</Text>}
 </View>;
}
