import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React, { useEffect, useRef, useState } from "react";
import {SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions, type TextStyle} from "react-native";
export const financeStyles = StyleSheet.create({
 root:{flex:1,backgroundColor:"#F7F8FA"}, content:{padding:16,paddingBottom:110,gap:12}, card:{backgroundColor:"#FFFFFF",borderRadius:16,padding:16,gap:10,borderWidth:1,borderColor:"#E2E6EB"},
 activityRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:10},
 nav:{flexDirection:"row",flexWrap:"wrap",gap:8}, navCard:{flexBasis:"47%",flexGrow:1,minHeight:54,flexDirection:"row",alignItems:"center",borderWidth:1,borderColor:"#E2E6EB",borderRadius:13,paddingHorizontal:10,paddingVertical:12,gap:6,backgroundColor:"#FFFFFF"},navLabel:{flex:1,color:"#232A35",fontSize:12.5,fontWeight:"600"},
 planBar:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:12}, pill:{color:"#34445D",fontSize:12},
 footer:{backgroundColor:"#FFFFFF",paddingTop:10,paddingBottom:12,paddingLeft:16,paddingRight:84,gap:8,borderTopWidth:1,borderTopColor:"#E2E6EB"},
 metricGrid:{flexDirection:"row",flexWrap:"wrap",gap:10},metric:{width:"47%",flexGrow:1,padding:14,borderRadius:14,backgroundColor:"#FFFFFF",gap:7},metricValue:{fontSize:21,fontWeight:"800",color:"#171B22",fontVariant:["tabular-nums"]},
 empty:{padding:20,borderRadius:16,backgroundColor:"#FFFFFF",gap:12}, sectionLink:{paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#E2E6EB"},
 title:{fontSize:18,fontWeight:"800",color:"#171B22"}, heading:{fontSize:16,fontWeight:"700",color:"#171B22"}, text:{color:"#232A35",fontSize:14}, note:{color:"#626A77",fontSize:12},
 row:{flexDirection:"row",flexWrap:"wrap",gap:8,alignItems:"center"}, input:{color:"#171B22",backgroundColor:"#F6F7F9",borderWidth:1,borderColor:"#CBD1DA",borderRadius:8,padding:10,minHeight:44},
 label:{color:"#505A69",fontSize:12,marginBottom:4}, button:{borderRadius:9,borderWidth:1,borderColor:"#CAD1DC",paddingVertical:10,paddingHorizontal:13,minHeight:44,maxWidth:"100%",justifyContent:"center",backgroundColor:"#FFFFFF"},
 selected:{backgroundColor:"#EDF1F7",borderColor:"#8195B3"}, error:{color:"#A33436",padding:8}, calculated:{color:"#34445D",fontVariant:["tabular-nums"]},
 cell:{width:165,padding:9,borderBottomWidth:1,borderColor:"#E6E9EF",color:"#344052",fontSize:12}, check:{color:"#465E80",fontSize:17},
});
export function FinanceButton({label,onPress,selected=false,disabled=false}:{label:string;onPress:()=>void;selected?:boolean;disabled?:boolean}) {
 return <TouchableOpacity accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress} style={[financeStyles.button,selected&&financeStyles.selected,disabled&&{opacity:0.4}]}><Text style={financeStyles.text}>{label}</Text></TouchableOpacity>;
}
export function FinanceField({label,value,onChange,placeholder,multiline=false,disabled=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;multiline?:boolean;disabled?:boolean}) {
 return <View style={{minWidth:155,flexGrow:1}}><Text style={financeStyles.label}>{label}</Text><TextInput accessibilityLabel={label} editable={!disabled} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#747D8C" multiline={multiline} style={[financeStyles.input,multiline&&{minHeight:100}]}/></View>;
}
export function parseFinanceNumber(text:string,integer=false):number|null{
 const input=text.trim().replace(/[\s\u00a0]/g,"");if(!input)return null;
 const normalized=integer
  ? /^\d{1,3}(?:\.\d{3})+$/.test(input)?input.replace(/\./g,""):input
  : /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(input)?input.replace(/\./g,"").replace(",","."):input.replace(",",".");
 if(!(integer?/^\d+$/:/^-?\d+(?:\.\d*)?$/).test(normalized))return Number.NaN;
 return Number(normalized);
}
export function FinanceNumber({label,value,onChange,placeholder,disabled=false,compact=false,integer=false}:{label:string;value:number|null;onChange:(v:number|null)=>void;placeholder?:string;disabled?:boolean;compact?:boolean;integer?:boolean}) {
 const display=(current:number|null)=>current===null?"":integer?new Intl.NumberFormat("es-ES",{maximumFractionDigits:0}).format(current):String(current);
 const [draft,setDraft]=useState(display(value));
 const focused=useRef(false),draftRef=useRef(draft),emitted=useRef(value);
 useEffect(()=>{if(!focused.current&&!Number.isNaN(value)){const text=display(value);draftRef.current=text;setDraft(text);}},[value,integer]);
 const publish=(text:string)=>{draftRef.current=text;setDraft(text);const next=parseFinanceNumber(text,integer);if(!Object.is(emitted.current,next)){emitted.current=next;onChange(next);}};
 return <View style={compact?{minWidth:0,flex:1}:{minWidth:155,flexGrow:1}}>{!compact&&<Text style={financeStyles.label}>{label}</Text>}<TextInput accessibilityLabel={label} editable={!disabled} value={draft} onFocus={()=>{focused.current=true;emitted.current=value;}} onChangeText={publish} onEndEditing={event=>{publish(event.nativeEvent.text??draftRef.current);focused.current=false;}} onBlur={()=>{focused.current=false;}} placeholder={placeholder||"Sin dato"} placeholderTextColor="#747D8C" keyboardType="numbers-and-punctuation" style={[financeStyles.input,compact&&{fontSize:17,fontWeight:"500",borderWidth:1.5,borderColor:"#778397",paddingHorizontal:8}]}/></View>;
}
export function FinanceTable({headers,rows,valueStyle,responsive=false,hideRowTitle=false}:{headers:string[];rows:(string|number)[][];valueStyle?:TextStyle;responsive?:boolean;hideRowTitle?:boolean}) {
 if(responsive)return <View style={{gap:6}}>{rows.map((row,i)=>{
  const activity=headers[1]==="Actividad",firstMetric=activity?2:1;
  return <View key={i} style={{backgroundColor:"#FFFFFF",borderWidth:1,borderColor:"#E2E6EB",borderRadius:10,padding:10,gap:4}}>
   {!hideRowTitle&&<Text selectable style={[financeStyles.text,{fontWeight:"700"}]}>{row[0]}{activity?" · "+row[1]:""}</Text>}
   <View testID="finance-result-metrics" style={{flexDirection:"row",gap:6}}>{row.slice(firstMetric).map((cell,j)=><View key={j} style={{flex:1,minWidth:0}}><Text numberOfLines={1} adjustsFontSizeToFit style={financeStyles.label}>{headers[j+firstMetric]}</Text><Text selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} accessibilityLabel={headers[j+firstMetric]+": "+cell} style={[financeStyles.calculated,financeStyles.text,{flexShrink:1},j>0&&{color:"#20784B"},valueStyle]}>{cell}</Text></View>)}</View>
  </View>;
 })}</View>;
 return <ScrollView horizontal><View><View style={{flexDirection:"row"}}>{headers.map((h,i)=><Text key={i} style={[financeStyles.cell,{fontWeight:"800",color:"#171B22"}]}>{h}</Text>)}</View>{rows.map((row,i)=><View key={i} style={{flexDirection:"row"}}>{row.map((cell,j)=><Text key={j} selectable numberOfLines={valueStyle&&j>0?1:undefined} adjustsFontSizeToFit={!!valueStyle&&j>0} minimumFontScale={0.75} style={[financeStyles.cell,financeStyles.calculated,j>0&&cell!=="Sin dato"&&valueStyle]}>{cell}</Text>)}</View>)}</View></ScrollView>;
}
export const financialMoney=(value:number|null|undefined,currency:string,fractionDigits?:number)=>value===null||value===undefined?"Sin dato":new Intl.NumberFormat("es-ES",{style:"currency",currency,...(fractionDigits===undefined?{}:{minimumFractionDigits:fractionDigits,maximumFractionDigits:fractionDigits})}).format(value);
export const financialCount=(value:number|null|undefined)=>value===null||value===undefined?"Sin dato":new Intl.NumberFormat("es-ES",{maximumFractionDigits:2}).format(value);

export function FinanceChoice({label,value,options,onChange,disabled=false,mobileSheet=false}:{label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void;disabled?:boolean;mobileSheet?:boolean}){
 const [open,setOpen]=useState(false);const selected=options.find(item=>item.value===value);
 const viewport=useWindowDimensions();const close=()=>setOpen(false);
 const optionsList=<ScrollView nestedScrollEnabled style={{maxHeight:mobileSheet?Math.min(420,viewport.height*.52):225}} keyboardShouldPersistTaps="handled">{options.map(item=><TouchableOpacity key={item.value} accessibilityRole="button" accessibilityState={{selected:item.value===value}} onPress={()=>{onChange(item.value);close();}} style={{minHeight:44,paddingHorizontal:12,paddingVertical:10,justifyContent:"center"}}><Text numberOfLines={2} style={financeStyles.text}>{item.label}</Text></TouchableOpacity>)}</ScrollView>;
 return <View style={{flexGrow:1,flexShrink:1,minWidth:0,gap:4}}><Text style={financeStyles.label}>{label}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={label} accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={()=>setOpen(v=>!v)} style={financeStyles.input}><Text numberOfLines={1} style={financeStyles.text}>{selected?.label||"Seleccionar"} ▾</Text></TouchableOpacity>{open&&(mobileSheet?<Modal visible transparent animationType="slide" onRequestClose={close}><View style={financeMobile.sheetOverlay}><TouchableOpacity accessibilityLabel="Cerrar selector" onPress={close} style={financeMobile.backdrop}/><SafeAreaView style={financeMobile.sheetSafe}><View style={[financeMobile.sheet,{maxHeight:Math.min(540,viewport.height*.78)}]}><Text style={financeMobile.sheetTitle}>{label}</Text>{optionsList}</View></SafeAreaView></View></Modal>:optionsList)}</View>;
}

export function FinanceMultiChoice({label,values,options,onChange,onExpandedChange,mobileSheet=false,displayLabel}:{label:string;displayLabel?:string;values:string[];options:{value:string;label:string}[];onChange:(values:string[])=>void;onExpandedChange?:(open:boolean)=>void;mobileSheet?:boolean}){
 const [open,setOpen]=useState(false);const selected=options.filter(item=>values.includes(item.value));
 const viewport=useWindowDimensions();
 const country=label.startsWith("País");const noun=country?"países":"actividades"; const title=selected.length===options.length?(country?"Todos los países":"Todas las actividades"):selected.length===1?selected[0].label:selected.length?selected.length+" "+noun:"Seleccionar "+noun;
 const close=()=>{setOpen(false);onExpandedChange?.(false);};
 const optionsList=<ScrollView nestedScrollEnabled style={{maxHeight:mobileSheet?Math.min(420,viewport.height*.52):225}} keyboardShouldPersistTaps="handled">{options.map(item=><TouchableOpacity key={item.value} accessibilityRole="checkbox" accessibilityLabel={item.label} accessibilityState={{checked:values.includes(item.value)}} onPress={()=>onChange(values.includes(item.value)?values.filter(v=>v!==item.value):[...values,item.value])} style={{minHeight:44,paddingHorizontal:12,paddingVertical:10,flexDirection:"row",gap:8,alignItems:"center"}}><Text style={financeStyles.check}>{values.includes(item.value)?"☑":"☐"}</Text><Text numberOfLines={2} style={[financeStyles.text,{flexShrink:1}]}>{item.label}</Text></TouchableOpacity>)}</ScrollView>;
 return <View style={{flexGrow:1,flexShrink:1,minWidth:0,gap:4}}><Text style={financeStyles.label}>{displayLabel??label}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={label} accessibilityState={{expanded:open}} onPress={()=>{setOpen(v=>!v);onExpandedChange?.(!open);}} style={financeStyles.input}><Text numberOfLines={1} style={financeStyles.text}>{title} ▾</Text></TouchableOpacity>{open&&(mobileSheet?
  <Modal visible transparent animationType="slide" onRequestClose={close}><View style={financeMobile.sheetOverlay}><TouchableOpacity accessibilityLabel="Cerrar selector" onPress={close} style={financeMobile.backdrop}/><SafeAreaView style={financeMobile.sheetSafe}><View style={[financeMobile.sheet,{maxHeight:Math.min(540,viewport.height*.78)}]}><Text style={financeMobile.sheetTitle}>{label}</Text><View style={financeMobile.sheetActions}>{[["Todos",()=>onChange(options.map(item=>item.value))],["Limpiar",()=>onChange([])],["Listo",close]].map(([name,press])=><TouchableOpacity key={name as string} accessibilityRole="button" accessibilityLabel={name as string} onPress={press as ()=>void} style={financeMobile.sheetAction}><Text style={financeMobile.sheetActionText}>{name as string}</Text></TouchableOpacity>)}</View>{optionsList}</View></SafeAreaView></View></Modal>
  :<View style={{borderRadius:10,backgroundColor:"#F6F7F9"}}><View style={financeStyles.row}><FinanceButton label="Todos" onPress={()=>onChange(options.map(item=>item.value))}/><FinanceButton label="Limpiar" onPress={()=>onChange([])}/><FinanceButton label="Listo" onPress={close}/></View>{optionsList}</View>)}</View>;
}
const financeMobile=StyleSheet.create({sheetOverlay:{flex:1,justifyContent:"flex-end"},backdrop:{position:"absolute",top:0,right:0,bottom:0,left:0,backgroundColor:"rgba(10,20,32,.38)"},sheetSafe:{backgroundColor:"#FFFFFF",borderTopLeftRadius:16,borderTopRightRadius:16,paddingHorizontal:12,paddingTop:10,paddingBottom:10},sheet:{width:"100%",maxWidth:520,alignSelf:"center",gap:8},sheetTitle:{color:"#171B22",fontSize:16,fontWeight:"700",paddingHorizontal:4},sheetActions:{flexDirection:"row",gap:8},sheetAction:{flex:1,minWidth:0,minHeight:44,borderRadius:8,borderWidth:1,borderColor:"#CBD1DA",alignItems:"center",justifyContent:"center"},sheetActionText:{fontSize:13,fontWeight:"700",color:"#344052"}});
