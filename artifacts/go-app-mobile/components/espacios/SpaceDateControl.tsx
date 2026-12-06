import React from "react";
import { Text, View } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import { GoNoteDatePicker, noteDateLabel } from "@/components/notes/GoNoteDatePicker";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  optional?: boolean;
  compact?: boolean;
};

/** The same cross-platform GO calendar used by Notes; dates remain local ISO day strings. */
export function SpaceDateControl({ label, value, onChange, open, onToggle, onClose, optional = false, compact = false }: Props) {
  return <View style={[{ gap: 7 }, compact && { flexGrow: 1, flexBasis: open ? '100%' : 138, minWidth: open ? 260 : 128, maxWidth: open ? undefined : 280 }]}>
    <Text style={{ color: "#17365f", fontWeight: "700", fontSize: 14 }}>{label}</Text>
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? noteDateLabel(value) : "sin fecha"}`}
        onPress={onToggle} style={{ flex: 1, minHeight: 48, borderRadius: 10, borderWidth: 1,
          borderColor: open ? "#83b8ed" : "#cfdeeb", backgroundColor: "#fff",
          paddingHorizontal: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: "#29465e", fontSize: 15, flexShrink: 1 }}>{value ? noteDateLabel(value) : "Sin fecha"}</Text>
        <Feather name="calendar" size={19} color="#316b9a" />
      </Pressable>
      {optional && !!value && <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${label}`}
        onPress={() => onChange("")} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
        <Feather name="x" size={19} color="#316b9a" />
      </Pressable>}
    </View>
    {open && <View style={{ height: 348, borderRadius: 12, borderWidth: 1, borderColor: "#cfdeeb",
      backgroundColor: "#fff", padding: 10, gap: 4 }}>
      <GoNoteDatePicker light value={value} onChange={day => { onChange(day); onClose(); }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar selector de fecha" onPress={onClose}
        style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#316b9a", fontWeight: "700" }}>Cerrar calendario</Text>
      </Pressable>
    </View>}
  </View>;
}
