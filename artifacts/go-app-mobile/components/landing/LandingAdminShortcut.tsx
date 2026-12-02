import React from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { LandingFourthLevelShortcut } from "./LandingFourthLevelShortcut";

export function LandingAdminShortcut({ touchSize, visualSize, left, top, onPress, label, onLongPress, busy }: {
  touchSize: number; visualSize: number; left: number; top: number; onPress: () => void | Promise<void>; label: string; onLongPress?:()=>void; busy?:boolean;
}) {
  return <LandingFourthLevelShortcut testID="landing-admin-shortcut" label={label} left={left} top={top}
    touchSize={touchSize} visualSize={visualSize} onPress={onPress} onLongPress={onLongPress} busy={busy}>
    <View style={{ alignItems: "center", justifyContent: "center", gap: 1 }}>
      <Feather name="shield" size={Math.round(visualSize * 0.26)} color="#07111F" accessible={false}/>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
        style={{ color: "#07111F", fontSize: Math.max(8, visualSize * 0.19), lineHeight: Math.max(10, visualSize * 0.22),
          fontFamily: "Inter_700Bold", fontWeight: "800", textAlign: "center", paddingHorizontal: 2 }}>ADMIN</Text>
    </View>
  </LandingFourthLevelShortcut>;
}
