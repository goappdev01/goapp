import type { IRouter, RequestHandler } from "express";
import { bearerHeader, supabaseRequest } from "../lib/supabase";
import { registerOwnerCatalog } from "./ownerCatalog";

const documentKey = /^(catalog|legacy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Registered behind requireAdmin; owner membership is checked on every request and again by RLS. */
export function registerAdminBusinessDocuments(router: IRouter) {
  const owner: RequestHandler = (_req, res, next) => {
    if (res.locals.adminLevel !== "owner") { res.status(403).json({ error: "Se requiere el propietario autorizado." }); return; }
    next();
  };
  registerOwnerCatalog(router,owner);
  router.get("/business-documents/:document", owner, async (req, res) => {
    const document = String(req.params.document);
    if (!documentKey.test(document)) { res.status(400).json({ error: "Documento de empresa no válido." }); return; }
    try {
      const query = new URLSearchParams({ owner_id: `eq.${res.locals.adminUserId}`, document_key: `eq.${document.toLowerCase()}`,
        select: "revision,payload", limit: "1" });
      const response = await supabaseRequest(`/rest/v1/go_owner_business_documents?${query}`, { headers: bearerHeader(req.header("authorization")) });
      if (!response.ok) throw Error("Business document unavailable");
      const rows = await response.json() as { revision: number; payload: unknown }[];
      if (!Array.isArray(rows) || rows.length > 1) throw Error("Invalid document response");
      res.json(rows[0] ?? { revision: 0, payload: null });
    } catch { res.status(503).json({ error: "No se pudo recuperar la empresa central. No se ha reemplazado su configuración." }); }
  });
  router.put("/business-documents/:document", owner, async (req, res) => {
    const document = String(req.params.document), input = req.body as { payload?: unknown; expectedRevision?: number } | undefined;
    if (!documentKey.test(document) || !Number.isSafeInteger(input?.expectedRevision) || Number(input?.expectedRevision) < 0
      || !input?.payload || typeof input.payload !== "object" || Array.isArray(input.payload)) {
      res.status(400).json({ error: "Configuración de empresa no válida." }); return;
    }
    try {
      const response = await supabaseRequest("/rest/v1/rpc/go_owner_business_save", { method: "POST",
        headers: { ...bearerHeader(req.header("authorization")), "Content-Type": "application/json" },
        body: JSON.stringify({ p_document: document.toLowerCase(), p_expected: input.expectedRevision, p_payload: input.payload }) });
      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { code?: string };
        res.status(error.code === "40001" ? 409 : error.code === "22023" ? 400 : error.code === "42501" ? 403 : 503).json({
          error: error.code === "40001" ? "La empresa ha cambiado en otro dispositivo. Vuelve a abrirla antes de guardar. Tus datos no se han sobrescrito."
            : "No se pudo guardar la configuración central de la empresa.", code: error.code === "40001" ? "BUSINESS_DOCUMENT_CONFLICT" : "BUSINESS_DOCUMENT_SAVE_FAILED" });
        return;
      }
      const revision = await response.json();
      if (revision !== Number(input.expectedRevision) + 1) throw Error("Invalid revision acknowledgement");
      res.json({ revision, payload: input.payload });
    } catch { res.status(503).json({ error: "No se pudo confirmar el guardado central. Conserva los cambios y reintenta." }); }
  });
}
