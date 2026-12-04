import React,{useState} from "react";
import {Text,View,useWindowDimensions} from "react-native";
import {Feather} from "@expo/vector-icons";
import {GoAiIdentity} from "@/components/ai/GoAiIdentity";
import {GoPressable} from "@/components/ui/GoPressable";
import {shoppingListOrbitLayout} from "@/lib/shoppingScreenLayout";

export type ShoppingListAction={id:string;label:string;icon:React.ComponentProps<typeof Feather>["name"];onPress:()=>void|Promise<void>;disabled?:boolean;destructive?:boolean};

export function ShoppingListOrbitMenu({actions,width,handedness,busy,onGo}:{actions:ShoppingListAction[];width:number;handedness:"left"|"right";busy:boolean;onGo:()=>void}){
  const layout=shoppingListOrbitLayout(width,actions.length,handedness),{fontScale}=useWindowDimensions();
  const [labelWidths,setLabelWidths]=useState<Record<string,number>>({});
  return <View testID="shopping-lists-thumb-menu" style={{width:layout.width,height:layout.height,alignSelf:handedness==="left"?"flex-start":"flex-end"}}>
    <GoPressable testID="shopping-lists-go" accessibilityRole="button" accessibilityLabel="GO IA de mis listas" busy={busy} onPress={onGo} style={{position:"absolute",left:layout.center.x,top:layout.center.y,width:layout.center.diameter,height:layout.center.diameter,borderRadius:layout.center.diameter/2,backgroundColor:"#f9cb55",borderWidth:3,borderColor:"#fff2ba",alignItems:"center",justifyContent:"center"}}><GoAiIdentity testID="shopping-lists-go-identity" size={layout.center.diameter-6} activity="available"/></GoPressable>
    {actions.map((action,index)=><View key={action.id} testID={"shopping-lists-action-"+index} style={{position:"absolute",left:layout.points[index].x,top:layout.points[index].y,width:layout.diameter,height:layout.diameter}}>
      <Text testID={action.id+"-measure"} accessible={false} pointerEvents="none" allowFontScaling={false} numberOfLines={1} onTextLayout={event=>{const measured=event.nativeEvent.lines[0]?.width;if(measured&&Number.isFinite(measured))setLabelWidths(old=>Math.abs((old[action.label]||0)-measured)<.1?old:{...old,[action.label]:measured});}} style={{position:"absolute",width:1024,opacity:0,fontSize:14,fontWeight:"700"}}>{action.label}</Text>
      <GoPressable testID={action.id} accessibilityRole="button" accessibilityLabel={action.label} busy={busy} disabled={action.disabled} onPress={action.onPress}
        style={{width:layout.diameter,height:layout.diameter,borderRadius:layout.diameter/2,borderWidth:1.5,borderColor:action.destructive?"#e6a8ad":"#c8dff2",backgroundColor:action.destructive?"#fff2f2":"#fff",alignItems:"center",justifyContent:"center",gap:2,padding:4,shadowColor:"#244c7b",shadowOpacity:.1,shadowRadius:5,shadowOffset:{width:0,height:3},opacity:action.disabled ? .45 : 1}}>
        <Feather name={action.icon} size={22} color={action.destructive?"#b42332":"#2177bd"}/>
        <Text testID={action.id+"-label"} allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.92} style={{fontSize:Math.min((layout.diameter>=90?16:14)*Math.max(1,Math.min(fontScale,1.3)),layout.diameter*.86*14/(labelWidths[action.label]||action.label.length*14*.5)),fontWeight:"700",color:action.destructive?"#b42332":"#173a68",textAlign:"center",width:"100%",flexShrink:1}}>{action.label}</Text>
      </GoPressable>
    </View>)}
  </View>;
}
