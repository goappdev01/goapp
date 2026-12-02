import React,{useState} from "react";
import {Text,TextInput,View} from "react-native";
import {GoPressable} from "@/components/ui/GoPressable";
import {calculateGoExpression} from "@/lib/goCalculator";
/** Embedded directly in the existing GO sheet; all arithmetic stays on device. */
export function GoCalculator({onOpenAi}:{onOpenAi:()=>void}){
 const [expression,setExpression]=useState(""),[error,setError]=useState(""),[evaluated,setEvaluated]=useState(false);
 const enter=(key:string)=>{setError("");setEvaluated(false);if(key==="AC"){setExpression("");return;}if(key==="⌫"){setExpression(s=>s.slice(0,-1));return;}if(key==="±"){setExpression(s=>s.startsWith("-(")&&s.endsWith(")")?s.slice(2,-1):s?"-("+s+")":"-");return;}
  if(key==="="){try{setExpression(String(calculateGoExpression(expression)).replace(".",","));setEvaluated(true);}catch(e){setError((e as Error).message);}return;}setExpression(s=>((evaluated&&/^[0-9,]$/.test(key)?"":s)+key).slice(0,200));};
 return <View testID="go-calculator" style={{gap:8}}>
  <TextInput testID="go-calculator-expression" accessibilityLabel="Operación" value={expression} onChangeText={v=>{setExpression(v);setError("");setEvaluated(false);}} maxLength={200} keyboardType="numbers-and-punctuation" onSubmitEditing={()=>enter("=")} style={{color:"#fff",fontSize:28,minHeight:52,borderWidth:1,borderColor:"#7b8490",borderRadius:14,padding:12,textAlign:"right"}}/>
  {!!error&&<Text accessibilityRole="alert" style={{color:"#fca5a5"}}>{error}</Text>}
  {[["AC","⌫","%","÷"],["7","8","9","×"],["4","5","6","−"],["1","2","3","+"],["±","0",",","="]].map((row,i)=><View key={i} style={{flexDirection:"row",gap:8}}>{row.map(key=><GoPressable key={key} accessibilityRole="button" accessibilityLabel={key==="⌫"?"Borrar última cifra":key} onPress={()=>enter(key)} style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:18,backgroundColor:key==="="?"#facc15":"#252936"}}><Text style={{fontSize:22,fontWeight:"700",color:key==="="?"#111827":"#fff"}}>{key}</Text></GoPressable>)}</View>)}
  <GoPressable testID="go-calculator-ai" accessibilityRole="button" onPress={onOpenAi} style={{minHeight:44,alignItems:"center",justifyContent:"center"}}><Text style={{color:"#fde047",fontWeight:"700"}}>GO IA</Text></GoPressable>
 </View>;
}
