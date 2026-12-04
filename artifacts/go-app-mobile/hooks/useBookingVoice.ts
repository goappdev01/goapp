import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { assistantApi, AssistantApiError } from "@/lib/bookingAssistant";
import { getAuthenticatedUserId } from "@/data/booking";
import { createDeviceSpeechRecognition, type DeviceSpeechPort } from "@/lib/deviceSpeechRecognition";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult:
    | ((e: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export type BookingVoiceOptions={directRecognition?:{locale:string};localRecognition?:DeviceSpeechPort;requireTranscriptionReady?:boolean;capabilities?:()=>Promise<{transcription:boolean}>;transcribe?:(body:{audio:string;mime:string})=>Promise<{text:string}>;beforeStart?:()=>Promise<void>};
export function useBookingVoice(onText: (text: string, zone: boolean) => void, options?: BookingVoiceOptions) {
  const optionsRef=useRef(options);optionsRef.current=options;
  const recorderStatus = useRef<(event: { hasError: boolean; isFinished: boolean; mediaServicesDidReset?: boolean; url?: string | null }) => void>(() => {});
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, event => recorderStatus.current(event));
  const [status, setStatus] = useState<
    "idle" | "preparing" | "listening" | "transcribing"
  >("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const statusRef = useRef(status);
  const generation = useRef(0);
  const recognizer = useRef<Recognition | null>(null);
  const localRecognizer=useRef<DeviceSpeechPort|null>(null);
  const nativeQueue = useRef<Promise<void>>(Promise.resolve());
  const targetZone = useRef(false);
  const callback = useRef(onText);
  callback.current = onText;
  const changeStatus = useCallback((value: typeof status) => {
    statusRef.current = value;
    setStatus(value);
  }, []);
  // Serialize recorder ownership, so closing/reopening cannot stop a new session.
  const withRecorder = useCallback((operation: () => Promise<void>) => {
    const task = nativeQueue.current.then(operation, operation);
    nativeQueue.current = task.catch(() => {});
    return task;
  }, []);
  const cleanupNative = useCallback(async () => {
    try {
      if (recorder.isRecording) await recorder.stop();
    } catch {}
    try {
      await setAudioModeAsync({ allowsRecording: false });
    } catch {}
    const uri = recorder.uri;
    if (uri)
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }, [recorder]);
  const abort = useCallback(() => {
    generation.current++;
    const local=localRecognizer.current;localRecognizer.current=null;local?.abort();
    if (recognizer.current) {
      recognizer.current.onend = null;
      recognizer.current.abort();
      recognizer.current = null;
    }
    if (Platform.OS !== "web" && !local && !optionsRef.current?.localRecognition) void withRecorder(cleanupNative);
    changeStatus("idle");
    setTranscript("");
  }, [changeStatus, cleanupNative, withRecorder]);
  recorderStatus.current = event => {
    if (event.url && event.url !== recorder.uri) return;
    if (statusRef.current === "listening" && (event.hasError || event.isFinished || event.mediaServicesDidReset)) {
      console.info("[assistant-voice]", { code: "CAPTURE_INTERRUPTED" });
      abort();
      setError("La grabación se ha interrumpido. Pulsa GO para intentarlo de nuevo o escribe tu solicitud.");
    }
  };
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (
        state === "background" ||
        (state === "inactive" && statusRef.current === "listening")
      )
        abort();
    });
    return () => {
      sub.remove();
      abort();
    };
  }, [abort]);
  const start = useCallback(
    async (zone = false) => {
      if (statusRef.current !== "idle") return;
      const token = ++generation.current;
      targetZone.current = zone;
      setTranscript("");
      setError("");
      changeStatus("preparing");
      try{await optionsRef.current?.beforeStart?.();}catch(error){if(generation.current===token){setError(error instanceof Error?error.message:"No se pudo iniciar la voz. Puedes escribir.");changeStatus("idle");}return;}
      if(generation.current!==token)return;
      const local=optionsRef.current?.localRecognition ?? (optionsRef.current?.directRecognition && Platform.OS !== "web"
        ? createDeviceSpeechRecognition(optionsRef.current.directRecognition.locale) : undefined);
      if(local){localRecognizer.current=local;
        try{await local.start({started:()=>{if(generation.current===token)changeStatus("listening");},
          partial:text=>{if(generation.current===token)setTranscript(text);},
          ended:text=>{if(generation.current!==token)return;localRecognizer.current=null;changeStatus("idle");setTranscript("");
            if(text)callback.current(text,targetZone.current);else setError("No se ha detectado voz. Pulsa GO para intentarlo de nuevo.");},
          failed:message=>{if(generation.current===token){localRecognizer.current=null;changeStatus("idle");setTranscript("");setError(message);}},
        });}catch(error){if(generation.current===token){localRecognizer.current=null;changeStatus("idle");setError(error instanceof Error?error.message:"No se pudo iniciar el reconocimiento local.");}}return;}
      if (Platform.OS === "web") {
        const scope = globalThis as unknown as SpeechWindow;
        const Constructor =
          scope.SpeechRecognition || scope.webkitSpeechRecognition;
        if (!Constructor) {
          setError(
            "Este navegador no admite dictado. Puedes escribir tu solicitud.",
          );
          changeStatus("idle");
          return;
        }
        const recognition = new Constructor();
        let latestText = "";
        let delivered = false;
        recognizer.current = recognition;
        recognition.lang = optionsRef.current?.directRecognition?.locale ?? "es-ES";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onstart = () => {
          if (generation.current === token) changeStatus("listening");
        };
        recognition.onresult = (event) => {
          if (generation.current !== token) return;
          latestText = "";
          for (let i = 0; i < event.results.length; i++)
            latestText += event.results[i][0].transcript + " ";
          setTranscript(latestText.trim());
        };
        recognition.onerror = (event) => {
          if (generation.current !== token) return;
          if (event.error !== "no-speech" && event.error !== "aborted")
            setError(
              "No se pudo activar el micrófono. Revisa su permiso o escribe tu solicitud.",
            );
        };
        recognition.onend = () => {
          if (generation.current !== token || delivered) return;
          delivered = true;
          recognizer.current = null;
          changeStatus("idle");
          const text = latestText.trim();
          setTranscript("");
          if (text) callback.current(text, targetZone.current);
        };
        try {
          recognition.start();
        } catch {
          recognizer.current = null;
          setError(
            "Pulsa GO para activar el micrófono o escribe tu solicitud.",
          );
          changeStatus("idle");
        }
        return;
      }
      let stage = "permission";
      try {
        if (options?.requireTranscriptionReady) {
          stage = "availability";
          const capabilities = await (optionsRef.current?.capabilities?.()??assistantApi<{ transcription: boolean }>("/capabilities"));
          if (generation.current !== token) return;
          if (!capabilities.transcription) {
            setError("El servicio de dictado de GO no está configurado o no está disponible. No se ha iniciado una grabación. Puedes escribir mientras se restablece el servicio.");
            changeStatus("idle"); return;
          }
          const userId = await getAuthenticatedUserId();
          if (generation.current !== token) return;
          if (!userId) {
            setError("Inicia sesión para utilizar el dictado de GO. Puedes seguir escribiendo.");
            changeStatus("idle"); return;
          }
          if (generation.current !== token) return;
          stage = "permission";
        }
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (generation.current !== token) return;
        if (!permission.granted) {
          console.info("[assistant-voice]", { code: "PERMISSION_DENIED" });
          setError("Permite el acceso al micrófono o escribe tu solicitud.");
          changeStatus("idle");
          return;
        }
        console.info("[assistant-voice]", { code: "PERMISSION_GRANTED" });
        stage = "recording";
        await withRecorder(async () => {
          if (generation.current !== token) return;
          await setAudioModeAsync({
            playsInSilentMode: true,
            allowsRecording: true,
          });
          await recorder.prepareToRecordAsync();
          if (generation.current !== token) {
            await cleanupNative();
            return;
          }
          recorder.record();
          if (!recorder.isRecording || !recorder.getStatus().isRecording) throw new Error("RECORDING_NOT_STARTED");
          console.info("[assistant-voice]", { code: "CAPTURE_STARTED" });
          changeStatus("listening");
        });
      } catch (e) {
        if (generation.current !== token) return;
        await withRecorder(async () => {
          if (generation.current === token) await cleanupNative();
        });
        if (generation.current !== token) return;
        console.info("[assistant-voice]", { code: "START_FAILED", stage });
        setError(stage === "availability" ? "No se ha podido comprobar el servicio de dictado. No se ha iniciado una grabación. Puedes seguir escribiendo." : stage === "permission"
          ? "No he podido comprobar el permiso del micrófono. Inténtalo de nuevo."
          : "No he podido iniciar la grabación. Inténtalo de nuevo o escribe tu solicitud.");
        changeStatus("idle");
      }
    },
    [recorder, changeStatus, cleanupNative, withRecorder, options?.requireTranscriptionReady],
  );
  const stop = useCallback(async () => {
    if (statusRef.current !== "listening") return;
    if(localRecognizer.current){changeStatus("transcribing");try{localRecognizer.current.stop();}catch{abort();setError("No se pudo finalizar la escucha. Puedes escribir tu mensaje.");}return;}
    if (recognizer.current) {
      changeStatus("transcribing");
      recognizer.current.stop();
      return;
    }
    const token = generation.current;
    const zone = targetZone.current;
    let uri: string | null = null;
    let durationMillis: number | undefined;
    let stage = "recording";
    let publicFailure = "No he podido finalizar la grabación. Inténtalo de nuevo o escribe tu solicitud.";
    changeStatus("transcribing");
    try {
      await withRecorder(async () => {
        if (generation.current !== token) return;
        durationMillis = recorder.getStatus().durationMillis;
        await recorder.stop();
        uri = recorder.uri;
        await setAudioModeAsync({ allowsRecording: false });
      });
      if (generation.current !== token) return;
      if (!uri) throw new Error("RECORDING_MISSING");
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || !info.size) {
        publicFailure = "No he podido obtener audio de la grabación. Pulsa GO para intentarlo de nuevo.";
        throw new Error("EMPTY_RECORDING");
      }
      if (typeof durationMillis === "number" && Number.isFinite(durationMillis) && durationMillis < 300) {
        publicFailure = "La grabación ha sido muy breve. Pulsa GO y habla antes de parar.";
        throw new Error("RECORDING_TOO_SHORT");
      }
      if (info.size > 5000000) {
        publicFailure = "La grabación es demasiado larga. Prueba con una solicitud más breve.";
        throw new Error("RECORDING_TOO_LARGE");
      }
      stage = "backend";
      publicFailure = "Tu voz se ha grabado, pero no he podido procesarla ahora. Puedes escribir o intentarlo de nuevo.";
      const capabilities = await (optionsRef.current?.capabilities?.()??assistantApi<{ transcription: boolean }>("/capabilities"));
      if (generation.current !== token) return;
      if (capabilities.transcription !== true) {
        publicFailure = "Tu voz se ha grabado, pero el dictado no está disponible ahora. Puedes escribir tu solicitud.";
        throw new Error("TRANSCRIPTION_UNAVAILABLE");
      }
      const userId = await getAuthenticatedUserId();
      if (generation.current !== token) return;
      if (!userId) {
        publicFailure = "Inicia sesión desde tu perfil para procesar tu voz. También puedes escribir.";
        throw new Error("VOICE_SESSION_REQUIRED");
      }
      stage = "audio-read";
      publicFailure = "No he podido leer tu grabación. Inténtalo de nuevo o escribe tu solicitud.";
      if (generation.current !== token) return;
      const audio = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (generation.current !== token) return;
      stage = "transcription";
      publicFailure = "Tu voz se ha grabado, pero no he podido transcribirla ahora. Puedes escribir o intentarlo de nuevo.";
      const result = await (optionsRef.current?.transcribe?.({audio,mime:"audio/m4a"})??assistantApi<{text:string}>("/transcribe",{audio,mime:"audio/m4a"}));
      if (generation.current !== token) return;
      if (typeof result.text !== "string") throw new Error("INVALID_TRANSCRIPTION");
      if (generation.current === token && result.text.trim())
        callback.current(result.text.trim(), zone);
      else if (generation.current === token)
        setError(
          "No he oído una solicitud. Pulsa GO para intentarlo de nuevo.",
        );
    } catch (e) {
      if (generation.current === token) {
        console.info("[assistant-voice]", { code: "PROCESSING_FAILED", stage });
        setError(e instanceof AssistantApiError ? e.message : publicFailure);
        if (stage === "recording" && (!uri || recorder.isRecording)) await withRecorder(async () => {
          if (generation.current === token) await cleanupNative();
        });
      }
    } finally {
      // Delete only this stopped recording; a later session may already be active.
      if (uri)
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      if (generation.current === token) {
        changeStatus("idle");
        setTranscript("");
      }
    }
  }, [recorder, changeStatus, withRecorder, cleanupNative,abort]);
  // Bound the recording without presenting countdowns or percentages.
  useEffect(() => {
    if (status !== "listening" || Platform.OS === "web") return;
    const timer = setTimeout(() => {
      void stop();
    }, 60000);
    return () => clearTimeout(timer);
  }, [status, stop]);
  return {
    status,
    transcript,
    error,
    start,
    stop,
    abort,
    toggle: () => (statusRef.current === "listening" ? stop() : start()),
  };
}
