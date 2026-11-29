import { Router, type IRouter } from "express";
import { createHash } from "node:crypto";
import { boardDocumentSchema } from "@workspace/api-zod";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest, supabaseStorageRequest } from "../lib/supabase";
import { prepareBoardCommand } from "../lib/boardCommands";

const router: IRouter = Router();
router.use(requireAdmin, requireAdminPermission("admin.access"));
router.use((req, res, next) => {
  if (req.header("x-go-context") !== "ADMIN") { res.status(403).json({ error: "Tableros solo está habilitado en ADMIN." }); return; }
  next();
});
async function reply(response: Response, res: import("express").Response) {
  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { code?: string };
    const status = detail.code === "40001" || response.status === 409 ? 409
      : response.status === 401 || response.status === 403 ? response.status : detail.code === "22023" ? 400 : 503;
    res.status(status).json({ code: status === 409 ? "BOARD_CONFLICT" : "BOARD_UNAVAILABLE",
      error: status === 409 ? "El tablero ha cambiado. Revisa la versión guardada antes de continuar." : "No se pudo guardar o consultar Tableros. Tus cambios locales se conservan." });
    return;
  }
  res.json(await response.json());
}
router.get("/", async (req, res) => {
  const offset = Math.max(0, Number(req.query.offset) || 0), search = String(req.query.search || "").slice(0, 160);
  const query = new URLSearchParams({ select: "id,version,document->name,document->description,document->archived,document->position,document->cover,document->origin,document->background",
    owner_user_id: `eq.${res.locals.adminUserId}`, order: "document->position.asc,id.asc", limit: "30", offset: String(offset) });
  query.set("deleted", "eq.false");
  if (search) query.set("document->>name", `ilike.*${search.replace(/[*%,()]/g, "")}*`);
  if (req.query.archived !== "all") query.set("document->>archived", `eq.${req.query.archived === "true"}`);
  await reply(await supabaseRequest(`/rest/v1/go_board_documents?${query}`, { headers: bearerHeader(req.header("authorization")) }), res);
});
router.get("/calendar", async (req, res) => {
  await reply(await supabaseRequest("/rest/v1/rpc/go_board_calendar", { method: "POST",
    headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
    body: JSON.stringify({ p_offset: Math.max(0, Math.trunc(Number(req.query.offset) || 0)) }) }), res);
});
router.post("/sync", async(req,res)=>{
  const known=req.body?.known;
  if(!known||typeof known!=="object"||Array.isArray(known)||JSON.stringify(known).length>200000
   ||Object.entries(known).some(([id,v])=>!/^[0-9a-f-]{36}$/i.test(id)||!Number.isInteger(v)||Number(v)<0)){
    res.status(400).json({error:"Inventario de versiones inválido."});return;
  }
  await reply(await supabaseRequest("/rest/v1/rpc/go_board_sync",{method:"POST",headers:{...bearerHeader(req.header("authorization")),"Content-Type":"application/json"},body:JSON.stringify({p_known:known})}),res);
});
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const rpc = (req: import("express").Request, name: string, body: unknown) => supabaseRequest(`/rest/v1/rpc/${name}`, {
  method: "POST", headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" }, body: JSON.stringify(body),
});
router.get("/preferences", async (req, res) => {
  await reply(await supabaseRequest(`/rest/v1/go_board_preferences?owner_user_id=eq.${res.locals.adminUserId}&select=revision,preferences&limit=1`, { headers: bearerHeader(req.header("authorization")) }), res);
});
router.get("/trash",async(req,res)=>{
  const q=new URLSearchParams({select:"id,version,document->name",owner_user_id:`eq.${res.locals.adminUserId}`,deleted:"eq.true",order:"updated_at.desc,id.asc",limit:"30",offset:String(Math.max(0,Math.trunc(Number(req.query.offset)||0)))});
  await reply(await supabaseRequest(`/rest/v1/go_board_documents?${q}`,{headers:bearerHeader(req.header("authorization"))}),res);
});
router.put("/preferences", async (req, res) => {
  const { revision, preferences } = req.body || {};
  if (!Number.isInteger(revision) || revision < 0 || typeof preferences?.grid !== "boolean" || !["false", "true", "all"].includes(preferences?.archive)) {
    res.status(400).json({ error: "Preferencias inválidas." }); return;
  }
  await reply(await rpc(req, "go_board_preferences_set", { p_expected: revision, p_preferences: { grid: preferences.grid, archive: preferences.archive } }), res);
});
router.get("/roadmap", async (req, res) => {
  await reply(await supabaseRequest("/rest/v1/go_board_roadmap_origins?select=id,parent_id,name,description,module,source_version&order=id&limit=1000", { headers: bearerHeader(req.header("authorization")) }), res);
});
router.post("/roadmap", async (req, res) => {
  if (req.body?.confirmed !== true || !Array.isArray(req.body?.ids) || !req.body.ids.length || req.body.ids.some((x: unknown) => typeof x !== "string" || x.length > 1000)) {
    res.status(400).json({ error: "Revisa y confirma los módulos del roadmap." }); return;
  }
  await reply(await rpc(req, "go_board_roadmap_create", { p_ids: [...new Set(req.body.ids)] }), res);
});
router.post("/import", async (req, res) => {
  const documents = Array.isArray(req.body?.documents) ? req.body.documents.map((d: unknown) => boardDocumentSchema.safeParse(d)) : [];
  if (req.body?.confirmed !== true || !documents.length || documents.some((p: ReturnType<typeof boardDocumentSchema.safeParse>) => !p.success || p.data.ownerUserId !== res.locals.adminUserId)) {
    res.status(400).json({ error: "Revisa y confirma la importación de tus tableros." }); return;
  }
  await reply(await rpc(req, "go_board_batch", { p_documents: documents.map((p: { data: unknown }) => p.data) }), res);
});
router.get("/media", async (req, res) => {
  const path = String(req.query.path || "");
  if (!new RegExp(`^${res.locals.adminUserId}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(jpeg|png|webp)$`, "i").test(path)) { res.status(400).json({ error: "Imagen no disponible." }); return; }
  const response = await supabaseStorageRequest(`/storage/v1/object/sign/go-board-media/${path}`, req.header("authorization"), {
    method: "POST", contentType: "application/json", body: Buffer.from(JSON.stringify({ expiresIn: 300 })),
  });
  if (!response.ok) { await reply(response, res); return; }
  const result = await response.json() as { signedURL?: string };
  if (!result.signedURL?.startsWith("/object/sign/go-board-media/")) { res.status(503).json({ error: "No se pudo abrir la imagen privada." }); return; }
  res.json({ url: `${process.env.SUPABASE_URL?.replace(/\/$/, "")}/storage/v1${result.signedURL}`, expiresIn: 300 });
});
router.post("/media", async (req, res) => {
  const { boardId, image } = req.body || {};
  const match = typeof image === "string" && image.length <= 900000 && /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!uuid(boardId) || !match) { res.status(400).json({ error: "Elige una imagen optimizada JPEG, PNG o WebP." }); return; }
  const bytes = Buffer.from(match[2], "base64"), mime = match[1];
  const valid = mime === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : mime === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid || bytes.length < 16) { res.status(400).json({ error: "El archivo no coincide con su formato de imagen." }); return; }
  const digest=createHash("sha256").update(bytes).digest("hex"),hex=digest.slice(0,32);
  const mediaId=`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  const path = `${res.locals.adminUserId}/${boardId}/${mediaId}.${mime}`;
  const response = await supabaseStorageRequest(`/storage/v1/object/go-board-media/${path}`, req.header("authorization"), { method: "POST", contentType: `image/${mime}`, body: bytes });
  if (!response.ok) {
    const error=await response.json().catch(()=>null) as {statusCode?:string|number;error?:string}|null;
    if(response.status!==409&&String(error?.statusCode)!=="409"&&error?.error!=="Duplicate"){res.status([401,403].includes(response.status)?response.status:503).json({error:"No se pudo guardar la imagen privada. La copia local se conserva."});return;}
    const existing=await supabaseStorageRequest(`/storage/v1/object/authenticated/go-board-media/${path}`,req.header("authorization"));
    if(!existing.ok||createHash("sha256").update(Buffer.from(await existing.arrayBuffer())).digest("hex")!==digest){res.status(409).json({error:"La referencia de la imagen requiere revisión; no se sobrescribió ningún archivo."});return;}
  }
  res.json({ reference: `go-board-media:${path}` });
});
router.get("/:id/history", async (req, res) => {
  if (!uuid(req.params.id)) { res.status(400).json({ error: "Tablero inválido." }); return; }
  const q = new URLSearchParams({ board_id: `eq.${req.params.id}`, owner_user_id: `eq.${res.locals.adminUserId}`,
    select: req.query.version ? "document,version,created_at,actor_user_id" : "version,created_at,actor_user_id", order: "version.desc", limit: "30", offset: String(Math.max(0, Math.trunc(Number(req.query.offset) || 0))) });
  if (req.query.version) q.set("version", `eq.${Math.max(1, Math.trunc(Number(req.query.version) || 1))}`);
  await reply(await supabaseRequest(`/rest/v1/go_board_history?${q}`, { headers: bearerHeader(req.header("authorization")) }), res);
});
router.post("/actions/prepare", async (req, res) => {
  if (req.body?.consent !== true || !uuid(req.body?.contextId)) { res.status(400).json({ error: "Autoriza el contexto del tablero seleccionado." }); return; }
  try {
    const get = async (id: string) => {
      const q=new URLSearchParams({select:"document",id:`eq.${id}`,owner_user_id:`eq.${res.locals.adminUserId}`,deleted:"eq.false",limit:"1"});
      const response=await supabaseRequest(`/rest/v1/go_board_documents?${q}`,{headers:bearerHeader(req.header("authorization"))});
      if(!response.ok)throw Error("No se pudo leer el tablero.");const rows=await response.json() as {document:unknown}[];
      return boardDocumentSchema.parse(rows[0]?.document);
    };
    await get(req.body.contextId);
    const prepared=await prepareBoardCommand(req.body.command,res.locals.adminUserId,get,new Date(),req.body.timeZone);
    await reply(await rpc(req,"go_board_proposal",{p_operation:"prepare",p_payload:{contextId:req.body.contextId,...prepared}}),res);
  } catch { res.status(400).json({ error: "No se pudo preparar el cambio. Revisa identidad, columna, posición, fecha y permisos. No se ha cambiado ninguna ficha." }); }
});
router.post("/actions/:operation", async (req,res)=>{
  const operation=String(req.params.operation);
  if(!["current","cancel","confirm"].includes(operation)||req.body?.consent!==true
    ||(operation==="current"&&!uuid(req.body.contextId))||(operation==="confirm"&&(!uuid(req.body.id)||req.body.confirmed!==true))){res.status(400).json({error:"Revisa y confirma la operación exacta."});return;}
  await reply(await rpc(req,"go_board_proposal",{p_operation:operation,p_payload:{contextId:req.body.contextId,id:req.body.id,confirmed:req.body.confirmed===true}}),res);
});
router.get("/:id", async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(String(req.params.id))) { res.status(400).json({ error: "Tablero inválido." }); return; }
  const query = new URLSearchParams({ select: "document", id: `eq.${req.params.id}`, owner_user_id: `eq.${res.locals.adminUserId}`, limit: "1" });
  if(req.query.includeRemoved!=="true")query.set("deleted", "eq.false");
  const response = await supabaseRequest(`/rest/v1/go_board_documents?${query}`, { headers: bearerHeader(req.header("authorization")) });
  if (!response.ok) { await reply(response, res); return; }
  const rows = await response.json() as { document: unknown }[];
  if (!rows.length) { res.status(404).json({ error: "Tablero no disponible." }); return; }
  res.json(rows[0].document);
});
router.put("/:id", async (req, res) => {
  const parsed = boardDocumentSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.id !== req.params.id || parsed.data.ownerUserId !== res.locals.adminUserId) {
    res.status(400).json({ error: "Datos de tablero inválidos." }); return;
  }
  await reply(await supabaseRequest("/rest/v1/rpc/go_board_save", { method: "POST",
    headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
    body: JSON.stringify({ p_document: parsed.data, p_expected: parsed.data.version }) }), res);
});
router.post("/transfer", async (req, res) => {
  const { source, target, task, column, sourceVersion, targetVersion, position } = req.body || {};
  if (![source, target, column].every(v => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v))
    || typeof task !== "string" || task.length > 160 || ![sourceVersion, targetVersion].every(v => Number.isInteger(v) && v > 0)
    || (position !== undefined && (!Number.isInteger(position) || position < 0))) {
    res.status(400).json({ error: "Traslado inválido." }); return;
  }
  await reply(await supabaseRequest("/rest/v1/rpc/go_board_move_task", { method: "POST",
    headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
    body: JSON.stringify({ p_source: source, p_target: target, p_task: task, p_column: column,
      p_source_version: sourceVersion, p_target_version: targetVersion, ...(position === undefined ? {} : { p_position: position }) }) }), res);
});
router.delete("/:id", async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(String(req.params.id)) || !Number.isInteger(Number(req.query.version)) || Number(req.query.version) < 1) {
    res.status(400).json({ error: "Tablero o versión inválidos." }); return;
  }
  if (req.header("x-go-confirm-delete") !== "yes") { res.status(400).json({ error: "Confirma la eliminación." }); return; }
  const response = await supabaseRequest("/rest/v1/rpc/go_board_delete", { method: "POST", headers: {
    ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
    body: JSON.stringify({ p_id: req.params.id, p_expected: Number(req.query.version) }) });
  if (!response.ok) { await reply(response, res); return; }
  res.json({ deleted: true, document: await response.json() });
});
export default router;
