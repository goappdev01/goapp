import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { createDeviceSpeechRecognition, getDeviceSpeechRecognitionSupport } from "@/lib/deviceSpeechRecognition";
import { createKaiWake } from "@/lib/kaiWake";
import { onSessionChanged } from "@/lib/sessionEvents";

export function useKaiListening({
  userId, visible, locale, authorize, onWake,
}: {
  userId: string | null;
  visible: boolean;
  locale: string;
  authorize: (userId: string) => Promise<boolean>;
  onWake: (userId: string) => void;
}) {
  const support = useMemo(() => getDeviceSpeechRecognitionSupport(), [visible]);
  const pilot = process.env.EXPO_PUBLIC_GO_KAI_WAKE_PILOT === "true";
  const available = !!userId && support.available && pilot;
  const [stored, setStored] = useState<{ userId: string; enabled: boolean } | null>(null);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening">("idle");
  const [status, setStatus] = useState<string>();
  const current = useRef({ userId, visible, available, authorize, onWake });
  current.current = { userId, visible, available, authorize, onWake };
  const epoch = useRef(0);
  const busy = useRef(false);
  const wake = useMemo(() => createKaiWake(createDeviceSpeechRecognition(locale)), [locale]);
  const key = userId ? "go_kai_listening_v1:" + userId : undefined;
  const enabled = !!userId && stored?.userId === userId && stored.enabled;
  const ready = !!userId && stored?.userId === userId;
  const active = (owner: string) => current.current.userId === owner && current.current.available
    && current.current.visible && AppState.currentState === "active";

  function stop() {
    epoch.current++;
    wake.stop();
    setPhase("idle");
  }
  useEffect(() => {
    if (!userId || !key || !visible) return;
    let mounted = true;
    setStatus(undefined);
    void AsyncStorage.getItem(key).then(value => {
      if (mounted) setStored({ userId, enabled: value === "true" });
    }).catch(() => {
      if (mounted) setStatus("No se pudo leer el ajuste. Vuelve a abrir Herramientas.");
    });
    return () => { mounted = false; stop(); };
  }, [visible, userId, key, wake]);

  useEffect(() => {
    const off = onSessionChanged(stop);
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") stop();
    });
    return () => { off(); subscription.remove(); };
  }, [wake]);

  async function toggle() {
    if (!userId || !key || !ready || !active(userId) || busy.current) return;
    stop();
    const revision = epoch.current;
    const unchanged = () => revision === epoch.current && active(userId);
    busy.current = true;
    setStatus(undefined);
    try {
      if (!await current.current.authorize(userId)) throw Error("No se pudo verificar el acceso ADMIN.");
      if (!unchanged()) return;
      await AsyncStorage.setItem(key, enabled ? "false" : "true");
      if (current.current.userId === userId) setStored({ userId, enabled: !enabled });
    } catch (error) {
      if (unchanged()) setStatus(error instanceof Error && error.message === "No se pudo verificar el acceso ADMIN."
        ? error.message : "No se pudo guardar «Kai escucha». Inténtalo otra vez.");
    } finally { busy.current = false; }
  }

  async function start() {
    if (!userId || !enabled || !active(userId) || busy.current || phase !== "idle") return;
    const revision = ++epoch.current;
    const unchanged = () => revision === epoch.current && active(userId);
    busy.current = true;
    setStatus(undefined);
    setPhase("starting");
    try {
      if (!await current.current.authorize(userId)) throw Error("No se pudo verificar el acceso ADMIN.");
      if (!unchanged()) return;
      await wake.start({
        started: () => { if (unchanged()) setPhase("listening"); },
        finished: (outcome, message) => {
          if (!unchanged()) return;
          setPhase("idle");
          if (outcome === "wake") current.current.onWake(userId);
          else setStatus(message ?? (outcome === "error" ? "No se pudo iniciar el micrófono."
            : "No se detectó «Kai». Puedes volver a iniciar la prueba."));
        },
      });
    } catch (error) {
      if (unchanged()) {
        setPhase("idle");
        setStatus(error instanceof Error ? error.message : "No se pudo iniciar el micrófono.");
      }
    } finally { busy.current = false; }
  }

  return { enabled: enabled && available, available: available && ready, phase, status,
    unavailable: support.reason === "expo-go" ? "Requiere una compilación propia de GO."
      : !support.available ? "El reconocimiento local no está disponible en este dispositivo."
      : !pilot ? "La prueba de activación por voz está deshabilitada en esta compilación."
      : !ready ? "Comprobando preferencia…" : undefined,
    toggle, start, stop };
}
