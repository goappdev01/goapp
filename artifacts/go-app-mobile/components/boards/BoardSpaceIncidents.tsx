import React, { useEffect, useRef, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { GoNoteDatePicker, noteDateLabel } from "../notes/GoNoteDatePicker";
import { validDate } from "../espacios/incidentWorkflow";
import { acceptSpaceBoardSchedule, scopedSpaceBoardItems, spaceBoardDetection, spaceBoardItems, spaceBoardKey,
  type SpaceBoardFilter, type SpaceBoardItem, type SpaceBoardScope, type SpaceBoardSource } from "./spaceIncidentBoard";

const filters: [SpaceBoardFilter, string][] = [["pending", "Sin programar"], ["scheduled", "Programadas"], ["resolved", "Solucionadas"]];
function Action({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={[s.action, disabled && { opacity: 0.45 }]}><Text style={s.actionText}>{label}</Text></TouchableOpacity>;
}

/** UI ready for the versioned PC1 adapter; no fallback to copies in goLog or local fake records. */
export function BoardSpaceIncidents({ scope, authorized, source, onOpenOriginal }: {
  scope: SpaceBoardScope; authorized: boolean; source?: SpaceBoardSource; onOpenOriginal: () => void;
}) {
  const key = JSON.stringify([scope.userId, scope.organizationId]);
  const [data, setData] = useState<{ key: string; items: SpaceBoardItem[] }>({ key, items: [] });
  const [filter, setFilter] = useState<SpaceBoardFilter>("pending");
  const [error, setError] = useState(""), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<SpaceBoardItem | null>(null), [date, setDate] = useState("");
  const mounted = useRef(true), sequence = useRef(0), locked = useRef(false);
  const live = useRef({ key, authorized, source }); live.current = { key, authorized, source };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; ++sequence.current; }; }, []);
  const current = (version: number) => mounted.current && live.current.authorized && live.current.key === key
    && live.current.source === source && sequence.current === version;
  const read = async () => {
    if (!source || !authorized || locked.current) return;
    const version = ++sequence.current; setLoading(true); setError("");
    try {
      const items = scopedSpaceBoardItems(await source.read(scope), scope);
      if (current(version)) { setData({ key, items }); setSelection(null); }
    } catch { if (current(version)) setError("No se han podido actualizar las incidencias. No se ha cambiado ninguna fecha."); }
    finally { if (current(version)) setLoading(false); }
  };
  useEffect(() => {
    ++sequence.current; locked.current = false; setBusy(false); setData({ key, items: [] }); setSelection(null); setFilter("pending"); setError(""); setLoading(false);
    void read();
    return () => { ++sequence.current; };
  }, [key, source, authorized]);
  const schedule = async (plannedFor: string | null) => {
    if (!source || !selection || !authorized || !current(sequence.current) || locked.current || loading || error) return;
    locked.current = true; setBusy(true); const version = ++sequence.current;
    try {
      if (plannedFor !== null && (!plannedFor || !validDate(plannedFor))) throw Error("Fecha inválida.");
      const saved = acceptSpaceBoardSchedule(selection, await source.schedule(scope, selection, plannedFor), plannedFor, scope);
      if (current(version)) {
        setData(previous => ({ key, items: previous.items.map(item => spaceBoardKey(item) === spaceBoardKey(saved) ? saved : item) }));
        setSelection(null);
      }
    } catch { if (current(version)) setError("No se ha confirmado el cambio de fecha. Tu selección se conserva; actualiza antes de reintentarlo."); }
    finally { if (current(version)) { locked.current = false; setBusy(false); } }
  };
  if (!authorized || !scope.userId) return null;
  // Never display records or a selected editor belonging to the previous session/organization.
  const items = data.key === key ? data.items : [], selected = data.key === key ? selection : null;
  if (!source) return <ScrollView contentContainerStyle={s.form}>
    <Text style={s.heading}>Incidencias de GO Espacios</Text>
    <Text accessibilityRole="alert" style={s.text}>La programación desde Tableros todavía no está disponible. Las incidencias existentes se conservan en GO Espacios.</Text>
    <Action label="Abrir GO Espacios" onPress={onOpenOriginal} />
  </ScrollView>;
  return <View style={{ flex: 1, minHeight: 0 }}>
    {!!error && <View style={s.form}><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="Actualizar incidencias" onPress={() => void read()} disabled={busy || loading} /></View>}
    {selected ? <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <Text style={s.heading}>{selected.incident.title}</Text>
      <Text style={s.text}>{selected.spaceName} · {selected.incident.description}</Text>
      <Text style={s.text}>Fecha prevista · Sin hora</Text>
      <View style={{ height: 340, minHeight: 300 }}><GoNoteDatePicker value={date} onChange={setDate} disabled={busy || loading} compact /></View>
      <Action label={busy ? "Guardando…" : "Guardar fecha prevista"} disabled={!date || busy || loading || !!error} onPress={() => void schedule(date)} />
      {!!selected.incident.plannedFor && <Action label="Retirar fecha prevista" disabled={busy || loading || !!error} onPress={() => void schedule(null)} />}
      <Action label="Cancelar programación" disabled={busy} onPress={() => setSelection(null)} />
    </ScrollView> : <>
      <View style={s.form}><ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
        {filters.map(([value, label]) => <Action key={value} label={`${filter === value ? "✓ " : ""}${label} · ${spaceBoardItems(items, value).length}`}
          onPress={() => setFilter(value)} />)}
      </ScrollView><Text style={s.secondary}>Detección más antigua primero · Programar no significa solucionar.</Text></View>
      <FlatList style={{ flex: 1 }} data={spaceBoardItems(items, filter)} keyExtractor={spaceBoardKey}
        refreshing={loading} onRefresh={() => void read()} contentContainerStyle={s.form}
        ListEmptyComponent={<Text style={s.text}>{loading ? "Consultando incidencias…" : error ? "No se ha confirmado el listado." : filter === "pending" ? "No hay incidencias pendientes sin fecha prevista." : filter === "scheduled" ? "No hay incidencias programadas." : "No hay incidencias solucionadas."}</Text>}
        renderItem={({ item }) => <View style={s.card}>
          <Text style={s.secondary}>Detectada · {noteDateLabel(spaceBoardDetection(item))}</Text>
          <Text style={s.heading}>{item.incident.title}</Text>
          {!!item.incident.description && <Text style={s.text}>{item.incident.description}</Text>}
          <Text style={s.text}>{item.spaceName} · Prioridad {item.incident.priority}</Text>
          {!!item.incident.plannedFor && <Text style={s.secondary}>Prevista · {noteDateLabel(item.incident.plannedFor)}</Text>}
          {filter === "resolved" ? <Text style={s.secondary}>Solucionada{item.incident.resolvedAt ? ` · ${noteDateLabel(item.incident.resolvedAt.slice(0, 10))}` : ""}</Text>
            : <Action label={item.incident.plannedFor ? "Reprogramar" : "Programar"} disabled={busy || loading || !!error}
              onPress={() => { setSelection(item); setDate(item.incident.plannedFor || ""); }} />}
        </View>} />
    </>}
  </View>;
}
const s = StyleSheet.create({
  form: { padding: 12, gap: 10 }, card: { padding: 12, gap: 5, borderRadius: 14, borderWidth: 1, borderColor: "#47556c", backgroundColor: "#182235" },
  heading: { color: "#f1f5fb", fontSize: 16, fontWeight: "700" }, text: { color: "#e3eaf5", fontSize: 15 },
  secondary: { color: "#b9c7dc", fontSize: 13 }, error: { color: "#ffbbbb", fontSize: 14 },
  action: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, borderWidth: 1, borderColor: "#7186a6", alignItems: "center" },
  actionText: { color: "#eff5ff", fontSize: 15, textAlign: "center" },
});
