import { CENTRAL_AI_TOOLS } from "@workspace/api-zod";
import { centralGoApi } from "./centralAiBookingTools";

if (!CENTRAL_AI_TOOLS.some(entry => entry.module === "spaces" && entry.name === "read_space_context" && entry.enabled))
  throw Error("GO Espacios tool is not registered");

/** Only offered when the user explicitly opens GO IA from a saved incident. */
export const CENTRAL_SPACE_READ_TOOL = {
  type: "function", name: "read_space_context",
  description: "Consulta la incidencia de GO Espacios seleccionada por el usuario, bajo sus permisos reales. Devuelve solo contexto mínimo. No crea, asigna, programa ni resuelve nada.",
  strict: true, parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
};

export async function readCentralSpaceContext(authorization: string | undefined, incidentId: string,
  args: string, signal: AbortSignal) {
  if (args !== "{}") {
    const parsed = JSON.parse(args) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).length)
      throw Error("Invalid space context arguments");
  }
  const result = await centralGoApi(authorization,
    `/supabase/admin/spaces/incidents/${encodeURIComponent(incidentId)}/context`, undefined, signal);
  if (!result?.incident || result.incident.id !== incidentId) throw Error("Space context unavailable");
  return result.incident;
}
