import React, { useState } from "react";
import { View, Text, useWindowDimensions } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { spaceCaptureOrbitLayout, spaceCaptureOrbitPositions,
  spaceOrbitLayout, spaceOrbitPositions } from "./spaceOrbit";

type OrbitAction = { id: string; label: string; icon: React.ComponentProps<typeof Feather>["name"] };
type Props = {
  actions: readonly OrbitAction[];
  variant: "landing" | "capture";
  onAction: (id: string) => void | Promise<unknown>;
  onGoAi: () => void;
  badgeCounts?: Record<string, number>;
  busy?: boolean;
  testPrefix?: string;
};

/** Shared GO Espacios orbital wheel for the module landing and capture actions. */
export function SpaceOrbitWheel({ actions, variant, onAction, onGoAi, badgeCounts = {}, busy = false,
  testPrefix = "space-orbit" }: Props) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const width = size.width;
  const isCapture = variant === "capture";
  const layout = isCapture ? spaceCaptureOrbitLayout(width) : spaceOrbitLayout(width, size.height);
  const stations = isCapture ? spaceCaptureOrbitPositions(width) : spaceOrbitPositions(width, size.height);
  const diameter = layout.diameter;
  const stageStyle = isCapture
    ? { width: "100%" as const, height: layout.minHeight, position: "relative" as const }
    : { flexGrow: 1, minHeight: layout.minHeight, position: "relative" as const };

  return <View testID={`${testPrefix}-wheel`} onLayout={event => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setSize(current => nextWidth > 0 && (current.width !== nextWidth || (!isCapture && current.height !== nextHeight))
      ? { width: nextWidth, height: isCapture ? current.height : nextHeight } : current);
  }} style={stageStyle}>
    <View pointerEvents="none" style={{ position: "absolute", left: layout.centerX - layout.radius,
      top: layout.centerY - layout.radius, width: layout.radius * 2, height: layout.radius * 2,
      borderRadius: layout.radius, borderWidth: 3, borderColor: "#cfe8ff" }} />
    {actions.map((action, index) => {
      const station = stations[index];
      if (!station) return null;
      const count = badgeCounts[action.id] ?? 0;
      return <Pressable key={action.id} testID={`${testPrefix}-${action.id}`}
        accessibilityRole="button" accessibilityLabel={`${action.label}${count ? `, ${count}` : ""}`}
        disabled={busy} onPress={() => onAction(action.id)} style={{ position: "absolute",
          left: station.x - diameter / 2, top: station.y - diameter / 2,
          width: diameter, height: diameter, borderRadius: diameter / 2,
          borderWidth: 2, borderColor: "#fff", backgroundColor: "#fff",
          shadowColor: "#2776b0", shadowOpacity: 0.22, shadowRadius: 8,
          shadowOffset: { width: 0, height: 4 }, elevation: 3,
          alignItems: "center", justifyContent: "center", paddingHorizontal: 3, gap: 2 }}>
        <Feather name={action.icon} size={isCapture ? (diameter >= 70 ? 24 : 21)
          : (diameter >= 80 ? 27 : 23)} color="#17365f" />
        <Text numberOfLines={isCapture ? 2 : 1} adjustsFontSizeToFit minimumFontScale={isCapture ? 0.76 : 0.8}
          style={{ width: "100%", color: "#17365f", fontSize: isCapture
            ? diameter >= 70 ? 10.5 : 9.5 : diameter >= 80 ? 11.5 : 10.5,
            ...(isCapture ? { lineHeight: diameter >= 70 ? 11 : 10 } : {}),
            fontWeight: "800", textAlign: "center" }}>
          {action.label}</Text>
        {!!count && <View style={{ position: "absolute", right: -1, top: -1, minWidth: 21, height: 21,
          borderRadius: 11, backgroundColor: "#087deb", paddingHorizontal: 3,
          justifyContent: "center", alignItems: "center" }}><Text style={{ color: "#fff", fontSize: 10,
            fontWeight: "800" }}>{count}</Text></View>}
      </Pressable>;
    })}
    <Pressable testID={`${testPrefix}-go`} accessibilityRole="button"
      accessibilityLabel="Hablar o escribir a GO IA" onPress={onGoAi}
      style={{ position: "absolute", left: layout.centerX - layout.goDiameter / 2,
        top: layout.centerY - layout.goDiameter / 2, width: layout.goDiameter,
        height: layout.goDiameter, borderRadius: layout.goDiameter / 2,
        backgroundColor: "#f9cb55", borderWidth: 5, borderColor: "#fff2ba",
        shadowColor: "#2875b3", shadowOpacity: 0.3, shadowRadius: 14,
        shadowOffset: { width: 0, height: 5 }, elevation: 4,
        alignItems: "center", justifyContent: "center" }}>
      <GoAiIdentity testID={`${testPrefix}-go-identity`} size={layout.goDiameter - 8} />
    </Pressable>
  </View>;
}
