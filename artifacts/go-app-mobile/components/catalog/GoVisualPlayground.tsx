import {GoScreenCloseSurface} from "@/components/ui/GoScreenCloseSurface";
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { GOChatScreen } from "@/components/GOChatScreen";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getAuthenticatedUserId } from "@/data/booking";
import { createGoVisualExample, goVisualExamplePreview } from "@/data/goVisualExamples";
import { createGoVisualExampleDraftRepository } from "@/data/goVisualExampleDrafts";
import { GoVisualCanvas } from "./GoVisualCanvas";
import { GoVisualExampleSurface } from "./GoVisualExampleSurface";
import type { GoVisualDocument, GoVisualSelection } from "@workspace/api-zod";

const ink = "#172B4D", gold = "#F4CA52", text = { color: ink, fontSize: 15 } as const;
const action = { minHeight: 48, minWidth: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12,
  borderWidth: 1, borderColor: "#CBD5E1", justifyContent: "center" as const, alignItems: "center" as const };
const exit = () => router.replace("/");
const back = () => { if (router.canGoBack()) router.back(); else exit(); };
function Navigation({ onBack = back }: { onBack?: () => void }) {
  return <GoNavigationFloating screenKey="go-visual-examples" width={64} height={138} vertical initialBottom={0} initialRight={8} lockToHandedSide keyboardResponsive>
    <GoCloseButton level="panel" appearance="light" accessibilityLabel="Atrás" onPress={onBack}/>
    <GoCloseButton level="container" appearance="light" accessibilityLabel="Cerrar GO VISUAL" onPress={exit}/>
  </GoNavigationFloating>;
}
function confirmRemoval(ids: readonly string[]): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(globalThis.confirm?.("¿Eliminar " + ids.length + " zonas del borrador de ejemplo?") === true);
  return new Promise(resolve => Alert.alert("Eliminar zonas", "Solo cambiará el borrador de ejemplo.", [
    { text: "Cancelar", style: "cancel", onPress: () => resolve(false) }, { text: "Eliminar", style: "destructive", onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}
/** Isolated admin examples. This route never enables a business module or invokes a quote/booking/AI request automatically. */
export function GoVisualPlayground() {
  const access = useAdminAccess(), view = useGoView(), insets = useSafeAreaInsets();
  const allowed = !!access.userId && access.allowed && !access.checking && !access.unavailable && view.isAdminView;
  if (!allowed) return <View style={{ flex: 1, backgroundColor: "#fff", padding: 20, paddingTop: insets.top + 20 }}>
    <Text style={text}>{access.checking ? "Comprobando acceso…" : "Abre este ejemplo desde tu vista ADMIN autorizada."}</Text><Navigation/>
  </View>;
  return <ExampleWorkspace key={access.userId!} account={access.userId!}/>;
}
function ExampleWorkspace({ account }: { account: string }) {
  const hand = useContext(GoNavigationHand), insets = useSafeAreaInsets(), window = useWindowDimensions(), { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [exampleId, setExampleId] = useState<"nails" | "courts">("nails"), [mode, setMode] = useState<"client" | "editor">("client");
  const example = useMemo(() => createGoVisualExample(exampleId), [exampleId]);
  const repository = useMemo(() => createGoVisualExampleDraftRepository(AsyncStorage, getAuthenticatedUserId), []);
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof repository.load>> | null>(null);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [retry, setRetry] = useState(0);
  const [review, setReview] = useState(false), [chat, setChat] = useState(false), [keyboard, setKeyboard] = useState(false);
  const epoch = useRef(0), current = useRef(draft); current.current = draft;
  useEffect(() => { const show = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true)), hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); }; }, []);
  useEffect(() => {
    const ticket = ++epoch.current; setLoading(true); setError(""); setDraft(null); setReview(false);
    repository.load(account, example).then(value => { if (ticket === epoch.current) setDraft(value); })
      .catch(() => { if (ticket === epoch.current) setError(label("No se pudo abrir tu borrador. Se conserva sin cambios.", "Your draft could not be opened; it is retained.")); })
      .finally(() => { if (ticket === epoch.current) setLoading(false); });
    return () => { epoch.current++; };
  }, [repository, account, example, retry]);
  const save = async (document: GoVisualDocument, selection: GoVisualSelection) => {
    const previous = current.current, ticket = epoch.current;
    if (!previous) throw Error("No draft");
    const ack = await repository.save(account, example, previous.draftRevision, { document, selection });
    if (ticket !== epoch.current) throw Error("Scope changed");
    current.current = ack; setDraft(ack); setReview(false); return ack;
  };
  const data = draft ? { ...example, document: draft.document } : example;
  const preview = useMemo(() => { try { return draft ? goVisualExamplePreview({ ...example, document: draft.document }, draft.selection) : null; }
    catch { return null; } }, [draft, example]);
  const money = preview ? new Intl.NumberFormat(lang, { style: "currency", currency: preview.currency }).format(preview.totalCents / 100) : "—";
  const closePage=()=>{if(review)setReview(false);else if(mode==="editor"){Keyboard.dismiss();setMode("client");}else back();};
  return <GoScreenCloseSurface automatic onClose={closePage} enabled={!chat} handedness={hand} style={{flex:1}}><KeyboardAvoidingView testID="go-visual-example-workspace" style={{ flex: 1, backgroundColor: "#fff", paddingTop: insets.top }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View style={{ padding: 16, gap: 4 }}><Text accessibilityRole="header" style={[text, { fontSize: 24, fontWeight: "800" }]}>GO VISUAL</Text>
      <Text style={text}>{label("Ejemplos · precios ficticios · sin reserva", "Examples · fictional prices · no booking")}</Text></View>
    {loading ? <ActivityIndicator testID="visual-example-loading" color={ink}/> : error ? <View style={{ padding: 16, gap: 10 }}>
      <Text accessibilityRole="alert" style={[text, { color: "#A32323" }]}>{error}</Text>
      <GoPressable onPress={() => setRetry(n => n + 1)} style={action}><Text style={text}>{label("Reintentar", "Retry")}</Text></GoPressable></View> : draft && <KeyboardAwareScrollViewCompat testID="visual-example-content"
      contentContainerStyle={{ padding: 16, paddingBottom: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <GoVisualCanvas document={draft.document} catalog={example.catalog} items={example.items} selection={draft.selection}
        mode={mode} height={Math.max(300, Math.min(540, window.height * .52))} renderSurface={() => <GoVisualExampleSurface example={data} selection={draft.selection}/>}
        onSelectionChange={async next => (await save(current.current!.document, next)).selection}
        onDocumentChange={mode === "editor" ? async next => { await save(next, current.current!.selection); } : undefined}
        createZoneId={() => "example-zone-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)}
        confirmRemoveZones={confirmRemoval} onReview={async () => { setReview(true); }}/>
      {review && <View testID="visual-example-review" style={{ borderWidth: 1, borderColor: "#D8B247", borderRadius: 14, padding: 14, gap: 8 }}>
        <Text style={[text, { fontWeight: "800" }]}>{label("Selección de ejemplo", "Example selection")}</Text>
        <Text style={text}>{preview?.selectedTargets} {label("zonas", "targets")} · {money}</Text>
        <Text style={text}>{label("No se ha creado ninguna reserva ni realizado una compra. El precio y la disponibilidad reales requieren validación del motor GO.", "No booking or purchase was made. Live pricing and availability require the GO engine.")}</Text>
        <GoPressable style={action} onPress={() => setReview(false)}><Text style={text}>{label("Seguir combinando", "Keep combining")}</Text></GoPressable>
      </View>}
    </KeyboardAwareScrollViewCompat>}
    <View style={{ marginTop: "auto", gap: 8, paddingTop: 10, paddingBottom: Math.max(12, insets.bottom), paddingLeft: hand === "left" ? 90 : 16, paddingRight: hand === "left" ? 16 : 90,
      borderTopWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff" }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Text testID="visual-example-total" style={[text, { fontWeight: "800", fontSize: 22 }]}>{money}</Text>
        <Text style={text}>{label("Total de ejemplo", "Example total")}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {(["nails", "courts"] as const).map(id => <GoPressable key={id} testID={"visual-example-" + id} disabled={loading} accessibilityState={{ selected: exampleId === id }}
          style={[action, { flexGrow: 1, backgroundColor: exampleId === id ? gold : "#fff" }]} onPress={() => setExampleId(id)}>
          <Text style={text}>{id === "nails" ? label("Uñas", "Nails") : label("Pádel", "Padel")}</Text></GoPressable>)}
        <GoPressable testID="visual-example-mode" disabled={loading || !draft} style={[action, { flexGrow: 1 }]} onPress={() => setMode(v => v === "editor" ? "client" : "editor")}>
          <Text style={text}>{mode === "editor" ? label("Vista cliente", "Client preview") : label("Editar zonas", "Edit targets")}</Text></GoPressable>
        <GoPressable testID="visual-example-ai" accessibilityLabel="Abrir GO IA" onPress={() => setChat(true)}
          style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: gold, alignItems: "center", justifyContent: "center" }}><GoAiIdentity size={60}/></GoPressable>
        {keyboard && <GoPressable testID="visual-example-keyboard" onPress={() => Keyboard.dismiss()} style={action}><Text style={text}>{label("Cerrar teclado", "Hide keyboard")}</Text></GoPressable>}
      </View>
    </View>
    <Navigation onBack={() => { if (review) setReview(false); else if (mode === "editor") { Keyboard.dismiss(); setMode("client"); } else back(); }}/>
    {chat && <GOChatScreen visible onClose={() => setChat(false)} onBack={() => setChat(false)} onGoToLanding={exit} handedness={hand}/>}
  </KeyboardAvoidingView></GoScreenCloseSurface>;
}
