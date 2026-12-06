import React, { useMemo, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";

export type SpaceChoice = { value: string; label: string };
type Props = { label: string; value: string; options: readonly SpaceChoice[];
  onChange: (value: string) => void; searchable?: boolean; compact?: boolean; compactMinWidth?: number; fitContent?: boolean; wrapValue?: boolean };

/** Compact GO selector. The same control stays usable with a large authorized roster. */
export function SpaceChoicePicker({ label, value, options, onChange, searchable = false, compact = false, compactMinWidth, fitContent = false, wrapValue = false }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(40);
  const filtered = useMemo(() => options.filter(option =>
    option.label.toLocaleLowerCase("es").includes(query.trim().toLocaleLowerCase("es"))), [options, query]);
  const chosen = options.find(option => option.value === value)?.label ?? "Seleccionar";
  return <View style={[{ gap: 6 }, compact && { flexGrow: 1, flexBasis: compactMinWidth ?? 138, minWidth: compactMinWidth ?? 128, maxWidth: 240 },
    fitContent && { flexGrow: 1, flexShrink: 0, flexBasis: 'auto', minWidth: 100, maxWidth: '100%' }]}>
    <Text style={{ color: "#17365f", fontSize: 13, fontWeight: "700" }}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${chosen}`}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(current => !current)}
      style={{ minHeight: fitContent ? 52 : 46, height: fitContent ? 52 : undefined, borderRadius: 11, borderWidth: 1, borderColor: "#cfdeeb",
        backgroundColor: "#fff", paddingHorizontal: fitContent ? 10 : 12, flexDirection: "row", alignItems: "center", gap: fitContent ? 6 : 8 }}>
      <Text numberOfLines={fitContent || (!compact && !wrapValue) ? 1 : undefined} style={{ color: "#29465e", fontSize: 15,
        ...(fitContent ? { flexGrow: 1, flexShrink: 0 } : { flex: 1 }) }}>{chosen}</Text>
      <Feather name={open ? "chevron-up" : "chevron-down"} size={18} color="#316b9a" />
    </Pressable>
    {open && <View style={{ borderRadius: 11, borderWidth: 1, borderColor: "#cfdeeb",
      backgroundColor: "#fff", padding: 7, gap: 6 }}>
      {searchable && <TextInput accessibilityLabel={`Buscar ${label.toLocaleLowerCase("es")}`}
        placeholder="Buscar" placeholderTextColor="#607b91" value={query}
        onChangeText={text => { setQuery(text); setLimit(40); }}
        style={{ minHeight: 44, borderRadius: 9, borderWidth: 1, borderColor: "#dce7f2",
          paddingHorizontal: 10, color: "#29465e" }} />}
      <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
        {filtered.slice(0, limit).map(option => <Pressable key={option.value}
          accessibilityRole="button" accessibilityState={{ selected: option.value === value }}
          onPress={() => { onChange(option.value); setOpen(false); setQuery(""); setLimit(40); }}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10,
            borderRadius: 8, backgroundColor: option.value === value ? "#e5f0fa" : "#fff" }}>
          <Text style={{ color: "#17365f", fontSize: 14, fontWeight: option.value === value ? "700" : "500" }}>
            {option.label}</Text>
        </Pressable>)}
        {!filtered.length && <Text style={{ padding: 10, color: "#607b91" }}>Sin coincidencias</Text>}
        {filtered.length > limit && <Pressable accessibilityRole="button" onPress={() => setLimit(current => current + 40)}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10 }}>
          <Text style={{ color: "#1769ae", fontWeight: "700" }}>Mostrar más</Text>
        </Pressable>}
      </ScrollView>
    </View>}
  </View>;
}
