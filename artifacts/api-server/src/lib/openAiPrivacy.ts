/** Server-side boundary for every GO request sent to OpenAI. No caller may infer
 * permission from chat history, a UI preference, or possession of an API key. */
export type OpenAiPurpose = "central-conversation" | "central-transcription" | "booking-transcription" | "booking-interpretation" | "go-plan";

export function prepareOpenAiTransfer(purpose: OpenAiPurpose, consent: unknown, input?: {role: string; text: string}[]) {
  // The booking planners have a local rules engine. Until a contextual minimizer
  // can prove which free-text details are needed, keep their context on GO only.
  if (purpose === "booking-interpretation" || purpose === "go-plan") return {allowed: false as const, reason: "local-rules" as const};
  if (consent !== true) return {allowed: false as const, reason: "consent-required" as const};
  if (purpose === "central-conversation") {
    if (!input?.length || input.at(-1)?.role !== "user") return {allowed: false as const, reason: "invalid-context" as const};
    // Only the current exchange and the immediately preceding turn are needed
    // for the ordinary reply. Older locally remembered messages stay on device.
    const messages = input.slice(-3).map(({role,text}) => ({role,content:text}));
    return {allowed: true as const, messages};
  }
  return {allowed: true as const};
}
