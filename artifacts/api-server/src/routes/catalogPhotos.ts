import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { bearerHeader, supabaseRequest, supabaseStorageRequest } from "../lib/supabase";
import { CATALOG_PHOTO_BUCKET, cleanCatalogJpeg, catalogPhotoObjectPath, catalogPhotoReference } from "../lib/catalogPhotos";

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.use(async (req, res, next) => {
  const authorization = req.header("authorization");
  if (!authorization?.match(/^Bearer \S+$/)) { res.status(401).json({ error: "Inicia sesión." }); return; }
  try {
    const response = await supabaseRequest("/auth/v1/user", { headers: bearerHeader(authorization) });
    const user = await response.json() as { id?: unknown };
    if (!response.ok || typeof user.id !== "string" || !uuid.test(user.id)) {
      res.status(401).json({ error: "Sesión inválida." }); return;
    }
    res.locals.userId = user.id;
    next();
  } catch { res.status(503).json({ error: "No se pudo comprobar la sesión." }); }
});

async function ownsBusiness(req: Request, businessId: string, userId: string): Promise<boolean> {
  const query = new URLSearchParams({ id: `eq.${businessId}`, owner_id: `eq.${userId}`, verified: "eq.true", select: "id" });
  const response = await supabaseRequest(`/rest/v1/businesses?${query}`, { headers: bearerHeader(req.header("authorization")) });
  if (!response.ok) throw new Error("owner-check-unavailable");
  const rows = await response.json();
  return Array.isArray(rows) && rows.length === 1 && rows[0]?.id === businessId;
}

router.post("/businesses/:businessId", async (req, res) => {
  const businessId = req.params.businessId;
  if (!uuid.test(businessId)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  const { mime_type, content_base64 } = req.body ?? {};
  if (mime_type !== "image/jpeg" || typeof content_base64 !== "string" || content_base64.length > 360_000
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content_base64)) {
    res.status(400).json({ error: "Selecciona una fotografía JPEG válida de menos de 270 KB." }); return;
  }
  const content = cleanCatalogJpeg(Buffer.from(content_base64, "base64"));
  if (!content) { res.status(400).json({ error: "La fotografía no es válida o supera el tamaño permitido." }); return; }
  try {
    if (!await ownsBusiness(req, businessId, res.locals.userId)) { res.status(404).json({ error: "Empresa no disponible." }); return; }
    const photoId = randomUUID(), objectPath = `${businessId}/${photoId}.jpg`;
    const bytes = new Uint8Array(content.length);
    bytes.set(content);
    const response = await supabaseStorageRequest(`/storage/v1/object/${CATALOG_PHOTO_BUCKET}/${objectPath}`,
      req.header("authorization"), { method: "POST", contentType: "image/jpeg",
        body: bytes });
    if (!response.ok) { res.status(response.status === 403 ? 403 : 502).json({ error: "No se pudo guardar la fotografía." }); return; }
    res.status(201).json({ reference: catalogPhotoReference(businessId, photoId) });
  } catch { res.status(503).json({ error: "El almacenamiento de fotografías no está disponible." }); }
});

router.get("/signed-url", async (req, res) => {
  const reference = req.query.reference;
  const match = typeof reference === "string" ? /^catalog-photo:([0-9a-f-]+)\//i.exec(reference) : null;
  const path = match && catalogPhotoObjectPath(reference, match[1]);
  if (!path) { res.status(400).json({ error: "Fotografía inválida." }); return; }
  try {
    // Storage SELECT RLS grants access only to this company's owner or to a
    // photograph referenced by an active service of a published business.
    const response = await supabaseStorageRequest(`/storage/v1/object/sign/${CATALOG_PHOTO_BUCKET}/${path}`,
      req.header("authorization"), { method: "POST", contentType: "application/json",
        body: new TextEncoder().encode(JSON.stringify({ expiresIn: 300 })) });
    if (!response.ok) { res.status(response.status === 403 || response.status === 404 ? 404 : 502).json({ error: "Fotografía no disponible." }); return; }
    const result = await response.json() as { signedURL?: string; signedUrl?: string };
    const signed = result.signedURL ?? result.signedUrl;
    const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
    if (!base || typeof signed !== "string" || !signed.startsWith(`/object/sign/${CATALOG_PHOTO_BUCKET}/${path}?`)
      && !signed.startsWith(`/storage/v1/object/sign/${CATALOG_PHOTO_BUCKET}/${path}?`)) {
      res.status(502).json({ error: "La fotografía no pudo verificarse." }); return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ url: `${base}${signed.startsWith("/storage/v1/") ? "" : "/storage/v1"}${signed}` });
  } catch { res.status(503).json({ error: "La fotografía no está disponible." }); }
});

export default router;
