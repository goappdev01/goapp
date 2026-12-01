import React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";

/** Shared presentation only: the activity supplies its existing corporate color. */
export function BusinessSpaceGroup({ color, style, children, ...props }: ViewProps & { color: string }) {
  return <View {...props} style={[styles.group, { borderColor: color }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  group: {
    width: "100%", maxWidth: 640, alignSelf: "center",
    borderWidth: 2, borderRadius: 14,
    paddingHorizontal: 4, paddingVertical: 2, marginBottom: 6,
  },
});
