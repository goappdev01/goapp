import { useEffect, useRef, useState } from "react";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import * as Haptics from "expo-haptics";
import type { CatalogStructure } from "@workspace/api-zod";
import { catalogStructureDrop, type StructureRect, type StructureDrop } from "@/data/catalogStructureDrag";
import { catalogDragScroll } from "@/data/catalogCategoryDraft";
import type { CatalogStructureDragBindings } from "./CatalogStructureGrid";

type Active={id:string;kind:StructureRect["kind"];rect:StructureRect;x:number;y:number;grabX:number;grabY:number;target:StructureDrop|null;hover:number};
export function useCatalogStructureDrag(graph:CatalogStructure|null,locked:boolean,onDrop:(kind:StructureRect["kind"],id:string,drop:StructureDrop)=>void,
  expand:(id:string)=>void,onError:(error:Error)=>void) {
  const root=useRef<ViewInstance>(null),viewport=useRef<ViewInstance>(null),scroll=useRef<ScrollViewInstance>(null);
  const view=useRef({top:0,height:0,offset:0,content:0}),origin=useRef({x:0,y:0});
  const nodes=useRef(new Map<string,{node:ViewInstance;kind:StructureRect["kind"]}>()),rects=useRef<StructureRect[]>([]);
  const active=useRef<Active|null>(null),live=useRef({graph,locked,onDrop,expand,onError});live.current={graph,locked,onDrop,expand,onError};
  const [drag,setDrag]=useState<Active|null>(null),mounted=useRef(true),suppress=useRef(0);
  const measure=()=>{
    root.current?.measureInWindow((x,y)=>{origin.current={x,y};});viewport.current?.measureInWindow((_x,y,_w,height)=>{Object.assign(view.current,{top:y,height});});
    for(const [id,entry]of nodes.current)entry.node.measureInWindow((x,y,width,height)=>{
      if(!mounted.current||nodes.current.get(id)!==entry)return;
      rects.current=rects.current.filter(r=>r.id!==id);
      if(width>0&&height>0)rects.current.push({id,kind:entry.kind,x,y,width,height});
    });
  };
  const move=(x:number,y:number)=>{
    const a=active.current,g=live.current.graph;if(!a||!g)return;
    const target=catalogStructureDrop(g,rects.current,a.kind,a.id,x,y);
    const next={...a,x,y,target,hover:target?.parentId!==a.target?.parentId?Date.now():a.hover};active.current=next;setDrag(next);
  };
  const end=(success:boolean)=>{
    const a=active.current;if(!a)return;active.current=null;setDrag(null);suppress.current=Date.now()+350;
    if(success&&a.target){try{live.current.onDrop(a.kind,a.id,a.target);void Haptics.selectionAsync().catch(()=>{});}catch(error){live.current.onError(error as Error);}}
    measure();
  };
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current=null;};},[]);
  useEffect(()=>{if(!drag)return;const timer=setInterval(()=>{
    const a=active.current;if(!a)return;const v=view.current,next=catalogDragScroll(a.y,v.top,v.height,v.offset,v.content);
    if(Math.abs(next-v.offset)>.1){v.offset=next;scroll.current?.scrollTo({y:next,animated:false});measure();move(a.x,a.y);}
    if(a.target?.parentId&&Date.now()-a.hover>650){live.current.expand(a.target.parentId);
      const parent=live.current.graph?.subgroups.find(s=>s.id===a.target?.parentId)?.groupId;if(parent)live.current.expand(parent);}
  },32);return()=>clearInterval(timer);},[!!drag]);
  const bindings:CatalogStructureDragBindings={
    start:(_kind,id,x,y)=>{if(live.current.locked||active.current)return;const rect=rects.current.find(r=>r.id===id);if(!rect){measure();return;}
      suppress.current=Date.now()+800;const next:Active={id,kind:rect.kind,rect,x,y,grabX:x-rect.x,grabY:Math.min(60,y-rect.y),target:null,hover:Date.now()};
      active.current=next;setDrag(next);void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});move(x,y);},move,end,
    register:(id,kind,node)=>{if(node)nodes.current.set(id,{kind,node});else{nodes.current.delete(id);rects.current=rects.current.filter(r=>r.id!==id);}},
    onLayout:measure,draggedId:drag?.id,beforeMembershipId:drag?.kind==="membership"?drag.target?.beforeId??undefined:undefined,
    emptySubgroupId:drag?.kind==="membership"&&drag.target&&!drag.target.beforeId?drag.target.parentId:undefined,
    beforeContainerId:drag&&drag.kind!=="membership"?drag.target?.beforeId??undefined:undefined,
  };
  return {root,viewport,scroll,view,origin,drag,bindings,measure,end,move,canPress:()=>!active.current&&Date.now()>suppress.current,
    scrollProps:{onScroll:(event:{nativeEvent:{contentOffset:{y:number}}})=>{view.current.offset=event.nativeEvent.contentOffset.y;if(active.current)measure();},
      onContentSizeChange:(_width:number,height:number)=>{view.current.content=height;measure();}}};
}
