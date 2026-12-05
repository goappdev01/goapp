import type { DeviceSpeechPort } from "./deviceSpeechRecognition";

export type VoiceDialogueState =
  | { phase: "idle"; error?: string; draft?: string }
  | { phase: "preparing" | "listening" | "responding" | "speaking"; text?: string };

type Dependencies = {
  recognizer: () => DeviceSpeechPort;
  prepare: (isCurrent: () => boolean) => Promise<void>;
  respond: (text: string) => Promise<{ answer: string }>;
  speak: (answer: string) => Promise<boolean>;
  stopPlayback: () => Promise<void> | void;
  cancel: () => void;
  isVisible: () => boolean;
  onState: (state: VoiceDialogueState) => void;
};

/** Coordinates existing speech ports. A capture starts only after the previous playback has stopped. */
export function createCentralVoiceDialogue(deps: Dependencies) {
  let phase: VoiceDialogueState["phase"] = "idle";
  let generation = 0;
  let recognizer: DeviceSpeechPort | undefined;
  let listeningTimeout: ReturnType<typeof setTimeout> | undefined;

  function update(state: VoiceDialogueState) {
    phase = state.phase;
    deps.onState(state);
  }

  function clearListeningTimeout() {
    clearTimeout(listeningTimeout);
    listeningTimeout = undefined;
  }

  function stop(error?: string, draft?: string) {
    if (phase === "idle") return;
    generation++;
    clearListeningTimeout();
    recognizer?.abort();
    recognizer = undefined;
    deps.cancel();
    update({ phase: "idle", error, draft });
  }

  function isCurrent(token: number) {
    return token === generation && phase !== "idle" && deps.isVisible();
  }

  async function listen(prepare = false) {
    const token = ++generation;
    update({ phase: "preparing" });
    try {
      await deps.stopPlayback();
      if (!isCurrent(token)) return;
      if (prepare) await deps.prepare(() => isCurrent(token));
      if (!isCurrent(token)) return;
      recognizer = deps.recognizer();
      await recognizer.start({
        started() {
          if (!isCurrent(token) || phase !== "preparing") return;
          update({ phase: "listening" });
          listeningTimeout = setTimeout(() => {
            if (isCurrent(token)) stop("La escucha terminó por tiempo de espera. Pulsa GO para retomarla.");
          }, 45_000);
        },
        partial(text) {
          if (isCurrent(token) && phase === "listening") update({ phase: "listening", text });
        },
        ended(value) {
          if (!isCurrent(token) || phase !== "listening") return;
          clearListeningTimeout();
          recognizer = undefined;
          const text = value.trim();
          if (!text) {
            stop("No se detectó voz. Pulsa GO para retomar la conversación.");
            return;
          }
          void reply(token, text);
        },
        failed(message) {
          if (isCurrent(token) && (phase === "preparing" || phase === "listening")) stop(message);
        },
      });
    } catch (error) {
      if (isCurrent(token)) stop(error instanceof Error ? error.message : "No se pudo abrir la escucha de GO.");
    }
  }

  async function reply(token: number, text: string) {
    update({ phase: "responding", text });
    let answer: string;
    try {
      ({ answer } = await deps.respond(text));
    } catch {
      if (isCurrent(token)) stop("GO no pudo responder. Puedes copiar tu consulta o volver a hablar.", text);
      return;
    }
    if (!isCurrent(token)) return;
    update({ phase: "speaking" });
    try {
      if (await deps.speak(answer)) {
        if (isCurrent(token)) await listen();
      } else if (isCurrent(token)) {
        stop("Se detuvo la lectura. Puedes leer la respuesta o pulsar GO para continuar.");
      }
    } catch {
      if (isCurrent(token)) stop("No se pudo reproducir la respuesta. Puedes leerla o pulsar GO para continuar.");
    }
  }

  return {
    start() {
      if (phase !== "idle" || !deps.isVisible()) return;
      deps.cancel();
      void listen(true);
    },
    interrupt() {
      if (phase !== "responding" && phase !== "speaking") return;
      generation++;
      deps.cancel();
      void listen();
    },
    stop,
    isPreparing() {
      // The first mic permission sheet can make iOS inactive during preparation.
      return phase === "preparing";
    },
  };
}
