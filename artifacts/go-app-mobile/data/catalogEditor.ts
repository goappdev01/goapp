import { catalogEditorSnapshotSchema, catalogStructureScopeSchema, catalogHierarchyProposalSchema, validateCatalogEditorSave, type CatalogEditorSave,
  type CatalogEditorSnapshot, type CatalogStructureScope } from "@workspace/api-zod";
import { getAuthenticatedUserId, supabaseApiRequest } from "./booking";

export function catalogEditorRoute(scope:CatalogStructureScope) {
  return scope.kind==="owner-document"?`/supabase/admin/business-documents/${scope.documentKey}/catalog-editor`
    :`/supabase/manage/businesses/${scope.businessId}/catalog-editor`;
}
export function createCatalogEditorRepository(scope:CatalogStructureScope, account:string) {
  scope=catalogStructureScopeSchema.parse(scope);
  const identity=async()=>{if(await getAuthenticatedUserId()!==account || scope.kind==="owner-document"&&scope.ownerUserId!==account)
    throw Error("La cuenta cambió. Vuelve a abrir el catálogo de tu empresa.");};
  const read=async()=>{
    await identity();const result=catalogEditorSnapshotSchema.parse(await supabaseApiRequest(catalogEditorRoute(scope),{},true,account));await identity();
    if(JSON.stringify(result.scope)!==JSON.stringify(scope))throw Error("El catálogo recibido pertenece a otra empresa.");
    return result;
  };
  return {read,save:async(snapshot:CatalogEditorSnapshot,command:CatalogEditorSave)=>{
    await identity();validateCatalogEditorSave(command,snapshot);
    const saved=catalogEditorSnapshotSchema.parse(await supabaseApiRequest(catalogEditorRoute(scope)+"/save",{method:"POST",body:JSON.stringify(command)},true,account));
    await identity();
    if(JSON.stringify(saved.scope)!==JSON.stringify(scope)||saved.acknowledgement?.requestId!==command.requestId
      ||saved.acknowledgement.revision!==command.expectedRevision+1||!saved.graph||saved.graph.revision<saved.acknowledgement.revision)throw Error("No se confirmó la revisión guardada.");
    return saved;
  },organize:async(snapshot:CatalogEditorSnapshot,ids:string[],requestId:string)=>{
    await identity();
    const result=catalogHierarchyProposalSchema.parse(await supabaseApiRequest(catalogEditorRoute(scope)+"/organize",{
      method:"POST",body:JSON.stringify({consent:true,ids,requestId,catalogToken:snapshot.catalogToken}),
    },true,account));await identity();return result.items;
  }};
}
