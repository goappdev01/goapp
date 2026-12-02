import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { goBuildInfo } from "@/lib/__generated__/goBuildInfo";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { GoPressable } from "@/components/ui/GoPressable";

// Commercial label: change here for V.1.1, V.1.2, etc. The bundled Git stamp stays independent.
const GO_COMMERCIAL_VERSION = "V.1";

function AdminBuildDetails({ english }: { english: boolean }) {
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const mounted = useRef(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (timeout.current) clearTimeout(timeout.current); };
  }, []);
  const verified = /^[a-f0-9]{40}$/i.test(goBuildInfo.sha);
  const copy = async () => {
    if (!verified) return;
    if (timeout.current) clearTimeout(timeout.current);
    setNotice(null);
    const saved = await Clipboard.setStringAsync(goBuildInfo.sha);
    if (!saved) throw new Error("Clipboard unavailable");
    if (!mounted.current) return;
    setNotice({ text: english ? "Version copied" : "Versión copiada", error: false });
    timeout.current = setTimeout(() => { if (mounted.current) setNotice(null); }, 2500);
  };
  return <View testID="go-admin-build-version" style={{ marginTop: 8 }}>
    <Text style={{ color: "#334155", fontSize: 13, fontWeight: "700" }}>SHA</Text>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text testID="go-loaded-sha" selectable style={{ flex: 1, minWidth: 0, color: "#334155", fontSize: 12 }}>
        {verified ? goBuildInfo.sha : english ? "Unverified revision" : "Revisión sin verificar"}
      </Text>
      {verified && <GoPressable testID="go-copy-loaded-sha" accessibilityRole="button"
        accessibilityLabel={english ? "Copy full version SHA" : "Copiar SHA completo de la versión"}
        onPress={copy} onActionError={() => {
          if (mounted.current) setNotice({ text: english ? "Could not copy. Try again." : "No se pudo copiar. Vuelve a intentarlo.", error: true });
        }} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "#CBD5E1" }}>
        <Feather name="copy" size={19} color="#087DEB" />
      </GoPressable>}
    </View>
    {notice && <Text testID="go-version-copy-notice" accessibilityLiveRegion="polite"
      style={{ color: notice.error ? "#B91C1C" : "#166534", fontSize: 12 }}>{notice.text}</Text>}
    <Text style={{ color: "#475569", fontSize: 12 }}>{goBuildInfo.machine} · {goBuildInfo.port ?? "—"} · {goBuildInfo.branch}</Text>
    {goBuildInfo.dirty && <Text style={{ color: "#92400E", fontSize: 12 }}>{english ? "Local changes: not an exact published version" : "Cambios locales: no es una versión publicada exacta"}</Text>}
  </View>;
}

/** The technical revision travels in the loaded JS; it is never read from a newer server checkout. */
export function GoBuildVersion() {
  const { lang } = useLanguage();
  const admin = useAdminAccess();
  const showTechnical = admin.allowed && !!admin.userId && !admin.checking && !admin.unavailable;
  return <View testID="go-loaded-version" style={{ padding: 14, marginVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#F8FAFC" }}>
    <Text accessibilityRole="header" style={{ color: "#334155", fontSize: 13, fontWeight: "700" }}>{lang === "en" ? "GO version" : "Versión de GO"}</Text>
    <Text testID="go-commercial-version" style={{ color: "#334155", fontSize: 16, fontWeight: "700", marginTop: 4 }}>{GO_COMMERCIAL_VERSION}</Text>
    {showTechnical && <AdminBuildDetails key={admin.userId} english={lang === "en"} />}
  </View>;
}
