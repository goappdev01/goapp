import { isRunningInExpoGo, requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type DeviceSpeechCallbacks = {
  started: () => void;
  partial: (text: string) => void;
  ended: (text: string) => void;
  failed: (message: string) => void;
};
export type DeviceSpeechPort = {
  start: (callbacks: DeviceSpeechCallbacks) => Promise<void>;
  stop: () => void;
  abort: () => void;
};
export type DeviceSpeechSupport = {
  available: boolean;
  reason: "available" | "expo-go" | "native-module-missing" | "recognizer-unavailable" | "on-device-unavailable" | "runtime-error";
  message: string;
};
type NativeRecognition = {
  isRecognitionAvailable: () => boolean;
  supportsOnDeviceRecognition: () => boolean;
  requestMicrophonePermissionsAsync: () => Promise<{ granted: boolean; canAskAgain?: boolean; restricted?: boolean }>;
  getSupportedLocales?: (options: object) => Promise<{ locales: string[]; installedLocales: string[] }>;
  start: (options: object) => void;
  stop: () => void;
  abort: () => void;
  addListener: (name: string, listener: (event: any) => void) => { remove: () => void };
};
class DeviceSpeechError extends Error {}
const buildMessage = "Para hablar directamente con GO necesitas una compilación propia con reconocimiento de voz. Puedes escribir aquí.";
const modelMessage = "El reconocimiento sin conexión no está disponible para este idioma en el dispositivo. Revisa el modelo de voz en sus ajustes o escribe aquí.";

function inspectRecognition(): { support: DeviceSpeechSupport; native: NativeRecognition | null } {
  const unavailable = (reason: DeviceSpeechSupport["reason"], message: string) => ({ support: { available: false, reason, message }, native: null });
  try {
    if (isRunningInExpoGo()) return unavailable("expo-go", "Expo Go no incluye el reconocimiento de voz directo. " + buildMessage);
    const native = requireOptionalNativeModule<NativeRecognition>("ExpoSpeechRecognition");
    if (!native) return unavailable("native-module-missing", buildMessage);
    if (!native.isRecognitionAvailable()) return unavailable("recognizer-unavailable", "El reconocedor de voz del dispositivo no está disponible. Revisa sus ajustes o escribe aquí.");
    if (!native.supportsOnDeviceRecognition()) return unavailable("on-device-unavailable", modelMessage);
    return { support: { available: true, reason: "available", message: "Reconocimiento de voz directo disponible; el idioma y el permiso se comprueban al pulsar GO." }, native };
  } catch {
    return unavailable("runtime-error", "No se ha podido comprobar el reconocimiento de voz del dispositivo. Puedes volver a pulsar GO o escribir aquí.");
  }
}

/** A capability check never prompts for permission, records, downloads or transmits audio. */
export function getDeviceSpeechRecognitionSupport(): DeviceSpeechSupport { return inspectRecognition().support; }
export function deviceSpeechRecognitionAvailable() { return getDeviceSpeechRecognitionSupport().available; }

function recognitionFailure(code?: string): string {
  if (code === "no-speech" || code === "speech-timeout") return "No se ha detectado voz. Pulsa GO para intentarlo de nuevo o escribe aquí.";
  if (code === "language-not-supported" || code === "service-not-allowed" || code === "not-allowed") return "No se pudo usar el reconocimiento local. Revisa el permiso del micrófono y el modelo de este idioma en los ajustes del dispositivo, o escribe aquí.";
  if (code === "busy" || code === "audio-capture") return "El micrófono está ocupado o no se puede abrir. Cierra la otra escucha y vuelve a pulsar GO, o escribe aquí.";
  if (code === "interrupted" || code === "aborted") return "La escucha se ha interrumpido. Pulsa GO para intentarlo de nuevo o escribe aquí.";
  if (code === "network") return "El reconocedor no ha podido completar el dictado sin conexión. Puedes escribir aquí; no se ha enviado el audio a GO.";
  return "No se pudo reconocer tu voz en el dispositivo. Pulsa GO para intentarlo de nuevo o escribe aquí.";
}

/** Uses an already compiled recognizer with on-device execution required. No file or remote fallback. */
export function createDeviceSpeechRecognition(locale: string): DeviceSpeechPort {
  let native: NativeRecognition | null = null;
  let captureRequested = false;
  let subscriptions: { remove: () => void }[] = [];
  let generation = 0;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let failSession: ((message: string) => void) | undefined;
  const clearWait = () => { if (waiting !== undefined) clearTimeout(waiting); waiting = undefined; };
  const clean = () => { clearWait(); subscriptions.splice(0).forEach(subscription => subscription.remove()); failSession = undefined; };
  const abort = () => {
    generation++;
    clean();
    const owned = native; native = null;
    if (captureRequested) { captureRequested = false; try { owned?.abort(); } catch {} }
  };
  return {
    abort,
    stop: () => {
      if (!native || waiting !== undefined) return;
      const fail = failSession;
      waiting = setTimeout(() => fail?.("No se ha podido finalizar la escucha. Pulsa GO para reintentar o escribe aquí."), 10000);
      try { native.stop(); } catch { fail?.("No se ha podido finalizar la escucha. Pulsa GO para reintentar o escribe aquí."); }
    },
    async start(callbacks) {
      abort();
      const epoch = generation;
      const inspected = inspectRecognition();
      if (!inspected.native) throw Error(inspected.support.message);
      const module = inspected.native;
      native = module;
      try {
        // On-device iOS recognition only needs microphone permission. The separate
        // Speech permission authorizes Apple's network service and is not requested.
        const permission = await module.requestMicrophonePermissionsAsync();
        if (epoch !== generation) return;
        if (!permission.granted) throw new DeviceSpeechError(permission.restricted
          ? "El dispositivo restringe el permiso del micrófono. Revisa sus ajustes o escribe aquí."
          : permission.canAskAgain === false
            ? "El permiso del micrófono está denegado. Puedes cambiarlo en los ajustes del dispositivo o escribir aquí."
            : "Permite el acceso al micrófono para hablar con GO o continúa escribiendo aquí.");
        if (Platform.OS === "android" && Number(Platform.Version) >= 33 && module.getSupportedLocales) {
          let installed: string[];
          let checking: ReturnType<typeof setTimeout> | undefined;
          try {
            const supported = await Promise.race([module.getSupportedLocales({}), new Promise<never>((_, reject) => {
              checking = setTimeout(() => reject(new DeviceSpeechError("No se ha podido comprobar el modelo de voz sin conexión. Revisa sus ajustes o escribe aquí.")), 6000);
            })]);
            installed = supported.installedLocales;
          } catch { throw new DeviceSpeechError("No se ha podido comprobar el modelo de voz sin conexión. Revisa sus ajustes o escribe aquí."); }
          finally { if (checking !== undefined) clearTimeout(checking); }
          if (epoch !== generation) return;
          const normalize = (value: string) => value.replace(/_/g, "-").toLowerCase();
          if (!Array.isArray(installed) || !installed.some(value => normalize(value) === normalize(locale))) throw new DeviceSpeechError(modelMessage);
        }
        let finalText = "", finished = false;
        const fail = (message: string) => {
          if (epoch !== generation || finished) return;
          finished = true; clean(); native = null; captureRequested = false;
          try { module.abort(); } catch {}
          callbacks.failed(message);
        };
        failSession = fail;
        subscriptions.push(module.addListener("start", () => {
          if (epoch !== generation || finished) return;
          clearWait(); callbacks.started();
        }));
        subscriptions.push(module.addListener("result", event => {
          if (epoch !== generation || finished) return;
          const text = event?.results?.[0]?.transcript;
          if (typeof text !== "string") return;
          if (text.length > 4000) { fail("El dictado es demasiado largo. Prueba con una frase más breve o escribe aquí."); return; }
          callbacks.partial(text);
          if (event.isFinal === true) finalText = text.trim();
        }));
        subscriptions.push(module.addListener("error", event => fail(recognitionFailure(event?.error))));
        subscriptions.push(module.addListener("end", () => {
          if (epoch !== generation || finished) return;
          finished = true; clean(); native = null; captureRequested = false; callbacks.ended(finalText);
        }));
        waiting = setTimeout(() => fail("El micrófono no ha empezado a escuchar. Pulsa GO para reintentar o escribe aquí."), 10000);
        captureRequested = true;
        module.start({ lang: locale, interimResults: true, continuous: false, requiresOnDeviceRecognition: true, recordingOptions: { persist: false } });
      } catch (error) {
        if (epoch !== generation) return;
        clean(); native = null;
        if (captureRequested) { captureRequested = false; try { module.abort(); } catch {} }
        throw error instanceof DeviceSpeechError ? error : Error("No se pudo iniciar el reconocimiento local. Puedes escribir aquí.");
      }
    },
  };
}
