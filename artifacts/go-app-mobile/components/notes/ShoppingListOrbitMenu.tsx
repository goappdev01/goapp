import React from "react";
import {Text,View} from "react-native";
import {Feather} from "@expo/vector-icons";
import {GoPressable} from "@/components/ui/GoPressable";
import {shoppingListOrbitLayout} from "@/lib/shoppingScreenLayout";

export type ShoppingListAction={id:string;label:string;icon:React.ComponentProps<typeof Feather>["name"];onPress:()=>void|Promise<void>;disabled?:boolean;destructive?:boolean};

export function ShoppingListOrbitMenu({actions,width,handedness,busy}:{actions:ShoppingListAction[];width:number;handedness:"left"|"right";busy:boolean}){
  const layout=shoppingListOrbitLayout(width,actions.length,handedness);
  return <View testID="shopping-lists-thumb-menu" style={{width:layout.width,height:layout.height,alignSelf:handedness==="left"?"flex-start":"flex-end"}}>
    {actions.map((action,index)=><View key={action.id} testID={"shopping-lists-action-"+index} style={{position:"absolute",left:layout.points[index].x,top:layout.points[index].y,width:layout.diameter,height:layout.diameter}}>
      <GoPressable testID={action.id} accessibilityRole="button" accessibilityLabel={action.label} busy={busy} disabled={action.disabled} onPress={action.onPress}
        style={{width:layout.diameter,height:layout.diameter,borderRadius:layout.diameter/2,borderWidth:1.5,borderColor:action.destructive?"#e6a8ad":"#c8dff2",backgroundColor:action.destructive?"#fff2f2":"#fff",alignItems:"center",justifyContent:"center",gap:4,padding:7,shadowColor:"#244c7b",shadowOpacity:.1,shadowRadius:5,shadowOffset:{width:0,height:3},opacity:action.disabled ? .45 : 1}}>
        <Feather name={action.icon} size={22} color={action.destructive?"#b42332":"#2177bd"}/>
        <Text testID={action.id+"-label"} numberOfLines={action.label.includes(" ")?2:1} adjustsFontSizeToFit minimumFontScale={.5} style={{fontSize:13,fontWeight:"700",color:action.destructive?"#b42332":"#173a68",textAlign:"center",width:"100%",flexShrink:1}}>{action.label.replace(" ","\n")}</Text>
      </GoPressable>
    </View>)}
  </View>;
}
