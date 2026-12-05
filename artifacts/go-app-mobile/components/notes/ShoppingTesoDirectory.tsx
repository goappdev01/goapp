import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
import { filterShoppingTesoDirectory, type ShoppingPublicTesoEntry } from "@/lib/shoppingTeso";
/** Native public-reader shell. Disabled until an authorized central adapter supplies actual records. */
export function ShoppingTesoDirectory({available=false,records=[]}:{available?:boolean;records?:readonly ShoppingPublicTesoEntry[]}){
 const [text,setText]=useState(""),[brand,setBrand]=useState(""),[format,setFormat]=useState(""),[code,setCode]=useState(""),[error,setError]=useState(""),[rows,setRows]=useState<ShoppingPublicTesoEntry[]|null>(null);
 if(!available)return <View testID="shopping-rating-directory-pending"><Text style={s.text}>El directorio público está pendiente de habilitación. No se están consultando ni publicando valoraciones.</Text></View>;
 const input=(id:string,label:string,value:string,set:(v:string)=>void)=><View style={{gap:4}}><Text style={s.text}>{label}</Text><TextInput testID={id} accessibilityLabel={label} value={value} onChangeText={set} style={s.input}/></View>;
 return <View style={{gap:10}} testID="shopping-rating-directory">
  {input("shopping-rating-search","Producto",text,setText)}{input("shopping-rating-brand","Marca",brand,setBrand)}{input("shopping-rating-format","Presentación",format,setFormat)}{input("shopping-rating-code","Código TESO (opcional)",code,setCode)}
  <GoPressable testID="shopping-rating-search-submit" onPress={()=>{try{setRows(filterShoppingTesoDirectory(records,{text,brand,format,...(code.trim()?{code:Number(code)}:{})}));setError("");}catch(e){setError((e as Error).message);}}} style={s.button}><Text style={s.text}>Buscar valoraciones</Text></GoPressable>
  {!!error&&<Text accessibilityRole="alert" style={s.text}>{error}</Text>}
  {rows?.length===0&&<Text style={s.text}>Sin valoraciones para esta búsqueda.</Text>}
  {rows?.map(row=><View key={row.ratingId} style={s.card}><Text style={s.title}>{row.name}</Text><Text style={s.text}>{row.brand+" · "+row.format}</Text><Text style={s.text}>{"TESO "+row.code+" · "+row.validRatingsCount+" valoraciones válidas · "+row.date}</Text>{row.insufficientData&&<Text style={s.text}>Valoraciones insuficientes para una conclusión representativa.</Text>}{!!row.comment&&<Text style={s.text}>{row.comment}</Text>}<Text style={s.text}>Opinión de consumidores, no certificación sanitaria.</Text></View>)}
 </View>;
}
const s=StyleSheet.create({text:{fontSize:15,color:"#243c55"},title:{fontSize:17,fontWeight:"700",color:"#173a60"},input:{minHeight:44,borderWidth:1,borderColor:"#adc6d9",borderRadius:10,padding:10,fontSize:17,color:"#16334e",backgroundColor:"#fff"},button:{minHeight:44,borderRadius:12,padding:12,backgroundColor:"#e6f3ff",alignItems:"center",justifyContent:"center"},card:{padding:12,borderRadius:12,borderWidth:1,borderColor:"#bdd4e5",gap:5,backgroundColor:"#fff"}});
