import type { Request, Response } from "express";
import { catalogEditorSnapshotSchema, catalogStructureScopeSchema, catalogHierarchyRequestSchema, validateCatalogEditorSave, type CatalogEditorSnapshot, type CatalogStructureScope } from "@workspace/api-zod";
import { bearerHeader, supabaseRequest } from "./supabase";
import { organizeCatalogHierarchy } from "./catalogAi";
import { catalogStructureEditorEnabled } from "./catalogStructureActivation";

export class CatalogEditorError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
/** Fixed RPC allowlist, user's JWT only. No service key, arbitrary table or SQL endpoint. */
async function rpc(req: Request, name: "read" | "save", input: object) {
  const response = await supabaseRequest(`/rest/v1/rpc/go_catalog_editor_${name}`, {
    method:"POST", headers:{...bearerHeader(req.header("authorization")),"Content-Type":"application/json"},body:JSON.stringify(input),
  });
  const result = await response.json() as any;
  if (!response.ok) {
    if (result?.code === "PGRST202" || result?.code === "42883")
      throw new CatalogEditorError("CATALOG_EDITOR_DEPENDENCY", "El editor necesita activar su persistencia central. El catálogo anterior sigue disponible.", 503);
    if (result?.code === "40001") throw new CatalogEditorError("CATALOG_STRUCTURE_STALE", "El catálogo cambió en otro dispositivo. Conserva tu borrador y vuelve a comprobarlo antes de guardar.",409);
    if (result?.code === "42501") throw new CatalogEditorError("CATALOG_SCOPE_DENIED","No tienes acceso a este catálogo.",403);
    if (result?.message === "CATALOG_REQUEST_REUSED") throw new CatalogEditorError("CATALOG_REQUEST_REUSED","La referencia de guardado ya se utilizó para otros cambios.",409);
    if (result?.message === "CATALOG_USE_TIMING_EDITOR") throw new CatalogEditorError("CATALOG_USE_TIMING_EDITOR","Este servicio tiene tiempos avanzados. Modifica su duración desde la configuración de tiempos existente; los cambios del borrador se conservan.",409);
    if (result?.message === "CATALOG_USE_SERVICE_REMOVAL_FLOW") throw new CatalogEditorError("CATALOG_USE_SERVICE_REMOVAL_FLOW","Retira este servicio mediante su flujo existente para comprobar las reservas y dependencias.",409);
    throw new CatalogEditorError("CATALOG_EDITOR_SAVE_FAILED","No se confirmó el guardado. Conserva tu borrador y reintenta de forma segura.",response.status===400?400:503);
  }
  return catalogEditorSnapshotSchema.parse(result);
}
export async function readCatalogEditor(req: Request, scope: CatalogStructureScope): Promise<CatalogEditorSnapshot> {
  const result = await rpc(req,"read",{p_scope:scope});
  if (JSON.stringify(result.scope)!==JSON.stringify(catalogStructureScopeSchema.parse(scope))) throw new CatalogEditorError("CATALOG_SCOPE_MISMATCH","El catálogo recibido no pertenece a esta empresa.",502);
  return result;
}
export async function catalogEditorAction(req: Request,res: Response,scope: CatalogStructureScope, action:"read"|"save"|"organize") {
  res.setHeader("Cache-Control","no-store");
  if (!catalogStructureEditorEnabled()) {
    res.status(503).json({code:"CATALOG_EDITOR_NOT_ACTIVE",error:"El editor de grupos aún no está activado. El catálogo actual sigue disponible."});
    return;
  }
  try {
    const snapshot=await readCatalogEditor(req,scope);
    if(scope.kind==="owner-document") {
      const services=res.locals.catalogDocument?.config?.services;
      if(!Array.isArray(services))throw new CatalogEditorError("CATALOG_LEGACY_ID_UNVERIFIED","No se pudo comprobar la identidad de los servicios antiguos. No se guardó nada.",409);
      // Check the exact existing JavaScript identity contract before trusting a SQL locale's lowercasing.
      // Never regenerate a different ID for a Unicode legacy name while editing its references.
      const expected=services.filter(row=>typeof row?.name==="string"&&row.name.trim()).map(row=>row.catalogId??scope.businessId+"_service_"+
        Array.from(String(row.name).normalize("NFKC").trim().toLowerCase()).map(char=>char.codePointAt(0)!.toString(16)).join("_"));
      const observed=snapshot.items.filter(item=>item.kind==="service");
      if(new Set(expected).size!==expected.length||expected.length!==observed.length||expected.some(id=>!observed.some(item=>item.id===id)))
        throw new CatalogEditorError("CATALOG_LEGACY_ID_UNVERIFIED","Hay una identidad antigua de servicio que requiere revisión antes de editar. Sus datos y reservas se conservan.",409);
    }
    if(action==="read"){res.json(snapshot);return;}
    if(action==="organize") {
      const input=catalogHierarchyRequestSchema.parse(req.body);
      if(input.catalogToken!==snapshot.catalogToken)throw new CatalogEditorError("CATALOG_ITEMS_STALE","El catálogo cambió antes de preparar la propuesta.",409);
      if(new Set(input.ids).size!==input.ids.length)throw Error("CATALOG_ITEM_DUPLICATE");
      const selected=input.ids.map(id=>snapshot.items.find(item=>item.id===id&&item.active));
      if(selected.some(item=>!item))throw new CatalogEditorError("CATALOG_ITEM_SCOPE","Una ficha ya no está disponible en esta empresa.",409);
      // Only canonical names/descriptions selected by the owner; no prices, staff, customer or booking data.
      const items=await organizeCatalogHierarchy(req.header("authorization"),selected.map(item=>({id:item!.id,name:item!.name,description:item!.description.slice(0,300)})),snapshot.activity,input.requestId);
      res.json({items});return;
    }
    // RPC checks durable replay before revision checks; a lost successful HTTP response is safely repeatable.
    const command=validateCatalogEditorSave(req.body,snapshot,false);
    for(const item of command.changes) for(const ref of item.photos) {
      if(snapshot.items.find(previous=>previous.id===item.id)?.photos.includes(ref))continue;
      const prefix=scope.kind==="owner-document"?`go-storage:owner/${scope.ownerUserId}/${scope.documentKey}/`:`go-storage:${scope.businessId}/`;
      if(!/^demo-catalog:[a-z0-9-]{1,64}$/.test(ref)&&(!ref.startsWith(prefix)||!/^[-a-f0-9]{36}\.(jpg|png)$/i.test(ref.slice(prefix.length))))
        throw new CatalogEditorError("CATALOG_PHOTO_SCOPE","Selecciona una fotografía de este establecimiento.");
    }
    const saved=await rpc(req,"save",{p_scope:scope,p_expected:command.expectedRevision,p_token:command.catalogToken,
      p_request:command.requestId,p_graph:command.graph,p_changes:command.changes});
    if(!saved.graph || saved.acknowledgement?.requestId!==command.requestId || saved.acknowledgement.revision!==command.expectedRevision+1
      ||saved.graph.revision<saved.acknowledgement.revision)throw new CatalogEditorError("CATALOG_SAVE_UNCONFIRMED","No se pudo confirmar la revisión guardada.",502);
    res.json(saved);
  } catch(error) {
    if(error instanceof CatalogEditorError)res.status(error.status).json({code:error.code,error:error.message});
    else if(error instanceof Error && "status" in error && "code" in error)res.status(Number(error.status)||503).json({code:error.code,error:error.message});
    else if(error instanceof Error && error.name==="ZodError")res.status(400).json({code:"CATALOG_EDITOR_INVALID",error:"Revisa los nombres, precios, duración y estructura antes de guardar."});
    else if(error instanceof Error && error.message==="CATALOG_STRUCTURE_STALE")res.status(409).json({code:error.message,error:"El catálogo cambió. Tu borrador se conserva; no se guardó nada."});
    else res.status(400).json({code:"CATALOG_EDITOR_INVALID",error:"No se confirmó la operación. Revisa las fichas y conserva tu borrador."});
  }
}
