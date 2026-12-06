import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React, { useContext, useEffect, useRef, useState } from "react";
import {Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View} from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { contractable, demoMoney, parseDemoMoney,
  snapshotTerms, theoreticalMargin, validatePlan,
  type AreaPlan, type CommercialDemoState, type DemoContract } from "./commercialDemo";
import { loadCommercialDemo, updateCommercialDemo } from "./commercialDemoStore";
import { validDate } from "./incidentWorkflow";
import { SpaceFloatingNavigation } from "./SpaceFloatingNavigation";
import { GoNavigationHand } from '@/components/ui/GoNavigationHand';

type PlanForm = { id: string; label: string; min: string; max: string; setup: string;
  monthly: string; annual: string; conditions: string; published: boolean };
const blankForm = (): PlanForm => ({ id: "", label: "", min: "", max: "", setup: "", monthly: "", annual: "", conditions: "", published: false });
const asText = (cents: number | null) => cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
const id = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

export function CommercialDemoPanel({ visible, userId, onClose, onExit }: {
  visible: boolean; userId: string; onClose: () => void; onExit: () => void }) {
  const insets = useSafeAreaInsets();
  const hand = useContext(GoNavigationHand);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const revealForm = useRef(false);
  const [data, setData] = useState<CommercialDemoState | null>(null);
  const [tab, setTab] = useState<"planes" | "espacios" | "consumo">("planes");
  const [form, setForm] = useState<PlanForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [area, setArea] = useState("");
  const [clientKind, setClientKind] = useState<"particular" | "empresa">("empresa");
  const [clientRef, setClientRef] = useState("nuevo");
  const [planId, setPlanId] = useState("");
  const [cadence, setCadence] = useState<"mensual" | "anual">("mensual");
  const [signedOn, setSignedOn] = useState(new Date().toISOString().slice(0, 10));
  const [renewOn, setRenewOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [cost, setCost] = useState("");
  useEffect(() => {
    let active = true; setData(null);
    if (visible && userId) void loadCommercialDemo(userId)
      .then(value => { if (active) setData(value); })
      .catch(error => { if (active) Alert.alert("Configuración no disponible",
        error instanceof Error ? error.message : "No se pudo recuperar la configuración comercial."); });
    return () => { active = false; };
  }, [visible, userId]);
  const commit = async (change: (current: CommercialDemoState) => CommercialDemoState) => {
    if (saving) return false;
    setSaving(true);
    try { const next = await updateCommercialDemo(userId, current => { const next=change(current); if(JSON.stringify(next.plans)!==JSON.stringify(current.plans))throw Error("Las tarifas se configuran en ADMIN → Zonas y tarifas → Módulos."); return next; }); setData(next); return true; }
    catch (error) { Alert.alert("No se guardó", error instanceof Error ? error.message :
      "No se confirmó el guardado de la configuración comercial."); return false; }
    finally { setSaving(false); }
  };
  const canEditTariffs = false;
  const openPlan = (plan?: AreaPlan) => { if(!canEditTariffs)return; revealForm.current = true; setForm(plan ? {
    id: plan.id, label: plan.label, min: String(plan.minM2), max: plan.maxM2 === null ? "" : String(plan.maxM2),
    setup: asText(plan.setupCents), monthly: asText(plan.monthlyCents), annual: asText(plan.annualCents),
    conditions: plan.conditions, published: plan.published,
  } : blankForm()); };
  const savePlan = async () => {
    if (!canEditTariffs || !form || !data) return;
    for (const value of [form.setup, form.monthly, form.annual]) {
      if (value.trim() && parseDemoMoney(value) === null) {
        Alert.alert("Importe inválido", "Usa euros no negativos con hasta dos decimales."); return;
      }
    }
    const plan: AreaPlan = { id: form.id || id(), label: form.label.trim(), minM2: Number(form.min),
      maxM2: form.max.trim() ? Number(form.max) : null, setupCents: parseDemoMoney(form.setup),
      monthlyCents: parseDemoMoney(form.monthly), annualCents: parseDemoMoney(form.annual),
      conditions: form.conditions.trim().slice(0, 500), published: form.published };
    const error = validatePlan(plan, data.plans);
    if (error) { Alert.alert("Modalidad no válida", error); return; }
    if (await commit(current => ({ ...current, plans: form.id
      ? current.plans.map(item => item.id === form.id ? plan : item)
      : [...current.plans, plan] }))) setForm(null);
  };
  const removePlan = (plan: AreaPlan) => Alert.alert("Eliminar modalidad", "Los contratos anteriores conservarán sus condiciones pactadas.", [
    { text: "Cancelar", style: "cancel" },
    { text: "Eliminar", style: "destructive", onPress: () => { void commit(current => ({ ...current,
      plans: current.plans.filter(item => item.id !== plan.id) })); } },
  ]);
  const addSpace = async () => {
    if (!data) return;
    const plan = data.plans.find(item => item.id === planId), squareMeters = Number(area);
    if (!plan || !contractable(plan, squareMeters, cadence)) {
      Alert.alert("No contratable", "Selecciona una modalidad publicada con tarifa configurada y una superficie dentro del tramo."); return;
    }
    const dates = [signedOn, renewOn || null, expiresOn || null];
    if (dates.some(value => !validDate(value))) { Alert.alert("Fecha inválida", "Usa AAAA-MM-DD."); return; }
    if (cost.trim() && parseDemoMoney(cost) === null) { Alert.alert("Coste inválido", "Usa euros y hasta dos decimales."); return; }
    const ref = clientRef === "nuevo" ? `CLIENTE-DEMO-${1 + new Set(data.contracts.map(row => row.clientRef)).size}` : clientRef;
    const record: DemoContract = { id: id(), clientRef: ref, clientKind, spaceRef: `ESPACIO-DEMO-${data.contracts.length + 1}`,
      planId: plan.id, contractedM2: squareMeters, state: "borrador", signedOn, renewOn: renewOn || null,
      expiresOn: expiresOn || null, costEstimateCents: parseDemoMoney(cost), agreed: snapshotTerms(plan, cadence, new Date().toISOString()) };
    if (await commit(current => ({ ...current, contracts: [...current.contracts, record] }))) { setArea(""); setCost(""); }
  };
  const changeSpaceState = (row: DemoContract, state: DemoContract["state"]) => {
    return commit(current => ({ ...current, contracts: current.contracts.map(item => item.id === row.id ? { ...item, state } : item) }));
  };
  const clients = [...new Set(data?.contracts.map(row => row.clientRef) ?? [])];
  const input = (label: string, value: string, onChangeText: (value: string) => void, numeric = false) =>
    <View style={{ flex: 1, minWidth: 120 }}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label}
      value={value} onChangeText={onChangeText} keyboardType={numeric ? "decimal-pad" : "default"} style={s.input} /></View>;
  const chip = (label: string, selected: boolean, onPress: () => void | Promise<unknown>, lowerControl = false, busy = false) =>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={saving && !busy} busy={busy}
      accessibilityState={{ selected }} onPress={onPress} style={[s.chip, lowerControl && s.controlButton, selected && s.chipSelected]}>
      <Text style={[s.chipText, lowerControl && s.controlText]}>{label}</Text></Pressable>;

  const back = onClose;
  return <Modal visible={visible} animationType="slide" onRequestClose={back}>
    <KeyboardAvoidingView testID="space-commercial-screen" behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[s.screen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10 }]}>
      <View style={s.header}><Text style={s.title}>Gestión comercial</Text></View>
      <Text style={s.warning}>Vista de planificación. No genera contratos ni cobros.</Text>
      {!data ? <Text style={s.detail}>Cargando…</Text> : <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => { if (form && revealForm.current) { revealForm.current = false; scroll.current?.scrollToEnd({ animated: true }); } }}>
        {tab === "planes" && <>
          <Text style={s.detail}>Modalidades conservadas. Configuración en ADMIN → Zonas y tarifas → Módulos.</Text>
          {data.plans.map(plan => <View key={plan.id} style={s.card}>
            <Text style={s.cardTitle}>{plan.label} · {plan.published ? "Disponible en planificación" : "Sin publicar"}</Text>
            <Text style={s.detail}>{plan.minM2}–{plan.maxM2 ?? "sin tope"} m² · Inicial {demoMoney(plan.setupCents)}</Text>
            <Text style={s.detail}>Mensual {demoMoney(plan.monthlyCents)} · Anual {demoMoney(plan.annualCents)}</Text>
            {!!plan.conditions && <Text style={s.detail}>{plan.conditions}</Text>}
            {canEditTariffs && <View style={s.row}>{chip("Editar", false, () => openPlan(plan))}{chip("Eliminar", false, () => removePlan(plan))}</View>}
          </View>)}
          {canEditTariffs && form && <View style={s.card}>
            <Text style={s.cardTitle}>{form.id ? "Editar modalidad" : "Nueva modalidad"}</Text>
            {input("Nombre", form.label, value => setForm({ ...form, label: value }))}
            <View style={s.row}>{input("Desde m²", form.min, value => setForm({ ...form, min: value }), true)}
              {input("Hasta m² · vacío = sin tope", form.max, value => setForm({ ...form, max: value }), true)}</View>
            <View style={s.row}>{input("Inicial €", form.setup, value => setForm({ ...form, setup: value }), true)}
              {input("Mensual €", form.monthly, value => setForm({ ...form, monthly: value }), true)}
              {input("Anual €", form.annual, value => setForm({ ...form, annual: value }), true)}</View>
            {input("Condiciones", form.conditions, value => setForm({ ...form, conditions: value }))}
            {chip(form.published ? "Disponible en planificación ✓" : "Sin publicar", form.published,
              () => setForm({ ...form, published: !form.published }))}
          </View>}
        </>}
        {tab === "espacios" && <>
          <Text style={s.detail}>Clientes y espacios ficticios. Los importes son proyecciones, nunca facturación.</Text>
          <View style={s.card}>
            <Text style={s.cardTitle}>Añadir espacio de muestra</Text>
            <View style={s.row}>{chip("Particular", clientKind === "particular", () => setClientKind("particular"))}
              {chip("Empresa", clientKind === "empresa", () => setClientKind("empresa"))}</View>
            <Text style={s.label}>Cliente ficticio</Text>
            <View style={s.row}>{chip("Nuevo cliente de muestra", clientRef === "nuevo", () => setClientRef("nuevo"))}
              {clients.map(ref => chip(ref.replace(/-DEMO-/gi, "-"), clientRef === ref, () => setClientRef(ref)))}</View>
            {input("Superficie contratada m²", area, setArea, true)}
            <Text style={s.label}>Modalidad publicada y cuota</Text>
            <View style={s.row}>{data.plans.filter(plan => plan.published).map(plan => chip(plan.label, planId === plan.id, () => setPlanId(plan.id)))}</View>
            <View style={s.row}>{chip("Mensual", cadence === "mensual", () => setCadence("mensual"))}
              {chip("Anual", cadence === "anual", () => setCadence("anual"))}</View>
            <View style={s.row}>{input("Contrato AAAA-MM-DD", signedOn, setSignedOn)}
              {input("Renovación", renewOn, setRenewOn)}{input("Vencimiento", expiresOn, setExpiresOn)}</View>
            {input("Coste técnico estimado €", cost, setCost, true)}
            {chip("Crear planificación", false, () => addSpace())}
          </View>
          {data.contracts.map(row => {
            const margin = theoreticalMargin(row);
            return <View key={row.id} style={s.card}>
              <Text style={s.cardTitle}>{row.spaceRef.replace(/-DEMO-/gi, "-")} · {row.clientRef.replace(/-DEMO-/gi, "-")} ({row.clientKind})</Text>
              <Text style={s.detail}>{row.contractedM2} m² · {row.state.replace(/_demo/gi, "")} · Modalidad pactada: {row.agreed.planLabel}</Text>
              <Text style={s.detail}>Contrato {row.signedOn} · Renovación {row.renewOn ?? "sin fecha"} · Vence {row.expiresOn ?? "sin fecha"}</Text>
              <Text style={s.detail}>Inicial pactado {demoMoney(row.agreed.setupCents)} · Cuota {demoMoney(row.agreed.recurringCents)} / {row.agreed.cadence}</Text>
              <Text style={s.detail}>Ingreso teórico primer año {demoMoney(margin.revenueCents)} · Coste estimado {demoMoney(row.costEstimateCents)} · Margen teórico {demoMoney(margin.marginCents)}</Text>
              <View style={s.row}>{chip("Borrador", row.state === "borrador", () => changeSpaceState(row, "borrador"))}
                {chip("Visible en planificación", row.state === "publicado_demo", () => changeSpaceState(row, "publicado_demo"))}
                {chip("Suspendido", row.state === "suspendido_demo", () => changeSpaceState(row, "suspendido_demo"))}</View>
            </View>;
          })}
        </>}
        {tab === "consumo" && <View style={s.card}>
          <Text style={s.cardTitle}>Casa · consumo estimado</Text>
          <Text style={s.detail}>Superficie representada: {data.usage.representedM2} m² · Visitas: {data.usage.visits}</Text>
          <Text style={s.detail}>Geometría en memoria: {data.usage.modelBytes ?? "sin medir"} bytes</Text>
          <Text style={s.detail}>Texturas procedurales en memoria: {data.usage.textureBytes ?? "sin medir"} bytes</Text>
          <Text style={s.detail}>Preparación del modelo: {data.usage.processingMs ?? "sin medir"} ms · Incidencias: {data.usage.incidentBytes} bytes estimados</Text>
          <Text style={s.detail}>Transferencia y coste de alojamiento: sin medir.</Text>
        </View>}
      </ScrollView>}
      <ScrollView testID="space-commercial-controls" style={s.controlsScroll} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.controls, hand === 'left'
          ? { paddingLeft: 92, alignItems: 'flex-start' } : { paddingRight: 92, alignItems: 'flex-end' }]}>
        <View style={s.controlGroup}>
          <View style={s.controlRow}>
            {chip("Modalidades", tab === "planes", () => setTab("planes"), true)}
            {chip("Espacios", tab === "espacios", () => setTab("espacios"), true)}
            {chip("Consumo", tab === "consumo", () => setTab("consumo"), true)}
            {canEditTariffs && data && tab === 'planes' && !form && chip("+ Crear modalidad", false, () => openPlan(), true)}
          </View>
          {tab === 'planes' && form && <View style={s.controlRow}>
            {chip("Cancelar", false, () => setForm(null), true)}
            {chip("Guardar modalidad", false, savePlan, true, saving)}
          </View>}
        </View>
      </ScrollView>
      <SpaceFloatingNavigation screenKey="commercial" onBack={back} onExit={onExit} disabled={saving} />
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7fbff" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 8 },
  title: { flex: 1, color: "#172d51", fontSize: 18, fontWeight: "800" },
  warning: { color: "#6b5871", fontSize: 11, paddingHorizontal: 16, paddingVertical: 8 },
  content: { padding: 16, gap: 12, paddingBottom: 12 },
  controlsScroll: { flexGrow: 0, flexShrink: 1, maxHeight: "45%", marginTop: "auto" },
  controls: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  controlGroup: { width: "100%", maxWidth: 420, gap: 10 },
  controlRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  controlButton: { flexGrow: 1, flexShrink: 0, flexBasis: 150, minHeight: 64, maxWidth: "100%",
    alignItems: "center", paddingHorizontal: 12, paddingVertical: 10 },
  controlText: { fontSize: 12, lineHeight: 18, textAlign: "center", alignSelf: "stretch", maxWidth: "100%", flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 7, paddingHorizontal: 12 },
  card: { borderRadius: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce7f2", padding: 14, gap: 8 },
  cardTitle: { color: "#17365f", fontSize: 15, fontWeight: "800" },
  detail: { color: "#304c64", fontSize: 12, lineHeight: 18 },
  label: { color: "#607b91", fontSize: 11, marginBottom: 3 },
  input: { minHeight: 42, paddingHorizontal: 10, borderRadius: 9, color: "#29465e", backgroundColor: "#fff", borderWidth: 1, borderColor: "#cfdeeb" },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 11,
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce7f2" },
  chipSelected: { backgroundColor: "#e5f0fa", borderColor: "#8bc1ea" },
  chipText: { color: "#173a68", fontSize: 11, fontWeight: "700" },
});
