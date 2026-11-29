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
  const radius = Math.max(80, Math.min(112, (width - 76) / 2));
  const diameter = Math.min(72, Math.max(64, 2 * radius * Math.sin(Math.PI / 8) - 8));
  return <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0,
    height: open ? radius * 2 + 90 : 72, zIndex: 20 }}>
    {open && <>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar órbita de GO Espacios"
        onPress={onToggle} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0,
          backgroundColor: "rgba(247,251,255,.96)", borderTopLeftRadius: 26, borderTopRightRadius: 26 }} />
      <View pointerEvents="none" style={{ position: "absolute", width: radius * 2, height: radius * 2,
        borderRadius: radius, borderWidth: 2, borderColor: "#b9d8f1", left: width / 2 - radius,
        top: 42 }} />
      {stations.map(station => <Pressable key={station.id} testID={`space-orbit-${station.id}`}
        accessibilityRole="button" accessibilityLabel={station.label + (station.id === "incidents" && pending
          ? `, ${pending} pendientes` : station.id === "notices" && notices ? `, ${notices} sin leer` : "")}
        onPress={() => onAction(station.id)} style={{ position: "absolute", left: station.x - diameter / 2,
          top: station.y - diameter / 2, width: diameter, height: diameter, borderRadius: diameter / 2, borderWidth: 1.5,
          borderColor: "#c9dfef", backgroundColor: "#ffffff", alignItems: "center",
          justifyContent: "center", paddingHorizontal: 3, gap: 2 }}>
        <Feather name={station.icon} size={23} color="#173a68" />
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.84}
          style={{ color: "#173a68", fontSize: 10.5, lineHeight: 12, textAlign: "center", fontWeight: "700" }}>{station.label}</Text>
      </Pressable>)}
    </>}
    <Pressable testID="space-orbit-go" accessibilityRole="button"
      accessibilityLabel={open ? "Cerrar menú GO Espacios" : "Abrir menú GO Espacios"}
      accessibilityState={{ expanded: open }} onPress={onToggle}
      style={{ position: "absolute", left: width / 2 - 35,
        top: open ? radius + 7 : 2, width: 70, height: 70, borderRadius: 35,
        backgroundColor: "#f5c948", borderWidth: 3, borderColor: "#fff0ad",
        alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#143761", fontSize: 27, fontWeight: "900" }}>GO</Text>
    </Pressable>
  </View>;
}
