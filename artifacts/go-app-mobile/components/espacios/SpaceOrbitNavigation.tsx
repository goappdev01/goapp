import React, { useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { SPACE_LANDING_BOTTOM_PADDING, spaceOrbitLayout, spaceOrbitPositions, type SpaceOrbitAction } from "./spaceOrbit";

type Props = { onAction: (action: SpaceOrbitAction) => void; onGoAi: () => void; pending: number; notices: number };

/** GO Compras' light orbital language, with the eight space destinations always visible. */
export function SpaceOrbitNavigation({ onAction, onGoAi, pending, notices }: Props) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const layout = spaceOrbitLayout(size.width, size.height);
  const stations = spaceOrbitPositions(size.width, size.height);
  return <View testID="space-landing" style={{ flex: 1, backgroundColor: "#fff" }}>
    <LinearGradient colors={["#ffffff", "#e9f4ff", "#cfe8ff"]}
      style={{ minHeight: 78, borderRadius: 24, borderWidth: 1, borderColor: "#dbeafa",
        marginHorizontal: 14, marginTop: 8, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#087deb",
        borderWidth: 2, borderColor: "#acd8ff", alignItems: "center", justifyContent: "center" }}>
        <Feather name="layers" size={26} color="#fff" />
      </View>
      <Text accessibilityRole="header" style={{ color: "#133361", fontSize: window.width < 350 ? 20 : 25, fontWeight: "800" }}>GO Espacios</Text>
    </LinearGradient>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: SPACE_LANDING_BOTTOM_PADDING }}
      showsVerticalScrollIndicator={false}>
      <View onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setSize(old => old.width === width && old.height === height ? old : { width, height });
      }} style={{ flexGrow: 1, minHeight: layout.minHeight, position: "relative" }}>
        <View pointerEvents="none" style={{ position: "absolute", left: layout.centerX - layout.radius,
          top: layout.centerY - layout.radius, width: layout.radius * 2, height: layout.radius * 2,
          borderRadius: layout.radius, borderWidth: 3, borderColor: "#cfe8ff" }} />
        {stations.map(station => {
          const count = station.id === "incidents" ? pending : station.id === "notices" ? notices : 0;
          return <Pressable key={station.id} testID={`space-orbit-${station.id}`}
            accessibilityRole="button" accessibilityLabel={`${station.label}${count ? `, ${count}` : ""}`}
            onPress={() => onAction(station.id)} style={{ position: "absolute",
              left: station.x - layout.diameter / 2, top: station.y - layout.diameter / 2,
              width: layout.diameter, height: layout.diameter, borderRadius: layout.diameter / 2,
              borderWidth: 2, borderColor: "#fff", backgroundColor: "#fff",
              shadowColor: "#2776b0", shadowOpacity: 0.22, shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 }, elevation: 3,
              alignItems: "center", justifyContent: "center", paddingHorizontal: 3, gap: 2 }}>
            <Feather name={station.icon} size={layout.diameter >= 80 ? 27 : 23} color="#17365f" />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
              style={{ width: "100%", color: "#17365f", fontSize: layout.diameter >= 80 ? 11.5 : 10.5,
                fontWeight: "800", textAlign: "center" }}>{station.label}</Text>
            {!!count && <View style={{ position: "absolute", right: 0, top: 0, minWidth: 21, height: 21,
              borderRadius: 11, backgroundColor: "#087deb", paddingHorizontal: 3,
              justifyContent: "center", alignItems: "center" }}><Text style={{ color: "#fff", fontSize: 10,
                fontWeight: "800" }}>{count}</Text></View>}
          </Pressable>;
        })}
        <Pressable testID="space-orbit-go" accessibilityRole="button" accessibilityLabel="Hablar o escribir a GO IA"
          onPress={onGoAi} style={{ position: "absolute",
            left: layout.centerX - layout.goDiameter / 2, top: layout.centerY - layout.goDiameter / 2,
            width: layout.goDiameter, height: layout.goDiameter, borderRadius: layout.goDiameter / 2,
            backgroundColor: "#f9cb55", borderWidth: 5, borderColor: "#fff2ba",
            shadowColor: "#2875b3", shadowOpacity: 0.3, shadowRadius: 14,
            shadowOffset: { width: 0, height: 5 }, elevation: 4,
            alignItems: "center", justifyContent: "center" }}>
          <GoAiIdentity testID="space-orbit-go-identity" size={layout.goDiameter - 8} />
        </Pressable>
      </View>
    </ScrollView>
  </View>;
}
