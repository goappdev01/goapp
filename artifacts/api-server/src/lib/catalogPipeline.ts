import type { Request, Response } from "express";
import { CatalogImportError } from "./catalogImport";
import { catalogAiStatus, interpretCatalog } from "./catalogAi";
import { randomUUID } from "node:crypto";

const reads = new Map<string, number>();
/** Shared transport for verified businesses and private owner documents. Caller authorization is checked before entry. */
export async function catalogCapabilities(authorization?: string, aiOnly=false) {
  const ai=await catalogAiStatus(authorization);
  return {url:false,image:false,pdf:false,goAi:ai.available,...(ai.reason?{goAiReason:ai.reason}:{})};
}
export async function catalogExtraction(req: Request, res: Response, userId: string, ai = false) {
  res.setHeader("Cache-Control", "no-store");
  if(!ai){res.status(410).json({code:"CATALOG_READER_RETIRED",error:"Abre GO IA para interpretar el catálogo. No se ha procesado ni guardado nada."});return;}
  const requestId = randomUUID();
  res.setHeader("X-Go-Catalog-Request", requestId);
  const now = Date.now();
  for (const [id, at] of reads) if (now-at > 60_000) reads.delete(id);
  if (now-(reads.get(userId) ?? 0)<3000) { res.status(429).json({error:"Espera unos segundos antes de otra lectura."}); return; }
  reads.set(userId, now);
  try {
    const body = req.body ?? {};
    let services, method;
    services = await interpretCatalog(req.header("authorization"), body); method = "ai";
    if (!services.length) throw new CatalogImportError("CATALOG_NO_PRICED_ROWS", "No se encontraron entradas fiables. Revisa la fuente o utiliza la introducción manual; no se guardó nada.");
    if (services.length>40) throw new CatalogImportError("CATALOG_TOO_MANY_ROWS", "Divide el catálogo en secciones de hasta 40 entradas para revisarlo completo.");
    res.json({ok:true,services:services.map(row=>({...row,...(res.locals.catalogKind ? {kind:res.locals.catalogKind} : {})})),method});
  } catch(error) {
    const known = error as { code?: string; message?: string; status?: number };
    const expected = error instanceof CatalogImportError || !!(known.status && known.code);
    const code = expected ? known.code : "CATALOG_UNEXPECTED_ERROR";
    const source = ["image", "pdf", "url"].includes(req.body?.source) ? req.body.source : ai ? "ai" : "unknown";
    console.warn("[catalog-import]", { requestId, source, code,
      errorType: error instanceof Error ? error.name : "Unknown" });
    res.status(known.status ?? (!expected ? 500 : /INVALID|PRIVATE/.test(code ?? "") ? 400 : code === "CATALOG_BUSY" ? 429 : 422))
      .json({ code, requestId, error: expected ? known.message
        : "El servidor no pudo completar la lectura. Conserva el código del error para revisar el registro; no se guardó nada." });
  }
}
