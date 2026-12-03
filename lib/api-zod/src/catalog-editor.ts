import { z } from "zod";
import { catalogStructureSchema, catalogStructureScopeSchema, validateCatalogStructure, type CatalogStructure, type CatalogStructureScope } from "./catalog-structure";

/** Editable projection, not a second catalogue. Extra canonical timing/resource fields stay in their source. */
export const catalogEditorItemSchema = z.object({
  id: z.string().min(1).max(1024), kind: z.enum(["product", "service"]),
  name: z.string().trim().min(1).max(120), description: z.string().max(1000),
  price: z.number().finite().min(0).max(100000).nullable(), currency: z.string().regex(/^[A-Z]{3}$/),
  duration: z.number().int().min(0).max(1440), active: z.boolean(),
  private:z.boolean(),
  photos: z.array(z.string().min(1).max(2048)).max(12),
}).strict().superRefine((item, ctx) => {
  if (item.kind === "product" ? item.duration !== 0 : item.duration < 1)
    ctx.addIssue({ code: "custom", path: ["duration"], message: "Los productos no requieren duración; los servicios sí." });
  if (new Set(item.photos).size !== item.photos.length) ctx.addIssue({code:"custom",path:["photos"],message:"Fotografías repetidas"});
});
export type CatalogEditorItem = z.infer<typeof catalogEditorItemSchema>;
export const catalogEditorSnapshotSchema = z.object({
  graph: catalogStructureSchema.nullable(), scope: catalogStructureScopeSchema,
  catalogToken: z.string().regex(/^[a-f0-9]{32}$/), items: z.array(catalogEditorItemSchema).max(2000),
  activity: z.object({ sector: z.string(), activity: z.string() }).strict(),
  initialLayout: z.array(z.object({itemId:z.string(),sourceServiceId:z.string().optional(),category:z.string().max(120),
    groupOrder:z.number().int().min(0).optional(),categoryOrder:z.number().int().min(0).optional(),itemOrder:z.number().int().min(0).optional()}).strict()).max(20000).optional(),
  ruleReferences:z.object({staff:z.array(z.object({id:z.string().uuid(),name:z.string().max(120)}).strict()).max(2000),
    availabilityWindows:z.array(z.object({id:z.string().uuid(),weekday:z.number().int().min(0).max(6),startTime:z.string(),endTime:z.string(),staffId:z.string().uuid().nullable()}).strict()).max(5000)}).strict().optional(),
  capabilities: z.object({ edit: z.boolean(), operationalRules: z.boolean() }).strict(),
  acknowledgement:z.object({requestId:z.string().uuid(),revision:z.number().int().min(1)}).strict().optional(),
}).strict();
export type CatalogEditorSnapshot = z.infer<typeof catalogEditorSnapshotSchema>;
export const catalogEditorSaveSchema = z.object({
  expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  catalogToken: z.string().regex(/^[a-f0-9]{32}$/), requestId: z.string().uuid(),
  graph: catalogStructureSchema, changes: z.array(catalogEditorItemSchema).max(500),
}).strict();
export type CatalogEditorSave = z.infer<typeof catalogEditorSaveSchema>;
export const catalogHierarchyProposalSchema = z.object({ items: z.array(z.object({
  id: z.string().min(1).max(1024), group: z.string().trim().min(1).max(120), subgroup: z.string().trim().min(1).max(120),
}).strict()).max(2000) }).strict();
export type CatalogHierarchyProposal = z.infer<typeof catalogHierarchyProposalSchema>["items"];
export const catalogHierarchyRequestSchema = z.object({consent:z.literal(true),requestId:z.string().uuid(),catalogToken:z.string().regex(/^[a-f0-9]{32}$/),
  ids:z.array(z.string().min(1).max(1024)).min(1).max(40)}).strict();

export function validateCatalogEditorSave(input: unknown, snapshot: CatalogEditorSnapshot, enforceFresh = true): CatalogEditorSave {
  const command = catalogEditorSaveSchema.parse(input);
  if (!snapshot.capabilities.edit) throw Error("CATALOG_EDITOR_READ_ONLY");
  if(JSON.stringify(command.graph.scope)!==JSON.stringify(catalogStructureScopeSchema.parse(snapshot.scope)))throw Error("CATALOG_SCOPE_MISMATCH");
  if (enforceFresh && (command.expectedRevision !== (snapshot.graph?.revision ?? 0) || command.catalogToken !== snapshot.catalogToken))
    throw Error("CATALOG_STRUCTURE_STALE");
  if (command.graph.revision !== command.expectedRevision) throw Error("CATALOG_STRUCTURE_STALE");
  if (new Set(command.changes.map(item=>item.id)).size !== command.changes.length) throw Error("CATALOG_ITEM_DUPLICATE");
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  for (const item of command.changes) {
    if(item.price===null)throw Error("CATALOG_PRICE_REVIEW_REQUIRED");
    if(snapshot.scope.kind==="owner-document"&&!item.private)throw Error("CATALOG_OWNER_DOCUMENT_PRIVATE");
    const previous = items.get(item.id);
    if (enforceFresh && previous && (item.kind !== previous.kind || item.currency !== previous.currency)) throw Error("CATALOG_ITEM_KIND_IMMUTABLE");
    items.set(item.id, item);
  }
  // The HTTP server may defer current-reference validation to the atomic RPC so that
  // a durable replay can be confirmed even if the catalogue changed after the first commit.
  if(enforceFresh)validateCatalogStructure(command.graph, snapshot.scope, [...items.values()].map(item => ({
    id: item.id, businessId: snapshot.scope.businessId, kind: item.kind, currency: item.currency,
  })));
  // Owner documents are planning-only. Real business conditions are accepted
  // only when the server advertises the booking bridge capability; the SQL RPC
  // still validates every resource reference and the canonical quote rechecks it.
  if (!snapshot.capabilities.operationalRules && [...command.graph.groups,...command.graph.subgroups,...command.graph.memberships]
    .some(node => node.restrictions && Object.keys(node.restrictions).length || "priceOverride" in node && node.priceOverride))
    throw Error("CATALOG_OPERATIONAL_RULES_NOT_ACTIVE");
  return command;
}

/** Initial projection is a draft. Reading never creates structures or changes old category metadata. */
export function initialCatalogStructure(scope: CatalogStructureScope, items: readonly CatalogEditorItem[], nextId: () => string, layout:CatalogEditorSnapshot["initialLayout"]=[]): CatalogStructure {
  const graph:CatalogStructure={version:1,revision:0,scope,groups:[],subgroups:[],memberships:[]};
  const byId=new Map(items.map(item=>[item.id,item]));
  const rows:NonNullable<CatalogEditorSnapshot["initialLayout"]>=[...(layout??[]),...items.filter(item=>item.active&&!layout?.some(row=>row.itemId===item.id)).map(item=>({itemId:item.id,category:""}))];
  rows.sort((a,b)=>(a.groupOrder??Number.MAX_SAFE_INTEGER)-(b.groupOrder??Number.MAX_SAFE_INTEGER)
    ||(a.categoryOrder??Number.MAX_SAFE_INTEGER)-(b.categoryOrder??Number.MAX_SAFE_INTEGER)||(a.itemOrder??Number.MAX_SAFE_INTEGER)-(b.itemOrder??Number.MAX_SAFE_INTEGER));
  for(const row of rows){
    const item=byId.get(row.itemId);if(!item?.active)continue;
    const origin="sourceServiceId" in row&&row.sourceServiceId?byId.get(row.sourceServiceId):undefined;
    if("sourceServiceId" in row&&row.sourceServiceId&&origin?.kind!=="service")throw Error("CATALOG_GROUP_ORIGIN_INVALID");
    const headings=row.category.split(" › ");
    const groupName=origin?.name??(headings.length===2&&headings.every(v=>v.trim())?headings[0].trim():"Catálogo");
    let group=graph.groups.find(g=>g.originServiceId===origin?.id&&g.name===groupName);
    if(!group){group={id:nextId(),name:groupName,order:graph.groups.length,archived:false,...(origin?{originServiceId:origin.id}:{})};graph.groups.push(group);}
    const name=(headings.length===2?headings[1]:row.category).trim()||"Sin agrupar";let subgroup=graph.subgroups.find(s=>s.groupId===group!.id&&s.name===name);
    if(!subgroup){subgroup={id:nextId(),groupId:group.id,name,order:graph.subgroups.filter(s=>s.groupId===group!.id).length,archived:false};graph.subgroups.push(subgroup);}
    if(!graph.memberships.some(m=>m.subgroupId===subgroup!.id&&m.itemId===item.id))graph.memberships.push({id:nextId(),itemId:item.id,subgroupId:subgroup.id,order:graph.memberships.filter(m=>m.subgroupId===subgroup!.id).length,archived:false});
  }
  return graph;
}

/** Newly imported identities join their explicit headings without replacing any reviewed/manual placement. Read-only draft until Save. */
export function reconcileCatalogImports(graph:CatalogStructure,items:readonly CatalogEditorItem[],nextId:()=>string,layout:CatalogEditorSnapshot["initialLayout"]=[]):CatalogStructure {
  const missing=new Set(items.filter(item=>item.active&&!graph.memberships.some(m=>m.itemId===item.id)).map(item=>item.id));
  if(!missing.size)return graph;
  const incoming=initialCatalogStructure(graph.scope,items,nextId,(layout??[]).filter(row=>missing.has(row.itemId)));
  const groups=[...graph.groups],subgroups=[...graph.subgroups],memberships=[...graph.memberships];
  for(const member of incoming.memberships.filter(m=>missing.has(m.itemId))){
    const fromSub=incoming.subgroups.find(s=>s.id===member.subgroupId)!,fromGroup=incoming.groups.find(g=>g.id===fromSub.groupId)!;
    let group=groups.find(g=>!g.archived&&(fromGroup.originServiceId?g.originServiceId===fromGroup.originServiceId:!g.originServiceId&&g.name===fromGroup.name));
    if(!group){group={...fromGroup,order:groups.length};groups.push(group);}
    let sub=subgroups.find(s=>!s.archived&&s.groupId===group!.id&&s.name===fromSub.name);
    if(!sub){sub={...fromSub,groupId:group.id,order:subgroups.filter(s=>s.groupId===group!.id).length};subgroups.push(sub);}
    memberships.push({...member,subgroupId:sub.id,order:memberships.filter(m=>!m.archived&&m.subgroupId===sub!.id).length});
  }
  return {...graph,groups,subgroups,memberships};
}

/** An explicit reviewed proposal changes placements only; canonical data and archived history survive. */
export function applyCatalogHierarchyProposal(graph: CatalogStructure, proposed: CatalogHierarchyProposal, nextId: () => string): CatalogStructure {
  catalogHierarchyProposalSchema.parse({items:proposed});
  const activeItems = new Set(graph.memberships.filter(m=>!m.archived).map(m=>m.itemId));
  if (new Set(proposed.map(row=>row.id)).size !== proposed.length || proposed.some(row=>!activeItems.has(row.id))
    || proposed.length !== activeItems.size) throw Error("CATALOG_AI_ITEM_SET_CHANGED");
  // Reuse containers by exact parent/name, never merge distinct user containers silently.
  const groups = graph.groups.map(row=>({...row})), subgroups=graph.subgroups.map(row=>({...row}));
  let memberships = graph.memberships.map(row=>({...row,archived:activeItems.has(row.itemId)?true:row.archived}));
  const groupOrder = new Map<string,number>(), subgroupOrder = new Map<string,number>();
  for (const row of proposed) {
    let group=groups.find(g=>!g.archived && g.name===row.group);
    if(!group){group={id:nextId(),name:row.group,order:groups.length,archived:false};groups.push(group);}
    if(!groupOrder.has(group.id))groupOrder.set(group.id,groupOrder.size);
    let subgroup=subgroups.find(g=>!g.archived && g.groupId===group!.id && g.name===row.subgroup);
    if(!subgroup){subgroup={id:nextId(),groupId:group.id,name:row.subgroup,order:subgroups.length,archived:false};subgroups.push(subgroup);}
    if(!subgroupOrder.has(subgroup.id))subgroupOrder.set(subgroup.id,subgroupOrder.size);
    const previous=memberships.find(m=>m.itemId===row.id && m.subgroupId===subgroup!.id);
    const member=previous??{id:nextId(),itemId:row.id,subgroupId:subgroup.id,order:0,archived:false};
    const next={...member,archived:false,order:memberships.filter(m=>!m.archived && m.subgroupId===subgroup!.id).length};
    memberships=previous?memberships.map(m=>m.id===previous.id?next:m):[...memberships,next];
  }
  return {...graph,groups:groups.map(g=>({...g,order:groupOrder.get(g.id)??groupOrder.size+g.order})),
    subgroups:subgroups.map(g=>({...g,order:subgroupOrder.get(g.id)??subgroupOrder.size+g.order})),memberships};
}
