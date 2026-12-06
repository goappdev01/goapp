import React, { useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { GoPressable } from "@/components/ui/GoPressable";
import { SpaceChoicePicker } from "./SpaceChoicePicker";
import { SpaceDateControl } from "./SpaceDateControl";
import { DEMO_RESPONSIBLES, INCIDENT_STATUSES, STATUS_LABELS, type IncidentFilter } from "./incidentWorkflow";
import { ROOM_LABELS } from "./rooms";
import type { IncidentPriority } from "./spatialTypes";

type Props = {
  filter: IncidentFilter;
  priorities: readonly IncidentPriority[];
  onChange: (update: Partial<IncidentFilter>) => void;
};

const statusOptions = [{ value: "todas", label: "Todas" },
  ...INCIDENT_STATUSES.map(value => ({ value, label: STATUS_LABELS[value] }))];
const roomOptions = [{ value: "todas", label: "Todas" },
  ...Object.entries(ROOM_LABELS).map(([value, label]) => ({ value, label }))];
const responsibleOptions = [{ value: "todos", label: "Todos" }, { value: "", label: "Sin asignar" },
  ...DEMO_RESPONSIBLES.map(person => ({ value: person.id, label: person.name }))];

export function SpaceIncidentFilters({ filter, priorities, onChange }: Props) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<"from" | "to" | null>(null);
  const columns = (width || windowWidth - 32) >= 2 * 142 * Math.max(1, fontScale) + 10;
  const active = [filter.status !== "todas", filter.room !== "todas",
    filter.responsible !== "todos", filter.priority !== "todas", !!filter.from, !!filter.to].filter(Boolean).length;
  const priorityOptions = [{ value: "todas", label: "Todas" }, ...priorities.map(value =>
    ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))];
  const label = active ? `Filtros · ${active}` : "Filtros";

  return <View style={styles.group} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <GoPressable testID="space-incident-filters" accessibilityRole="button"
      accessibilityLabel={active ? `Filtros, ${active} activos` : "Filtros"}
      accessibilityState={{ expanded: open }}
      onPress={() => { setOpen(!open); setDate(null); }} style={styles.toggle}>
      <Text style={styles.heading}>{label}</Text>
      <Feather name={open ? "chevron-up" : "sliders"} size={18} color="#316b9a" />
    </GoPressable>
    {open && <>
      <FilterPair columns={columns}>
        <SpaceChoicePicker wrapValue label="Estado" value={filter.status} options={statusOptions}
          onChange={value => onChange({ status: value as IncidentFilter["status"] })} />
        <SpaceChoicePicker wrapValue label="Estancia" value={filter.room} options={roomOptions}
          onChange={value => onChange({ room: value as IncidentFilter["room"] })} />
      </FilterPair>
      <FilterPair columns={columns}>
        <SpaceChoicePicker wrapValue label="Responsable" value={filter.responsible ?? ""} searchable
          options={responsibleOptions}
          onChange={value => onChange({ responsible: value ? value as IncidentFilter["responsible"] : null })} />
        <SpaceChoicePicker wrapValue label="Prioridad" value={filter.priority} options={priorityOptions}
          onChange={value => onChange({ priority: value as IncidentFilter["priority"] })} />
      </FilterPair>
      <Text style={styles.heading}>Fecha de registro</Text>
      <FilterPair columns={columns && date === null}>
        <SpaceDateControl label="Desde" value={filter.from} optional open={date === "from"}
          onChange={value => onChange({ from: value })}
          onToggle={() => setDate(date === "from" ? null : "from")} onClose={() => setDate(null)} />
        <SpaceDateControl label="Hasta" value={filter.to} optional open={date === "to"}
          onChange={value => onChange({ to: value })}
          onToggle={() => setDate(date === "to" ? null : "to")} onClose={() => setDate(null)} />
      </FilterPair>
    </>}
  </View>;
}

function FilterPair({ columns, children }: { columns: boolean; children: [React.ReactElement, React.ReactElement] }) {
  return <View style={[styles.pair, columns && styles.columns]}>
    <View style={columns && styles.cell}>{children[0]}</View>
    <View style={columns && styles.cell}>{children[1]}</View>
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  toggle: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8,
    minHeight: 44, maxWidth: "100%", paddingHorizontal: 12, borderWidth: 1,
    borderRadius: 10, borderColor: "#cfdeeb", backgroundColor: "#fff" },
  heading: { color: "#17365f", fontSize: 14, fontWeight: "700", flexShrink: 1 },
  pair: { gap: 10 },
  columns: { flexDirection: "row", alignItems: "flex-start" },
  cell: { flex: 1, minWidth: 0 },
});
