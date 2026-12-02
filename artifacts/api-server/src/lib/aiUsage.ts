import { createHmac, randomUUID } from "node:crypto";
import { bearerHeader, supabaseRequest } from "./supabase";

export const aiUsageModules = ["central", "catalog", "booking", "planner", "transcription"] as const;
export const aiUsageEnvironments = ["demo", "production", "internal"] as const;
export type AiModule = typeof aiUsageModules[number];
export type AiUsageEnvironment = typeof aiUsageEnvironments[number];

/** Set only after the independent migration has been authorized, applied and verified. */
export const AI_USAGE_SCHEMA_VERSION = "20261202060754";
export const aiUsageAvailable = () => process.env.GO_AI_USAGE_SCHEMA_VERSION === AI_USAGE_SCHEMA_VERSION;

export async function aiUsageControl(authorization: string | undefined, operation: string, payload: object) {
  if (!aiUsageAvailable()) throw new Error("AI usage migration is pending authorization");
  const secret = process.env.GO_CENTRAL_AI_LEDGER_SECRET;
  if (!secret || secret.length < 64) throw new Error("AI usage service unavailable");
  const response = await supabaseRequest("/rest/v1/rpc/go_ai_usage_control", {
    method: "POST",
    headers: { ...bearerHeader(authorization), "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: secret, p_operation: operation, p_payload: payload }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) throw new Error("AI usage operation unavailable");
  return result;
}

const tokens = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;

function providerUsage(data: any) {
  const usage = data?.usage;
  const input = tokens(usage?.input_tokens);
  const output = tokens(usage?.output_tokens);
  return {
    input, output,
    cached: tokens(usage?.input_tokens_details?.cached_tokens),
    reasoning: tokens(usage?.output_tokens_details?.reasoning_tokens),
    audioInput: tokens(usage?.input_token_details?.audio_tokens),
    audioOutput: tokens(usage?.output_token_details?.audio_tokens),
    seconds: typeof usage?.seconds === "number" && Number.isFinite(usage.seconds) && usage.seconds >= 0 ? usage.seconds : null,
  };
}

type AiAttempt = { authorization: string | undefined; module: AiModule; model: string; requestId?: string; attempt?: number;
  repeatableText?: string; onProviderStart?: () => void };

export class AiUsageBlocked extends Error {
  constructor(readonly suspended: boolean) {
    super(suspended ? "Tu acceso a la IA está en pausa. Puedes seguir usando GO y Reservas."
      : "La IA no puede atender otra consulta ahora. Puedes seguir usando GO y Reservas.");
  }
}

export function aiUsageEnvironment() {
  const configured = process.env.GO_AI_USAGE_ENVIRONMENT as AiUsageEnvironment | undefined;
  return configured ?? (process.env.GO_CENTRAL_AI_TEST_MODE === "true" ? "internal" : "production");
}

export function aiUsageRecording(environment: AiUsageEnvironment) {
  return aiUsageAvailable() && process.env.GO_AI_USAGE_ENABLED === "true" && aiUsageEnvironment() === environment;
}

/** A durable row is opened immediately before the provider, so crashes leave unknown usage rather than missing spend. */
export async function fetchMeasuredAi(url: string, init: RequestInit, attempt: AiAttempt): Promise<Response> {
  const consultProvider = () => { attempt.onProviderStart?.(); return fetch(url, init); };
  if (!aiUsageAvailable() || process.env.GO_AI_USAGE_ENABLED !== "true") return consultProvider();
  const environment = aiUsageEnvironment();
  if (!aiUsageEnvironments.includes(environment)) throw new Error("AI usage environment unavailable");
  const identity = { requestId: attempt.requestId ?? randomUUID(), attempt: attempt.attempt ?? 1, environment };
  let limits = {}, fingerprint: string | undefined;
  if (environment === "demo") {
    // Text responses always have an output cap. Unknown audio units remain unbounded and are rejected if a quota requires a bound.
    if (typeof init.body === "string") {
      const body = JSON.parse(init.body);
      if (Number.isSafeInteger(body.max_output_tokens) && body.max_output_tokens > 0) {
        limits = { maxInput: Buffer.byteLength(init.body) + 2048, maxOutput: body.max_output_tokens };
      }
    }
    if (attempt.repeatableText?.trim() && process.env.GO_CENTRAL_AI_LEDGER_SECRET) {
      fingerprint = createHmac("sha256", process.env.GO_CENTRAL_AI_LEDGER_SECRET)
        .update(attempt.module + "\n" + attempt.repeatableText.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");
    }
  }
  const started = await aiUsageControl(attempt.authorization, "start", {
    ...identity, module: attempt.module, provider: "openai", model: attempt.model, ...limits, fingerprint,
  }) as { started?: boolean; suspended?: boolean };
  if (started.started !== true) throw new AiUsageBlocked(started.suspended === true);
  let outcome = "unknown", usage = providerUsage(null);
  let providerRequestId: string | null = null, actualModel: string | null = null;
  try {
    const response = await consultProvider();
    outcome = response.ok ? "unknown" : "provider_error";
    const providerId = response.headers.get("x-request-id");
    if (providerId && /^[a-zA-Z0-9._:-]{1,150}$/.test(providerId)) providerRequestId = providerId;
    const data = await response.clone().json().catch(() => null) as {status?: string; model?: unknown; error?: unknown} | null;
    if (data) {
      usage = providerUsage(data);
      if (typeof data.model === "string" && /^[a-zA-Z0-9._:-]{1,100}$/.test(data.model)) actualModel = data.model;
      if (response.ok) outcome = data.status === "incomplete" ? "incomplete" : data.status === "failed" || data.error ? "provider_error" : "success";
    }
    return response;
  } finally {
    // If settlement is unavailable the durable row remains visibly unknown. Never retry a paid call here.
    await aiUsageControl(attempt.authorization, "finish", { ...identity, outcome, providerRequestId, actualModel, ...usage }).catch(() => {
      console.warn("[GO AI usage] Settlement unavailable", identity.requestId, identity.attempt);
    });
  }
}
