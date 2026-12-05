import React from "react";
import { Text, View } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
/** Direct representation selection; the owning screen keeps its space and viewer state. */
export function SpaceRepresentationSwitch({
  mode,
  onChange,
  compact = false,
}: {
  mode: "2d" | "3d";
  onChange: (mode: "2d" | "3d") => void;
  compact?: boolean;
}) {
  return (
    <View
      testID="space-representation-switch"
      style={{ flexDirection: "row", gap: 6, flex: 1, maxWidth: 260 }}
    >
      {(["2d", "3d"] as const).map((value) => (
        <GoPressable
          key={value}
          accessibilityRole="button"
          accessibilityLabel={value === "2d" ? "Ver plano 2D" : "Ver modelo 3D"}
          accessibilityState={{ selected: mode === value }}
          onPress={() => {
            if (value !== mode) onChange(value);
          }}
          style={{
            flex: 1,
            minWidth: 44,
            minHeight: 44,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: mode === value ? "#087deb" : "#c8d9e8",
            backgroundColor: mode === value ? "#e0efff" : "#fff",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 6,
          }}
        >
          <Text
            numberOfLines={1}
            style={{ color: "#17365f", fontWeight: "800", fontSize: 13 }}
          >
            {compact
              ? value.toUpperCase()
              : value === "2d"
                ? "Plano 2D"
                : "Modelo 3D"}
          </Text>
        </GoPressable>
      ))}
    </View>
  );
}
