import { Router, type IRouter } from "express";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest } from "../lib/supabase";

const router: IRouter = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const incidentId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
router.use(requireAdmin, requireAdminPermission("admin.access"));
router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

async function request(req: { header(name: string): string | undefined }, path: string, body?: object) {
  const response = await supabaseRequest(path, { method: body ? "POST" : "GET",
    headers: { ...bearerHeader(req.header("authorization")), ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => null) as { code?: string; message?: string } | null;
  if (!response.ok) {
    const code = payload?.code ?? "";
    const status = ["40001", "23505"].includes(code) ? 409 : code === "42501" || response.status === 403
      ? 403 : ["22023", "22007", "23514"].includes(code) ? 400 :
      ["PGRST202", "42P01", "42883"].includes(code) ? 503 : 502;
    return { ok: false as const, status, code: status === 409 ? "SPACE_CHANGED" : status === 403
      ? "SPACE_FORBIDDEN" : status === 400 ? "SPACE_INVALID" : "SPACE_UNAVAILABLE" };
  }
  return { ok: true as const, payload };
}
const fail = (res: import("express").Response, status: number, code: string) => res.status(status).json({ code,
  error: status === 409 ? "Otro cambio ya se guardó. Recarga la incidencia." : status === 403
    ? "No tienes acceso a este espacio." : status === 400 ? "Revisa los datos de la incidencia."
      : "GO Espacios aún no está disponible en el servidor." });

/** Creates only the caller's private DEMO home, once, under live ADMIN membership. */
router.post("/demo", async (req, res) => {
  try {
    const result = await request(req, "/rest/v1/rpc/go_space_ensure_demo", {});
    if (!result.ok) { fail(res, result.status, result.code); return; }
    const row = result.payload as { id?: unknown; importKey?: unknown; kind?: unknown; published?: unknown } | null;
    if (!row || typeof row.id !== "string" || !uuid.test(row.id) || row.importKey !== "go-espacios-demo-home"
      || row.kind !== "demo" || row.published !== false) throw Error("Invalid space response");
    res.json({ space: row });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/:spaceId/incidents", async (req, res) => {
  if (!uuid.test(String(req.params.spaceId))) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${req.params.spaceId}`, select: "id,space_id,record,revision,updated_at", order: "number.asc", limit: "1000" });
    const result = await request(req, `/rest/v1/go_space_incidents?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload)) throw Error("Invalid incident list");
    res.json({ incidents: result.payload });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.put("/:spaceId/incidents/:incidentId", async (req, res) => {
  const { expectedRevision, requestId, record } = req.body ?? {};
  if (!uuid.test(String(req.params.spaceId)) || !incidentId.test(String(req.params.incidentId))
    || !uuid.test(String(requestId)) || !Number.isSafeInteger(expectedRevision) || expectedRevision < -1
    || !record || typeof record !== "object" || Array.isArray(record) || record.id !== req.params.incidentId
    || JSON.stringify(record).length > 262144) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const result = await request(req, "/rest/v1/rpc/go_space_incident_put", {
      p_space_id: req.params.spaceId, p_incident_id: req.params.incidentId,
      p_expected_revision: expectedRevision, p_request_id: requestId, p_record: record,
    });
    if (!result.ok) { fail(res, result.status, result.code); return; }
    const row = result.payload as { id?: unknown; space_id?: unknown; revision?: unknown; record?: { id?: unknown } } | null;
    if (!row || row.id !== req.params.incidentId || row.space_id !== req.params.spaceId
      || !Number.isSafeInteger(row.revision) || row.record?.id !== row.id) throw Error("Invalid incident response");
    res.json({ incident: row });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

export default router;
