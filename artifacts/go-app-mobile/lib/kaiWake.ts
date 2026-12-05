import type { DeviceSpeechPort } from "./deviceSpeechRecognition";

export const KAI_WAKE_WINDOW_MS = 10000;
type Listener = {
  started: () => void;
  finished: (outcome: "wake" | "timeout" | "other" | "error", message?: string) => void;
};

export function createKaiWake(speech: DeviceSpeechPort, duration = KAI_WAKE_WINDOW_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  function stop() {
    revision++;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    speech.abort();
  }
  async function start(listener: Listener) {
    stop();
    const epoch = revision;
    const finish: Listener["finished"] = (outcome, message) => {
      if (epoch !== revision) return;
      stop();
      listener.finished(outcome, message);
    };
    timer = setTimeout(() => finish("timeout"), duration);
    try {
      await speech.start({
        started: () => { if (epoch === revision) listener.started(); },
        partial: () => {},
        ended: text => finish(/^\s*[¡¿]*kai[.!?…]*\s*$/iu.test(text) ? "wake" : "other"),
        failed: message => finish("error", message),
      });
    } catch (error) {
      finish("error", error instanceof Error ? error.message : undefined);
    }
  }
  return { start, stop };
}
