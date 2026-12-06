import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React,{useState} from "react";
import {Text, View} from "react-native";
import {Image} from "expo-image";
import {GoPressable} from "@/components/ui/GoPressable";
import type {BookingDesignSelection} from "@/data/booking";
import {useCatalogPhotoSource} from "./CatalogPhotoView";

function DesignPhoto({choice,businessId,title,color}:{choice:BookingDesignSelection;businessId:string;title:string;color:string}){
 const source=useCatalogPhotoSource({id:choice.serviceId,businessId,title,type:"unas",photoUri:choice.photoRef});
 const [open,setOpen]=useState(false);
 return <View style={{gap:4}}>
  <Text style={{color,fontSize:13,fontWeight:"600"}}>Diseño elegido · {title}</Text>
  {source?<GoPressable testID={"booking-design-"+choice.serviceId} accessibilityRole="button" accessibilityLabel={"Ampliar diseño elegido de "+title} onPress={()=>setOpen(true)} style={{width:64,height:64,borderRadius:10,overflow:"hidden"}}><Image source={source} contentFit="cover" style={{width:64,height:64}}/></GoPressable>:<Text testID={"booking-design-unavailable-"+choice.serviceId} style={{color,fontSize:12}}>Fotografía no disponible</Text>}
  <Modal visible={open&&!!source} transparent animationType="fade" onRequestClose={()=>setOpen(false)}><View style={{flex:1,padding:20,backgroundColor:"#000E",justifyContent:"center",gap:12}}><Text style={{color:"#FFF",fontSize:16,fontWeight:"700"}}>{title} · Diseño elegido</Text><Image source={source} contentFit="contain" style={{width:"100%",height:"70%"}}/><GoPressable accessibilityRole="button" accessibilityLabel="Cerrar diseño elegido" onPress={()=>setOpen(false)} style={{minHeight:48,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#FFF",fontSize:16}}>Cerrar</Text></GoPressable></View></Modal>
 </View>;
}
/** Read-only reservation reference. Existing catalogue URL authorization also applies to historical photographs. */
export function BookingDesignPhotos({businessId,designSelections,services,color="#FFF"}:{businessId?:string;designSelections?:readonly BookingDesignSelection[];services?:readonly {id:string;title:string}[];color?:string}){
 if(!businessId||!designSelections?.length)return null;
 return <View testID="booking-design-selections" style={{gap:8,flexShrink:1}}>{designSelections.map(choice=><DesignPhoto key={choice.serviceId} choice={choice} businessId={businessId} title={services?.find(service=>service.id===choice.serviceId)?.title??"Servicio"} color={color}/>)}</View>;
}
