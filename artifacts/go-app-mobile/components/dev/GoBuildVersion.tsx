import React from "react";
import { Text, View } from "react-native";
import { goBuildInfo } from "@/lib/__generated__/goBuildInfo";
import { useLanguage } from "@/contexts/LanguageContext";

/** This value travels in the loaded JS, independently of the manifest/server status. */
export function GoBuildVersion() {
  const { lang } = useLanguage();
  const title = lang === "en" ? "Loaded GO version" : "Versión de GO cargada";
  const unavailable = lang === "en" ? "Unverified revision" : "Revisión sin verificar";
  return <View testID="go-loaded-version" style={{ padding: 14, marginVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#F8FAFC" }}>
    <Text accessibilityRole="header" style={{ color: "#334155", fontSize: 13, fontWeight: "700" }}>{title}</Text>
    <Text selectable style={{ color: "#334155", fontSize: 12, marginTop: 4 }}>{goBuildInfo.sha === "unavailable" ? unavailable : goBuildInfo.sha}</Text>
    <Text style={{ color: "#475569", fontSize: 12 }}>{goBuildInfo.machine} · {goBuildInfo.port ?? "—"} · {goBuildInfo.branch}</Text>
    {goBuildInfo.dirty && <Text style={{ color: "#92400E", fontSize: 12 }}>{lang === "en" ? "Local changes: not an exact published version" : "Cambios locales: no es una versión publicada exacta"}</Text>}
  </View>;
}
