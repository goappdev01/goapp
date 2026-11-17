import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";

export function AccountRow({ icon, title, detail, onPress, danger = false, disabled = false, testID }: {
  icon: keyof typeof Feather.glyphMap; title: string; detail: string;
  onPress?: () => void; danger?: boolean; disabled?: boolean; testID?: string;
}) {
  const content = <>
    <View style={styles.icon}><Feather name={icon} size={16} color={danger ? "#C25A5A" : "#6B7280"} /></View>
    <View style={styles.body}>
      <Text style={[styles.title, danger && { color: "#C25A5A" }]}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
    {onPress && !disabled && <Feather name="chevron-right" size={16} color="#6B7280" />}
  </>;
  return onPress && !disabled ? (
    <TouchableOpacity testID={testID} accessibilityRole="button" activeOpacity={0.75} onPress={onPress} style={styles.row}>{content}</TouchableOpacity>
  ) : <View testID={testID} style={styles.row}>{content}</View>;
}

export function AccountNotice({ title, detail }: { title: string; detail: string }) {
  return <View style={styles.notice}><Text style={styles.title}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>;
}

const styles = StyleSheet.create({
  row: { minHeight: 52, backgroundColor: "#fff", borderRadius: 14, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: "rgba(0,0,0,0.08)", flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0 },
  title: { color: "#111827", fontSize: 13, fontWeight: "700", flexShrink: 1 },
  detail: { color: "#6B7280", fontSize: 12, lineHeight: 18, marginTop: 4, flexShrink: 1 },
  notice: { backgroundColor: "#fff", borderRadius: 16, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: "rgba(0,0,0,0.08)" },
});
