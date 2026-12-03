import { getAuthenticatedUserId, isCloudId, supabaseApiRequest } from "./booking";
import { projectAllowedFields } from "@workspace/api-zod";

export type CatalogImportCandidate = { name: string; price: number | null; duration: number | null; description: string; category?: string; variant?: string; needsReview?: boolean; kind?: "product" | "service" };
export type CatalogImportService = { name: string; price: number; duration: number; capacity: 1; description: string; kind?: "service" | "product"; category?: string; variant?: string; updateId?:string; updateName?:string;
  menuSectionOrder?:number; menuItemOrder?:number; menuSourceOrder?:number; categoryConfirmed?:boolean; organizeSuggestion?:boolean; expectedCategory?:string;
  expectedPrice?:number; expectedDescription?:string; expectedVariant?:string; menuMetadataOnly?:boolean; targetId?:string; manualCategoryReview?:boolean };
export type CatalogOwnerScope = { document: string; ownerUserId: string };
export type CatalogCategoryInput = { id: string; name: string; description?: string };
export type CatalogCategorySuggestion = { id: string; category: string };
export function catalogImportRoute(businessId: string, scope?: CatalogOwnerScope): string {
  if(scope) {
    if(scope.document!=="legacy"&&!isCloudId(scope.document)) throw new Error("Selecciona una empresa central válida.");
    return `/supabase/admin/business-documents/${scope.document}/catalog-import`;
  }
  return `/supabase/manage/businesses/${businessId}/catalog-import`;
}

async function identity(businessId: string, scope?: CatalogOwnerScope): Promise<string> {
  if (!scope && !isCloudId(businessId)) throw new Error("Selecciona una empresa real para importar.");
  const user = await getAuthenticatedUserId();
  if (!user) throw new Error("Inicia sesión para importar al catálogo de tu empresa.");
  if(scope && user!==scope.ownerUserId) throw new Error("La cuenta empresarial ha cambiado.");
  return user;
}

export async function extractPublicCatalog(businessId: string, url: string, scope?: CatalogOwnerScope): Promise<CatalogImportCandidate[]> {
  const user = await identity(businessId,scope);
  const result = await supabaseApiRequest<{ ok: boolean; services: CatalogImportCandidate[] }>(
    `${catalogImportRoute(businessId,scope)}/extract`,
    { method: "POST", body: JSON.stringify({ source: "url", url }) }, true, user);
  if (result?.ok !== true || !Array.isArray(result.services)) throw new Error("No se pudo comprobar la extracción del catálogo.");
  return result.services;
}

export async function catalogImportCapabilities(businessId: string, scope?: CatalogOwnerScope, aiOnly = false): Promise<{ url: boolean; image: boolean; pdf: boolean; goAi: boolean;goAiReason?:"account"|"budget"|"disabled"|"unavailable" }> {
  const user = await identity(businessId,scope);
  return supabaseApiRequest(`${catalogImportRoute(businessId,scope)}/capabilities${aiOnly?"?aiOnly=true":""}`, {}, true, user);
}

export async function extractCatalogFile(businessId: string, source: "image" | "pdf", mime: string, content_base64: string, scope?: CatalogOwnerScope): Promise<CatalogImportCandidate[]> {
  const user = await identity(businessId,scope);
  const result = await supabaseApiRequest<{ ok: boolean; services: CatalogImportCandidate[] }>(
    `${catalogImportRoute(businessId,scope)}/extract`,
    { method: "POST", body: JSON.stringify({ source, mime, content_base64 }) }, true, user);
  if (result?.ok !== true || !Array.isArray(result.services)) throw new Error("No se pudo comprobar la lectura del documento.");
  return result.services;
}

/** Explicit, scoped interpretation through the existing central GO provider and cumulative ledger. */
export async function interpretCatalogWithGoAi(businessId: string, text: string,
  file: { source: "image" | "pdf"; mime: string; content_base64: string } | null,
  consent: boolean, scope?: CatalogOwnerScope, requestId?: string, url?: string): Promise<CatalogImportCandidate[]> {
  const user = await identity(businessId,scope);
  if (!consent) throw new Error("Autoriza el envío a GO IA para interpretar este catálogo.");
  const message = text.trim();
  if (!message && !file && !url) throw new Error("Escribe el catálogo o selecciona una fotografía, PDF o enlace público.");
  if (message.length > 4000) throw new Error("El texto supera el límite de 4000 caracteres.");
  const capabilities = await catalogImportCapabilities(businessId,scope,true);
  if (!capabilities.goAi) throw new Error("La interpretación de catálogos con GO IA aún no está disponible. No se ha enviado nada.");
  const result = await supabaseApiRequest<{ ok: boolean; services: CatalogImportCandidate[] }>(
    `${catalogImportRoute(businessId,scope)}/ai/interpret`,
    { method: "POST", body: JSON.stringify({ text: message, ...(file ? projectAllowedFields(file,["source","mime","content_base64"]) : {}), ...(url ? {url} : {}), consent: true, ...(requestId ? {requestId} : {}) }) }, true, user);
  if (result?.ok !== true || !Array.isArray(result.services)) throw new Error("GO IA no ha devuelto un catálogo revisable. No se guardó nada.");
  return result.services;
}

/** Sends only selected product names/descriptions for an editable, non-writing category proposal. */
export async function organizeCatalogCategories(businessId:string, items:CatalogCategoryInput[], consent:boolean,
  scope?:CatalogOwnerScope, requestId?:string):Promise<CatalogCategorySuggestion[]> {
  const user=await identity(businessId,scope);
  if(!consent)throw new Error("Autoriza el envío a GO IA antes de proponer categorías.");
  if(!Array.isArray(items)||items.length<1||items.length>40||new Set(items.map(item=>item.id)).size!==items.length)
    throw new Error("Selecciona hasta 40 productos distintos para organizarlos.");
  const id=requestId??"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);});
  const result=await supabaseApiRequest<{ok:boolean;items:CatalogCategorySuggestion[]}>(
    `${catalogImportRoute(businessId,scope)}/ai/organize`,
    {method:"POST",body:JSON.stringify({consent:true,requestId:id,items})},true,user);
  if(result?.ok!==true||!Array.isArray(result.items)||result.items.length!==items.length)
    throw new Error("GO IA no devolvió una categoría revisable para cada producto.");
  const expected=new Set(items.map(item=>item.id)),seen=new Set<string>();
  for(const row of result.items){
    if(!row||typeof row.id!=="string"||!expected.has(row.id)||seen.has(row.id)||typeof row.category!=="string"||!row.category.trim()||row.category.length>80)
      throw new Error("La propuesta de categorías no es válida. No se guardó nada.");
    seen.add(row.id);
  }
  return result.items.map(row=>({id:row.id,category:row.category.trim()}));
}

export type CatalogImportUsage = { days: { day: string; method: "direct" | "ocr" | "mixed" | "pdf"; outcome: "success" | "insufficient" | "error"; count: number }[];
  aiAvailable: boolean; aiCalls: number|null; inputTokens: number|null; outputTokens: number|null; estimatedCostEur: number | null };

export async function getCatalogImportUsage(): Promise<CatalogImportUsage> {
  const user = await getAuthenticatedUserId();
  if (!user) throw new Error("Inicia sesión como ADMIN.");
  return supabaseApiRequest<CatalogImportUsage>("/supabase/admin/catalog-import/usage", {}, true, user);
}

export async function confirmCatalogImport(businessId: string, services: CatalogImportService[]): Promise<{ imported: number; updated?:number; services: CatalogImportService[] }> {
  const user = await identity(businessId);
  const result = await supabaseApiRequest<{ imported: number; updated?:number; services: CatalogImportService[] }>(
    `/supabase/manage/businesses/${businessId}/catalog-import/confirm`,
    { method: "POST", body: JSON.stringify({ services }) }, true, user);
  if (!Number.isInteger(result?.imported) || !Array.isArray(result?.services)) throw new Error("No se confirmó la importación. Comprueba el catálogo antes de repetirla.");
  return result;
}
