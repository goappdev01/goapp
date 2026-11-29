import React, { useEffect, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { loadCommercialDemo } from "./commercialDemoStore";
import type { DemoContract } from "./commercialDemo";
import { assignTemplate, blankDefinition, duplicateTemplate, emptyTemplateState,
  reviseTemplate, validateTemplate, type SectorTemplate, type SectorTemplateState,
  type TemplateDefinition } from "./sectorTemplates";
import { loadSectorTemplates, updateSectorTemplates } from "./sectorTemplateStore";

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const lines = (text: string) => text.split("\n").map(item => item.trim()).filter(Boolean);
const fromLines = (values: string[]) => values.join("\n");
type Form = {
  id: string; familyId: string; version: number; createdAt: string; name: string; sector: string;
  categories: string; fields: string; protocol: string; checklist: string;
  inspectionIntervalDays: string; allowedStatuses: string; responsibleRoles: string; resolutionDays: string;
  notifyOn: string; escalationDays: string; requiredDocuments: string;
  indicators: string; reportSections: string; addOns: string;
};
const blankForm = (): Form => ({ id: "", familyId: "", version: 1, createdAt: "",
  name: "", sector: "", categories: "", fields: "[]", protocol: "", checklist: "",
  inspectionIntervalDays: "", allowedStatuses: fromLines(blankDefinition().allowedStatuses),
  responsibleRoles: "", resolutionDays: "", notifyOn: "",
  escalationDays: "", requiredDocuments: "", indicators: "", reportSections: "", addOns: "[]" });
const formFrom = (item: SectorTemplate): Form => ({
  id: item.id, familyId: item.familyId, version: item.version, createdAt: item.createdAt,
  name: item.name, sector: item.sector, categories: fromLines(item.definition.categories),
  fields: JSON.stringify(item.definition.fields, null, 2),
  protocol: fromLines(item.definition.protocol), checklist: fromLines(item.definition.checklist),
  inspectionIntervalDays: String(item.definition.inspectionIntervalDays ?? ""),
  allowedStatuses: fromLines(item.definition.allowedStatuses),
  responsibleRoles: fromLines(item.definition.responsibleRoles),
  resolutionDays: String(item.definition.resolutionDays ?? ""),
  notifyOn: fromLines(item.definition.notifyOn),
  escalationDays: String(item.definition.escalationDays ?? ""),
  requiredDocuments: fromLines(item.definition.requiredDocuments),
  indicators: fromLines(item.definition.indicators),
  reportSections: fromLines(item.definition.reportSections),
  addOns: JSON.stringify(item.definition.addOns, null, 2),
});
const integerOrNull = (text: string) => text.trim() ? Number(text) : null;
function parseForm(form: Form): SectorTemplate {
  const base = blankDefinition();
  const definition: TemplateDefinition = {
    ...base, categories: lines(form.categories), fields: JSON.parse(form.fields) as TemplateDefinition["fields"],
    protocol: lines(form.protocol), checklist: lines(form.checklist),
    inspectionIntervalDays: integerOrNull(form.inspectionIntervalDays),
    allowedStatuses: lines(form.allowedStatuses) as TemplateDefinition["allowedStatuses"],
    responsibleRoles: lines(form.responsibleRoles), resolutionDays: integerOrNull(form.resolutionDays),
    notifyOn: lines(form.notifyOn), escalationDays: integerOrNull(form.escalationDays),
    requiredDocuments: lines(form.requiredDocuments), indicators: lines(form.indicators),
    reportSections: lines(form.reportSections),
    addOns: JSON.parse(form.addOns) as TemplateDefinition["addOns"],
  };
  const familyId = form.familyId || uid();
  return { id: form.id || `${familyId}:v1`, familyId, version: form.version,
    name: form.name.trim(), sector: form.sector.trim(), published: false,
    createdAt: form.createdAt || new Date().toISOString(), definition };
}

export function SectorTemplatesPanel({ visible, userId, onClose, onActiveChanged }:
  { visible: boolean; userId: string; onClose: () => void; onActiveChanged?: () => void }) {
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<SectorTemplateState>(emptyTemplateState);
  const [contracts, setContracts] = useState<DemoContract[]>([]);
  const [tab, setTab] = useState<"plantillas" | "empresas">("plantillas");
  const [form, setForm] = useState<Form | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedContractId, setSelectedContractId] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [addOns, setAddOns] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    if (visible && userId) void Promise.all([loadSectorTemplates(userId), loadCommercialDemo(userId)])
      .then(([templates, commercial]) => {
        if (live) { setState(templates); setContracts(commercial.contracts); }
      }).catch(error => { if (live) Alert.alert("No disponible", error instanceof Error ? error.message :
        "No se pudo abrir la configuración sectorial."); });
    return () => { live = false; };
  }, [visible, userId]);
  const commit = async (change: (value: SectorTemplateState) => SectorTemplateState) => {
    if (saving) return false;
    setSaving(true);
    try {
      const next = await updateSectorTemplates(userId, change); setState(next); onActiveChanged?.(); return true;
    } catch (error) {
      Alert.alert("No se guardó", error instanceof Error ? error.message : "Reintenta la operación."); return false;
    } finally { setSaving(false); }
  };
  const save = async () => {
    if (!form) return;
    if (form.id && state.templates.find(item => item.id === form.id)?.published) {
      Alert.alert("Versión publicada", "Crea una nueva versión para modificarla."); return;
    }
    let item: SectorTemplate;
    try { item = parseForm(form); }
    catch { Alert.alert("Formato inválido", "Revisa el JSON de campos y funcionalidades adicionales."); return; }
    const error = validateTemplate(item, state.templates);
    if (error) { Alert.alert("Plantilla no válida", error); return; }
    if (await commit(current => ({ ...current, templates: form.id
      ? current.templates.map(row => row.id === item.id ? item : row)
      : [...current.templates, item] }))) setForm(null);
  };
  const publish = (item: SectorTemplate) => {
    const candidate = { ...item, published: true };
    const error = validateTemplate(candidate, state.templates);
    if (error) { Alert.alert("No publicable", error); return; }
    Alert.alert("Publicar plantilla DEMO", "Quedará inmutable. Los cambios posteriores crearán otra versión.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Publicar", onPress: () => { void commit(current => ({ ...current,
        templates: current.templates.map(row => row.id === item.id ? candidate : row) })); } },
    ]);
  };
  const remove = (item: SectorTemplate) => Alert.alert("Eliminar borrador", "Las asignaciones anteriores conservan su copia.", [
    { text: "Cancelar", style: "cancel" },
    { text: "Eliminar", style: "destructive", onPress: () => { void commit(current => ({
      ...current, templates: current.templates.filter(row => row.id !== item.id),
      activeTemplateId: current.activeTemplateId === item.id ? null : current.activeTemplateId,
    })); } },
  ]);
  const selected = state.templates.find(item => item.id === selectedTemplateId && item.published);
  const toggle = (values: string[], value: string, setter: (next: string[]) => void) =>
    setter(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  const chooseTemplate = (item: SectorTemplate) => {
    setSelectedTemplateId(item.id);
    setCategories([...item.definition.categories]);
    setFields(item.definition.fields.map(field => field.id));
    setAddOns([]);
  };
  const assign = async () => {
    if (!selected) return;
    try {
      const assigned = assignTemplate(selectedContractId, selected, categories, fields, addOns,
        new Date().toISOString());
      await commit(current => ({ ...current, assignments: [
        ...current.assignments.filter(row => row.contractId !== selectedContractId), assigned],
      }));
    } catch (error) { Alert.alert("No asignable", error instanceof Error ? error.message : "Datos inválidos."); }
  };
  const input = (label: string, value: string, change: (value: string) => void, multiline = false) =>
    <View><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={value}
      onChangeText={change} multiline={multiline} style={[s.input, multiline && s.multi]}
      placeholderTextColor="#9ab1ca" /></View>;
  const field = (label: string, key: keyof Form, multiline = false) => form
    ? input(label, String(form[key]), value => setForm({ ...form, [key]: value }), multiline) : null;
  const chip = (label: string, active: boolean, press: () => void) =>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={press}
      style={[s.chip, active && s.selected]}><Text style={s.chipText}>{label}</Text></Pressable>;
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[s.screen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 8 }]}>
      <View style={s.header}><Text style={s.title}>Plantillas sectoriales · DEMO</Text>
        {chip("Cerrar", false, onClose)}</View>
      <Text style={s.notice}>Administración local. Sin publicación comercial, permisos remotos ni contratos reales.</Text>
      <View style={s.row}>{chip("Plantillas", tab === "plantillas", () => setTab("plantillas"))}
        {chip("Empresas DEMO", tab === "empresas", () => setTab("empresas"))}</View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {tab === "plantillas" && <>
          <Text style={s.detail}>No hay sectores predefinidos. ADMIN crea cada plantilla y publica una versión explícita.</Text>
          {state.templates.map(item => <View key={item.id} style={s.card}>
            <Text style={s.cardTitle}>{item.name} · v{item.version}</Text>
            <Text style={s.detail}>{item.sector} · {item.published ? "Publicada DEMO" : "Borrador"}</Text>
            <Text style={s.detail}>{item.definition.categories.length} categorías · {item.definition.fields.length} campos · {item.definition.checklist.length} comprobaciones</Text>
            <View style={s.row}>
              {!item.published && chip("Editar", false, () => setForm(formFrom(item)))}
              {!item.published && chip("Publicar", false, () => publish(item))}
              {chip("Nueva versión", false, () => { const next = reviseTemplate(item, state.templates, new Date().toISOString());
                void commit(current => ({ ...current, templates: [...current.templates, next] })); })}
              {chip("Duplicar", false, () => { const next = duplicateTemplate(item, uid(), new Date().toISOString());
                void commit(current => ({ ...current, templates: [...current.templates, next] })); })}
              {!item.published && chip("Eliminar", false, () => remove(item))}
              {item.published && chip(state.activeTemplateId === item.id ? "Activa en vivienda" : "Usar en vivienda",
                state.activeTemplateId === item.id, () => { void commit(current => ({ ...current,
                  activeTemplateId: item.id })); })}
            </View>
          </View>)}
          {!form ? chip("+ Nueva plantilla", false, () => setForm(blankForm())) : <View style={s.card}>
            <Text style={s.cardTitle}>{form.id ? `Editar borrador v${form.version}` : "Nueva plantilla"}</Text>
            <Text style={s.notice}>Operativos en esta DEMO: categorías, campos, checklist, estados y plazo inicial. Protocolos, roles, escalado, documentos, indicadores e informes quedan registrados como configuración; sus automatismos no están activos.</Text>
            {field("Nombre de plantilla", "name")}{field("Sector", "sector")}
            {field("Categorías · una por línea", "categories", true)}
            <Text style={s.hint}>Campos JSON: [&#123;"id":"referencia","label":"Referencia","kind":"texto","required":true,"options":[]&#125;]</Text>
            {field("Campos dinámicos JSON", "fields", true)}
            {field("Protocolo · una instrucción por línea", "protocol", true)}
            {field("Lista de comprobación · una por línea", "checklist", true)}
            {field("Inspección periódica · días", "inspectionIntervalDays")}
            {field("Estados permitidos · uno por línea", "allowedStatuses", true)}
            {field("Roles responsables · uno por línea", "responsibleRoles", true)}
            {field("Plazo de resolución · días", "resolutionDays")}
            {field("Reglas de aviso · una por línea", "notifyOn", true)}
            {field("Escalado · días", "escalationDays")}
            {field("Documentos obligatorios · uno por línea", "requiredDocuments", true)}
            {field("Indicadores · uno por línea", "indicators", true)}
            {field("Secciones de informe · una por línea", "reportSections", true)}
            <Text style={s.hint}>Funcionalidades JSON: [&#123;"id":"extra","label":"Extra","priceCents":null,"published":false&#125;]</Text>
            {field("Funcionalidades contratables JSON", "addOns", true)}
            <View style={s.row}>{chip("Cancelar", false, () => setForm(null))}
              {chip(saving ? "Guardando…" : "Guardar borrador", false, () => { void save(); })}</View>
          </View>}
        </>}
        {tab === "empresas" && <>
          <Text style={s.detail}>Asistente local: crea antes un espacio DEMO en Comercial, luego asigna una plantilla publicada. Cada empresa conserva una copia de la versión y sus opciones.</Text>
          <Text style={s.label}>Espacio y cliente ficticios</Text>
          <View style={s.row}>{contracts.map(item => chip(`${item.spaceRef} · ${item.clientRef}`,
            selectedContractId === item.id, () => setSelectedContractId(item.id)))}</View>
          {!contracts.length && <Text style={s.detail}>No hay espacios DEMO contratados. Crea uno desde Comercial.</Text>}
          <Text style={s.label}>Plantilla publicada</Text>
          <View style={s.row}>{state.templates.filter(item => item.published).map(item =>
            chip(`${item.sector} · ${item.name} v${item.version}`, selectedTemplateId === item.id,
              () => chooseTemplate(item)))}</View>
          {selected && <View style={s.card}>
            <Text style={s.cardTitle}>Adaptación permitida por ADMIN</Text>
            <Text style={s.label}>Categorías habilitadas</Text>
            <View style={s.row}>{selected.definition.categories.map(value => chip(value,
              categories.includes(value), () => toggle(categories, value, setCategories)))}</View>
            <Text style={s.label}>Campos visibles · obligatorios no se pueden ocultar</Text>
            <View style={s.row}>{selected.definition.fields.map(value => chip(value.label,
              fields.includes(value.id), () => { if (!value.required) toggle(fields, value.id, setFields); }))}</View>
            <Text style={s.label}>Funcionalidades con tarifa publicada</Text>
            <View style={s.row}>{selected.definition.addOns.filter(value => value.published).map(value =>
              chip(value.label, addOns.includes(value.id), () => toggle(addOns, value.id, setAddOns)))}</View>
            {chip("Guardar asignación DEMO", false, () => { void assign(); })}
          </View>}
          {state.assignments.map(row => <View key={row.contractId} style={s.card}>
            <Text style={s.cardTitle}>{contracts.find(item => item.id === row.contractId)?.spaceRef ?? "Espacio DEMO anterior"}</Text>
            <Text style={s.detail}>Plantilla v{row.version} · {row.selectedCategories.join(", ")} · {row.enabledFields.length} campos</Text>
            <Text style={s.detail}>Copia de configuración guardada; cambios posteriores de plantilla no la alteran.</Text>
          </View>)}
        </>}
      </ScrollView>
    </View>
  </Modal>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080d18" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 8 },
  title: { flex: 1, color: "#fff", fontSize: 18, fontWeight: "800" },
  notice: { color: "#f6cf82", paddingHorizontal: 16, paddingVertical: 8, fontSize: 11 },
  content: { padding: 16, gap: 12, paddingBottom: 50 }, row: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  card: { borderRadius: 14, backgroundColor: "#142034", borderWidth: 1, borderColor: "#416890",
    padding: 14, gap: 8 }, cardTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  detail: { color: "#e8f2fd", fontSize: 12, lineHeight: 18 },
  label: { color: "#a9c7e7", fontSize: 11, marginBottom: 3 },
  hint: { color: "#b8cde3", fontSize: 11 },
  input: { minHeight: 42, paddingHorizontal: 10, borderRadius: 9, color: "#fff",
    backgroundColor: "#0a1525", borderWidth: 1, borderColor: "#557394" },
  multi: { minHeight: 70, textAlignVertical: "top" },
  chip: { minHeight: 39, justifyContent: "center", paddingHorizontal: 10, borderRadius: 11,
    backgroundColor: "#233853", borderWidth: 1, borderColor: "#6687ac" },
  selected: { backgroundColor: "#275d9f", borderColor: "#aed7ff" },
  chipText: { color: "#fff", fontSize: 11, fontWeight: "700" },
});
