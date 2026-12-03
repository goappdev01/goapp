import type { CatalogStructure } from "@workspace/api-zod";
import { catalogProductDrop, type CatalogRect, type CatalogTargetRect } from "./catalogCategoryDraft";
export type StructureRect=CatalogRect&{id:string;kind:"group"|"subgroup"|"membership"};
export type StructureDrop={parentId:string;beforeId:string|null};
/** Absolute measured geometry, not indices or guessed row heights. */
export function catalogStructureDrop(graph:CatalogStructure,rects:readonly StructureRect[],kind:StructureRect["kind"],id:string,x:number,y:number):StructureDrop|null {
  const inside=(r:StructureRect)=>x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.height;
  if(kind==="group") {
    const groups=rects.filter(r=>r.kind==="group").sort((a,b)=>a.y-b.y);
    if(!groups.some(r=>x>=r.x&&x<=r.x+r.width)||!groups.some(r=>y>=r.y-20&&y<=r.y+r.height+20))return null;
    return {parentId:"",beforeId:groups.filter(r=>r.id!==id).find(r=>y<r.y+r.height/2)?.id??null};
  }
  if(kind==="subgroup") {
    const parent=rects.find(r=>r.kind==="group"&&inside(r));if(!parent)return null;
    const allowed=new Set(graph.subgroups.filter(row=>row.groupId===parent.id&&row.id!==id).map(row=>row.id));
    const before=rects.filter(r=>r.kind==="subgroup"&&allowed.has(r.id)).sort((a,b)=>a.y-b.y).find(r=>y<r.y+r.height/2)?.id??null;
    return {parentId:parent.id,beforeId:before};
  }
  const mapped=rects.flatMap<CatalogTargetRect>(r=>r.kind==="subgroup"?[{...r,kind:"category" as const,categoryId:r.id}]
    :r.kind==="membership"?[{...r,kind:"product" as const,categoryId:graph.memberships.find(m=>m.id===r.id)?.subgroupId??""}]:[]);
  const result=catalogProductDrop(mapped,x,y,id);
  if(result)return{parentId:result.categoryId,beforeId:result.beforeId};
  const group=rects.find(r=>r.kind==="group"&&inside(r));
  const subgroup=group&&graph.subgroups.filter(row=>row.groupId===group.id&&!row.archived).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))[0];
  return subgroup?{parentId:subgroup.id,beforeId:null}:null;
}
