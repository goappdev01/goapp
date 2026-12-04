import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";
import { localShoppingDate, shoppingBudgetProjection, shoppingOptionalAmount, shoppingPreferences, shoppingQuantity, type ShoppingCatalogReference, type ShoppingDocument, type ShoppingItem, type ShoppingOperation } from "@/lib/shoppingNote";
import { shoppingRecommendations } from "@/lib/shoppingRecommendations";
import { comparePrivateShoppingBaskets } from "@/lib/shoppingComparison";
import { canPrepareShoppingRating, makeShoppingTesoDraft } from "@/lib/shoppingTeso";
export type ShoppingPersonalMode="preferences"|"finish"|"suggestions"|"compare"|"teso";
type Operation=ShoppingOperation extends infer O?O extends ShoppingOperation?Omit<O,"operationId">:never:never;
const money=(totals:Record<string,number>)=>Object.entries(totals).map(([currency,value])=>value.toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+currency).join(" + ")||"Sin precios";
const amount=(value:number,currency:string)=>money({[currency]:value});
export function ShoppingBudgetSummary({doc}:{doc:ShoppingDocument}){
 const p=shoppingBudgetProjection(doc);if(!p.budget)return null;
 return <View testID="shopping-budget-summary" style={s.card} accessibilityLiveRegion="polite">
  <Text style={s.strong}>{"Presupuesto: "+amount(p.budget.amount,p.budget.currency)}</Text>
  <Text style={s.text}>{"Carrito: "+money(p.cart.totals)+" · Pendiente: "+money(p.pending.totals)}</Text>
  <Text style={s.text}>{"Proyección: "+money(p.total.totals)+(p.margin===undefined?"":" · "+(p.margin<0?"Exceso":"Margen")+(p.partial?" conocido: ":" estimado: ")+amount(Math.abs(p.margin),p.budget.currency))}</Text>
  {p.partial&&<Text style={s.hint}>{p.total.unknown? p.total.unknown+" productos sin precio. Total parcial.":"Hay otras monedas; no se han convertido."}</Text>}
 </View>;
}
export function ShoppingPersonalPanel({mode,doc,sources,context,item,busy,handedness,pendingFinish,onOperation,onProducts,onDone,onFieldFocus}:{
 mode:ShoppingPersonalMode;doc:ShoppingDocument;sources:{id:string;doc:ShoppingDocument}[];context:string;item?:ShoppingItem;busy:boolean;handedness:"left"|"right";
 pendingFinish?:Extract<Operation,{type:"finish"}>|null;onOperation:(op:Operation)=>Promise<unknown>;onProducts:(products:ShoppingCatalogReference[])=>Promise<unknown>;onDone:()=>void;onFieldFocus?:TextInputProps["onFocus"];
}){
 const prefs=shoppingPreferences(doc),projection=shoppingBudgetProjection(doc),picked=doc.items.filter(i=>i.selected&&i.bought);
 const [budget,setBudget]=useState(doc.budget===undefined?"":String(doc.budget.amount)),[currency,setCurrency]=useState(doc.budget?.currency||"EUR");
 const [ticket,setTicket]=useState(pendingFinish?.receipt?String(pendingFinish.receipt.amount):""),[ticketCurrency,setTicketCurrency]=useState(pendingFinish?.receipt?.currency||doc.budget?.currency||"EUR");
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[quantities,setQuantities]=useState<Record<string,string>>({});
 const [code,setCode]=useState(item?.tesoDraft?.code||11),[comment,setComment]=useState(item?.tesoDraft?.comment||""),[ratingPreview,setRatingPreview]=useState(false),[directory,setDirectory]=useState(false);
 useEffect(()=>{if(pendingFinish){setTicket(pendingFinish.receipt?String(pendingFinish.receipt.amount):"");setTicketCurrency(pendingFinish.receipt?.currency||"EUR");}},[pendingFinish]);
 const stores=useMemo(()=>[...new Set(doc.items.flatMap(i=>i.prices.map(p=>p.store)).filter(name=>name&&name!=="Sin supermercado"))],[doc]);
 const [extraStore,setExtraStore]=useState("");
 const compared=mode==="compare"?comparePrivateShoppingBaskets(doc,[...stores,...(extraStore.trim()?[extraStore]:[])]):undefined;
 const suggestions=mode==="suggestions"?shoppingRecommendations(sources,doc):[];
 const run=async(fn:()=>Promise<unknown>)=>{setError("");setNotice("");try{return await fn();}catch(e){setError((e as Error).message);}};
 const button=(label:string,id:string,onPress:()=>unknown,selected=false,disabled=false)=><GoPressable testID={id} accessibilityRole="button" accessibilityLabel={id.startsWith("shopping-teso-tens-")?"Decena "+label:id.startsWith("shopping-teso-units-")?"Unidad "+label:id==="shopping-pref-prices"?"Actualizar precios mientras compro: "+label:id==="shopping-pref-suggestions"?"Sugerencias de compra: "+label:label} accessibilityState={{selected,disabled:busy||disabled}} disabled={busy||disabled} onPress={onPress as ()=>void|Promise<unknown>} style={[s.button,selected&&s.chosen]}><Text style={[s.buttonText,selected&&{color:"#fff"}]}>{label}</Text></GoPressable>;
 const field=(id:string,label:string,value:string,set:(v:string)=>void,extra:TextInputProps={})=><View style={{gap:4}}><Text style={s.label}>{label}</Text><TextInput testID={id} accessibilityLabel={label} value={value} onChangeText={set} editable={!busy} onFocus={onFieldFocus} style={s.input} {...extra}/></View>;
 const actions=(children:React.ReactNode)=><View style={[s.actions,{paddingLeft:handedness==="left"?72:0,paddingRight:handedness==="right"?72:0}]}>{children}</View>;
 const saveBudget=()=>run(async()=>{const value=shoppingOptionalAmount(budget),unit=currency.trim().toUpperCase();if(value!==undefined&&!/^[A-Z]{3}$/.test(unit))throw Error("Indica una moneda de tres letras.");await onOperation({type:"budget",...(value===undefined?{}:{value:{amount:value,currency:unit}})});setNotice(value===undefined?"Presupuesto desactivado.":"Presupuesto guardado.");});
 return <View testID={"shopping-personal-"+mode} style={s.panel}>
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  {!!notice&&<Text accessibilityLiveRegion="polite" style={s.hint}>{notice}</Text>}
  {mode==="preferences"&&<>

   <View style={s.row}><View style={{flex:3}}>{field("shopping-budget-input","Presupuesto opcional",budget,setBudget,{keyboardType:"decimal-pad",placeholder:"Sin presupuesto"})}</View><View style={{flex:1,minWidth:66}}>{field("shopping-budget-currency","Moneda",currency,setCurrency,{autoCapitalize:"characters",maxLength:3})}</View></View>
   {button("Guardar presupuesto","shopping-budget-save",saveBudget,true)}
   <Text style={s.label}>Actualizar precios mientras compro</Text>
   {button(prefs.updatePrices?"SÍ":"NO","shopping-pref-prices",()=>run(()=>onOperation({type:"preferences",value:{...prefs,updatePrices:!prefs.updatePrices}})),prefs.updatePrices)}
   <Text style={s.hint}>La corrección del precio será voluntaria. No se publica al comercio.</Text>
   <Text style={s.label}>Sugerencias de compras habituales</Text>
   {button(prefs.recommendations?"Activadas":"Desactivadas","shopping-pref-suggestions",()=>run(()=>onOperation({type:"preferences",value:{...prefs,recommendations:!prefs.recommendations}})),prefs.recommendations)}
   <Text style={s.label}>Unidades preferidas</Text>
   {button(prefs.measureSystem==="us"?"Estados Unidos":"Sistema métrico","shopping-pref-measures",()=>run(()=>onOperation({type:"preferences",value:{...prefs,measureSystem:prefs.measureSystem==="us"?"metric":"us"}})))}
   <ShoppingBudgetSummary doc={doc}/>
  </>}
  {mode==="finish"&&<>

   <Text style={s.strong}>{pendingFinish&&!picked.length?"Verificando la misma compra guardada":picked.length+" productos recogidos"}</Text>
   <Text style={s.text}>{"Subtotal estimado: "+money(projection.cart.totals)}</Text>
   {!!projection.cart.unknown&&<Text style={s.hint}>{projection.cart.unknown+" productos sin precio. Puedes finalizar igualmente."}</Text>}
   <Text style={s.text}>Se guardan juntos en tu historial. Los pendientes y favoritos se conservan.</Text>
   <View style={s.row}><View style={{flex:3}}>{field("shopping-ticket-input","Importe del ticket (opcional)",ticket,setTicket,{keyboardType:"decimal-pad",placeholder:"No es necesario",editable:!busy&&!pendingFinish})}</View><View style={{flex:1,minWidth:66}}>{field("shopping-ticket-currency","Moneda",ticketCurrency,setTicketCurrency,{autoCapitalize:"characters",maxLength:3,editable:!busy&&!pendingFinish})}</View></View>
   <Text style={s.hint}>El ticket es un total declarado; no cambia los precios de cada producto ni verifica un pago.</Text>
   {pendingFinish&&<Text style={s.hint}>Comprobando el mismo guardado. Conservamos el ticket para evitar duplicados.</Text>}
   {actions(<>{button("Cancelar","shopping-finish-cancel",onDone)}{button("Confirmar finalización","shopping-finish-confirm",()=>run(async()=>{const value=shoppingOptionalAmount(ticket),unit=ticketCurrency.trim().toUpperCase();if(value!==undefined&&!/^[A-Z]{3}$/.test(unit))throw Error("Revisa la moneda del ticket.");await onOperation({type:"finish",confirmed:true,...(value===undefined?{}:{receipt:{amount:value,currency:unit}})});onDone();}),true,!picked.length&&!pendingFinish)}</>)}
  </>}
  {mode==="suggestions"&&<>

   {!prefs.recommendations&&<Text style={s.text}>Las sugerencias están desactivadas en tus preferencias.</Text>}
   {prefs.recommendations&&!suggestions.length&&<Text style={s.text}>Todavía no hay un historial suficiente de compras finalizadas para sugerir productos.</Text>}
   {suggestions.map(value=><View key={value.key} style={s.card}>
    <Text style={s.strong}>{value.item.name}</Text><Text style={s.hint}>{"Cada "+value.intervalDays+" días según "+value.purchasesCount+" compras finalizadas."}</Text>
    {field("shopping-suggestion-quantity-"+value.item.id,"Cantidad de "+value.item.name,quantities[value.key]??String(value.quantity),q=>{if(/^\d*$/.test(q))setQuantities(old=>({...old,[value.key]:q}));},{keyboardType:"number-pad"})}
    <View style={s.row}>{button("Añadir","shopping-suggestion-add-"+value.item.id,()=>run(()=>onProducts([{id:value.item.id,name:value.item.name,category:value.item.category,sourceListId:value.sourceListId,quantity:shoppingQuantity(quantities[value.key]??String(value.quantity))}])) ,true)}{button("Ahora no","shopping-suggestion-dismiss-"+value.item.id,()=>run(()=>onOperation({type:"dismissSuggestion",key:value.key})))}</View>
   </View>)}
  </>}
  {mode==="compare"&&<>
   <Text style={s.hint}>Precios privados anotados. No son ofertas actuales ni garantizan existencias.</Text>
   {field("shopping-comparison-store","Otro establecimiento (opcional)",extraStore,setExtraStore,{placeholder:"Nombre anotado por ti"})}
   {!compared?.baskets.length&&<Text style={s.text}>Anota precios indicando su establecimiento para poder compararlos.</Text>}
   {compared?.baskets.map(row=><View key={row.store} testID={"shopping-comparison-"+row.store} style={s.card}>
    <Text style={s.strong}>{row.store}</Text><Text style={s.text}>{"Subtotal conocido: "+money(row.totals)}</Text><Text style={s.text}>{row.pricedItemsCount+" de "+row.selectedItemsCount+" productos con precio"}</Text>
    {!!row.missingItemIds.length&&<Text style={s.hint}>{row.missingItemIds.length+" productos sin precio. No es una cesta completa."}</Text>}
    {!!row.observedFrom&&<Text style={s.hint}>{"Fechas anotadas: "+row.observedFrom+(row.observedTo!==row.observedFrom?" a "+row.observedTo:"")}</Text>}
    {row.status==="mixed_currencies"&&<Text style={s.hint}>Monedas independientes, sin conversión.</Text>}
   </View>)}
  </>}
  {mode==="teso"&&item&&<>
   <Text accessibilityRole="header" style={s.heading}>{directory?"Valoraciones públicas":"Valorar calidad alimentaria"}</Text>
   {directory?<><Text style={s.text}>El directorio público está pendiente de habilitación. No se están consultando ni publicando valoraciones.</Text>{button("Volver al borrador","shopping-rating-directory-back",()=>setDirectory(false))}</>:<>
    <Text style={s.strong}>{item.name}</Text><Text style={s.text}>{[item.brand,item.format,item.variety].filter(Boolean).join(" · ")}</Text>
    <Text style={s.hint}>Opinión voluntaria, no certificación sanitaria. Los significados oficiales TESO están pendientes.</Text>
    {!canPrepareShoppingRating(context)?<Text style={s.text}>Las empresas solo pueden consultar valoraciones públicas cuando se habilite el directorio.</Text>:ratingPreview?<>
     <Text testID="shopping-rating-preview" style={s.text}>{"Código TESO "+code+(comment?" · "+comment:"")}</Text><Text style={s.hint}>Se guardará únicamente un borrador privado. La publicación requiere habilitación central.</Text>
     {button("Editar","shopping-rating-edit",()=>setRatingPreview(false))}
     {actions(button("Guardar borrador privado","shopping-rating-save",()=>run(async()=>{await onOperation({type:"tesoDraft",id:item.id,value:makeShoppingTesoDraft(item,code,comment,localShoppingDate())});setNotice("Borrador privado guardado.");setRatingPreview(false);}),true))}
    </>:<>
     <Text style={s.label}>Decena</Text><View style={s.row}>{Array.from({length:9},(_,i)=>i+1).map(n=><React.Fragment key={n}>{button(String(n),"shopping-teso-tens-"+n,()=>setCode(n*10+code%10),Math.floor(code/10)===n)}</React.Fragment>)}</View>
     <Text style={s.label}>Unidad</Text><View style={s.row}>{Array.from({length:9},(_,i)=>i+1).map(n=><React.Fragment key={n}>{button(String(n),"shopping-teso-units-"+n,()=>setCode(Math.floor(code/10)*10+n),code%10===n)}</React.Fragment>)}</View>
     {field("shopping-rating-comment","Comentario opcional (máximo 300)",comment,setComment,{multiline:true,maxLength:300})}
     {button("Revisar valoración","shopping-rating-review",()=>setRatingPreview(true),true)}
     {!!item.tesoDraft&&button("Quitar mi borrador","shopping-rating-remove",()=>run(async()=>{await onOperation({type:"tesoDraft",id:item.id});setComment("");setNotice("Borrador retirado.");}))}
    </>}
    {button("Consultar directorio público","shopping-rating-directory",()=>setDirectory(true))}
   </>}
  </>}
 </View>;
}
const s=StyleSheet.create({
 panel:{gap:12,paddingBottom:16},heading:{fontSize:21,fontWeight:"800",color:"#183c62"},label:{fontSize:15,fontWeight:"700",color:"#183c62"},text:{fontSize:15,color:"#243c55"},strong:{fontSize:17,fontWeight:"700",color:"#173a60"},hint:{fontSize:13,color:"#526c83"},error:{fontSize:14,color:"#a42d36"},
 card:{gap:5,padding:12,borderWidth:1,borderColor:"#bdd4e5",borderRadius:14,backgroundColor:"#fff"},row:{flexDirection:"row",flexWrap:"wrap",gap:8,alignItems:"center"},input:{minHeight:44,borderWidth:1,borderColor:"#adc6d9",borderRadius:11,paddingHorizontal:11,paddingVertical:8,fontSize:17,color:"#16334e",backgroundColor:"#fff"},
 button:{maxWidth:"100%",minWidth:44,minHeight:44,paddingHorizontal:12,paddingVertical:10,borderRadius:12,borderWidth:1,borderColor:"#a8c8e0",backgroundColor:"#fff",alignItems:"center",justifyContent:"center"},buttonText:{fontSize:15,fontWeight:"700",color:"#195582"},chosen:{backgroundColor:"#1478c5",borderColor:"#1478c5"},actions:{gap:8,marginTop:8},
});
