import React, { useRef, useState } from "react";
import { ActivityIndicator, Keyboard, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ADMIN_MODULE_CRITERIA, ADMIN_MODULE_STATES, adminModuleProgressRecordSchema, adminModuleProgressWriteSchema, type AdminModuleAssessment, type AdminModuleProgressRecord, type AdminModuleProgressWrite } from "@workspace/api-zod";
import { adminModuleProgressRequest, type AdminModuleHistoryRow } from "@/data/adminModuleProgress";

const field = { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#7B8496", backgroundColor: "#222630", color: "#FFFFFF", padding: 12, fontSize: 15 };
const names = { scope: "Alcance acordado", implementation: "Implementación", integration: "Integración", tests: "Pruebas", acceptance: "Aceptación humana" };
const states = { complete: "Terminado", development: "En desarrollo", design: "En diseño", idea: "Idea", critical: "Dependencia crítica" };
const uid = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const n = Math.random()*16|0; return (c === "x" ? n : (n&3)|8).toString(16); });

export function AdminModuleProgressEditor({ record, userId, canEdit, onSaved, onClose, history }: {
  record: AdminModuleProgressRecord; userId: string; canEdit: boolean; onSaved: (record: AdminModuleProgressRecord) => void; onClose: () => void;
  history: readonly AdminModuleHistoryRow[];
}) {
  const [draft, setDraft] = useState<AdminModuleAssessment>(() => JSON.parse(JSON.stringify(record.assessment)));
  const [percent, setPercent] = useState(record.assessment.percent === null ? "" : String(record.assessment.percent));
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [expandedRevision,setExpandedRevision]=useState<number|null>(null);
  const request = useRef<{ fingerprint: string; body: AdminModuleProgressWrite } | null>(null);
  const patch = (value: Partial<AdminModuleAssessment>) => setDraft(current => ({ ...current, ...value }));
  const button = (label: string, action: () => void, selected = false, readOnlyAction = false) => <TouchableOpacity key={label} accessibilityRole="button" accessibilityState={{ selected, disabled: busy||(!canEdit&&!readOnlyAction) }} disabled={busy||(!canEdit&&!readOnlyAction)} onPress={action}
    style={{ minHeight: 46, padding: 10, borderRadius: 12, backgroundColor: selected ? "#31456E" : "#262A34", borderWidth: 1, borderColor: selected ? "#8BB8FF" : "#626776" }}><Text style={{ color: "#FFFFFF", fontSize: 14 }}>{label}</Text></TouchableOpacity>;
  const save = async () => {
    if (busy || !canEdit) return;
    const numeric = percent.trim().replace(",", ".");
    if (draft.basis !== "pending" && !/^\d{1,3}(?:\.\d)?$/.test(numeric)) { setError("Introduce un porcentaje entre 0 y 100, con un decimal como máximo."); return; }
    const assessment = { ...draft, percent: draft.basis === "pending" ? null : Number(numeric) };
    const fingerprint = JSON.stringify(assessment);
    const body = request.current?.fingerprint === fingerprint ? request.current.body : { assessment, expectedRevision: record.revision, requestId: uid() };
    const valid = adminModuleProgressWriteSchema.safeParse(body);
    if (!valid.success) { setError(valid.error.issues[0]?.message ?? "Revisa los campos de la evaluación."); return; }
    request.current = { fingerprint, body: valid.data }; setBusy(true); setError("");
    try {
      const result = await adminModuleProgressRequest(userId, record.module_key, valid.data);
      if (!("record" in result)) throw Error("No se confirmó el registro guardado.");
      onSaved(result.record);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo confirmar el guardado. La edición se conserva."); }
    finally { setBusy(false); }
  };
  return <ScrollView testID="admin-module-editor" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16, paddingBottom: 200, gap: 12 }}>
    <Text accessibilityRole="header" style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "700" }}>Evaluación · {record.module_key}</Text>
    <Text style={{ color: "#D1D5DF", fontSize: 14 }}>Cambiar el avance no activa módulos ni modifica permisos, datos empresariales o publicación comercial. Revisión actual: {record.revision}.</Text>
    <Text style={{ color: "#FFFFFF", fontSize: 16 }}>Estado de desarrollo</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{ADMIN_MODULE_STATES.map(state => button(states[state], () => patch({ state }), draft.state === state))}</View>
    <Text style={{ color: "#FFFFFF", fontSize: 16 }}>Base del porcentaje</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["pending", "estimated", "verified"] as const).map(basis => button({ pending: "Por evaluar", estimated: "Estimación justificada", verified: "Verificado" }[basis], () => patch({ basis }), draft.basis === basis))}</View>
    {draft.basis !== "pending" && <TextInput accessibilityLabel="Porcentaje de avance" value={percent} onChangeText={setPercent} editable={canEdit&&!busy} keyboardType="decimal-pad" style={field} placeholder="0–100" placeholderTextColor="#BCC4D2"/>}
    <TextInput accessibilityLabel="Justificación del avance" multiline value={draft.rationale} onChangeText={rationale => patch({ rationale })} editable={canEdit&&!busy} style={field}/>
    <Text style={{ color: "#FFFFFF", fontSize: 16 }}>Criterios y evidencias</Text>
    {ADMIN_MODULE_CRITERIA.map(key => <View key={key} style={{ gap: 8, padding: 12, backgroundColor: "#1A1B1F", borderRadius: 12 }}>
      <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "700" }}>{names[key]}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{(["pending", "pass", "fail"] as const).map(status => button({ pending: "Pendiente", pass: "Acreditado", fail: "No superado" }[status], () => patch({ criteria: { ...draft.criteria, [key]: { ...draft.criteria[key], status } } }), draft.criteria[key].status === status))}</View>
      <TextInput accessibilityLabel={"Fuente · " + names[key]} placeholder="Ruta, documento o evidencia" placeholderTextColor="#BCC4D2" value={draft.criteria[key].source} editable={canEdit&&!busy} onChangeText={source => patch({ criteria: { ...draft.criteria, [key]: { ...draft.criteria[key], source } } })} style={field}/>
      <TextInput accessibilityLabel={"Evidencia · " + names[key]} multiline value={draft.criteria[key].detail} editable={canEdit&&!busy} onChangeText={detail => patch({ criteria: { ...draft.criteria, [key]: { ...draft.criteria[key], detail } } })} style={field}/>
    </View>)}
    <Text style={{ color: "#FFFFFF", fontSize: 16 }}>Fuentes de la evaluación</Text>
    {draft.evidence.map((item, index) => <View key={index} style={{ gap: 8 }}>
      {(["source", "note", "date"] as const).map(key => <TextInput key={key} accessibilityLabel={{ source: "Fuente", note: "Explicación", date: "Fecha YYYY-MM-DD" }[key]+" "+(index+1)} multiline={key!=="date"} value={item[key]} editable={canEdit&&!busy} style={field}
        onChangeText={value => patch({ evidence: draft.evidence.map((old,i) => i===index ? { ...old, [key]: value } : old) })}/>)}
    </View>)}
    {canEdit&&draft.evidence.length<30&&button("Añadir evidencia",()=>patch({evidence:[...draft.evidence,{source:"",note:"",date:new Date().toISOString().slice(0,10)}]}))}
    {!!error&&<Text accessibilityRole="alert" style={{ color: "#FFB8BE", fontSize: 15 }}>{error}</Text>}
    <View style={{ gap: 10 }}>{busy?<ActivityIndicator color="#FFFFFF"/>:canEdit&&button("Guardar evaluación",()=>{void save();})}{button("Ocultar teclado",()=>Keyboard.dismiss(),false,true)}{button("Volver sin guardar",onClose,false,true)}</View>
    <Text accessibilityRole="header" style={{ color: "#FFFFFF", fontSize: 17 }}>Historial · últimas 100 revisiones</Text>
    {!history.length&&<Text style={{ color: "#D1D5DF" }}>Sin revisiones recuperadas.</Text>}
    {history.map(change=>{const before=adminModuleProgressRecordSchema.safeParse(change.previous_value),after=adminModuleProgressRecordSchema.safeParse(change.new_value);return <View key={change.id} style={{padding:12,gap:6,backgroundColor:"#1A1B1F",borderRadius:12}}>
      <Text style={{color:"#FFFFFF"}}>Revisión {change.revision} · {new Date(change.created_at).toLocaleString()}</Text>
      {before.success&&after.success&&<Text style={{color:"#D1D5DF"}}>{before.data.assessment.percent??"Por evaluar"} → {after.data.assessment.percent??"Por evaluar"} · {after.data.assessment.basis}</Text>}
      {button(expandedRevision===change.revision?"Cerrar revisión "+change.revision:"Ver revisión "+change.revision,()=>setExpandedRevision(expandedRevision===change.revision?null:change.revision),false,true)}
      {expandedRevision===change.revision&&after.success&&<View style={{gap:8}}>
        <Text style={{color:"#FFFFFF"}}>{states[after.data.assessment.state]} · {after.data.assessment.rationale}</Text>
        {after.data.assessment.evidence.map((source,i)=><Text key={i} style={{color:"#D1D5DF"}}>{source.date} · {source.source}{"\n"}{source.note}</Text>)}
        {ADMIN_MODULE_CRITERIA.map(key=><Text key={key} style={{color:"#D1D5DF"}}>{names[key]} · {after.data.assessment.criteria[key].status}{"\n"}{after.data.assessment.criteria[key].source}{"\n"}{after.data.assessment.criteria[key].detail}</Text>)}
      </View>}
    </View>;})}
  </ScrollView>;
}
