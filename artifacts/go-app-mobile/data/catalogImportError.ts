/** Visible support reference without logging the document, URI, account or authorization token. */
export function catalogImportErrorMessage(error: unknown): string {
  const failure = error as { message?: unknown; code?: unknown; requestId?: unknown } | null;
  const message = typeof failure?.message === "string" && failure.message
    ? failure.message : "No se pudo leer el catálogo. No se importó nada.";
  const code = typeof failure?.code === "string" && /^[A-Z][A-Z0-9_]{2,79}$/.test(failure.code) ? failure.code : "";
  const request = typeof failure?.requestId === "string" && /^[0-9a-f-]{36}$/i.test(failure.requestId) ? failure.requestId : "";
  return message + (code ? `\n${code}` : "") + (request ? `\nRef: ${request}` : "");
}
