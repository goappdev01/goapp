/** Visible support reference without logging the document, URI, account or authorization token. */
export function catalogImportErrorMessage(error: unknown, ai = false): string {
  const failure = error as { message?: unknown; code?: unknown; requestId?: unknown } | null;
  let message = typeof failure?.message === "string" && failure.message
    ? failure.message : "No se pudo leer el catálogo. No se importó nada.";
  const code = typeof failure?.code === "string" && /^[A-Z][A-Z0-9_]{2,79}$/.test(failure.code) ? failure.code : "";
  const request = typeof failure?.requestId === "string" && /^[0-9a-f-]{36}$/i.test(failure.requestId) ? failure.requestId : "";
  const internalAi = ai && /BUDGET|CREDIT|LEDGER|PROVIDER|OPENAI|MODEL|CONFIGUR|PRESUPUEST|CRÉDIT|COSTE/i.test(code + " " + message);
  if(internalAi) message="GO IA no está disponible en este momento. No se guardó nada. Puedes reintentarlo más tarde.";
  if(ai) message=message.replace(/OpenAI/gi,"GO IA");
  return message + (code && !internalAi ? `\n${code}` : "") + (request ? `\nRef: ${request}` : "");
}
