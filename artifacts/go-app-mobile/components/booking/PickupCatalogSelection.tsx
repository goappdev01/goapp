import React, { useCallback, useRef } from "react";
import type { PickupLine } from "@workspace/api-zod";
import type { PickupClient } from "@/data/pickup";
import { validateCatalogQuote, type CatalogQuote } from "@/data/catalogAssociations";
import { CatalogComplementSelector } from "./CatalogComplementSelector";

/** Same catalogue selector; pickup supplies its real channel/quantity/date to the server. */
export function PickupCatalogSelection({api,businessId,line,startsAt,onChange}:{
  api?:PickupClient;businessId:string;line:PickupLine;startsAt?:string;
  onChange:(quote:CatalogQuote|null)=>void;
}) {
  const initial=useRef(line),latest=useRef(onChange);latest.current=onChange;
  const changed=useCallback((quote:CatalogQuote|null)=>latest.current(quote),[]);
  const productId=line.productId!,quantity=line.quantity,unit=line.unit;
  const quoteRequest=useCallback(async(_business:string,roots:string[],selectedIds:string[],offerIds:string[])=>{
    if(!api?.quote)throw Error("No se pudieron comprobar las opciones del catálogo. Reintenta al recuperar la conexión.");
    const result=await api.quote(businessId,{...initial.current,productId,quantity,unit,
      selectedAssociationIds:selectedIds,offerMembershipIds:offerIds},startsAt);
    const quote=validateCatalogQuote(result,businessId,roots);
    if(quote.currency!=="EUR"||quote.lines.some(item=>item.kind!=="product"))throw Error("El catálogo de recogida no es válido.");
    return quote;
  },[api,businessId,productId,quantity,unit,startsAt]);
  return <CatalogComplementSelector businessId={businessId} rootIds={[productId]} onChange={changed}
    quoteRequest={quoteRequest} initialSelected={initial.current.selectedAssociationIds}
    initialOfferSelected={initial.current.offerMembershipIds} individualBreakdown showTotal />;
}
