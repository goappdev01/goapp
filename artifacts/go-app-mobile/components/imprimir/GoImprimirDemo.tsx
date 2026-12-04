import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { GoPressable } from "@/components/ui/GoPressable";
import { useLanguage } from "@/contexts/LanguageContext";
import { canNavigateGoImprimirDemo, verifyGoImprimirDemoHost } from "./goImprimirDemoAccess";

export function GoImprimirDemoEntry({ onOpen }: { onOpen: () => void }) {
  const { lang } = useLanguage();
  return (
    <GoPressable accessibilityRole="button"
      accessibilityLabel={lang === "en" ? "Open GO Imprimir demo" : "Abrir GO Imprimir DEMO"}
      testID="admin-go-imprimir-demo" onPress={onOpen} style={styles.entry}>
      <View style={styles.icon}><Feather name="printer" size={24} color="#FFFFFF" /></View>
      <View style={styles.titleArea}>
        <Text style={styles.title}>GO Imprimir</Text>
        <Text style={styles.demo}>DEMO · OWNER</Text>
      </View>
      <Feather name="chevron-right" size={19} color="#8FB7E7" />
    </GoPressable>
  );
}

export function GoImprimirDemo({ origin, onClose }: { origin: string; onClose: () => void }) {
  const { lang } = useLanguage();
  const en = lang === "en";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"connecting" | "ready" | "failed">("connecting");

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    let active = true;
    setState("connecting");
    void verifyGoImprimirDemoHost(origin, controller.signal).then(result => {
      if (active) setState(result ? "ready" : "failed");
    }).catch(() => {
      if (active) setState("failed");
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [origin, attempt]);

  const loading = () => (
    <View style={styles.status} accessibilityLiveRegion="polite">
      <ActivityIndicator color="#8FB7E7" />
      <Text style={styles.message}>{en ? "Opening GO Imprimir…" : "Abriendo GO Imprimir…"}</Text>
    </View>
  );
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <GoPressable onPress={onClose} accessibilityRole="button"
          accessibilityLabel={en ? "Back to modules" : "Volver a Módulos"} style={styles.back}>
          <Feather name="arrow-left" size={23} color="#FFFFFF" />
        </GoPressable>
        <View style={styles.titleArea}>
          <Text style={styles.title} accessibilityRole="header">GO Imprimir</Text>
          <Text style={styles.demo}>DEMO · {en ? "TEST DOCUMENTS ONLY" : "SOLO DOCUMENTOS FICTICIOS"}</Text>
        </View>
      </View>
      {state === "connecting" && loading()}
      {state === "failed" && (
        <View style={styles.status}>
          <Text accessibilityRole="alert" style={styles.message}>
            {en ? "The private GO Imprimir demo is unavailable. Check your private connection and try again."
              : "La demo privada de GO Imprimir no está disponible. Comprueba la conexión privada y vuelve a intentarlo."}
          </Text>
          <GoPressable style={styles.retry} accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}>
            <Text style={styles.message}>{en ? "Retry" : "Reintentar"}</Text>
          </GoPressable>
        </View>
      )}
      {state === "ready" && (
        <WebView
          testID="go-imprimir-demo-webview"
          source={{ uri: origin + "/imprimir/demo-opciones" }}
          // The WebView library otherwise asks Linking to open rejected origins externally.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={request => canNavigateGoImprimirDemo(request.url, origin)}
          onOpenWindow={() => { /* Keep new-window requests inside the blocked boundary. */ }}
          onError={() => setState("failed")}
          onHttpError={() => setState("failed")}
          onContentProcessDidTerminate={() => setState("failed")}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          allowsLinkPreview={false}
          dataDetectorTypes="none"
          javaScriptCanOpenWindowsAutomatically={false}
          mixedContentMode="never"
          sharedCookiesEnabled={false}
          thirdPartyCookiesEnabled={false}
          incognito
          startInLoadingState
          renderLoading={loading}
          style={styles.web}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0D0E11" },
  entry: { backgroundColor: "#1A1B1F", borderRadius: 16, borderWidth: 1, borderColor: "#679BD0",
    padding: 16, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 13 },
  icon: { width: 48, height: 48, borderRadius: 14, backgroundColor: "#17304F", alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", gap: 8, alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#1A1B1F" },
  back: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  titleArea: { flex: 1, gap: 4 },
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  demo: { color: "#8FB7E7", fontSize: 10, fontWeight: "800" },
  message: { color: "#FFFFFF", fontSize: 15, textAlign: "center" },
  status: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 16 },
  retry: { minHeight: 44, padding: 12, borderRadius: 12, backgroundColor: "#17304F" },
  web: { flex: 1, backgroundColor: "#FFFFFF" },
});
