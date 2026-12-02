import React, { useEffect, useMemo, useRef } from "react";
import { AppState } from "react-native";
import { CentralAssistant } from "./CentralAssistant";
import { centralNoteSession } from "@/lib/centralNoteActions";
import { centralShoppingSession } from "@/lib/centralShoppingActions";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { TaskScope } from "@/lib/goTaskReminders";
import type { ShoppingOperation } from "@/lib/shoppingNote";

type Target = {kind:"notes";id?:string;onSaved:(row:GoEntry)=>void} | {kind:"shopping";id:string;read:()=>GoEntry|null;
  save:(operation:Extract<ShoppingOperation,{type:"command"}>)=>Promise<GoEntry>};

export function CentralPersonalActions({scope,target,authorized,handedness,onClose}: {
  scope:TaskScope;target:Target;authorized:()=>boolean;handedness:"left"|"right";onClose:()=>void;
}) {
  const listenRequest=useRef(Date.now()).current;
  const key=`${scope.userId}:${scope.context}:${target.kind}:${target.id??"new"}`;
  const latest=useRef({target,authorized,key});latest.current={target,authorized,key};
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const run=useMemo(()=>{
    const active=()=>mounted.current&&latest.current.key===key&&AppState.currentState==="active"&&latest.current.authorized();
    if(target.kind==="notes")return centralNoteSession(scope,active,target.id,row=>{
      if(active()&&latest.current.target.kind==="notes")latest.current.target.onSaved(row);
    });
    return centralShoppingSession(()=>{
      const current=latest.current.target;
      if(!active()||current.kind!=="shopping")return null;
      const row=current.read();return row?.id===current.id?row:null;
    },async operation=>{
      const current=latest.current.target;
      if(!active()||current.kind!=="shopping")throw Error("La lista o la cuenta ha cambiado.");
      return current.save(operation);
    });
  },[key]);
  return <CentralAssistant key={key} userId={scope.userId} visible handedness={handedness} onClose={onClose} listenRequest={listenRequest}
    personal={{key,title:target.kind==="notes"?"GO Notas":"GO Compras",run,
      introduction:target.kind==="notes"?"Pide crear, buscar o cambiar una nota de este perfil.":"Pide añadir productos, cambiar cantidades o marcar un producto como comprado."}}/>;
}
