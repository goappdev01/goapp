import React from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SPACE_LANDING_BOTTOM_PADDING, SPACE_ORBIT_ACTIONS, type SpaceOrbitAction } from "./spaceOrbit";
import { SpaceOrbitWheel } from "./SpaceOrbitWheel";

type Props = { onAction: (action: SpaceOrbitAction) => void; onGoAi: () => void; pending: number; notices: number };

/** GO Compras' light orbital language, with the eight space destinations always visible. */
export function SpaceOrbitNavigation({ onAction, onGoAi, pending, notices }: Props) {
  const window = useWindowDimensions();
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
      <SpaceOrbitWheel actions={SPACE_ORBIT_ACTIONS} variant="landing"
        onAction={id => onAction(id as SpaceOrbitAction)} onGoAi={onGoAi}
        badgeCounts={{ incidents: pending, notices }} testPrefix="space-orbit" />
    </ScrollView>
  </View>;
}
