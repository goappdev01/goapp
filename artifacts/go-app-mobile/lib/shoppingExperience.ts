import {SHOPPING_ENTRANCES} from "./shoppingTaxonomy";
import { shoppingBudgetProjection, shoppingPresentationPrice, SHOPPING_QUANTITY_ERROR, isShoppingQuantity, shoppingEditor, shoppingEstimate, shoppingId, shoppingName, shoppingQuantity, suggestShoppingCategory, type ShoppingCategory, type ShoppingDocument, type ShoppingItem, type ShoppingOperation, type ShoppingUnit } from "./shoppingNote";

/** The eight visual entrances cover the existing catalog without changing stored categories. */
export const SHOPPING_ORBITS = SHOPPING_ENTRANCES.filter(o=>o.id!=="home");
export {SHOPPING_ENTRANCES};
export const SHOPPING_SUGGESTIONS:Partial<Record<ShoppingCategory,string[]>>={
  produce:["Manzanas","Plátanos","Tomates","Patatas"],bakery:["Pan","Baguette"],meat:["Pollo","Ternera"],fish:["Merluza","Salmón"],
  dairy:["Leche","Huevos","Yogur","Queso"],frozen:["Guisantes congelados","Helados"],pantry:["Arroz","Pasta","Aceite"],drinks:["Agua","Zumo"],
  care:["Champú","Pasta de dientes"],cleaning:["Detergente","Lavavajillas"],pets:["Pienso"],other:[],
};
/** Seven equal circles; satellites are outer circle intersections with positive clearance.
 * Fit their combined bounds to the viewport instead of compressing a floating-control column. */
export function shoppingOrbitLayout(width:number,_fontScale=1,_handedness:"left"|"right"="right"){
  const size=Math.max(0,Math.min(width-24,480)),clearance=2;
  const satelliteDiameter=Math.max(44,Math.min(60,size*.15)),halfStep=Math.PI/7;
  const angle=(index:number)=>(-90-180/7+index*360/7)*Math.PI/180;
  const calculate=(radius:number)=>{
    const button=radius*.74,center=Math.max(0,Math.min(radius*1.2,radius*1.26-clearance*2));
    const points=SHOPPING_ORBITS.map((_,i)=>({x:Math.cos(angle(i))*radius,y:Math.sin(angle(i))*radius}));
    const satellite=(after:number)=>{
      const direction=angle(after)+halfStep,separation=(button+satelliteDiameter)/2+clearance;
      const distance=radius*Math.cos(halfStep)+Math.sqrt(Math.max(0,separation**2-(radius*Math.sin(halfStep))**2));
      return {x:Math.cos(direction)*distance,y:Math.sin(direction)*distance,diameter:satelliteDiameter};
    };
    const favorite=satellite(1),home=satellite(5);
    const circles=[...points.map(p=>({...p,r:button/2})),{x:0,y:0,r:center/2},... [favorite,home].map(p=>({...p,r:p.diameter/2}))];
    const minX=Math.min(...circles.map(c=>c.x-c.r)),maxX=Math.max(...circles.map(c=>c.x+c.r));
    const minY=Math.min(...circles.map(c=>c.y-c.r)),maxY=Math.max(...circles.map(c=>c.y+c.r));
    return {button,center,points,favorite,home,minX,minY,width:maxX-minX,height:maxY-minY};
  };
  let low=0,high=size;
  for(let n=0;n<36;n++){const mid=(low+high)/2,g=calculate(mid);if(g.width<=size&&g.height<=size)low=mid;else high=mid;}
  const g=calculate(low),centerX=-g.minX+(size-g.width)/2,centerY=-g.minY;
  const satellite=(p:typeof g.favorite)=>({x:centerX+p.x-p.diameter/2,y:centerY+p.y-p.diameter/2,diameter:p.diameter});
  return {size,height:g.height,button:g.button,buttonHeight:g.button,center:g.center,centerX,centerY,radius:low,verticalRadius:low,
    favorite:satellite(g.favorite),home:satellite(g.home),points:g.points.map(p=>({x:centerX+p.x-g.button/2,y:centerY+p.y-g.button/2}))};
}
const orbitalLines:Record<string,string[]>={
  produce:["FRUTAS Y","VERDURAS"],protein:["CARNICERÍA","Y PESCADERÍA"],drinks:["BEBIDAS"],
  bakery:["PANADERÍA Y","REPOSTERÍA"],dairy:["LÁCTEOS Y","REFRIGERADOS"],pantry:["ALIMENTOS"],
  care:["HIGIENE Y","PERFUMERÍA"],home:["OTROS","(HOGAR)"],
};
/** Fixed interior zones use circle chords, not the square's transparent corners. */
export function shoppingOrbitTypography(id:string,diameter:number,fontScale=1){
  const lines=orbitalLines[id]??[id],radius=Math.max(0,diameter/2-3);
  const chord=(top:number,bottom:number)=>2*Math.sqrt(Math.max(0,radius**2-Math.max(Math.abs(top-diameter/2),Math.abs(bottom-diameter/2))**2));
  const iconTop=diameter*.14,usableHeight=diameter*.66,iconHeight=usableHeight*.4;
  const iconWidth=chord(iconTop,iconTop+iconHeight),icon=Math.min(25,iconHeight*.82,iconWidth/2.25);
  const gap=Math.max(2,diameter*.035),labelTop=iconTop+iconHeight+gap,labelHeight=diameter*.8-labelTop;
  const lineHeight=Math.min(diameter*.16,labelHeight/lines.length),blockTop=labelTop+(labelHeight-lineHeight*lines.length)/2;
  const labelRows=lines.map((text,index)=>{
    const top=blockTop+index*lineHeight,width=chord(top,top+lineHeight);
    const fontSize=Math.min(Math.min(13,diameter*.145)*Math.max(1,Math.min(1.4,fontScale)),lineHeight*.84,width/(text.length*.7));
    return {text,top,width,left:(diameter-width)/2,height:lineHeight,fontSize};
  });
  return {lines,text:lines.join("\n"),icon,iconTop,iconHeight,iconWidth,labelRows,labelTop,labelHeight,
    fontSize:Math.min(...labelRows.map(row=>row.fontSize)),lineHeight,contentWidth:Math.min(...labelRows.map(row=>row.width))};
}

export type ShoppingIndoorMap={store:string; nodes:{id:string;aisle?:string}[]; edges:{from:string;to:string;distance:number}[];
  products:Record<string,string>; entrance:string; checkout?:string};
function distances(map:ShoppingIndoorMap,start:string){
  const d=new Map(map.nodes.map(n=>[n.id,Infinity]));d.set(start,0);const remaining=new Set(d.keys());
  while(remaining.size){const id=[...remaining].sort((a,b)=>d.get(a)!-d.get(b)!)[0];remaining.delete(id);if(!Number.isFinite(d.get(id)))break;
    for(const e of map.edges){const next=e.from===id?e.to:e.to===id?e.from:undefined;if(next&&remaining.has(next)&&e.distance>=0&&Number.isFinite(e.distance))d.set(next,Math.min(d.get(next)!,d.get(id)!+e.distance));}}
  return d;
}
const temperature=(i:ShoppingItem)=>i.category==="frozen"?2:["dairy","meat","fish"].includes(i.category)?1:0;
/** Graph distances respect walls; a manual list never claims indoor positioning or shortest-path precision. */
export function shoppingRoute(doc:ShoppingDocument,map?:ShoppingIndoorMap){
  const usable=map&&shoppingName(map.store)===shoppingName(doc.store||"")&&map.nodes.some(n=>n.id===map.entrance)?map:undefined;
  const remaining=doc.items.filter(i=>i.selected&&!i.bought).sort((a,b)=>temperature(a)-temperature(b)||doc.categoryOrder.indexOf(a.category)-doc.categoryOrder.indexOf(b.category)||a.order-b.order);
  const result:{item:ShoppingItem;aisle?:string;located:boolean}[]=[];let cursor=usable?.entrance;
  while(remaining.length){let index=0;
    if(usable&&cursor){const d=distances(usable,cursor),stage=temperature(remaining[0]);let best=Infinity;
      remaining.forEach((i,n)=>{const distance=d.get(usable.products[i.id]);if(temperature(i)===stage&&distance!==undefined&&distance<best){best=distance;index=n;}});}
    const [item]=remaining.splice(index,1),node=usable?.nodes.find(n=>n.id===usable.products[item.id]);
    const aisle=node?.aisle||doc.locations?.find(l=>shoppingName(l.store)===shoppingName(doc.store||"")&&l.itemId===item.id)?.aisle;
    result.push({item,aisle,located:!!node});if(node)cursor=node.id;
  }
  const checkout=usable?.nodes.find(n=>n.id===usable.checkout);
  return {mode:usable?"map" as const:"manual" as const,steps:result,checkout:checkout?{id:checkout.id,aisle:checkout.aisle}:undefined,
    navigationAvailable:false as const,unknown:result.filter(s=>!s.aisle).length};
}

type CommandResult={message:string;operations?:ShoppingOperation[];confirm?:boolean;route?:boolean;switchListName?:string;suggestions?:boolean};
/** Deliberately bounded local commands. No generated products, aisles, prices or remote writes. */
export function shoppingCommand(doc:ShoppingDocument,text:string,context?:{catalog?:ShoppingDocument}):CommandResult{
  const raw=text.trim(),normalized=shoppingName(raw);
  const format=(values:Record<string,number>)=>Object.entries(values).map(([c,v])=>v.toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c).join(" + ")||"Sin precios";
  if(/^(?:presupuesto|mi presupuesto|cuanto presupuesto queda|consultar presupuesto)$/.test(normalized)){const p=shoppingBudgetProjection(doc);return {message:(p.budget?"Presupuesto: "+format({[p.budget.currency]:p.budget.amount})+". ":"Sin presupuesto objetivo. ")+"Carrito: "+format(p.cart.totals)+". Pendiente: "+format(p.pending.totals)+". Proyección: "+format(p.total.totals)+(p.partial?". Total parcial; hay precios o monedas pendientes.":".")};}
  if(/^(?:favoritos|mis favoritos|mostrar favoritos|consultar favoritos)$/.test(normalized)){const items=(context?.catalog||doc).items.filter(i=>i.favorite&&!i.catalogHidden);return {message:items.length?"Favoritos: "+items.map(i=>[i.name,i.brand,i.format].filter(Boolean).join(" · ")).join("; ")+".":"Todavía no tienes favoritos."};}
  const switchList=raw.match(/^(?:cambia(?:r)? (?:de )?lista (?:a )?|abre (?:la )?lista )(.+)$/i);if(switchList)return {message:"Buscando tu lista.",switchListName:switchList[1].trim()};
  if(/^(?:prepara(?:r)? (?:la )?(?:proxima|siguiente) compra)$/.test(normalized))return {message:"Revisa las sugerencias antes de añadir productos.",suggestions:true};
  const queryPrice=raw.match(/^(?:precio de|consultar precio de) (.+)$/i);if(queryPrice){const matches=doc.items.filter(i=>shoppingName(i.name)===shoppingName(queryPrice[1]));if(matches.length!==1)return {message:matches.length?"Hay varias presentaciones. Elige la ficha concreta.":"No encuentro ese producto en tu lista."};const p=shoppingPresentationPrice(matches[0],doc.store);return {message:p?"Precio anotado: "+format({[p.currency]:p.price})+" · "+p.store+" · "+p.observedOn+". No es un precio actual garantizado.":"No hay un precio conocido para esta presentación y establecimiento."};}
  if(/^(?:cuanto llevo|gasto|total de compra|cuanto he gastado)$/.test(normalized)){
    const estimate=shoppingEstimate(doc,true),amount=Object.entries(estimate.totals).map(([currency,value])=>`${value.toLocaleString("es-ES",{minimumFractionDigits:2,maximumFractionDigits:2})} ${currency}`).join(" + ")||"0,00 EUR";
    return{message:`Compra cogida con precio: ${amount}${estimate.unknown?`. ${estimate.unknown} productos sin precio.`:"."}`};
  }
  if(/^(?:que (?:queda|falta)|pendientes|mostrar pendientes)/.test(normalized)){const pending=doc.items.filter(i=>i.selected&&!i.bought);return{message:pending.length?`Pendientes: ${pending.map(i=>`${i.name}: ${i.quantity} ${i.unit}`).join("; ")}.`:"Ya has cogido todo lo incluido en la lista."};}
  if(/^(?:ruta|gestionar ruta|recalcula(?:r)? ruta|ir a caja)$/.test(normalized))return{message:"Recorrido actualizado con los productos pendientes.",route:true};
  const combined=raw.match(/^(?:añade|añadir|agrega)\s+(.+?)\s+y\s+(.+)$/i);
  if(combined){
    const numbers:Record<string,string>={un:"1",una:"1",dos:"2",tres:"3",cuatro:"4",cinco:"5",seis:"6",siete:"7",ocho:"8",nueve:"9",diez:"10"};
    const parts=[combined[1],combined[2]].map(part=>part.replace(/^([\p{L}]+)\b/u,(word)=>numbers[shoppingName(word)]||word));
    if(parts.every(part=>/^\d+(?:[.,]\d+)?\s+\S+/.test(part))){
      const plans=parts.map(part=>shoppingCommand(doc,"Añade "+part));
      if(plans.every(plan=>plan.operations?.length))return{message:"Productos añadidos a la lista.",operations:plans.flatMap(plan=>plan.operations||[])};
    }
    return{message:"Aclara cada producto y su cantidad antes de añadir varios a la vez."};
  }
  const add=raw.match(/^(?:añade|añadir|agrega)\s+(?:(\d+(?:[.,]\d+)?)\s+(?:(kg|g|litros|ml|docenas|paquetes|unidades)\s+(?:de\s+)?)?)?(.+)$/i);
  if(add){const name=add[3].trim();if(!name)return{message:"Indica el producto que quieres añadir."};if(/\s+(?:y|luego|despues)\s+|[;\n]/i.test(name))return{message:"Da una orden cada vez para identificar el producto."};const matches=doc.items.filter(i=>shoppingName(i.name)===shoppingName(name));
    if(add[1]&&(!/^\d+$/.test(add[1])||!isShoppingQuantity(Number(add[1]))))return{message:SHOPPING_QUANTITY_ERROR};
    if(matches.length>1)return{message:"Hay varias marcas o presentaciones. Elige la fila que quieres cambiar."};
    if(matches.length){const i=matches[0];if(add[2]&&add[2]!==i.unit)return{message:"Esa presentación es distinta. Indica el nombre del producto tal como aparece en la lista."};return{message:`${i.name} añadido a la compra.`,operations:[{type:"select",id:i.id,value:true,operationId:shoppingId()},{type:"bought",id:i.id,value:false,operationId:shoppingId()},...(add[1]?[{type:"quantity" as const,id:i.id,value:shoppingQuantity(add[1]),operationId:shoppingId()}]:[])]};}
    const draft={...shoppingEditor(),name,quantity:add[1]||"1",unit:(add[2] as ShoppingUnit)||"unidades",category:suggestShoppingCategory(name,doc),store:doc.store||""};
    return{message:`${name} añadido.`,operations:[{type:"saveItem",draft,operationId:shoppingId()}]};}
  const quantity=raw.match(/^(?:cambia(?:r)? (?:la )?cantidad (?:de )?|cantidad (?:de )?)(.+?)\s+(?:a|por)\s+(\d+(?:[.,]\d+)?)$/i);
  const picked=raw.match(/^(?:marca(?:r)? (?:como )?cogido|cogido)\s+(.+)$/i),remove=raw.match(/^(?:quita(?:r)?|retira(?:r)?)\s+(.+)$/i);
  const name=quantity?.[1]||picked?.[1]||remove?.[1];
  if(name){const matches=doc.items.filter(i=>shoppingName(i.name)===shoppingName(name));if(matches.length!==1)return{message:matches.length?"Hay varias presentaciones. Selecciona su fila.":"No encuentro ese producto. Indica su nombre tal como aparece en la lista."};const i=matches[0];
    if(quantity){
      if(!/^\d+$/.test(quantity[2])||!isShoppingQuantity(Number(quantity[2])))return{message:SHOPPING_QUANTITY_ERROR};
      return{message:`Cantidad de ${i.name} actualizada.`,operations:[{type:"quantity",id:i.id,value:shoppingQuantity(quantity[2]),operationId:shoppingId()}]};
    }
    if(picked)return{message:`${i.name} marcado como cogido.`,operations:[{type:"bought",id:i.id,value:true,operationId:shoppingId()}]};
    return{message:`${i.name} retirado de esta compra. Se conserva en tus productos.`,operations:[{type:"select",id:i.id,value:false,operationId:shoppingId()}]};}
  return{message:"Puedes decir «Añade 2 manzanas», «Cantidad de manzanas a 3», «Marca cogido manzanas», «Quita manzanas», «Qué queda» o «Ruta». Para varias acciones, da una orden cada vez."};
}
