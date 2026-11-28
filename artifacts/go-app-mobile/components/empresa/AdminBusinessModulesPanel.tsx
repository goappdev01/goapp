import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { ADMIN_MODULE_REVIEW, CATEGORIA_LABEL, CATEGORIA_LABEL_EN, compareAdminModuleProgress, initialAdminModuleAssessment,
  type ModuloEmpresaDef, type AdminModuleAssessment, type AdminModuleProgressRecord } from "@workspace/api-zod";
import { adminModuleProgressRequest, type AdminModuleHistoryRow } from "@/data/adminModuleProgress";
import { AdminProgressOutline, AdminProgressBadge } from "./AdminProgressOutline";
import { AdminModuleProgressEditor } from "./AdminModuleProgressEditor";

const STATES = {
  complete: { label: "Terminado / Visible", en: "Complete / Visible", color: "#43D47C" },
  development: { label: "En desarrollo", en: "In development", color: "#70ADFF" },
  design: { label: "En diseño", en: "In design", color: "#C79AFF" },
  idea: { label: "Idea", en: "Idea", color: "#E2E8F0" },
  critical: { label: "Dependencia crítica", en: "Critical dependency", color: "#FF818C" },
};
const MODE_LABEL = { production: "Interfaz existente", demo: "DEMO", test: "Pruebas / conexión según configuración", documentation: "Documentación", backend: "Backend · sin acceso visual acreditado", design: "Sin interfaz funcional acreditada" };

export function AdminBusinessModulesPanel({ modules, onInfo, onOpen, canOpen }: {
  modules: readonly ModuloEmpresaDef[]; onInfo: (module: { title: string; desc: string; scrollable?: boolean }) => void;
  onOpen: (moduleKey: string) => void; canOpen: (moduleKey: string) => boolean;
}) {
  const admin = useAdminAccess(), view = useGoView(), {lang} = useLanguage(), insets = useSafeAreaInsets();
  const allowed = admin.allowed && !admin.checking && !admin.unavailable && view.isAdminView && !!admin.userId;
  const [snapshot, setSnapshot] = useState<{userId:string; records:AdminModuleProgressRecord[]}|null>(null), [loading,setLoading]=useState(false), [error,setError]=useState("");
  const [editing,setEditing]=useState<string|null>(null),[history,setHistory]=useState<AdminModuleHistoryRow[]>([]),[historyLoading,setHistoryLoading]=useState(false);
  const version=useRef(0),historyVersion=useRef(0),active=useRef({userId:admin.userId,allowed});active.current={userId:admin.userId,allowed};
  const canEdit=allowed&&(admin.level==="owner"||admin.permissions?.includes("development"));
  const refresh=async()=>{
    const token=++version.current,userId=admin.userId;if(!allowed||!userId)return;
    setLoading(true);setError("");
    try{const result=await adminModuleProgressRequest(userId);if(token===version.current&&active.current.allowed&&active.current.userId===userId&&"records"in result)setSnapshot({userId,records:result.records});}
    catch(failure){if(token===version.current){setSnapshot(null);setError(failure instanceof Error?failure.message:"No se pudo recuperar el progreso oficial.");}}
    finally{if(token===version.current)setLoading(false);}
  };
  useEffect(()=>{active.current={userId:admin.userId,allowed};setSnapshot(null);setEditing(null);setHistory([]);if(allowed)void refresh();return()=>{version.current++;historyVersion.current++;active.current={userId:null,allowed:false};};},[allowed,admin.userId]);
  if(!allowed)return null;
  const records=snapshot?.userId===admin.userId?snapshot.records:[],officialReady=snapshot?.userId===admin.userId;
  const rowByKey=new Map(records.map(record=>[record.module_key,record]));
  const info=(mod:ModuloEmpresaDef)=>onInfo({title:lang==="en"?(mod.label_en??mod.label):mod.label,desc:lang==="en"?mod.info_en:mod.info,scrollable:true});
  const review=async(key:string)=>{
    if(!officialReady||!admin.userId)return;
    const token=version.current,historyToken=++historyVersion.current,userId=admin.userId;setEditing(key);setHistory([]);setHistoryLoading(true);setError("");
    try{const result=await adminModuleProgressRequest(userId,key,undefined,true);if(token===version.current&&historyToken===historyVersion.current&&active.current.allowed&&active.current.userId===userId&&"history"in result)setHistory(result.history);}
    catch{if(token===version.current&&historyToken===historyVersion.current)setError("No se pudo recuperar el historial; no se presenta como vacío confirmado.");}
    finally{if(token===version.current&&historyToken===historyVersion.current)setHistoryLoading(false);}
  };
  const selected=editing?rowByKey.get(editing):null;
  if(selected)return <View style={{flex:1}}>
    {!!error&&<Text accessibilityRole="alert" style={{color:"#FFB8BE",padding:12}}>{error}</Text>}
    {historyLoading&&<ActivityIndicator color="#FFFFFF"/>}
    <AdminModuleProgressEditor key={selected.module_key+":"+selected.revision} record={selected} userId={admin.userId!} canEdit={canEdit}
      history={history} onClose={()=>{historyVersion.current++;setEditing(null);}} onSaved={record=>{
        if(!active.current.allowed||active.current.userId!==admin.userId)return;
        setSnapshot(current=>current?{...current,records:current.records.map(old=>old.module_key===record.module_key?record:old)}:current);setEditing(null);setError("");
      }}/>
  </View>;
  const ordered=modules.map(module=>({module,label:lang==="en"?(module.label_en??module.label):module.label,assessment:rowByKey.get(module.key)?.assessment??initialAdminModuleAssessment(module.key)})).sort(compareAdminModuleProgress);
  return <ScrollView testID="admin-business-modules" keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingBottom:insets.bottom+180,gap:14}}>
    <View testID="admin-module-state-legend" style={{padding:14,borderRadius:16,backgroundColor:"#1A1B1F",borderWidth:1,borderColor:"#626776",gap:12}}>
      <Text accessibilityRole="header" style={{color:"#FFFFFF",fontSize:18,fontWeight:"700"}}>{lang==="en"?"Development states":"Estados de desarrollo"}</Text>
      {Object.entries(STATES).map(([key,state])=><View key={key} style={{flexDirection:"row",alignItems:"center",gap:12}}>
        <View style={{width:16,height:16,borderRadius:8,backgroundColor:state.color}}/><Text style={{color:"#F1F3F8",fontSize:15,flex:1}}>{lang==="en"?state.en:state.label}</Text>
      </View>)}
      <Text style={{color:"#D1D5DF",fontSize:14,lineHeight:21}}>El progreso describe desarrollo; no concede permisos ni activa publicación o visibilidad comercial. Una DEMO no equivale a producción terminada.</Text>
    </View>
    <View style={{padding:14,backgroundColor:"#222137",borderRadius:14,gap:8}}>
      <Text style={{color:"#ECEBFF",fontSize:14,lineHeight:21}}>GO/TESO conserva su catálogo modular. El porcentaje requiere alcance y evidencias: implementación, integración, pruebas y aceptación. Sin evaluación acreditada: «Por evaluar», sin arco coloreado.</Text>
      <Text style={{color:"#D1D5DF",fontSize:13}}>Las descripciones, funcionalidades, etiquetas y notas anteriores se conservan en cada ficha. La revisión inicial no transforma etiquetas históricas en porcentajes.</Text>
      <Text style={{color:"#D1D5DF",fontSize:13}}>{modules.length} módulos · {records.filter(record=>record.assessment.percent!==null).length} con evaluación numérica oficial</Text>
    </View>
    {loading&&<ActivityIndicator color="#FFFFFF"/>}
    {!!error&&<Text accessibilityRole="alert" style={{color:"#FFB8BE",fontSize:15}}>{error}</Text>}
    {!officialReady&&!loading&&<Text style={{color:"#FFD38A",fontSize:14}}>Sin lectura oficial confirmada. Se muestra el inventario de revisión; la edición permanece bloqueada.</Text>}
    <TouchableOpacity accessibilityRole="button" onPress={()=>{void refresh();}} style={{minHeight:44,padding:12,borderRadius:12,borderWidth:1,borderColor:"#626776"}}><Text style={{color:"#FFFFFF",fontSize:15}}>Actualizar progreso oficial</Text></TouchableOpacity>
    {ordered.map(({module,assessment})=><AdminModuleCard key={module.key} module={module} assessment={assessment} official={officialReady}
      lang={lang} canOpen={canOpen(module.key)} onOpen={()=>onOpen(module.key)} onInfo={()=>info(module)} canReview={!!rowByKey.get(module.key)}
      onReview={()=>{void review(module.key);}} onSubInfo={sub=>onInfo({title:lang==="en"?(sub.label_en??sub.label):sub.label,desc:lang==="en"?sub.info_en:sub.info,scrollable:true})}/>)}
  </ScrollView>;
}

function AdminModuleCard({module,assessment,official,lang,canOpen,onOpen,onInfo,canReview,onReview,onSubInfo}:{
  module:ModuloEmpresaDef;assessment:AdminModuleAssessment;official:boolean;lang:string;canOpen:boolean;onOpen:()=>void;onInfo:()=>void;canReview:boolean;onReview:()=>void;onSubInfo:(sub:NonNullable<ModuloEmpresaDef["submodulos"]>[number])=>void;
}){
  const [size,setSize]=useState({width:0,height:0}),state=STATES[assessment.state],review=ADMIN_MODULE_REVIEW[module.key];
  const label=lang==="en"?(module.label_en??module.label):module.label;
  const percent=official?assessment.percent:null;
  const progress=percent===null?"Por evaluar":`${percent}% · ${assessment.basis==="verified"?"Verificado":"Estimado"}`;
  const textStyle={color:"#D8DCE7",fontSize:14,lineHeight:21};
  return <View testID={"admin-module-card-"+module.key} onLayout={event=>{const {width,height}=event.nativeEvent.layout;setSize(old=>old.width===width&&old.height===height?old:{width,height});}}
    style={{position:"relative",backgroundColor:"#1A1B1F",borderRadius:16,padding:16,gap:12}}>
    <AdminProgressOutline {...size} percent={percent} color={state.color}/>
    <TouchableOpacity testID={"admin-module-open-"+module.key} accessibilityRole="button" accessibilityLabel={label+" · "+(canOpen?MODE_LABEL[review.mode]:"Información")+" · "+progress}
      onPress={canOpen?onOpen:onInfo} activeOpacity={0.8} style={{gap:12}}>
      <View style={{flexDirection:"row",alignItems:"flex-start",gap:10}}>
        <Text style={{fontSize:25}}>{module.emoji}</Text>
        <View style={{flex:1,minWidth:0,gap:5}}><Text style={{color:"#FFFFFF",fontSize:17,fontWeight:"700"}}>{label}</Text><Text style={textStyle}>{lang==="en"?module.desc_en:module.desc}</Text></View>
        <AdminProgressBadge percent={percent} color={state.color} label={progress}/>
      </View>
      <Text style={{color:state.color,fontSize:15,fontWeight:"700"}}>{lang==="en"?state.en:state.label}{assessment.state==="critical"?" · ⚠":""}</Text>
      <Text style={textStyle}>{progress}</Text>
      <Text style={textStyle}>{MODE_LABEL[review.mode]}{canOpen?" · Abrir ↗":" · Ficha informativa"}</Text>
      <Text style={{...textStyle,fontSize:13}}>Etiqueta anterior: {lang==="en"?module.estado_en:module.estado}</Text>
      <Text style={{...textStyle,fontSize:13}}>{lang==="en"?CATEGORIA_LABEL_EN[module.categoria]:CATEGORIA_LABEL[module.categoria]}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>{(lang==="en"?module.chips_en:module.chips).map(chip=><Text key={chip} style={{color:"#E4D8FF",fontSize:13,paddingHorizontal:8,paddingVertical:4,borderWidth:1,borderColor:"#716286",borderRadius:12}}>{chip}</Text>)}</View>
      {!!module.nota&&<Text style={{...textStyle,color:"#FFD38A"}}>{lang==="en"?(module.nota_en??module.nota):module.nota}</Text>}
      <Text style={textStyle}>{assessment.rationale}</Text>
    </TouchableOpacity>
    {module.submodulos?.map(sub=><TouchableOpacity key={sub.key} accessibilityRole="button" onPress={()=>onSubInfo(sub)} style={{minHeight:44,padding:12,gap:6,borderLeftWidth:2,borderLeftColor:"#A992D8",backgroundColor:"#101116",borderRadius:12}}>
      <Text style={{color:"#FFFFFF",fontSize:15}}>{sub.emoji} {lang==="en"?(sub.label_en??sub.label):sub.label}</Text>
      <Text style={textStyle}>{lang==="en"?sub.desc_en:sub.desc}</Text>
      <Text style={{...textStyle,fontSize:13}}>{(lang==="en"?sub.chips_en:sub.chips).join(" · ")}</Text>
      {sub.accesoDirecto&&<Text style={{...textStyle,color:"#FFD38A"}}>Acceso previsto en catálogo; sin destino funcional acreditado en esta revisión.</Text>}
    </TouchableOpacity>)}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:10}}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={"Información de "+label} onPress={onInfo} style={{minHeight:44,padding:10,borderRadius:12,backgroundColor:"#292D38",flexDirection:"row",alignItems:"center",gap:7}}><Feather name="info" size={18} color="#FFFFFF"/><Text style={{color:"#FFFFFF",fontSize:14}}>Detalles</Text></TouchableOpacity>
      <TouchableOpacity disabled={!canReview} accessibilityRole="button" accessibilityState={{disabled:!canReview}} onPress={onReview} style={{minHeight:44,padding:10,borderRadius:12,backgroundColor:"#292D38",opacity:canReview?1:.5}}><Text style={{color:"#FFFFFF",fontSize:14}}>Evaluación e historial</Text></TouchableOpacity>
    </View>
  </View>;
}
