import React from "react";
import { TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

type Props = {
  testID: string;
  label: string;
  hint?: string;
  left: number;
  top: number;
  touchSize: number;
  visualSize: number;
  onPress: () => void;
  children: React.ReactNode;
};

/** One pearl finish for the exterior fourth-level satellites. */
export function LandingFourthLevelShortcut({ testID, label, hint, left, top, touchSize, visualSize,
  onPress, children }: Props) {
  return <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
    onPress={onPress} activeOpacity={0.76}
    style={{ position: "absolute", left, top, width: touchSize, height: touchSize,
      alignItems: "center", justifyContent: "center", zIndex: 5 }}>
    <View style={{ width: visualSize, height: visualSize, borderRadius: visualSize / 2,
      shadowColor: "#040B17", shadowOpacity: 0.36, shadowRadius: 5,
      shadowOffset: { width: 0, height: 2 }, elevation: 5 }}>
      <LinearGradient colors={["#FFFFFF", "#F1F4F8", "#DFE5EC"]}
        start={{ x: 0.25, y: 0 }} end={{ x: 0.8, y: 1 }}
        style={{ width: visualSize, height: visualSize, borderRadius: visualSize / 2,
          borderWidth: 1.5, borderColor: "#C3CBD6", alignItems: "center", justifyContent: "center" }}>
        {children}
      </LinearGradient>
    </View>
  </TouchableOpacity>;
}
