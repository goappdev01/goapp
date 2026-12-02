import express, { Router, type IRouter } from "express";
import { createHash } from "node:crypto";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest, supabaseStorageRequest } from "../lib/supabase";
import { createKiriVideoAdapter } from "../lib/spaceReconstructionProvider";
import { downloadKiriModels, extractKiriModelStream } from "../lib/spaceModelDownload";
import { optimizeSpaceGlb } from "../lib/spaceModelOptimize";
import { extractPrivateSplat, preparePrivateSog } from "../lib/spaceSplatPrepare";
import { inspectKiriVideo, prepareKiriVideo, MAX_PRIVATE_CAPTURE_BYTES,
  MAX_PREPARED_CAPTURE_BYTES } from "../lib/spaceVideoPrepare";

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
  "model/gltf-binary": { kind: "model", ext: "glb", limit: 40_000_000 },
  "application/octet-stream": { kind: "model", ext: "ply", limit: 40_000_000 },
};
function matchesFile(body: Buffer, mime: string) {
  if (mime === "application/pdf") return body.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mime === "image/jpeg") return body[0] === 255 && body[1] === 216 && body[2] === 255;
  if (mime === "image/png") return body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp") return body.subarray(0, 4).toString("ascii") === "RIFF" && body.subarray(8, 12).toString("ascii") === "WEBP";
  if (mime === "image/heic") return body.subarray(4, 8).toString("ascii") === "ftyp"
    && ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(body.subarray(8, 12).toString("ascii"));
  if (mime === "video/mp4" || mime === "video/quicktime") return body.subarray(4, 8).toString("ascii") === "ftyp";
  if (mime === "model/gltf-binary") return body.subarray(0, 4).toString("ascii") === "glTF";
  if (mime === "application/octet-stream") return body.subarray(0, 4).toString("ascii") === "ply\n";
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

type ReconstructionRow = { id: string; space_id: string; owner_id: string; source_media_id: string;
  state: string; provider_task_id: string | null; duration_seconds: number; width: number; height: number;
  result_media_id: string | null; created_at: string; updated_at: string };
const reconstructionSelect = "id,space_id,owner_id,source_media_id,state,provider_task_id,duration_seconds,width,height,result_media_id,created_at,updated_at";
function reconstructionProvider() {
  const key = process.env.KIRI_API_KEY;
  if (!key) throw Error("Reconstrucción no configurada en el servidor.");
  return createKiriVideoAdapter(key);
}
// Read-only startup probe. It never sends a video, and logs only credit count or
// a bounded provider error; Railway does not expose the KIRI credential.
if (process.env.KIRI_API_KEY) {
  setTimeout(() => {
    void reconstructionProvider().balance()
      .then(balance => console.info("GO_SPACES_KIRI_BALANCE_OK", { balance }))
      .catch(cause => console.error("GO_SPACES_KIRI_BALANCE_FAILED", {
        reason: cause instanceof Error ? cause.message.slice(0, 160) : "Error desconocido",
      }));
  }, 1000);
}
async function reconstructionJob(req: import("express").Request, spaceId: string, jobId: string) {
  const query = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${jobId}`,
    select: reconstructionSelect, limit: "1" });
  const result = await request(req, `/rest/v1/go_space_reconstruction_jobs?${query}`);
  if (!result.ok || !Array.isArray(result.payload) || result.payload.length > 1)
    throw Error("Reconstruction registry unavailable");
  return result.payload[0] as ReconstructionRow | undefined;
}
async function advanceReconstruction(req: import("express").Request, row: ReconstructionRow,
  state: string, taskId: string | null = row.provider_task_id, resultMediaId: string | null = null) {
  const result = await request(req, "/rest/v1/rpc/go_space_reconstruction_advance", {
    p_job_id: row.id, p_expected_state: row.state, p_state: state,
    p_provider_task_id: taskId, p_result_media_id: resultMediaId,
  });
  if (!result.ok || (result.payload as ReconstructionRow)?.id !== row.id)
    throw Error("Reconstruction state was not confirmed");
  return result.payload as ReconstructionRow;
}
async function storeReconstructionModel(req: import("express").Request, row: ReconstructionRow,
  id: string, extension: string, mimeType: string, bytes: Uint8Array, versionId: string, role: string) {
  const path = `${row.space_id}/${id}.${extension}`;
  const query = new URLSearchParams({ space_id: `eq.${row.space_id}`, id: `eq.${id}`,
    select: "id,object_path,mime_type,byte_size,metadata", limit: "1" });
  const existing = await request(req, `/rest/v1/go_space_media?${query}`);
  if (!existing.ok || !Array.isArray(existing.payload)) throw Error("Model registry unavailable");
  if (existing.payload.length) {
    const item = existing.payload[0] as { object_path: string; mime_type: string;
      byte_size: number; metadata?: { jobId?: string } };
    if (item.object_path !== path || item.mime_type !== mimeType || item.byte_size !== bytes.length
      || item.metadata?.jobId !== row.id) throw Error("Model registry conflict");
    return;
  }
  const auth = req.header("authorization");
  const upload = await supabaseStorageRequest(`/storage/v1/object/go-space-files/${path}`, auth,
    { method: "POST", contentType: mimeType, body: Uint8Array.from(bytes), timeoutMs: 120_000 });
  if (!upload.ok) {
    if (upload.status !== 409) throw Error("Private model upload failed");
    const stored = await supabaseStorageRequest(`/storage/v1/object/authenticated/go-space-files/${path}`,
      auth, { timeoutMs: 120_000 });
    if (!stored.ok || createHash("sha256").update(Buffer.from(await stored.arrayBuffer())).digest("hex")
      !== createHash("sha256").update(bytes).digest("hex")) throw Error("Private model conflict");
  }
  const saved = await supabaseRequest("/rest/v1/go_space_media", { method: "POST",
    headers: { ...bearerHeader(auth), "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ id, space_id: row.space_id, kind: "model", phase: null,
      object_path: path, mime_type: mimeType, byte_size: bytes.length,
      metadata: { usage: "reconstruction", provider: "kiri", jobId: row.id, versionId, role } }),
  });
  if (!saved.ok || !Array.isArray(await saved.json().catch(() => null)))
    throw Error("Model registry was not confirmed");
}

const splatPreparation = new Map<string, { state: "preparing" | "failed"; reason?: string }>();
const splatMediaId = (jobId: string) => `${jobId.replace(/-/g, "")}-splat-sog`;
async function storedSplat(req: import("express").Request, spaceId: string, jobId: string) {
  const result = await request(req, `/rest/v1/go_space_media?${new URLSearchParams({
    space_id: `eq.${spaceId}`, id: `eq.${splatMediaId(jobId)}`,
    select: "id,object_path,mime_type,byte_size,metadata", limit: "1",
  })}`);
  if (!result.ok || !Array.isArray(result.payload) || result.payload.length > 1)
    throw Error("Private Gaussian registry unavailable");
  const row = result.payload[0] as { object_path: string; mime_type: string; byte_size: number;
    metadata?: { jobId?: string; versionId?: string; role?: string } } | undefined;
  if (row && (row.object_path !== `${spaceId}/${splatMediaId(jobId)}.sog`
    || row.mime_type !== "application/octet-stream"
    || row.byte_size < 100 || row.byte_size > 39_000_000
    || row.metadata?.jobId !== jobId || row.metadata?.role !== "splat"
    || !uuid.test(row.metadata?.versionId ?? "")))
    throw Error("Private Gaussian metadata invalid");
  return row;
}

/** Derive only a visual SOG from the already archived original; never contacts KIRI. */
router.post("/:spaceId/reconstructions/:jobId/prepare-splat", async (req, res) => {
  const spaceId = String(req.params.spaceId), jobId = String(req.params.jobId);
  if (!uuid.test(spaceId) || !uuid.test(jobId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const job = await reconstructionJob(req, spaceId, jobId);
    if (!job || job.state !== "review" || !job.result_media_id) {
      fail(res, 404, "SPACE_NOT_FOUND"); return;
    }
    if (await storedSplat(req, spaceId, jobId)) { res.json({ state: "ready" }); return; }
    const running = splatPreparation.get(jobId);
    if (running?.state === "preparing") { res.status(202).json({ state: "preparing" }); return; }
    if (running?.state === "failed" && req.body?.retry !== true) {
      res.status(409).json({ state: "failed", code: "SPLAT_PREPARATION_FAILED" }); return;
    }
    const auth = req.header("authorization");
    splatPreparation.set(jobId, { state: "preparing" });
    void (async () => {
      const prefix = `${spaceId}/${jobId.replace(/-/g, "")}-archive`;
      const manifestResponse = await supabaseStorageRequest(
        `/storage/v1/object/authenticated/go-space-files/${prefix}-manifest.bin`, auth);
      if (!manifestResponse.ok) throw Error(`Private archive manifest HTTP ${manifestResponse.status}`);
      const manifest = await manifestResponse.json() as { jobId?: unknown; spaceId?: unknown;
        parts?: unknown; bytes?: unknown; sha256?: unknown };
      if (manifest.jobId !== jobId || manifest.spaceId !== spaceId
        || !Number.isSafeInteger(manifest.parts) || Number(manifest.parts) < 1
        || Number(manifest.parts) > 9 || !Number.isSafeInteger(manifest.bytes)
        || Number(manifest.bytes) < 1 || Number(manifest.bytes) > 250_000_000
        || typeof manifest.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(manifest.sha256))
        throw Error("Private archive manifest invalid");
      async function* privateArchive() {
        const digest = createHash("sha256"); let total = 0;
        for (let index = 0; index < Number(manifest.parts); index++) {
          const response = await supabaseStorageRequest(
            `/storage/v1/object/authenticated/go-space-files/${prefix}-${index}.bin`, auth,
            { timeoutMs: 120_000 });
          if (!response.ok) throw Error(`Private archive part HTTP ${response.status}`);
          const part = Buffer.from(await response.arrayBuffer());
          if (!part.length || part.length > 30_000_000) throw Error("Private archive part invalid");
          total += part.length; digest.update(part); yield part;
        }
        if (total !== Number(manifest.bytes) || digest.digest("hex") !== manifest.sha256)
          throw Error("Private archive checksum mismatch");
      }
      const ply = await extractPrivateSplat(privateArchive());
      const sog = await preparePrivateSog(ply);
      const mesh = await request(req, `/rest/v1/go_space_media?${new URLSearchParams({
        space_id: `eq.${spaceId}`, id: `eq.${job.result_media_id}`,
        select: "metadata", limit: "1" })}`);
      const versionId = Array.isArray(mesh.payload) && mesh.payload.length === 1
        ? String(mesh.payload[0]?.metadata?.versionId ?? "") : "";
      if (!mesh.ok || !uuid.test(versionId)) throw Error("Model version unavailable");
      await storeReconstructionModel(req, job, splatMediaId(jobId), "sog", "application/octet-stream",
        sog.bytes, versionId, "splat");
      splatPreparation.delete(jobId);
      console.info("GO_SPACES_SPLAT_SAVED", { jobId, bytes: sog.bytes.length, splats: sog.splats });
    })().catch(cause => {
      const reason = cause instanceof Error ? cause.message.slice(0, 120) : "Unknown error";
      splatPreparation.set(jobId, { state: "failed", reason });
      console.error("GO_SPACES_SPLAT_FAILED", { jobId, reason });
    });
    res.status(202).json({ state: "preparing" });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/:spaceId/reconstructions/:jobId/splat-status", async (req, res) => {
  const spaceId = String(req.params.spaceId), jobId = String(req.params.jobId);
  if (!uuid.test(spaceId) || !uuid.test(jobId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const job = await reconstructionJob(req, spaceId, jobId);
    if (!job || job.state !== "review" || !job.result_media_id) {
      fail(res, 404, "SPACE_NOT_FOUND"); return;
    }
    if (await storedSplat(req, spaceId, jobId)) { res.json({ state: "ready" }); return; }
    res.json({ state: splatPreparation.get(jobId)?.state ?? "not_started" });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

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

/** Read-only, non-billable provider preflight. Never returns the API key. */
router.get("/reconstruction/balance", async (_req, res) => {
  try { res.json({ provider: "kiri", balance: await reconstructionProvider().balance() }); }
  catch { res.status(503).json({ code: "RECONSTRUCTION_UNAVAILABLE",
    error: "No se pudo verificar la conexión o el saldo de reconstrucción." }); }
});

/** Local schema capability only: no provider request, claim or paid operation. */
router.get("/reconstruction/retry-policy", async (req, res) => {
  try {
    const result = await request(req, "/rest/v1/rpc/go_space_reconstruction_retry_capability", {});
    const capability = result.ok ? result.payload as { version?: unknown; available?: unknown } : null;
    res.json({ available: capability?.version === 1 && capability.available === true, contractVersion: 1,
      creditsPerAttempt: 1, usdPerPaidCreditEstimate: 1, tariffCheckedOn: "2026-12-02" });
  } catch { res.json({ available: false, contractVersion: 1 }); }
});

router.get("/:spaceId/reconstructions", async (req, res) => {
  const spaceId = String(req.params.spaceId);
  if (!uuid.test(spaceId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ space_id: `eq.${spaceId}`, select: reconstructionSelect,
      order: "created_at.desc", limit: "100" });
    const result = await request(req, `/rest/v1/go_space_reconstruction_jobs?${query}`);
    if (!result.ok) { fail(res, result.status, result.code); return; }
    if (!Array.isArray(result.payload) || result.payload.some(row => row.space_id !== spaceId))
      throw Error("Invalid reconstruction list");
    res.json({ jobs: result.payload });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Inserting the unique DB row claims a capture. Only the insert winner may call KIRI. */
router.post("/:spaceId/reconstructions", async (req, res) => {
  const spaceId = String(req.params.spaceId), body = req.body ?? {};
  const requestId = String(body.requestId ?? ""), mediaId = String(body.mediaId ?? "");
  const duration = Number(body.durationSeconds), width = Number(body.width), height = Number(body.height);
  const retryOfJobId = body.retryOfJobId === undefined ? null : String(body.retryOfJobId);
  if (!uuid.test(spaceId) || !uuid.test(requestId) || !fileId.test(mediaId)
    || body.consentToExternalTransfer !== true || !Number.isInteger(duration) || duration < 1 || duration > 180
    || !Number.isInteger(width) || width < 1 || width > 1920
    || !Number.isInteger(height) || height < 1 || height > 1080
    || retryOfJobId !== null && (!uuid.test(retryOfJobId) || retryOfJobId === requestId
      || body.authorizedCreditLimit !== 1)) {
    fail(res, 400, "SPACE_INVALID"); return;
  }
  try {
    const spaces = await request(req, `/rest/v1/go_spaces?${new URLSearchParams({ id: `eq.${spaceId}`,
      select: "id,kind,published,business_id", limit: "1" })}`);
    if (!spaces.ok || !Array.isArray(spaces.payload) || spaces.payload.length !== 1
      || spaces.payload[0].kind !== "demo" || spaces.payload[0].published !== false
      || spaces.payload[0].business_id !== null) { fail(res, 403, "SPACE_FORBIDDEN"); return; }
    const media = await request(req, `/rest/v1/go_space_media?${new URLSearchParams({
      space_id: `eq.${spaceId}`, id: `eq.${mediaId}`,
      select: "id,object_path,mime_type,byte_size,metadata,kind,phase", limit: "1" })}`);
    if (!media.ok || !Array.isArray(media.payload) || media.payload.length !== 1) {
      fail(res, 404, "SPACE_NOT_FOUND"); return;
    }
    const source = media.payload[0] as { object_path: string; mime_type: string; byte_size: number;
      metadata?: { usage?: string; name?: string; durationSeconds?: number; width?: number; height?: number };
      kind: string; phase: string | null };
    if (source.kind !== "video" || source.phase !== null || source.metadata?.usage !== "capture"
      || !["video/mp4", "video/quicktime"].includes(source.mime_type)
      || !source.object_path.startsWith(`${spaceId}/`)
      || source.byte_size < 1 || source.byte_size > 40_000_000
      || source.metadata.durationSeconds !== duration || source.metadata.width !== width
      || source.metadata.height !== height) {
      fail(res, 400, "SPACE_INVALID"); return;
    }
    const provider = reconstructionProvider();
    if (await provider.balance() < 1) { res.status(409).json({ code: "RECONSTRUCTION_NO_CREDIT" }); return; }
    let inserted: ReconstructionRow[];
    if (retryOfJobId) {
      const previous = await reconstructionJob(req, spaceId, retryOfJobId);
      if (!previous || previous.source_media_id !== mediaId || previous.result_media_id
        || !["failed", "expired"].includes(previous.state)) {
        fail(res, 409, "SPACE_CHANGED"); return;
      }
      // Only this RPC insert winner may submit; replay returns the prior receipt without a provider call.
      const claimed = await request(req, "/rest/v1/rpc/go_space_reconstruction_retry_claim", {
        p_job_id: requestId, p_previous_job_id: retryOfJobId, p_space_id: spaceId, p_media_id: mediaId,
        p_duration: duration, p_width: width, p_height: height, p_credit_limit: 1,
        p_cost_snapshot: { provider: "kiri", operation: "3dgs", credits: 1,
          usd_per_paid_credit: 1, kind: "published_estimate", tariff_checked_on: "2026-12-02" },
      });
      if (!claimed.ok) {
        if (claimed.status === 503) res.status(503).json({ code: "RECONSTRUCTION_RETRY_NOT_AVAILABLE",
          error: "Otro intento aún no está habilitado. El vídeo y el expediente anterior se conservan; no se ha enviado." });
        else fail(res, claimed.status, claimed.code);
        return;
      }
      const receipt = claimed.payload as { claimed?: unknown; job?: ReconstructionRow };
      if (typeof receipt.claimed !== "boolean" || receipt.job?.id !== requestId
        || receipt.job.space_id !== spaceId || receipt.job.source_media_id !== mediaId)
        throw Error("Invalid retry claim receipt");
      if (!receipt.claimed) { res.status(202).json({ job: receipt.job }); return; }
      inserted = [receipt.job];
    } else {
    const created = await supabaseRequest("/rest/v1/go_space_reconstruction_jobs?on_conflict=id", {
      method: "POST", headers: { ...bearerHeader(req.header("authorization")),
        "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ id: requestId, space_id: spaceId, owner_id: res.locals.adminUserId,
        source_media_id: mediaId, consent_at: new Date().toISOString(), duration_seconds: duration,
        width, height }),
    });
    if (!created.ok) { fail(res, created.status === 409 ? 409 : created.status === 403 ? 403 : 502,
      created.status === 409 ? "SPACE_CHANGED" : created.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    inserted = await created.json() as ReconstructionRow[];
    if (!Array.isArray(inserted) || inserted.length > 1) throw Error("Invalid reconstruction claim");
    if (!inserted.length) {
      const existing = await reconstructionJob(req, spaceId, requestId);
      if (!existing || existing.source_media_id !== mediaId || existing.duration_seconds !== duration
        || existing.width !== width || existing.height !== height) { fail(res, 409, "SPACE_CHANGED"); return; }
      res.status(202).json({ job: existing }); return;
    }
    }
    let job = inserted[0];
    if (job.id !== requestId || job.space_id !== spaceId || job.state !== "submitting")
      throw Error("Invalid reconstruction claim receipt");
    let prepared;
    try {
      const stored = await supabaseStorageRequest(
        `/storage/v1/object/authenticated/go-space-files/${source.object_path}`,
        req.header("authorization"));
      if (!stored.ok) throw Error("Private capture could not be read");
      const video = new Uint8Array(await stored.arrayBuffer());
      if (video.byteLength !== source.byte_size || Buffer.from(video.subarray(4, 8)).toString("ascii") !== "ftyp")
        throw Error("Private capture failed integrity checks");
      prepared = await prepareKiriVideo(video, source.mime_type);
    } catch {
      await advanceReconstruction(req, job, "failed").catch(() => {});
      res.status(422).json({ code: "RECONSTRUCTION_VIDEO_INVALID",
        error: "No se pudo verificar o preparar el vídeo. La captura privada se conserva; no se envió a KIRI." });
      return;
    }
    try {
      const task = await provider.submit({ video: prepared.bytes, fileName: prepared.fileName,
        mimeType: "video/mp4", durationSeconds: prepared.durationSeconds,
        width: prepared.width, height: prepared.height,
        consentToExternalTransfer: true });
      job = await advanceReconstruction(req, job, task.state, task.taskId);
      res.status(202).json({ job });
    } catch {
      await advanceReconstruction(req, job, "needs_review").catch(() => {});
      res.status(502).json({ code: "RECONSTRUCTION_UNCERTAIN",
        error: "No se confirmó el envío. No se repetirá automáticamente para evitar consumir otro crédito." });
    }
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

router.get("/:spaceId/reconstructions/:jobId", async (req, res) => {
  const spaceId = String(req.params.spaceId), jobId = String(req.params.jobId);
  if (!uuid.test(spaceId) || !uuid.test(jobId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    let job = await reconstructionJob(req, spaceId, jobId);
    if (!job) { fail(res, 404, "SPACE_NOT_FOUND"); return; }
    if (job.provider_task_id && ["queued", "processing"].includes(job.state)) {
      const current = await reconstructionProvider().status(job.provider_task_id);
      // KIRI -1 means its upload phase. GO has already submitted the video,
      // so retain a pending state without regressing an observed processing job.
      const nextState = current.state === "uploading"
        ? job.state === "processing" ? "processing" : "queued" : current.state;
      if (nextState !== job.state) {
        try { job = await advanceReconstruction(req, job, nextState); }
        catch (cause) {
          const latest = await reconstructionJob(req, spaceId, jobId);
          if (!latest || latest.state !== nextState) throw cause;
          job = latest;
        }
      }
    }
    res.json({ job });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Copy an actual provider result into existing private Storage before its 3-day expiry. */
router.post("/:spaceId/reconstructions/:jobId/materialize", async (req, res) => {
  const spaceId = String(req.params.spaceId), jobId = String(req.params.jobId);
  if (!uuid.test(spaceId) || !uuid.test(jobId)) { fail(res, 400, "SPACE_INVALID"); return; }
  let stage = "load_job";
  try {
    let job = await reconstructionJob(req, spaceId, jobId);
    if (!job || !job.provider_task_id) { fail(res, 404, "SPACE_NOT_FOUND"); return; }
    const taskId = job.provider_task_id;
    if (job.state === "review" && job.result_media_id) { res.json({ job }); return; }
    const archivePrefix = `${spaceId}/${jobId.replace(/-/g, "")}-archive`;
    const auth = req.header("authorization");
    stage = "archive_manifest";
    const manifestResponse = await supabaseStorageRequest(
      `/storage/v1/object/authenticated/go-space-files/${archivePrefix}-manifest.bin`, auth);
    let files: Awaited<ReturnType<typeof downloadKiriModels>>;
    if (manifestResponse.ok) {
      const manifest = await manifestResponse.json() as { jobId?: unknown; spaceId?: unknown;
        parts?: unknown; bytes?: unknown; sha256?: unknown };
      if (manifest.jobId !== jobId || manifest.spaceId !== spaceId
        || !Number.isSafeInteger(manifest.parts) || Number(manifest.parts) < 1
        || Number(manifest.parts) > 9 || !Number.isSafeInteger(manifest.bytes)
        || Number(manifest.bytes) < 1 || Number(manifest.bytes) > 250_000_000
        || typeof manifest.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(manifest.sha256))
        throw Error("Private archive manifest invalid");
      const expectedHash = manifest.sha256;
      stage = "archive_read";
      async function* privateArchive() {
        const digest = createHash("sha256");
        let total = 0;
        for (let index = 0; index < Number(manifest.parts); index++) {
          const response = await supabaseStorageRequest(
            `/storage/v1/object/authenticated/go-space-files/${archivePrefix}-${index}.bin`,
            auth, { timeoutMs: 120_000 });
          if (!response.ok) throw Error(`Private archive part HTTP ${response.status}`);
          const part = Buffer.from(await response.arrayBuffer());
          if (!part.length || part.length > 30_000_000) throw Error("Private archive part invalid");
          total += part.length; digest.update(part); yield part;
        }
        if (total !== Number(manifest.bytes) || digest.digest("hex") !== expectedHash)
          throw Error("Private archive checksum mismatch");
      }
      files = await extractKiriModelStream(privateArchive(), 230_000_000);
    } else if (manifestResponse.status === 404) {
      const provider = reconstructionProvider();
      stage = "provider_status";
      const live = await provider.status(taskId);
      if (live.state !== "provider_ready") {
        res.status(409).json({ code: "RECONSTRUCTION_NOT_READY", state: live.state }); return;
      }
      if (job.state !== "provider_ready") job = await advanceReconstruction(req, job, "provider_ready");
      stage = "result_url";
      const resultUrl = await provider.resultZipUrl(taskId);
      stage = "download";
    const archiveHash = createHash("sha256");
    const archivePart = async (path: string, bytes: Uint8Array) => {
      const uploaded = await supabaseStorageRequest(`/storage/v1/object/go-space-files/${path}`,
        auth, { method: "POST", contentType: "application/octet-stream",
          body: Uint8Array.from(bytes), timeoutMs: 120_000 });
      if (uploaded.ok) return;
      if (uploaded.status !== 409) throw Error(`Private archive upload HTTP ${uploaded.status}`);
      const existing = await supabaseStorageRequest(
        `/storage/v1/object/authenticated/go-space-files/${path}`, auth, { timeoutMs: 120_000 });
      if (!existing.ok || createHash("sha256").update(Buffer.from(await existing.arrayBuffer())).digest("hex")
        !== createHash("sha256").update(bytes).digest("hex")) throw Error("Private archive part conflict");
    };
    files = await downloadKiriModels(resultUrl, {
      onPart: async (index, bytes) => {
        archiveHash.update(bytes);
        await archivePart(`${archivePrefix}-${index}.bin`, bytes);
      },
      onComplete: async (parts, bytes) => {
        const manifest = Buffer.from(JSON.stringify({ jobId, spaceId, parts, bytes,
          sha256: archiveHash.digest("hex") }), "utf8");
        await archivePart(`${archivePrefix}-manifest.bin`, manifest);
        console.info("GO_SPACES_ARCHIVE_SAVED", { jobId, parts, bytes });
      },
    }, 230_000_000);
    } else throw Error(`Private archive manifest HTTP ${manifestResponse.status}`);
    stage = "version";
    const versionKey = `kiri-${job.id}`;
    const versionQuery = new URLSearchParams({ space_id: `eq.${spaceId}`, version_key: `eq.${versionKey}`,
      select: "id,space_id,version_key,calibrated", limit: "1" });
    let version = await request(req, `/rest/v1/go_space_versions?${versionQuery}`);
    if (!version.ok || !Array.isArray(version.payload)) throw Error("Model version unavailable");
    if (!version.payload.length) {
      const created = await supabaseRequest("/rest/v1/go_space_versions?on_conflict=space_id,version_key", {
        method: "POST", headers: { ...bearerHeader(req.header("authorization")),
          "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ space_id: spaceId, version_key: versionKey, calibrated: false,
          coordinate_frame: { provider: "kiri", scaleKnown: false, alignmentVerified: false } }),
      });
      if (!created.ok) throw Error("Model version could not be created");
      version = await request(req, `/rest/v1/go_space_versions?${versionQuery}`);
    }
    const versionRow = Array.isArray(version.payload) && version.payload.length === 1
      ? version.payload[0] as { id?: unknown; calibrated?: unknown } : null;
    const versionId = String(versionRow?.id ?? "");
    if (!uuid.test(versionId) || versionRow?.calibrated !== false)
      throw Error("Uncalibrated model version could not be verified");
    for (const file of files) {
      stage = `optimize_${file.kind}`;
      const modelBytes = file.kind === "mesh" ? await optimizeSpaceGlb(file.bytes) : file.bytes;
      stage = `store_${file.kind}`;
      const id = `${job.id.replace(/-/g, "")}-${file.kind}`;
      await storeReconstructionModel(req, job, id, file.extension, file.mimeType,
        modelBytes, versionId, file.kind);
    }
    const meshId = `${job.id.replace(/-/g, "")}-mesh`;
    stage = "confirm_job";
    job = await advanceReconstruction(req, job, "review", taskId, meshId);
    res.json({ job, versionId, assets: files.map(file => file.kind) });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 160)
      : "Unknown error";
    console.error("GO_SPACES_RESULT_FAILED", { jobId, stage, reason });
    res.status(502).json({ code: "RECONSTRUCTION_RESULT_UNAVAILABLE",
    error: "El resultado no pudo conservarse en GO. Sigue privado y requiere revisión; no se repetirá el procesamiento." }); }
});

/** A five-minute, read-only Storage URL lets the isolated DOM viewer load a private GLB. */
router.post("/:spaceId/reconstructions/:jobId/view", async (req, res) => {
  const spaceId = String(req.params.spaceId), jobId = String(req.params.jobId);
  if (!uuid.test(spaceId) || !uuid.test(jobId)) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const job = await reconstructionJob(req, spaceId, jobId);
    if (!job || job.state !== "review" || !job.result_media_id) {
      fail(res, 404, "SPACE_NOT_FOUND"); return;
    }
    const query = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${job.result_media_id}`,
      select: "object_path,mime_type,metadata", limit: "1" });
    const result = await request(req, `/rest/v1/go_space_media?${query}`);
    if (!result.ok || !Array.isArray(result.payload) || result.payload.length !== 1)
      throw Error("Private model metadata unavailable");
    const model = result.payload[0] as { object_path: string; mime_type: string;
      metadata?: { versionId?: string; jobId?: string; role?: string } };
    if (model.object_path !== `${spaceId}/${job.id.replace(/-/g, "")}-mesh.glb`
      || model.mime_type !== "model/gltf-binary" || model.metadata?.jobId !== job.id
      || model.metadata?.role !== "mesh" || !uuid.test(model.metadata?.versionId ?? ""))
      throw Error("Private model metadata invalid");
    const base = process.env.SUPABASE_URL;
    const sign = async (path: string) => {
      const signed = await supabaseRequest(`/storage/v1/object/sign/go-space-files/${path}`, {
        method: "POST", headers: { ...bearerHeader(req.header("authorization")),
          "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }),
      });
      if (!signed.ok) throw Error(`Private model signing HTTP ${signed.status}`);
      const payload = await signed.json() as { signedURL?: string };
      const signedPath = payload.signedURL?.startsWith("/storage/v1/object/sign/")
        ? payload.signedURL : payload.signedURL?.startsWith("/object/sign/")
          ? `/storage/v1${payload.signedURL}` : "";
      if (!base || !signedPath.startsWith(`/storage/v1/object/sign/go-space-files/${path}?`))
        throw Error("Private model URL invalid");
      return `${base.replace(/\/$/, "")}${signedPath}`;
    };
    const splat = await storedSplat(req, spaceId, jobId);
    const splatPath = `${spaceId}/${splatMediaId(jobId)}.sog`;
    if (splat && (splat.object_path !== splatPath || splat.mime_type !== "application/octet-stream"
      || splat.byte_size < 100 || splat.byte_size > 39_000_000
      || splat.metadata?.jobId !== jobId || splat.metadata?.versionId !== model.metadata.versionId
      || splat.metadata?.role !== "splat")) throw Error("Private Gaussian metadata invalid");
    res.json({ modelUrl: await sign(model.object_path), splatUrl: splat ? await sign(splatPath) : null,
      spaceId, jobId, versionId: model.metadata.versionId, expiresIn: 300 });
  } catch (cause) {
    console.error("GO_SPACES_VIEW_FAILED", { jobId,
      reason: cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 120) : "Unknown" });
    fail(res, 502, "SPACE_UNAVAILABLE");
  }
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
      row?.metadata?.usage === "plan" || row?.metadata?.usage === "photo"
      || row?.metadata?.usage === "document");
    res.json({ references });
  } catch { fail(res, 502, "SPACE_UNAVAILABLE"); }
});

/** Binary uploads stay private. The caller JWT is checked by API and Storage RLS. */
router.post("/:spaceId/media/:mediaId/content", express.raw({ type: "*/*", limit: "121mb" }), async (req, res) => {
  const spaceId = String(req.params.spaceId), mediaId = String(req.params.mediaId);
  const mime = String(req.header("content-type") ?? "").split(";")[0].toLowerCase();
  const format = formats[mime], body = req.body as Buffer;
  const phase = req.header("x-go-space-phase") || null;
  const usage = req.header("x-go-space-usage") || null;
  const captureSource = usage === "capture" && format?.kind === "video";
  const needsPreparation = captureSource && Buffer.isBuffer(body) && body.length > MAX_PREPARED_CAPTURE_BYTES;
  const acceptedBytes = captureSource ? MAX_PRIVATE_CAPTURE_BYTES : format?.limit ?? 0;
  const storedMime = needsPreparation ? "video/mp4" : mime;
  const sourceSha256 = needsPreparation ? createHash("sha256").update(body).digest("hex") : null;
  const documentType = req.header("x-go-space-document-type") || null;
  const width = Number(req.header("x-go-space-width")), height = Number(req.header("x-go-space-height"));
  const durationSeconds = Number(req.header("x-go-space-duration"));
  let name: string;
  try { name = decodeURIComponent(req.header("x-go-space-file-name") ?? `archivo.${format?.ext ?? "bin"}`).trim().slice(0, 100); }
  catch { fail(res, 400, "SPACE_INVALID"); return; }
  if (!uuid.test(spaceId) || !fileId.test(mediaId) || !format || format.kind === "model" || !Buffer.isBuffer(body)
    || body.length < 1 || body.length > acceptedBytes || !matchesFile(body, mime)
    || phase !== null && !["before", "after"].includes(phase)
    || format?.kind === "document" && phase !== null
    || usage !== null && !["plan", "photo", "document", "capture"].includes(usage)
    || usage === "photo" && format.kind !== "photo"
    || usage === "document" && (format.kind !== "document"
      || !["manual", "certificate", "warranty", "other"].includes(documentType ?? ""))
    || usage !== "document" && documentType !== null
    || usage === "capture" && format.kind !== "video"
    || usage !== null && phase !== null) { fail(res, 400, "SPACE_INVALID"); return; }
  try {
    const query = new URLSearchParams({ id: `eq.${spaceId}`, select: "id", limit: "1" });
    const access = await request(req, `/rest/v1/go_spaces?${query}`);
    if (!access.ok || !Array.isArray(access.payload) || access.payload.length !== 1) {
      fail(res, access.ok ? 403 : access.status, access.ok ? "SPACE_FORBIDDEN" : access.code); return;
    }
    const objectPath = `${spaceId}/${mediaId}.${needsPreparation ? "mp4" : format.ext}`;
    const metadataQuery = new URLSearchParams({ space_id: `eq.${spaceId}`, id: `eq.${mediaId}`,
      select: "id,space_id,kind,phase,object_path,mime_type,byte_size,metadata", limit: "1" });
    const previous = await request(req, `/rest/v1/go_space_media?${metadataQuery}`);
    if (!previous.ok || !Array.isArray(previous.payload)) { fail(res, previous.ok ? 502 : previous.status,
      previous.ok ? "SPACE_UNAVAILABLE" : previous.code); return; }
    if (previous.payload.length) {
      const existing = previous.payload[0] as { object_path?: string; mime_type?: string; byte_size?: number;
        phase?: string | null; metadata?: { usage?: string | null; documentType?: string | null;
          sourceBytes?: number; sourceSha256?: string } };
      if (existing.object_path !== objectPath || existing.mime_type !== storedMime
        || (needsPreparation ? existing.metadata?.sourceBytes !== body.length
          || existing.metadata?.sourceSha256 !== sourceSha256
          || !existing.byte_size || existing.byte_size >= MAX_PREPARED_CAPTURE_BYTES
          : existing.byte_size !== body.length)
        || (existing.phase ?? null) !== phase || (existing.metadata?.usage ?? null) !== usage
        || (existing.metadata?.documentType ?? null) !== documentType) {
        fail(res, 409, "SPACE_CHANGED"); return;
      }
      res.json({ media: existing }); return;
    }
    let captureDetails: { durationSeconds: number; width: number; height: number } | null = null;
    let sourceDetails: { sourceDurationSeconds: number; sourceWidth: number;
      sourceHeight: number; sourceCodec: string } | null = null;
    let storedBody: Uint8Array<ArrayBuffer> = body as Uint8Array<ArrayBuffer>;
    if (usage === "capture") {
      try {
        if (needsPreparation) {
          const prepared = await prepareKiriVideo(body, mime);
          storedBody = new Uint8Array(new ArrayBuffer(prepared.bytes.byteLength));
          storedBody.set(prepared.bytes);
          captureDetails = { durationSeconds: prepared.durationSeconds,
            width: prepared.width, height: prepared.height };
          sourceDetails = { sourceDurationSeconds: prepared.source.durationSeconds,
            sourceWidth: prepared.source.width, sourceHeight: prepared.source.height,
            sourceCodec: prepared.source.codec };
          console.info("GO_SPACE_CAPTURE_PREPARED", { sourceBytes: body.length,
            preparedBytes: storedBody.byteLength, durationSeconds: prepared.durationSeconds,
            sourceWidth: prepared.source.width, sourceHeight: prepared.source.height,
            width: prepared.width, height: prepared.height });
        } else captureDetails = await inspectKiriVideo(body, mime);
      }
      catch (cause) {
        console.warn("GO_SPACE_CAPTURE_PREP_FAILED", {
          reason: cause instanceof Error ? cause.message.slice(0, 160) : "unknown" });
        res.status(422).json({ code: "RECONSTRUCTION_VIDEO_INVALID",
          error: "El vídeo no se pudo verificar para reconstrucción. Graba a 1080p o menos, durante un máximo de tres minutos." });
        return;
      }
    }
    const uploaded = await supabaseStorageRequest(`/storage/v1/object/go-space-files/${objectPath}`,
      req.header("authorization"), { method: "POST", contentType: storedMime,
        body: storedBody, timeoutMs: 90_000 });
    if (!uploaded.ok) { fail(res, uploaded.status === 403 ? 403 : 502,
      uploaded.status === 403 ? "SPACE_FORBIDDEN" : "SPACE_UNAVAILABLE"); return; }
    const metadata = await supabaseRequest("/rest/v1/go_space_media", { method: "POST",
      headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ id: mediaId, space_id: spaceId, kind: format.kind, phase, object_path: objectPath,
        mime_type: storedMime, byte_size: storedBody.byteLength, metadata: { name, ...(usage ? { usage } : {}),
          ...(documentType ? { documentType } : {}),
          ...(needsPreparation ? { sourceBytes: body.length, sourceSha256, sourceMimeType: mime } : {}),
          ...(sourceDetails ?? {}),
          ...(captureDetails ?? (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
            ? { width, height } : {})),
          ...(!captureDetails && format.kind === "video" && Number.isSafeInteger(durationSeconds) && durationSeconds > 0
            ? { durationSeconds } : {}) } }),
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
    const linked = await request(req, `/rest/v1/go_space_reconstruction_jobs?${new URLSearchParams({
      space_id: `eq.${spaceId}`, or: `(source_media_id.eq.${mediaId},result_media_id.eq.${mediaId})`,
      select: "id", limit: "1" })}`);
    if (!linked.ok || !Array.isArray(linked.payload)) { fail(res, 502, "SPACE_UNAVAILABLE"); return; }
    if (linked.payload.length) { fail(res, 409, "SPACE_CHANGED"); return; }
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
