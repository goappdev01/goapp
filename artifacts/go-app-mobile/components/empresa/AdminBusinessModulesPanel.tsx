import { GoPressable } from "@/components/ui/GoPressable";
import React, { useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { ADMIN_MODULE_REVIEW, CATEGORIA_LABEL, CATEGORIA_LABEL_EN, compareAdminModuleProgress, initialAdminModuleAssessment,
  type ModuloEmpresaDef, type AdminModuleAssessment, type AdminModuleProgressRecord } from "@workspace/api-zod";
import { adminModuleProgressRequest, type AdminModuleHistoryRow } from "@/data/adminModuleProgress";
import { AdminProgressOutline, AdminProgressBadge } from "./AdminProgressOutline";
import { AdminModuleProgressEditor } from "./AdminModuleProgressEditor";
import { AdminModuleScrollEndPaddingContext } from "./AdminModulesFrame";

const STATES = {
  complete: { label: "Terminado / Visible", en: "Complete / Visible", color: "#43D47C" },
  development: { label: "En desarrollo", en: "In development", color: "#70ADFF" },
  design: { label: "En diseño", en: "In design", color: "#C79AFF" },
  idea: { label: "Idea", en: "Idea", color: "#E2E8F0" },
  critical: { label: "Dependencia crítica", en: "Critical dependency", color: "#FF818C" },
};
const MODE_LABEL = {
  production: ["Interfaz existente", "Existing interface"], demo: ["DEMO", "DEMO"],
  test: ["Pruebas / conexión según configuración", "Testing / connection depends on configuration"],
  documentation: ["Documentación", "Documentation"], backend: ["Backend · sin acceso visual acreditado", "Backend · no verified visual access"],
  design: ["Sin interfaz funcional acreditada", "No verified functional interface"],
};
const bodyText = { color: "#D8DCE7", fontSize: 14, lineHeight: 21 };
const actionStyle = { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: "#292D38", justifyContent: "center" as const };
const progressLabel = (assessment: AdminModuleAssessment, official: boolean, en: boolean) => !official || assessment.percent === null
  ? en ? "To assess" : "Por evaluar"
  : `${assessment.percent}% · ${assessment.basis === "verified" ? en ? "Verified" : "Verificado" : en ? "Estimated" : "Estimado"}`;

export function AdminBusinessModulesPanel({ modules, onInfo, onOpen, canOpen, onBackChange, leadingModule }: {
  modules: readonly ModuloEmpresaDef[];
  leadingModule?: React.ReactNode;
  onInfo: (module: { title: string; desc: string; scrollable?: boolean }) => void;
  onOpen: (moduleKey: string) => void | Promise<boolean>;
  canOpen: (moduleKey: string) => boolean;
  onBackChange?: (back: (() => void) | null) => void;
}) {
  const admin = useAdminAccess(), view = useGoView(), { lang } = useLanguage(), en = lang === "en";
  const scrollEndPadding = useContext(AdminModuleScrollEndPaddingContext);
  const allowed = admin.allowed && !admin.checking && !admin.unavailable && view.isAdminView && !!admin.userId;
  const [snapshot, setSnapshot] = useState<{ userId: string; records: AdminModuleProgressRecord[] } | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [detailsKey, setDetailsKey] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null);
  const [history, setHistory] = useState<AdminModuleHistoryRow[]>([]), [historyLoading, setHistoryLoading] = useState(false);
  const version = useRef(0), historyVersion = useRef(0), scrollOffset = useRef(0);
  const active = useRef({ userId: admin.userId, allowed }); active.current = { userId: admin.userId, allowed };
  const canEdit = allowed && (admin.level === "owner" || admin.permissions?.includes("development"));
  const refresh = async () => {
    const token = ++version.current, userId = admin.userId;
    if (!allowed || !userId) return;
    setLoading(true); setError("");
    try {
      const result = await adminModuleProgressRequest(userId);
      if (token === version.current && active.current.allowed && active.current.userId === userId && "records" in result) setSnapshot({ userId, records: result.records });
    } catch (failure) {
      if (token === version.current) { setSnapshot(null); setError(failure instanceof Error ? failure.message : en ? "Official progress could not be loaded." : "No se pudo recuperar el progreso oficial."); }
    } finally { if (token === version.current) setLoading(false); }
  };
  useEffect(() => {
    active.current = { userId: admin.userId, allowed };
    setSnapshot(null); setEditing(null); setDetailsKey(null); setHistory([]); scrollOffset.current = 0;
    if (allowed) void refresh();
    return () => { version.current++; historyVersion.current++; active.current = { userId: null, allowed: false }; };
  }, [allowed, admin.userId]);
  useEffect(() => {
    onBackChange?.(!allowed ? null : editing ? () => { historyVersion.current++; setEditing(null); setError(""); } : detailsKey ? () => setDetailsKey(null) : null);
    return () => onBackChange?.(null);
  }, [allowed, editing, detailsKey, onBackChange]);
  if (!allowed) return null;
  const records = snapshot?.userId === admin.userId ? snapshot.records : [], officialReady = snapshot?.userId === admin.userId;
  const rowByKey = new Map(records.map(record => [record.module_key, record]));
  const review = async (key: string) => {
    if (!officialReady || !admin.userId) return;
    const token = version.current, historyToken = ++historyVersion.current, userId = admin.userId;
    setEditing(key); setHistory([]); setHistoryLoading(true); setError("");
    try {
      const result = await adminModuleProgressRequest(userId, key, undefined, true);
      if (token === version.current && historyToken === historyVersion.current && active.current.allowed && active.current.userId === userId && "history" in result) setHistory(result.history);
    } catch {
      if (token === version.current && historyToken === historyVersion.current) setError(en ? "History could not be loaded; an empty history is not confirmed." : "No se pudo recuperar el historial; no se presenta como vacío confirmado.");
    } finally { if (token === version.current && historyToken === historyVersion.current) setHistoryLoading(false); }
  };
  const selected = editing ? rowByKey.get(editing) : null;
  if (selected) return <View style={{ flex: 1 }}>
    {!!error && <Text accessibilityRole="alert" style={{ color: "#FFB8BE", padding: 12 }}>{error}</Text>}
    {historyLoading && <ActivityIndicator color="#FFFFFF" />}
    <AdminModuleProgressEditor key={selected.module_key + ":" + selected.revision} record={selected} userId={admin.userId!} canEdit={canEdit} history={history}
      onClose={() => { historyVersion.current++; setEditing(null); setError(""); }} onSaved={record => {
        if (!active.current.allowed || active.current.userId !== admin.userId) return;
        setSnapshot(current => current ? { ...current, records: current.records.map(old => old.module_key === record.module_key ? record : old) } : current);
        setEditing(null); setError("");
      }} />
  </View>;
  const details = detailsKey ? modules.find(module => module.key === detailsKey) : undefined;
  if (details) return <AdminModuleDetails module={details} assessment={rowByKey.get(details.key)?.assessment ?? initialAdminModuleAssessment(details.key)}
    official={officialReady} en={en} bottom={scrollEndPadding} canOpen={canOpen(details.key)} onOpen={() => onOpen(details.key)}
    canReview={!!rowByKey.get(details.key)} onReview={() => { void review(details.key); }} onInfo={onInfo} />;

  const showCriteria = () => onInfo({
    title: en ? "Evaluation criteria" : "Criterios de evaluación", scrollable: true,
    desc: en
      ? `Progress describes development; it does not grant permissions or enable commercial publication or visibility. A DEMO is not completed production.\n\nThe percentage requires agreed scope and evidence: implementation, integration, testing and human acceptance. Without an evidenced evaluation: “To assess”, with no coloured arc.\n\nEstimates must be labelled and justified. Verified completion requires evidence for all five criteria. Previous descriptions, features, labels and notes remain in each module’s details; historical labels do not establish percentages.\n\n${modules.length} modules · ${records.filter(record => record.assessment.percent !== null).length} with an official numeric assessment.`
      : `El progreso describe desarrollo; no concede permisos ni activa publicación o visibilidad comercial. Una DEMO no equivale a producción terminada.\n\nGO/TESO conserva su catálogo modular. El porcentaje requiere alcance y evidencias: implementación, integración, pruebas y aceptación humana. Sin evaluación acreditada: «Por evaluar», sin arco coloreado.\n\nLas estimaciones se identifican y justifican. El cierre verificado requiere acreditar los cinco criterios. Las descripciones, funcionalidades, etiquetas y notas anteriores se conservan en los detalles de cada ficha. La revisión inicial no transforma etiquetas históricas en porcentajes.\n\n${modules.length} módulos · ${records.filter(record => record.assessment.percent !== null).length} con evaluación numérica oficial.`,
  });
  const ordered = modules.map(module => ({ module, label: en ? (module.label_en ?? module.label) : module.label, assessment: rowByKey.get(module.key)?.assessment ?? initialAdminModuleAssessment(module.key) })).sort(compareAdminModuleProgress);
  return <ScrollView testID="admin-business-modules" keyboardShouldPersistTaps="handled" contentOffset={{ x: 0, y: scrollOffset.current }}
    onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={100}
    contentContainerStyle={{ padding: 12, paddingBottom: scrollEndPadding, gap: 10 }}>
    <View testID="admin-module-state-legend" accessibilityLabel={en ? "Development states" : "Estados de desarrollo"}
      style={{ padding: 10, borderRadius: 14, backgroundColor: "#1A1B1F", flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {Object.entries(STATES).map(([key, state]) => <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: state.color }} />
        <Text style={{ color: "#F1F3F8", fontSize: 14, lineHeight: 19 }}>{en ? state.en : state.label}</Text>
      </View>)}
    </View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <TouchableOpacity testID="admin-module-criteria" accessibilityRole="button" onPress={showCriteria} style={{ ...actionStyle, flex: 1, flexDirection: "row", alignItems: "center", gap: 7 }}>
        <Feather name="info" size={16} color="#D8DCE7" /><Text style={{ ...bodyText, flexShrink: 1 }}>{en ? "Evaluation criteria" : "Criterios de evaluación"}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={en ? "Refresh official progress" : "Actualizar progreso oficial"} disabled={loading}
        onPress={() => { void refresh(); }} style={{ ...actionStyle, width: 44, alignItems: "center" }}>
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Feather name="refresh-cw" size={18} color="#FFFFFF" />}
      </TouchableOpacity>
    </View>
    {!!error && <Text accessibilityRole="alert" style={{ color: "#FFB8BE", fontSize: 14 }}>{error}</Text>}
    {!officialReady && !loading && <Text style={{ color: "#FFD38A", fontSize: 13 }}>{en ? "Official progress unavailable · read only" : "Sin lectura oficial · solo consulta"}</Text>}
    {leadingModule}
    {ordered.map(({ module, assessment }) => <AdminModuleCard key={module.key} module={module} assessment={assessment} official={officialReady}
      en={en} canOpen={canOpen(module.key)} onOpen={() => onOpen(module.key)} onDetails={() => setDetailsKey(module.key)} />)}
  </ScrollView>;
}

function AdminModuleCard({ module, assessment, official, en, canOpen, onOpen, onDetails }: {
  module: ModuloEmpresaDef; assessment: AdminModuleAssessment; official: boolean; en: boolean; canOpen: boolean; onOpen: () => void | Promise<boolean>; onDetails: () => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 }), state = STATES[assessment.state], review = ADMIN_MODULE_REVIEW[module.key];
  const label = en ? (module.label_en ?? module.label) : module.label, percent = official ? assessment.percent : null;
  const qualifier = progressLabel(assessment, official, en);
  return <View testID={"admin-module-card-" + module.key}
    onLayout={event => { const { width, height } = event.nativeEvent.layout; setSize(old => old.width === width && old.height === height ? old : { width, height }); }}
    style={{ position: "relative", backgroundColor: "#1A1B1F", borderRadius: 16, padding: 12, gap: 8 }}>
    <AdminProgressOutline {...size} percent={percent} color={state.color} />
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <Text accessible={false} style={{ fontSize: 26 }}>{module.emoji}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text accessibilityRole="header" style={{ color: "#FFFFFF", fontSize: 16, lineHeight: 21, fontWeight: "700" }}>{label}</Text>
        <Text numberOfLines={2} style={{ ...bodyText, fontSize: 13, lineHeight: 18 }}>{en ? module.desc_en : module.desc}</Text>
      </View>
      <GoPressable testID={"admin-module-arrow-" + module.key} accessibilityRole="button"
        accessibilityLabel={(canOpen ? en ? "Open module " : "Abrir módulo " : en ? "Details of " : "Detalles de ") + label}
        onPress={canOpen ? onOpen : onDetails}
        style={{ width: 44, minHeight: 44, alignSelf: "center", alignItems: "center", justifyContent: "center" }}>
        <Feather name="chevron-right" size={19} color="#8fb7e7" />
      </GoPressable>
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      <Text style={{ color: state.color, fontSize: 13, lineHeight: 18, fontWeight: "700" }}>{assessment.state === "critical" ? "⚠ " : ""}{en ? state.en : state.label}</Text>
      {!!qualifier && <Text style={{ color: "#BDC5D5", fontSize: 12, lineHeight: 18 }}>· {qualifier}</Text>}
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <TouchableOpacity testID={"admin-module-details-" + module.key} accessibilityRole="button" accessibilityLabel={(en ? "Details of " : "Detalles de ") + label}
        onPress={onDetails} style={actionStyle}><Text style={{ color: "#FFFFFF", fontSize: 14 }}>{en ? "Details" : "Detalles"}</Text></TouchableOpacity>
      {canOpen && <GoPressable testID={"admin-module-open-" + module.key} accessibilityRole="button" accessibilityLabel={(en ? "Open module " : "Abrir módulo ") + label}
        onPress={onOpen} style={{ ...actionStyle, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ color: "#FFFFFF", fontSize: 14 }}>{en ? "Open module" : "Abrir módulo"}</Text>
        {review.mode === "demo" && <Text style={{ color: "#FFD38A", fontSize: 11 }}>DEMO</Text>}
        {review.mode === "test" && <Text style={{ color: "#BDD6FF", fontSize: 11 }}>{en ? "Test" : "Pruebas"}</Text>}
        <Feather name="arrow-up-right" size={14} color="#FFFFFF" />
      </GoPressable>}
    </View>
  </View>;
}

function AdminModuleDetails({ module, assessment, official, en, bottom, canOpen, onOpen, canReview, onReview, onInfo }: {
  module: ModuloEmpresaDef; assessment: AdminModuleAssessment; official: boolean; en: boolean; bottom: number;
  canOpen: boolean; onOpen: () => void | Promise<boolean>; canReview: boolean; onReview: () => void;
  onInfo: (info: { title: string; desc: string; scrollable?: boolean }) => void;
}) {
  const label = en ? (module.label_en ?? module.label) : module.label, state = STATES[assessment.state], review = ADMIN_MODULE_REVIEW[module.key];
  const section = (name: string) => <Text accessibilityRole="header" style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700", marginTop: 6 }}>{name}</Text>;
  return <ScrollView testID="admin-module-details" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: bottom, gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
      <Text style={{ fontSize: 28 }}>{module.emoji}</Text>
      <Text accessibilityRole="header" style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "700", flex: 1 }}>{label}</Text>
      <AdminProgressBadge percent={official ? assessment.percent : null} color={state.color} label={progressLabel(assessment, official, en)} />
    </View>
    <Text style={bodyText}>{en ? module.desc_en : module.desc}</Text>
    <Text style={{ ...bodyText, color: state.color, fontWeight: "700" }}>{en ? state.en : state.label}{assessment.state === "critical" ? " · ⚠" : ""} · {progressLabel(assessment, official, en)}</Text>
    {canOpen && <GoPressable accessibilityRole="button" onPress={onOpen} style={actionStyle}><Text style={{ color: "#FFFFFF", fontSize: 15 }}>{en ? "Open module" : "Abrir módulo"} · {MODE_LABEL[review.mode][en ? 1 : 0]} ↗</Text></GoPressable>}
    <TouchableOpacity testID="admin-module-evaluate" disabled={!canReview} accessibilityRole="button" accessibilityState={{ disabled: !canReview }} onPress={onReview}
      style={{ ...actionStyle, opacity: canReview ? 1 : .5 }}><Text style={{ color: "#FFFFFF", fontSize: 15 }}>{en ? "Evaluation and history" : "Evaluación e historial"}</Text></TouchableOpacity>
    {!canReview && <Text style={{ ...bodyText, color: "#FFD38A" }}>{en ? "Evaluation requires confirmed official data." : "La evaluación requiere recuperar los datos oficiales."}</Text>}
    {section(en ? "Description and scope" : "Descripción y alcance")}
    <Text style={bodyText}>{en ? module.info_en : module.info}</Text>
    {section(en ? "Features" : "Funcionalidades")}
    {(en ? module.chips_en : module.chips).map(chip => <Text key={chip} style={bodyText}>• {chip}</Text>)}
    {section(en ? "Labels and background" : "Etiquetas y antecedentes")}
    <Text style={bodyText}>{en ? "Previous label: " : "Etiqueta anterior: "}{en ? module.estado_en : module.estado}</Text>
    <Text style={bodyText}>{en ? CATEGORIA_LABEL_EN[module.categoria] : CATEGORIA_LABEL[module.categoria]}</Text>
    {section(en ? "Availability, dependencies and observations" : "Disponibilidad, dependencias y observaciones")}
    <Text style={bodyText}>{MODE_LABEL[review.mode][en ? 1 : 0]}{canOpen ? "" : en ? " · No visual access available for this session." : " · Sin acceso visual disponible para esta sesión."}</Text>
    {review.mode === "demo" && <Text style={{ ...bodyText, color: "#FFD38A" }}>{en ? "A DEMO is not completed production." : "Una DEMO no equivale a producción terminada."}</Text>}
    {review.ownerOnly && <Text style={bodyText}>{en ? "Visual access restricted to the authorized owner." : "Acceso visual restringido al propietario autorizado."}</Text>}
    {!!module.nota && <Text style={{ ...bodyText, color: "#FFD38A" }}>{en ? (module.nota_en ?? module.nota) : module.nota}</Text>}
    <Text style={bodyText}>{assessment.rationale}</Text>
    {module.submodulos?.map(sub => <TouchableOpacity key={sub.key} accessibilityRole="button"
      onPress={() => onInfo({ title: en ? (sub.label_en ?? sub.label) : sub.label, desc: en ? sub.info_en : sub.info, scrollable: true })}
      style={{ minHeight: 44, padding: 12, gap: 6, borderLeftWidth: 2, borderLeftColor: "#A992D8", backgroundColor: "#101116", borderRadius: 12 }}>
      <Text style={{ color: "#FFFFFF", fontSize: 15 }}>{sub.emoji} {en ? (sub.label_en ?? sub.label) : sub.label}</Text>
      <Text style={bodyText}>{en ? sub.desc_en : sub.desc}</Text>
      <Text style={bodyText}>{(en ? sub.chips_en : sub.chips).join(" · ")}</Text>
      {sub.accesoDirecto && <Text style={{ ...bodyText, color: "#FFD38A" }}>{en ? "Planned access in the catalogue; no verified functional destination in this review." : "Acceso previsto en catálogo; sin destino funcional acreditado en esta revisión."}</Text>}
    </TouchableOpacity>)}
    {section(en ? "Documentation and evidence" : "Documentación y evidencias")}
    {assessment.evidence.map((item, index) => <View key={index} style={{ gap: 4 }}>
      <Text selectable style={bodyText}>{item.date} · {item.source}</Text><Text style={bodyText}>{item.note}</Text>
    </View>)}
  </ScrollView>;
}
