import express, { Router, type IRouter } from "express";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest, supabaseStorageRequest } from "../lib/supabase";

const router: IRouter = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const incidentId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const fileId = /^[a-z0-9][a-z0-9-]{0,119}$/;
const formats: Record<string, { kind: string; ext: string; limit: number }> = {
  "image/jpeg": { kind: "photo", ext: "jpg", limit: 8_000_000 },
  "image/png": { kind: "photo", ext: "png", limit: 8_000_000 },
  "image/webp": { kind: "photo", ext: "webp", limit: 8_000_000 },
  "image/heic": { kind: "photo", ext: "heic", limit: 8_000_000 },
  "video/mp4": { kind: "video", ext: "mp4", limit: 40_000_000 },
  "video/quicktime": { kind: "video", ext: "mov", limit: 40_000_000 },
  "application/pdf": { kind: "document", ext: "pdf", limit: 10_000_000 },
};
function matchesFile(body: Buffer, mime: string) {
  if (mime === "application/pdf") return body.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mime === "image/jpeg") return body[0] === 255 && body[1] === 216 && body[2] === 255;
  if (mime === "image/png") return body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp") return body.subarray(0, 4).toString("ascii") === "RIFF" && body.subarray(8, 12).toString("ascii") === "WEBP";
  if (mime === "image/heic") return body.subarray(4, 8).toString("ascii") === "ftyp"
    && ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(body.subarray(8, 12).toString("ascii"));
  if (mime === "video/mp4" || mime === "video/quicktime") return body.subarray(4, 8).toString("ascii") === "ftyp";
  return false;
}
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
  error: status === 409 ? "Otro cambio ya se guardó. Recarga los datos." : status === 403
    ? "No tienes acceso a este espacio." : status === 400 ? "Revisa los datos enviados."
      : status === 404 ? "El archivo o espacio solicitado no existe."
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

/** Private, unpublished capture workspaces; the request UUID makes retries idempotent. */
router.get("/private-captures", async (req, res) => {
  try {
    const query = new URLSearchParams({ select: "id,import_key,name,kind,published,created_at",
      import_key: "like.go-capture-*", order: "created_at.desc", limit: "100" });
    const result = await request(req, `/rest/v1/go_spaces?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload) || result.payload.some(row =>
      !uuid.test(row?.id) || !String(row?.import_key).startsWith("go-capture-")
      || row?.kind !== "demo" || row?.published !== false)) throw Error("Invalid capture workspace list");
    res.json({ spaces: result.payload });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.post("/private-captures", async (req, res) => {
  const requestId = String(req.body?.requestId ?? ""), name = String(req.body?.name ?? "").trim();
  if (!uuid.test(requestId) || !name || name.length > 160) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const result = await request(req, "/rest/v1/rpc/go_space_create_private_capture",
      { p_request_id: requestId, p_name: name });
    if (!result.ok) { fail(res, result.status, result.code); return; }
    const row = result.payload as { id?: string; importKey?: string; name?: string;
      kind?: string; published?: boolean } | null;
    if (!row || !uuid.test(row.id ?? "") || row.importKey !== `go-capture-${requestId}`
      || row.name !== name || row.kind !== "demo" || row.published !== false)
      throw Error("Invalid capture workspace receipt");
    res.json({ space: row });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/:spaceId/captures", async (req, res) => {
  if (!uuid.test(String(req.params.spaceId))) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${req.params.spaceId}`,
      select: "id,space_id,kind,phase,mime_type,byte_size,metadata,created_at", limit: "1000" });
    const result = await request(req, `/rest/v1/go_space_media?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload) || result.payload.some(row => row?.space_id !== req.params.spaceId))
      throw Error("Invalid capture media list");
    res.json({ captures: result.payload.filter(row => row.kind === "video"
      && row.phase === null && row.metadata?.usage === "capture") });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/config/:kind", async (req, res) => {
  const kind = req.params.kind;
  if (kind !== "templates" && kind !== "commercial") { fail(res, 400, "SPACE_INVALID"); return; }
  if (kind === "commercial" && res.locals.adminLevel !== "owner") { fail(res, 403, "SPACE_FORBIDDEN"); return; }
  const table = kind === "templates" ? "go_space_template_state" : "go_space_commercial";
  const query = new URLSearchParams({ owner_id: `eq.${res.locals.adminUserId}`, select: kind === "templates"
    ? "owner_id,revision,state,updated_at" : "owner_id,revision,configuration,updated_at", limit: "1" });
  try {
    const result = await request(req, `/rest/v1/${table}?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload) || result.payload.length > 1) throw Error("Invalid configuration response");
    res.json({ configuration: result.payload[0] ?? null });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.put("/config/:kind", async (req, res) => {
  const kind = req.params.kind;
  const { expectedRevision, requestId, state } = req.body ?? {};
  if (kind !== "templates" && kind !== "commercial"
    || !Number.isSafeInteger(expectedRevision) || expectedRevision < -1 || !uuid.test(String(requestId))
    || !state || typeof state !== "object" || Array.isArray(state)
    || JSON.stringify(state).length > 262144) { fail(res, 400, "SPACE_INVALID"); return; }
  if (kind === "commercial" && res.locals.adminLevel !== "owner") { fail(res, 403, "SPACE_FORBIDDEN"); return; }
  try {
    const result = await request(req, "/rest/v1/rpc/go_space_config_set", {
      p_kind: kind, p_expected_revision: expectedRevision, p_request_id: requestId, p_state: state,
    });
    if (!result.ok) { fail(res, result.status, result.code); return; }
    const row = result.payload as { owner_id?: unknown; revision?: unknown; state?: unknown; configuration?: unknown } | null;
    if (!row || row.owner_id !== res.locals.adminUserId || !Number.isSafeInteger(row.revision)
      || !(kind === "templates" ? row.state : row.configuration)) throw Error("Invalid configuration receipt");
    res.json({ configuration: row });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Hosted, read-only feed for the existing GO calendar. Its IDs survive date changes. */
router.get("/calendar", async (req, res) => {
  const from = String(req.query.from ?? ""), to = String(req.query.to ?? "");
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from) || to && !/^\d{4}-\d{2}-\d{2}$/.test(to)
    || from && to && from > to) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const spaces = await request(req, "/rest/v1/go_spaces?select=id,import_key,business_id&limit=100");
    if (!spaces.ok) { fail(res, spaces.status, spaces.code); return; }
    const incidents = await request(req, "/rest/v1/go_space_incidents?select=space_id,id,number,title,priority,status,planned_for,due_on,anchor,record&limit=1000");
    if (!incidents.ok) { fail(res, incidents.status, incidents.code); return; }
    if (!Array.isArray(spaces.payload) || !Array.isArray(incidents.payload)) throw Error("Invalid calendar feed");
    const byId = new Map((spaces.payload as { id: string; import_key: string; business_id: string | null }[])
      .filter(row => uuid.test(row.id)).map(row => [row.id, row]));
    const events = (incidents.payload as { space_id: string; id: string; number: number; title: string;
      priority: string; status: string; planned_for: string | null; due_on: string | null;
      anchor: { roomId?: string }; record: { description?: string; responsibleId?: string | null } }[])
      .filter(row => row.status !== "resuelta" && byId.has(row.space_id))
      .flatMap(row => ([
        { kind: "actuation", dateISO: row.planned_for, label: "Actuación" },
        { kind: "deadline", dateISO: row.due_on, label: "Límite" },
      ]).filter(item => !!item.dateISO && (!from || item.dateISO! >= from) && (!to || item.dateISO! <= to))
        .map(item => ({ id: `go-espacios:${byId.get(row.space_id)!.import_key}:${row.id}:${item.kind}`,
          source: "go-espacios", kind: item.kind, dateISO: item.dateISO,
          spaceDbId: row.space_id, spaceId: byId.get(row.space_id)!.import_key,
          businessId: byId.get(row.space_id)!.business_id, incidentId: row.id,
          roomId: row.anchor?.roomId, title: `${item.label} · #${row.number} ${row.title}`,
          description: row.record?.description ?? "", responsibleId: row.record?.responsibleId ?? null,
          priority: row.priority, status: row.status, anchor: row.anchor })))
      .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)) || a.id.localeCompare(b.id));
    res.json({ events });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Minimal context for central GO IA. The caller's JWT and incident RLS remain authoritative. */
router.get("/incidents/:incidentId/context", async (req, res) => {
  const id = String(req.params.incidentId);
  if (!incidentId.test(id)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ id: `eq.${id}`,
      select: "id,space_id,room_id,number,title,status,priority,planned_for,due_on,record", limit: "1" });
    const result = await request(req, `/rest/v1/go_space_incidents?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload) || result.payload.length > 1) throw Error("Invalid incident context");
    const row = result.payload[0] as { id: string; space_id: string; room_id: string; number: number;
      title: string; status: string; priority: string; planned_for: string | null; due_on: string | null;
      record?: { description?: string; responsibleId?: string | null } } | undefined;
    if (!row) { fail(res, 404, "SPACE_NOT_FOUND"); return; }
    res.json({ incident: { id: row.id, spaceId: row.space_id, roomId: row.room_id, number: row.number,
      title: row.title, description: String(row.record?.description ?? "").slice(0, 600),
      responsibleId: row.record?.responsibleId ?? null, status: row.status, priority: row.priority,
      plannedFor: row.planned_for, dueOn: row.due_on } });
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

router.get("/:spaceId/references", async (req, res) => {
  if (!uuid.test(String(req.params.spaceId))) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${req.params.spaceId}`,
      select: "id,space_id,kind,phase,mime_type,byte_size,metadata,created_at", limit: "1000" });
    const result = await request(req, `/rest/v1/go_space_media?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload)) throw Error("Invalid media list");
    const references = result.payload.filter((row: { metadata?: { usage?: unknown } }) =>
      row?.metadata?.usage === "plan" || row?.metadata?.usage === "photo");
    res.json({ references });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Binary uploads stay private. The caller JWT is checked by API and Storage RLS. */
router.post("/:spaceId/media/:mediaId/content", express.raw({ type: "*/*", limit: "41mb" }), async (req, res) => {
  const spaceId = String(req.params.spaceId), mediaId = String(req.params.mediaId);
  const mime = String(req.header("content-type") ?? "").split(";")[0].toLowerCase();
  const format = formats[mime], body = req.body as Buffer;
  const phase = req.header("x-go-space-phase") || null;
  const usage = req.header("x-go-space-usage") || null;
  const width = Number(req.header("x-go-space-width")), height = Number(req.header("x-go-space-height"));
  let name: string;
  try { name = decodeURIComponent(req.header("x-go-space-file-name") ?? `archivo.${format?.ext ?? "bin"}`).trim().slice(0, 100); }
  catch { fail(res, 400, "SPACE_INVALID"); return; }
  if (!uuid.test(spaceId) || !fileId.test(mediaId) || !format || !Buffer.isBuffer(body)
    || body.length < 1 || body.length > format.limit || !matchesFile(body, mime)
    || phase !== null && !["before", "after"].includes(phase)
    || format?.kind === "document" && phase !== null
    || usage !== null && !["plan", "photo", "capture"].includes(usage)
    || usage === "photo" && format.kind !== "photo"
    || usage === "capture" && format.kind !== "video"
    || usage !== null && phase !== null) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ id: `eq.${spaceId}`, select: "id", limit: "1" });
    const access = await request(req, `/rest/v1/go_spaces?${query}`);
    if (!access.ok || !Array.isArray(access.payload) || access.payload.length !== 1) {
      fail(res, access.ok ? 403 : access.status, access.ok ? "SPACE_FORBIDDEN" : access.code); return;
    }
    const objectPath = `${spaceId}/${mediaId}.${format.ext}`;
    const metadataQuery = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${mediaId}`,
      select: "id,space_id,kind,phase,object_path,mime_type,byte_size,metadata", limit: "1" });
    const previous = await request(req, `/rest/v1/go_space_media?${metadataQuery}`);
    if (!previous.ok || !Array.isArray(previous.payload)) { fail(res, previous.ok ? 502 : previous.status,
      previous.ok ? "SPACE_UNAVAILABLE" : previous.code); return; }
    if (previous.payload.length) {
      const existing = previous.payload[0] as { object_path?: string; mime_type?: string; byte_size?: number;
        phase?: string | null; metadata?: { usage?: string | null } };
      if (existing.object_path !== objectPath || existing.mime_type !== mime || existing.byte_size !== body.length
        || (existing.phase ?? null) !== phase || (existing.metadata?.usage ?? null) !== usage) {
        fail(res, 409, "SPACE_CHANGED"); return;
      }
      res.json({ media: existing }); return;
    }
    const uploaded = await supabaseStorageRequest(`/storage/v1/object/go-space-files/${objectPath}`,
      req.header("authorization"), { method: "POST", contentType: mime, body: Uint8Array.from(body) });
    if (!uploaded.ok) { fail(res, uploaded.status === 403 ? 403 : 502,
      uploaded.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    const metadata = await supabaseRequest("/rest/v1/go_space_media", { method: "POST",
      headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ id: mediaId, space_id: spaceId, kind: format.kind, phase, object_path: objectPath,
        mime_type: mime, byte_size: body.length, metadata: { name, ...(usage ? { usage } : {}),
          ...(Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
            ? { width, height } : {}) } }),
    });
    if (!metadata.ok) {
      await supabaseStorageRequest(`/storage/v1/object/go-space-files/${objectPath}`,
        req.header("authorization"), { method: "DELETE" }).catch(() => {});
      fail(res, metadata.status === 403 ? 403 : 502, metadata.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return;
    }
    const rows = await metadata.json() as { id: string; space_id: string; object_path: string }[];
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== mediaId || rows[0].space_id !== spaceId
      || rows[0].object_path !== objectPath) throw Error("Invalid media receipt");
    res.json({ media: rows[0] });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/:spaceId/media/:mediaId/content", async (req, res) => {
  const spaceId = String(req.params.spaceId), mediaId = String(req.params.mediaId);
  if (!uuid.test(spaceId) || !fileId.test(mediaId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${mediaId}`,
      select: "id,object_path,mime_type,byte_size", limit: "1" });
    const metadata = await request(req, `/rest/v1/go_space_media?${query}`);
    if (!metadata.ok || !Array.isArray(metadata.payload) || metadata.payload.length !== 1) {
      fail(res, metadata.ok ? 404 : metadata.status, metadata.ok ? "SPACE_NOT_FOUND" : metadata.code); return;
    }
    const item = metadata.payload[0] as { object_path: string; mime_type: string; byte_size: number };
    if (!item.object_path.startsWith(`${spaceId}/`) || !formats[item.mime_type] || item.byte_size > 40_000_000)
      throw Error("Invalid media metadata");
    const stored = await supabaseStorageRequest(`/storage/v1/object/authenticated/go-space-files/${item.object_path}`,
      req.header("authorization"));
    if (!stored.ok) { fail(res, stored.status === 403 ? 403 : 502,
      stored.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    const bytes = Buffer.from(await stored.arrayBuffer());
    if (bytes.length !== item.byte_size || !matchesFile(bytes, item.mime_type)) throw Error("Media content mismatch");
    res.setHeader("Content-Type", item.mime_type);
    res.setHeader("Content-Disposition", "inline");
    res.send(bytes);
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.delete("/:spaceId/media/:mediaId", async (req, res) => {
  const spaceId = String(req.params.spaceId), mediaId = String(req.params.mediaId);
  if (!uuid.test(spaceId) || !fileId.test(mediaId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${mediaId}`,
      select: "id,object_path", limit: "1" });
    const metadata = await request(req, `/rest/v1/go_space_media?${query}`);
    if (!metadata.ok || !Array.isArray(metadata.payload) || metadata.payload.length !== 1) {
      fail(res, metadata.ok ? 404 : metadata.status, metadata.ok ? "SPACE_NOT_FOUND" : metadata.code); return;
    }
    const item = metadata.payload[0] as { object_path: string };
    if (!item.object_path.startsWith(`${spaceId}/`)) throw Error("Invalid media metadata");
    const removed = await supabaseStorageRequest(`/storage/v1/object/go-space-files/${item.object_path}`,
      req.header("authorization"), { method: "DELETE" });
    if (!removed.ok && removed.status !== 404) { fail(res, removed.status === 403 ? 403 : 502,
      removed.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    const deleted = await supabaseRequest(`/rest/v1/go_space_media?${query}`, { method: "DELETE",
      headers: { ...bearerHeader(req.header("authorization")), Prefer: "return=representation" },
    });
    if (!deleted.ok) { fail(res, deleted.status === 403 ? 403 : 502,
      deleted.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    const rows = await deleted.json() as { id: string }[];
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== mediaId) throw Error("Invalid deletion receipt");
    res.json({ deleted: true, id: mediaId });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

export default router;
