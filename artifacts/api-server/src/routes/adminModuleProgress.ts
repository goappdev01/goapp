import type { IRouter, Response } from "express";
import { adminModuleKeySchema, adminModuleProgressRecordSchema, adminModuleProgressWriteSchema } from "@workspace/api-zod";
import { requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest } from "../lib/supabase";

async function failure(response: globalThis.Response, res: Response) {
  const body = await response.json().catch(() => ({})) as { code?: string };
  const code = body?.code;
  if (["40001", "23505"].includes(code ?? "")) { res.status(409).json({ code: "MODULE_PROGRESS_CONFLICT", error: "Otro cambio ya se ha guardado. Recarga el módulo antes de editarlo." }); return; }
  if (code === "42501" || [401, 403].includes(response.status)) { res.status(response.status === 401 ? 401 : 403).json({ code: "ADMIN_REQUIRED", error: "La sesión no tiene permiso para esta operación." }); return; }
  if (["22023", "22007", "22008", "22P02", "23514"].includes(code ?? "")) { res.status(400).json({ code: "MODULE_PROGRESS_INVALID", error: "Revisa el porcentaje, las fuentes y los criterios de la evaluación." }); return; }
  res.status(503).json({ code: "MODULE_PROGRESS_UNAVAILABLE", error: "No se pudo confirmar el estado guardado. Conserva la edición y vuelve a comprobarlo." });
}

/** Mounted after the existing requireAdmin boundary. Database policies recheck the live membership. */
export function registerAdminModuleProgress(router: IRouter) {
  router.get("/module-progress", requireAdminPermission("admin.access"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const response = await supabaseRequest("/rest/v1/admin_module_progress?select=module_key,assessment,revision,updated_at,updated_by&order=module_key", { headers: bearerHeader(req.header("authorization")) });
      if (!response.ok) { await failure(response, res); return; }
      const records = adminModuleProgressRecordSchema.array().parse(await response.json());
      res.json({ records });
    } catch { res.status(503).json({ code: "MODULE_PROGRESS_UNAVAILABLE", error: "No se pudo recuperar el progreso oficial. No se han modificado los módulos." }); }
  });
  router.get("/module-progress/:key/history", requireAdminPermission("admin.access"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const key = adminModuleKeySchema.safeParse(req.params.key);
    if (!key.success) { res.status(404).json({ error: "Módulo no incluido en el catálogo." }); return; }
    try {
      const query = new URLSearchParams({ module_key: `eq.${key.data}`, select: "id,module_key,revision,actor_user_id,request_id,previous_value,new_value,created_at", order: "revision.desc", limit: "100" });
      const response = await supabaseRequest(`/rest/v1/admin_module_progress_history?${query}`, { headers: bearerHeader(req.header("authorization")) });
      if (!response.ok) { await failure(response, res); return; }
      const history = await response.json();
      if (!Array.isArray(history)) throw Error("Invalid history");
      res.json({ history });
    } catch { res.status(503).json({ error: "No se pudo recuperar el historial. No se ha borrado ningún registro." }); }
  });
  router.put("/module-progress/:key", requireAdminPermission("development"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const key = adminModuleKeySchema.safeParse(req.params.key), body = adminModuleProgressWriteSchema.safeParse(req.body);
    if (!key.success) { res.status(404).json({ error: "Módulo no incluido en el catálogo." }); return; }
    if (!body.success) { res.status(400).json({ code: "MODULE_PROGRESS_INVALID", error: "Revisa el porcentaje 0–100, su base, la justificación y las fuentes de los cinco criterios." }); return; }
    try {
      const response = await supabaseRequest("/rest/v1/rpc/go_admin_module_progress_set", { method: "POST",
        headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
        body: JSON.stringify({ p_module_key: key.data, p_expected_revision: body.data.expectedRevision,
          p_request_id: body.data.requestId, p_assessment: body.data.assessment }),
      });
      if (!response.ok) { await failure(response, res); return; }
      const record = adminModuleProgressRecordSchema.parse(await response.json());
      if (record.module_key !== key.data) throw Error("Unexpected module");
      res.json({ record });
    } catch { res.status(503).json({ code: "MODULE_PROGRESS_UNCERTAIN", error: "No se pudo confirmar el guardado. Conserva la edición y reintenta con la misma referencia." }); }
  });
}
