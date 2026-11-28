import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { Feather } from "@expo/vector-icons";

export function LandingAdminShortcut({ size, left, top, onPress, label }: {
  size: number; left: number; top: number; onPress: () => void; label: string;
}) {
  return <TouchableOpacity testID="landing-admin-shortcut" accessibilityRole="button"
    accessibilityLabel={label} onPress={onPress} activeOpacity={0.75}
    style={{ position: "absolute", left, top, width: size, height: size, borderRadius: size / 2,
      backgroundColor: "#080808", borderWidth: 1.5, borderColor: "#747474", alignItems: "center",
      justifyContent: "center", gap: 2, zIndex: 5 }}>
    <Feather name="shield" size={Math.round(size * 0.25)} color="#FFFFFF" accessible={false}/>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
      style={{ color: "#FFFFFF", fontSize: Math.max(8, size * 0.18), lineHeight: Math.max(10, size * 0.22),
        fontFamily: "Inter_700Bold", fontWeight: "800", textAlign: "center", paddingHorizontal: 3 }}>ADMIN</Text>
  </TouchableOpacity>;
}
