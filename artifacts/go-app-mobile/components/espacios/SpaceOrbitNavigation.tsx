import React from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { spaceOrbitPositions, type SpaceOrbitAction } from "./spaceOrbit";

type Props = { open: boolean; onToggle: () => void; onAction: (action: SpaceOrbitAction) => void;
  pending: number; notices: number };

/** GO's native thumb-accessible orbit; the 3D view keeps its dimensions while this opens. */
export function SpaceOrbitNavigation({ open, onToggle, onAction, pending, notices }: Props) {
  const { width } = useWindowDimensions();
  const stations = spaceOrbitPositions(width);
  const radius = Math.max(82, Math.min(112, (width - 72) / 2));
  return <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0,
    height: open ? radius * 2 + 90 : 72, zIndex: 20 }}>
    {open && <>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar órbita de GO Espacios"
        onPress={onToggle} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0,
          backgroundColor: "rgba(6,15,31,.88)", borderTopLeftRadius: 26, borderTopRightRadius: 26 }} />
      <View pointerEvents="none" style={{ position: "absolute", width: radius * 2, height: radius * 2,
        borderRadius: radius, borderWidth: 2, borderColor: "#37577d", left: width / 2 - radius,
        top: 34 }} />
      {stations.map(station => <Pressable key={station.id} testID={`space-orbit-${station.id}`}
        accessibilityRole="button" accessibilityLabel={station.label + (station.id === "incidents" && pending
          ? `, ${pending} pendientes` : station.id === "notices" && notices ? `, ${notices} sin leer` : "")}
        onPress={() => onAction(station.id)} style={{ position: "absolute", left: station.x - 31,
          top: station.y - 31, width: 62, height: 62, borderRadius: 31, borderWidth: 1,
          borderColor: "#9cc6f0", backgroundColor: "#122b48", alignItems: "center",
          justifyContent: "center", gap: 2 }}>
        <Feather name={station.icon} size={21} color="#eaf5ff" />
        <Text numberOfLines={1} style={{ color: "#eaf5ff", fontSize: 9, fontWeight: "700" }}>{station.label}</Text>
      </Pressable>)}
    </>}
    <Pressable testID="space-orbit-go" accessibilityRole="button"
      accessibilityLabel={open ? "Cerrar menú GO Espacios" : "Abrir menú GO Espacios"}
      accessibilityState={{ expanded: open }} onPress={onToggle}
      style={{ position: "absolute", left: width / 2 - 32,
        top: open ? radius + 2 : 4, width: 64, height: 64, borderRadius: 32,
        backgroundColor: "#f5c948", borderWidth: 3, borderColor: "#fff0ad",
        alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#143761", fontSize: 27, fontWeight: "900" }}>GO</Text>
    </Pressable>
  </View>;
}
