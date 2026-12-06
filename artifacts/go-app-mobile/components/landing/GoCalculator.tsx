import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoPressable } from "@/components/ui/GoPressable";
import { useLanguage } from "@/contexts/LanguageContext";
import { useGoNotification } from "@/contexts/GoNotificationContext";
import { getAdminAccess } from "@/data/adminAccess";
import { useBookingVoice } from "@/hooks/useBookingVoice";
import { createDeviceSpeechRecognition, getDeviceSpeechRecognitionSupport } from "@/lib/deviceSpeechRecognition";
import { assistantActivity } from "@/lib/goAiVisualState";
import { calculateGoExpression } from "@/lib/goCalculator";
import { parseGoCalculatorRequest } from "@/lib/goCalculatorRequest";
import { onSessionChanged } from "@/lib/sessionEvents";
import { hapticToggle } from "@/utils/goHaptics";

const rows = [
  ["AC", "%", "÷"],
  ["7", "8", "9", "×"],
  ["4", "5", "6", "−"],
  ["1", "2", "3", "+"],
  ["±", "0", ",", "="],
] as const;
const labels: Record<string, string> = {
  AC: "AC, borrar toda la operación", "⌫": "Borrar última cifra", "±": "Cambiar el signo",
  "%": "Porcentaje", "÷": "Dividir", "×": "Multiplicar", "−": "Restar", "+": "Sumar", ",": "Coma decimal", "=": "Calcular resultado",
};
const resultFormat = new Intl.NumberFormat("es", { useGrouping: false, maximumSignificantDigits: 12 });

type Props = {
  visible: boolean;
  handedness: "left" | "right";
  voiceUserId: string | null;
  onOpenAi: () => void;
  onClose: () => void;
};

/** The ordinary keypad and GO IA's local voice use the same arithmetic engine. */
export function GoCalculator({ visible, handedness, voiceUserId, onOpenAi, onClose }: Props) {
  const { locale } = useLanguage();
  const { deviceHaptics } = useGoNotification();
  const [expression, setExpression] = useState("");
  const [error, setError] = useState("");
  const [evaluated, setEvaluated] = useState(false);
  const [choices, setChoices] = useState<string[]>([]);
  const [showVoice, setShowVoice] = useState(false);
  const [hint, setHint] = useState("");
  const field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const lastResult = useRef<string>(undefined);
  const capturing = useRef<string | null>(null);
  const current = useRef({ visible, voiceUserId });
  current.current = { visible, voiceUserId };

  const support = useMemo(() => getDeviceSpeechRecognitionSupport(), [visible]);
  const localRecognition = useMemo(() => createDeviceSpeechRecognition(locale), [locale]);
  const voice = useBookingVoice(text => {
    if (current.current.visible && current.current.voiceUserId && current.current.voiceUserId === capturing.current) {
      calculate(text, true);
    }
    capturing.current = null;
  }, {
    localRecognition,
    async beforeStart() {
      const expected = capturing.current;
      const access = await getAdminAccess();
      if (!expected || capturing.current !== expected || !access.allowed || access.userId !== expected || !current.current.visible
        || current.current.voiceUserId !== expected) throw Error("No se pudo verificar el acceso ADMIN para el dictado.");
    },
  });
  const abortVoice = voice.abort;
  useEffect(() => {
    capturing.current = null;
    abortVoice();
    const off = onSessionChanged(() => {
      capturing.current = null;
      lastResult.current = undefined;
      abortVoice();
      setExpression(""); setError(""); setEvaluated(false); setChoices([]); setShowVoice(false); setHint("");
    });
    return () => { off(); abortVoice(); };
  }, [visible, voiceUserId, localRecognition, abortVoice]);

  function finish(source: string) {
    const result = resultFormat.format(calculateGoExpression(source));
    lastResult.current = result;
    setExpression(result);
    setEvaluated(true);
    AccessibilityInfo.announceForAccessibility("Resultado " + result);
  }

  function calculate(source: string, natural: boolean) {
    setError("");
    setChoices([]);
    try {
      const [first, ...other] = natural ? parseGoCalculatorRequest(source, lastResult.current) : [source];
      if (!first) return;
      if (other.length) { setChoices([first, ...other]); return; }
      finish(first);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "No se pudo calcular. Revisa la operación.");
    }
  }

  function stopVoice() {
    const preparing = capturing.current !== null;
    capturing.current = null;
    if (preparing || voice.status !== "idle") abortVoice();
    setShowVoice(false);
    setHint("");
  }

  function enter(key: string) {
    if (deviceHaptics) hapticToggle();
    stopVoice();
    setError("");
    setChoices([]);
    if (key === "=") { calculate(expression, !!voiceUserId); return; }
    setEvaluated(false);
    if (key === "AC") { lastResult.current = undefined; setExpression(""); return; }
    if (key === "⌫") { setExpression(value => value.slice(0, -1)); return; }
    if (key === "±") {
      setExpression(value => value.startsWith("−(") && value.endsWith(")") ? value.slice(2, -1) : value ? "−(" + value + ")" : "−");
      return;
    }
    setExpression(value => ((evaluated && /^[0-9,]$/.test(key) ? "" : value) + key).slice(0, 200));
  }

  function openAi() {
    stopVoice();
    Keyboard.dismiss();
    onOpenAi();
  }

  function go() {
    if (!voiceUserId) { openAi(); return; }
    if (!support.available) {
      setHint(support.reason === "expo-go"
        ? "En Expo Go puedes escribir o usar el dictado del teclado. El micrófono directo requiere la app propia de GO."
        : support.message);
      field.current?.focus();
      return;
    }
    if (voice.status === "listening") return voice.stop();
    if (voice.status !== "idle") return;
    Keyboard.dismiss();
    setHint(""); setError(""); setChoices([]); setShowVoice(true);
    capturing.current = voiceUserId;
    return voice.start();
  }

  function back() {
    if (voice.status !== "idle") { stopVoice(); return; }
    if (choices.length) { setChoices([]); return; }
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    onClose();
  }

  function close() {
    stopVoice();
    Keyboard.dismiss();
    onClose();
  }

  function keyControl(key: string) {
    return <GoPressable key={key} testID={"go-calculator-key-" + key} accessibilityRole="button"
      accessibilityLabel={labels[key] ?? key} onPress={() => enter(key)}
      style={[styles.key, key === "AC" && styles.clear, key === "⌫" && styles.erase, key === "=" && styles.equals]}>
      <Text style={[styles.keyText, key === "=" && styles.equalsText]}>{key}</Text>
    </GoPressable>;
  }

  const goLabel = voice.status === "listening" ? "Terminar dictado" : voiceUserId ? "Hablar o escribir a GO Calculadora" : "Abrir GO IA";
  return <View testID="go-calculator" style={styles.calculator}>
    <TextInput ref={field} testID="go-calculator-expression" accessibilityLabel="Operación" value={expression}
      onChangeText={value => { stopVoice(); setExpression(value); setError(""); setChoices([]); setEvaluated(false); }}
      maxLength={200} keyboardType={voiceUserId ? "default" : "numbers-and-punctuation"} returnKeyType="done"
      onSubmitEditing={() => enter("=")} style={styles.display} />
    <View style={styles.navigation}>
      <GoNavigationFloating screenKey="go-calculator" handedness={handedness} safeArea={false} width={120}
        height={102} boundsVerticalInset={0} initialBottom={0} lockToHandedSide>
        <GoPressable testID="go-calculator-ai" accessibilityRole="button" accessibilityLabel={goLabel}
          accessibilityActions={voiceUserId ? [{ name: "open-assistant", label: "Abrir GO IA general" }] : undefined}
          onAccessibilityAction={event => { if (event.nativeEvent.actionName === "open-assistant") openAi(); }}
          onPress={go} onLongPress={voiceUserId ? openAi : undefined}
          busy={voice.status === "preparing" || voice.status === "transcribing"} style={styles.go}>
          <GoAiIdentity size={60} activity={assistantActivity({ voice: voice.status, error: showVoice && !!voice.error })} />
        </GoPressable>
        <View style={styles.closeStack}>
          <GoCloseButton testID="go-calculator-back" level="panel" accessibilityLabel="Atrás" preserveTouchSize
            touchSize={48} iconSize={22} hitSlop={0} onPress={back} />
          <GoCloseButton testID="go-calculator-close" level="container" accessibilityLabel="Cerrar calculadora" preserveTouchSize
            touchSize={48} iconSize={22} hitSlop={0} onPress={close} />
        </View>
      </GoNavigationFloating>
    </View>
    {!!hint && <Text accessibilityLiveRegion="polite" style={styles.message}>{hint}</Text>}
    {showVoice && voice.status === "listening" && <Text accessibilityLiveRegion="polite" style={styles.message}>
      {voice.transcript || "Escuchando la operación…"}
    </Text>}
    {!!(error || (showVoice && voice.error)) && <Text accessibilityRole="alert" style={styles.error}>{error || voice.error}</Text>}
    {!!choices.length && <View style={styles.choices}>
      <Text accessibilityLiveRegion="polite" style={styles.message}>¿Qué operación quieres calcular?</Text>
      {choices.map(option => <GoPressable key={option} accessibilityRole="button" accessibilityLabel={"Calcular " + option} onPress={() => {
        if (deviceHaptics) hapticToggle();
        calculate(option, false);
      }} style={styles.choice}><Text style={styles.choiceText}>{option}</Text></GoPressable>)}
    </View>}
    {rows.map((row, i) => <View key={i} testID={"go-calculator-row-" + i} style={styles.row}>{row.map(keyControl)}</View>)}
    <View testID="go-calculator-erase-row" style={[styles.row, { justifyContent: handedness === "left" ? "flex-start" : "flex-end" }]}>
      {keyControl("⌫")}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  calculator: { gap: 5 },
  display: { color: "#fff", fontSize: 28, minHeight: 52, borderWidth: 1, borderColor: "#7b8490", borderRadius: 14, padding: 10, textAlign: "right" },
  navigation: { height: 102 },
  go: { width: 64, height: 64, alignItems: "center", justifyContent: "center", borderRadius: 32 },
  closeStack: { gap: 6 },
  row: { flexDirection: "row", gap: 7 },
  key: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: "#252936" },
  clear: { flex: 2 },
  erase: { flex: 0, width: 64, minHeight: 44 },
  keyText: { fontSize: 22, fontWeight: "700", color: "#fff" },
  equals: { backgroundColor: "#facc15" },
  equalsText: { color: "#111827" },
  message: { color: "#fde68a" },
  error: { color: "#fca5a5" },
  choices: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  choice: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#252936" },
  choiceText: { color: "#fff", fontWeight: "700" },
});
