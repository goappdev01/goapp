import { SHOPPING_CATALOG, shoppingEntrance } from "./shoppingCatalog";
import { SHOPPING_ENTRANCES } from "./shoppingTaxonomy";
import { shoppingCommand } from "./shoppingExperience";
import { SHOPPING_CATEGORIES, isShoppingQuantity, suggestShoppingCategory, shoppingEditor, shoppingId, shoppingName, type ShoppingCategory, type ShoppingCommandChange,
  type ShoppingDocument, type ShoppingOperation, type ShoppingUnit } from "./shoppingNote";
import type { GoEntry } from "@/components/AgendaOperativa";

type Command = Extract<ShoppingOperation,{type:"command"}>;
const amounts: Record<string,number>={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10};
const units: Record<string,ShoppingUnit>={unidad:"unidades",unidades:"unidades",bote:"unidades",botes:"unidades",barra:"unidades",barras:"unidades",paquete:"paquetes",paquetes:"paquetes",
  kilo:"kg",kilos:"kg",kg:"kg",gramo:"g",gramos:"g",g:"g",litro:"litros",litros:"litros",mililitro:"ml",mililitros:"ml",ml:"ml",docena:"docenas",docenas:"docenas"};
const aliases: Record<string,string>={jitomate:"tomate",frijol:"alubia",frijoles:"alubias",banana:"platano",bananas:"platanos",zumo:"jugo",aguacate:"palta"};
const normalize=(value:string)=>shoppingName(value).replace(/[.!?]+$/,"").split(" ").map(word=>aliases[word]??word).join(" ");
const pluralOf=(singular:string,plural:string)=>plural===singular+(/[aeiou]$/.test(singular)?"s":"es");
const matches=(name:string,query:string)=>{
  const left=normalize(name).split(" "),right=normalize(query).split(" ");
  return left.length===right.length&&left.every((word,index)=>word===right[index]||pluralOf(word,right[index])||pluralOf(right[index],word));
};
const groupHints: [RegExp,ShoppingCategory][] = [
  [/\b(?:pan|barra|galleta|bizcocho|bollos?|tarta)\b/,"bakery"],[/\b(?:leche|queso|yogur|mantequilla|kefir)\b/,"dairy"],
  [/\b(?:botes?|conserva|mermelada|aceite|salsa|arroz|pasta)\b/,"pantry"],[/\b(?:manzanas?|patatas?|verduras?|fruta|tomates?)\b/,"produce"],
  [/\b(?:agua|zumo|jugo|refresco)\b/,"drinks"],[/\b(?:champu|jabon|desodorante|crema)\b/,"care"],[/\b(?:limpiador|detergente|bayetas?)\b/,"cleaning"],
  [/\b(?:pollo|ternera|cerdo)\b/,"meat"],[/\b(?:atun|merluza|salmon|pescado)\b/,"fish"],
];
const whole=(name:string,part:string)=>` ${normalize(name)} `.includes(` ${normalize(part)} `);
const groupName=(category:ShoppingCategory)=>SHOPPING_ENTRANCES.find(o=>o.id===shoppingEntrance("",category,true))?.label??"la categoría";

type Choice = {product:string;names?:string[]};
type ResolvedChoice = {product:string;name?:string;category?:ShoppingCategory};

function planOrganizerShopping(doc: ShoppingDocument, raw: string): { message: string; changes?: ShoppingCommandChange[] } | undefined {
  const normalized=normalize(raw);
  const favorite=normalized.match(/^(?:guarda|marca|pon) (?:esta |la )?lista en favoritos$/);
  const unfavorite=normalized.match(/^(?:saca|quita) (?:esta |la )?lista de favoritos$/);
  if(favorite||unfavorite)return {message:favorite?"Lista guardada en Favoritos.":"Lista retirada de Favoritos.",changes:[{type:"listFavorite",value:!!favorite}]};
  const budget=normalized.match(/^(?:pon|fija|define) (?:un |el )?presupuesto (?:de |en )?(\d+(?:[.,]\d{1,2})?) (eur|euros?|usd|mxn|cop|gbp)$/);
  if(budget){
    const currency=/^eur/.test(budget[2])?"EUR":budget[2].toUpperCase();
    const amount=Number(budget[1].replace(",","."));
    if(amount<=0||amount>1_000_000)return {message:"Indica un presupuesto positivo de hasta un millón."};
    return {message:`Presupuesto guardado · ${amount} ${currency}.`,changes:[{type:"budget",amount,currency}]};
  }
  const wish=raw.match(/^(?:apunta que )?(?:estoy pensando en comprar|me gustar[ií]a comprar|deseo comprar)\s+(.+?)(?:,?\s+pero no l[ao] a[ñn]adas a la compra(?: de hoy)?)?$/i);
  if(wish){
    const name=wish[1].replace(/^(?:un|una)\s+/i,"").trim(),value=/pensando/i.test(raw)?"consider":"wish";
    if(!name||name.length>120)return {message:"Indica un solo producto para guardar la idea."};
    const items=doc.items.filter(item=>!item.catalogHidden&&matches(item.name,name));
    if(items.length>1)return {message:"Indica qué presentación guardada quieres usar."};
    const existing=items[0];
    if(existing?.selected)return {message:`${existing.name} ya está en la lista de compra. Retíralo primero si solo quieres guardar la idea.`};
    const change:ShoppingCommandChange=existing?{type:"intent",id:existing.id,value}
      :{type:"considerItem",draft:{...shoppingEditor(),name,category:suggestShoppingCategory(name,doc),customCatalog:true},value};
    return {message:`${name} guardado como ${value==="wish"?"deseo":"idea"}. Queda fuera de la compra activa.`,changes:[change]};
  }
  const remove=raw.match(/^(?:quita|retira|saca|elimina)\s+(.+?)(?:\s+y guarda (?:esta |la )?lista en favoritos)?$/i);
  if(remove){
    const removed=remove[1].split(/\s*[,]\s*|\s+y\s+/i).map(name=>name.replace(/^(?:el|la|los|las)\s+/i,""));
    const changes:ShoppingCommandChange[]=[];
    for(const name of removed){
      const items=doc.items.filter(item=>item.selected&&matches(item.name,name));
      if(items.length!==1)return {message:`Identifica una presentación activa de «${name}» antes de retirarla.`};
      changes.push({type:"select",id:items[0].id,value:false});
    }
    const saveFavorite=/ y guarda (?:esta |la )?lista en favoritos$/i.test(raw);
    if(saveFavorite)changes.push({type:"listFavorite",value:true});
    return {message:`Retirado de la compra activa: ${removed.join(", ")}.${saveFavorite?" Lista guardada en Favoritos.":""}`,changes};
  }
  const productFavorite=raw.match(/^(?:marca|guarda|pon)\s+(.+?)\s+(?:en favoritos|como favorito)$/i);
  const reorder=raw.match(/^(?:prioriza\s+(.+)|mueve\s+(.+)\s+al principio)$/i);
  if(productFavorite||reorder){
    const name=(productFavorite?.[1]||reorder?.[1]||reorder?.[2]||"").replace(/^(?:el|la|los|las)\s+/i,"");
    const items=doc.items.filter(item=>!item.catalogHidden&&matches(item.name,name)&&(productFavorite||item.selected));
    if(items.length!==1)return {message:"Indica el nombre de una presentación guardada."};
    const [item]=items;
    if(productFavorite)return {message:`${item.name} guardado en Favoritos.`,changes:[{type:"favorite",id:item.id,value:true}]};
    const others=doc.items.filter(row=>row.category===item.category&&row.id!==item.id).sort((a,b)=>a.order-b.order);
    return {message:`${item.name} va primero en su categoría.`,changes:[{type:"reorderItems",category:item.category,ids:[item.id,...others.map(row=>row.id)]}]};
  }
  return undefined;
}

function plan(doc:ShoppingDocument,text:string,resolved:ResolvedChoice[], reviewed = false):{message:string;changes?:ShoppingCommandChange[];choice?:Choice} {
  const raw=text.trim().replace(/^(?:oye\s+)?go[,: ]+/i,"").replace(/[.!?]+$/, "");
  if(reviewed){
    const extension=planOrganizerShopping(doc,raw);
    if(extension)return extension;
  }
  const add=raw.match(/^(?:apunta|anota|a[ñn]ade|agrega|suma)\s+(.+)$/is);
  const set=raw.match(/^(?:pon|fija|cambia (?:la )?cantidad de|cantidad de)\s+(.+?)\s+(?:a|en)\s+(\S+)(?:\s+(\S+))?$/i);
  const bought=raw.match(/^(?:marca (?:como )?(?:comprado|cogido)|comprado|cogido)\s+(.+)$/i);
  if(set||bought){
    const candidates=doc.items.filter(item=>item.selected&&matches(item.name,(set??bought)![1]));
    if(candidates.length!==1)return {message:candidates.length?"¿Qué presentación de la lista quieres cambiar?":"Indica el nombre del producto de la lista activa."};
    const item=candidates[0];
    if(bought)return {message:`${item.name} marcado como comprado.`,changes:[{type:"bought",id:item.id,value:true}]};
    const quantity=amounts[normalize(set![2])]??Number(set![2]);
    if(!isShoppingQuantity(quantity)||set![3]&&units[normalize(set![3])]!==item.unit)return {message:`¿Qué cantidad entera de ${item.name} quieres en ${item.unit}?`};
    return {message:`${item.name}: ${quantity} ${item.unit}.`,changes:[{type:"quantity",id:item.id,value:quantity}]};
  }
  if(!add){const fallback=shoppingCommand(doc,raw);return {message:fallback.operations?.length ? "Usa la ficha del producto para revisar y confirmar ese cambio." : fallback.message};}
  const parts=add[1].split(reviewed ? /\s*[,;\n]\s*|\s+y\s+/i
    : /\s*[,;\n]\s*|\s+y\s+(?=(?:\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b)/i);
  if(parts.length>20)return {message:"Envía hasta 20 productos en cada orden."};
  const changes:ShoppingCommandChange[]=[], summary:string[]=[];
  const projected=new Map<string,number>();
  for(const part of parts){
    const parsed=part.match(/^(\d+|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(.+)$/i);
    const quantity=parsed?amounts[normalize(parsed[1])]??Number(parsed[1]):1;
    const request=(parsed?.[2]??part).trim();
    const measure=request.match(/^(\S+)\s+de\s+(.+)$/i);
    const unit=measure?units[normalize(measure[1])]:undefined;
    const name=unit?measure![2]:request;
    if(!name||!isShoppingQuantity(quantity)||name.length>120||/\b(?:luego|despues)\b/.test(normalize(name)))return {message:"Indica el producto y una cantidad entera por presentación."};
    const productName=/^barras? de pan$/.test(normalize(request))?"Barra de pan":name;
    const choice=resolved.find(item=>item.product===productName);
    const search=choice?.name??productName;
    const words=normalize(request);
    const canned=/^botes? de /.test(words);
    const active=doc.items.filter(item=>!item.catalogHidden&&(!canned||item.category==="pantry")&&matches(item.name,search));
    const compatible=active.filter(item=>!unit||item.unit===unit);
    if(compatible.length>1||active.length&&!compatible.length)return {message:`¿Qué presentación de ${search} quieres añadir?`};
    const item=compatible[0];
    if(item){
      const next=(projected.get(item.id)??(item.selected&&!item.bought?item.quantity:0))+quantity;
      if(!isShoppingQuantity(next))return {message:`Revisa la cantidad guardada de ${item.name}.`};
      projected.set(item.id,next);changes.push({type:"select",id:item.id,value:true},{type:"bought",id:item.id,value:false},{type:"quantity",id:item.id,value:next});
      summary.push(`${item.name} (+${quantity} ${item.unit})`);continue;
    }
    const hints=groupHints.filter(([pattern])=>pattern.test(words)).map(([,category])=>category);
    const hint=choice?.category??(canned?"pantry":hints.length===1?hints[0]:undefined);
    const catalogue=[...new Map(SHOPPING_CATALOG.flatMap(group=>group.products.map(product=>({name:product,category:group.category})))
      .filter(product=>matches(product.name,search)||whole(product.name,search)).map(product=>[`${product.category}:${normalize(product.name)}`,product])).values()];
    const preferred=catalogue.filter(product=>product.category===hint);
    const candidates=preferred.length?preferred:canned?[]:catalogue;
    const exact=candidates.filter(product=>matches(product.name,search));
    const choices=exact.length?exact:candidates;
    if(choices.length>1){
      const names=choices.slice(0,8).map(option=>option.name);
      return {message:`¿Qué presentación de ${search} quieres? ${names.join(", ")}.`,choice:{product:productName,names}};
    }
    const product=choices[0];
    const category=product?.category??hint;
    if(!category)return {message:`¿En qué grupo de Compras va «${search}»? Responde con el nombre del grupo.`,choice:{product:productName}};
    const duplicate=changes.find(change=>change.type==="saveItem"&&matches(change.draft.name,product?.name??search));
    if(duplicate?.type==="saveItem"){
      if(duplicate.draft.unit!==(unit??"unidades"))return {message:`Indica una sola presentación para ${search}.`};
      const total=Number(duplicate.draft.quantity)+quantity;if(!isShoppingQuantity(total))return {message:"La cantidad supera el límite admitido."};
      duplicate.draft.quantity=String(total);continue;
    }
    const draft={...shoppingEditor(),name:product?.name??search,category,quantity:String(quantity),unit:unit??"unidades",customCatalog:!product};
    changes.push({type:"saveItem",draft});summary.push(product?draft.name:`${draft.name} en Otros de ${groupName(category)}`);
  }
  return {message:`Lista actualizada: ${summary.join(", ")}.`,changes};
}

/** All writes in a command share one revision check, one operation ID and one canonical save. */
export function centralShoppingSession(read:()=>GoEntry|null, save:(command:Command)=>Promise<GoEntry>, review?:(summary:string,commit:()=>Promise<string>)=>string) {
  let pending:{text:string;command:Command;message:string}|null=null;
  let clarification:{text:string;choice:Choice;resolved:ResolvedChoice[]}|null=null;
  const run=async(text:string)=>{
    const entry=read();if(!entry?.note?.shopping)throw Error("La lista activa ya no está disponible.");
    if(pending?.text!==text){
      let request=text;
      let resolved:ResolvedChoice[]=[];
      if(clarification){
        const {choice}=clarification;
        const reply=normalize(text).replace(/^(?:en |del )?(?:el grupo )?/,"");
        const name=choice.names?.find(option=>matches(option,reply));
        const category=!choice.names?[...SHOPPING_ENTRANCES,...SHOPPING_CATEGORIES.map(([category,,label])=>({category,label}))]
          .find(option=>normalize(option.label)===reply)?.category:undefined;
        if(name||category){
          request=clarification.text;
          resolved=[...clarification.resolved,{product:choice.product,name,category}];
        }
      }
      const result=plan(entry.note.shopping,request,resolved,!!review);
      clarification=result.choice?{text:request,choice:result.choice,resolved}:null;
      if(!result.changes)return result.message;
      pending={text,command:{type:"command",revision:entry.note.revision,operationId:shoppingId(),changes:result.changes},message:result.message};
    }
    const current=pending;
    const commit=async()=>{
      try{await save(current.command);pending=null;return current.message;}
      catch(error){if(error instanceof Error&&/La lista cambió/.test(error.message))pending=null;throw error;}
    };
    if(!review)return commit();
    const description=current.message
      .replace(/^Lista actualizada: /,"Añadir: ")
      .replace(/^Lista guardada en Favoritos\./,"Guardar la lista en Favoritos.")
      .replace(/^Lista retirada de Favoritos\./,"Retirar la lista de Favoritos.")
      .replace(/^Presupuesto guardado/,"Definir presupuesto")
      .replace(/ guardado como /," · guardar como ")
      .replace(/ guardado en Favoritos/," · guardar en Favoritos")
      .replace(/^Retirado de la compra activa:/,"Retirar de la compra activa:")
      .replace(/ marcado como comprado/," · marcar como comprado");
    return review("Revisar «"+entry.note.title+"» · "+description,commit);
  };
  return Object.assign(run,{pending:()=>!!pending||!!clarification, clarifying:()=>!!clarification, reset:()=>{pending=null;clarification=null;}});
}
