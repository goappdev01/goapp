import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";

export const printOrbitActions = [
  { id: "documents", label: "Documentos", icon: "file-text", tone: ["#49b2cc", "#256c8a"] },
  { id: "options", label: "Opciones", icon: "sliders", tone: ["#a47beb", "#5b388e"] },
  { id: "copies", label: "Copias", icon: "copy", tone: ["#e39a58", "#99552a"] },
  { id: "collection", label: "Recogida", icon: "clock", tone: ["#3db69f", "#216859"] },
  { id: "review", label: "Revisar", icon: "check", tone: ["#598ce8", "#264d9c"] },
  { id: "tracking", label: "Seguimiento", icon: "activity", tone: ["#c8a653", "#856822"] },
] as const;
export type PrintOrbitId = typeof printOrbitActions[number]["id"];

// Normalized measurements from the reviewed GO Print client constellation.
const nodeSize = 0.30, coreSize = 0.365, orbitRadius = 0.335;

export function PrintNativeOrbit({ onGo, onLongGo, onAction, busy }: {
  onGo: () => void; onLongGo: () => void; onAction: (id: PrintOrbitId) => void; busy: boolean;
}) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 28, 380);
  const orbit = size * orbitRadius, disk = size * nodeSize, core = size * coreSize;
  const ringCenter = orbit + disk / 2;
  return (
    <View testID="print-native-orbit" style={{ width: size, height: ringCenter * 2, alignSelf: "center" }}>
      <View pointerEvents="none" style={[styles.ring, { left: size / 2 - orbit, top: ringCenter - orbit,
        width: orbit * 2, height: orbit * 2, borderRadius: orbit }]} />
      {printOrbitActions.map((action, index) => {
        const angle = -Math.PI / 2 + index * 2 * Math.PI / printOrbitActions.length;
        return (
          <GoPressable key={action.id} testID={"go-print-orbit-" + action.id}
            accessibilityRole="button" accessibilityLabel={action.label} disabled={busy}
            onPress={() => onAction(action.id)}
            style={[styles.station, { width: disk, height: disk, borderRadius: disk / 2,
              left: size / 2 + Math.cos(angle) * orbit - disk / 2, top: ringCenter + Math.sin(angle) * orbit - disk / 2 }]}>
            <LinearGradient colors={action.tone} style={styles.fill}>
              <Feather name={action.icon} size={Math.min(27, disk * 0.28)} color="#F4F7FC" />
              <Text style={styles.label} numberOfLines={2}>{action.label}</Text>
            </LinearGradient>
          </GoPressable>
        );
      })}
      <GoPressable testID="go-print-orbit-go" accessibilityRole="button" accessibilityLabel="GO Imprimir"
        accessibilityHint="Pulsa para abrir documentos. Mantén pulsado para consultar la disponibilidad de GO IA."
        delayLongPress={510} onPress={onGo} onLongPress={onLongGo} disabled={busy}
        style={[styles.station, { left: (size - core) / 2, top: ringCenter - core / 2, width: core,
          height: core, borderRadius: core / 2, borderColor: "#FFE8A6" }]}>
        <LinearGradient colors={["#d3b45a", "#b28b2b", "#795c16"]} style={styles.fill}>
          <Text style={[styles.go, { fontSize: core * 0.39 }]}>GO</Text>
          <Text style={styles.name}>IMPRIMIR</Text>
        </LinearGradient>
      </GoPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  station: { position: "absolute", overflow: "hidden", borderWidth: 1, borderColor: "#ffffff66" },
  fill: { flex: 1, justifyContent: "center", alignItems: "center", gap: 4, paddingHorizontal: 2 },
  ring: { position: "absolute", borderWidth: 1, borderColor: "#c8a03744" },
  label: { color: "#F4F7FC", fontSize: 11, lineHeight: 14, fontWeight: "700", textAlign: "center" },
  go: { color: "#FFF6CF", fontWeight: "900", fontStyle: "italic", letterSpacing: -3 },
  name: { color: "#FFF6CF", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
});
