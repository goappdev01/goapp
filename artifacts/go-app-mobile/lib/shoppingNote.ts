import { convertShoppingMeasure, usableShoppingMeasure, type ShoppingMeasureInput, type ShoppingDisplayUnit } from "./shoppingMeasures";
import { validTesoFoodCode, type ShoppingTesoDraft } from "./shoppingTeso";

/** Local, versioned extension of NoteDocument. No remote catalogue or inferred package sizes. */
export const SHOPPING_CATEGORIES = [
  ["produce", "A", "Frutas y verduras"], ["bakery", "B", "Panadería y repostería"],
  ["meat", "C", "Carnicería y charcutería"], ["fish", "D", "Pescadería"],
  ["dairy", "E", "Lácteos y huevos"], ["frozen", "F", "Congelados"],
  ["pantry", "G", "Alimentos"], ["drinks", "H", "Bebidas"],
  ["care", "I", "Higiene y cuidado personal"], ["cleaning", "J", "Limpieza y hogar"],
  ["pets", "K", "Mascotas"], ["other", "L", "Otros / sin clasificar"],
] as const;
export type ShoppingCategory = typeof SHOPPING_CATEGORIES[number][0];
export const SHOPPING_UNITS = ["unidades", "docenas", "paquetes", "kg", "g", "litros", "ml"] as const;
export type ShoppingUnit = typeof SHOPPING_UNITS[number];
export type MeasureUnit = Exclude<ShoppingUnit, "paquetes">;
export type ShoppingPreferences={updatePrices:boolean;recommendations:boolean;measureSystem:"metric"|"us"};
export type ShoppingBudget={amount:number;currency:string};
export const defaultShoppingPreferences=():ShoppingPreferences=>({updatePrices:false,recommendations:true,measureSystem:"metric"});
export type ShoppingPrice = {
  id:string; store:string; price:number; currency:string; observedOn:string;
  purchaseUnit:ShoppingUnit; packageQuantity?:number; packageUnit?:MeasureUnit; brand:string; format:string; variety?:string; product?:string;
  perPresentation?:true; origin?:"user"|"business"|"estimate"; measureInput?:ShoppingMeasureInput;
};
export type ShoppingItem = {
  id:string; revision:number; name:string; category:ShoppingCategory; quantity:number; unit:ShoppingUnit;
  packageQuantity?:number; packageUnit?:MeasureUnit; bought:boolean; usual:boolean; selected:boolean;
  order:number; notes:string; preferredStore?:string; intent?:"wish"|"consider"; prices:ShoppingPrice[]; selectedPriceId?:string;
  measureInput?:ShoppingMeasureInput; tesoDraft?:ShoppingTesoDraft; commercialReferences?:import("./shoppingCommercialContracts").ShoppingCommercialReference[];
  brand?:string; variety?:string; format?:string; favorite?:boolean; customCatalog?:boolean; catalogHidden?:boolean; catalogStamp?:number;
};
/** Raw input is deliberately retained: an unfinished decimal is not a committed item. */
export type ShoppingEditorDraft = {
  measureQuantity?:string; measureUnit?:ShoppingDisplayUnit;
  id:string; expectedRevision?:number; name:string; category:ShoppingCategory; quantity:string; unit:ShoppingUnit; originalQuantity?:string;
  packageQuantity:string; packageUnit:MeasureUnit; notes:string; usual:boolean;
  store:string; price:string; currency:string; observedOn:string; priceQuantity:string; priceUnit:MeasureUnit;
  brand:string; format:string; observationId:string; variety?:string; favorite?:boolean; pricePerPresentation?:true; catalogOnly?:boolean; customCatalog?:boolean;
};
export type ShoppingDocument = {
  version:1; categoryOrder:ShoppingCategory[]; collapsed:ShoppingCategory[]; items:ShoppingItem[];
  operations:string[]; favorite?:boolean; pendingEditor?:ShoppingEditorDraft; store?:string;
  budget?:ShoppingBudget; preferences?:ShoppingPreferences; dismissedSuggestions?:string[];
  purchases?:{id:string; date:string; store:string; items:ShoppingItem[]; estimatedTotals?:Record<string,number>; receipt?:ShoppingBudget}[];
  locations?:{store:string; itemId:string; aisle:string; x?:number; y?:number}[];
  checkouts?:{store:string; x:number; y:number}[];
};
/** Same canonical presentation comparison used by catalog imports and favorite controls. */
export function sameShoppingPresentation(a:ShoppingItem,b:ShoppingItem){return a.id===b.id||a.category===b.category&&shoppingName(a.name)===shoppingName(b.name)&&shoppingName(a.brand??"")===shoppingName(b.brand??"")&&shoppingName(a.format??"")===shoppingName(b.format??"")&&shoppingName(a.variety??"")===shoppingName(b.variety??"")&&a.unit===b.unit&&a.packageQuantity===b.packageQuantity&&a.packageUnit===b.packageUnit;}
export type ShoppingCatalogReference={name:string;category:ShoppingCategory;id?:string;sourceListId?:string;quantity?:number};
export type ShoppingCommandChange = {type:"saveItem";draft:ShoppingEditorDraft} | {type:"quantity";id:string;value:number}
  | {type:"select"|"bought"|"favorite";id:string;value:boolean}
  | {type:"listFavorite";value:boolean} | {type:"budget";amount:number;currency:string}
  | {type:"intent";id:string;value:"wish"|"consider"} | {type:"reorderItems";category:ShoppingCategory;ids:string[]}
  | {type:"considerItem";draft:ShoppingEditorDraft;value:"wish"|"consider"};
export type ShoppingOperation = { operationId:string } & (
  {type:"addCatalog"; products:ShoppingCatalogReference[]} |
  {type:"command";revision:number;changes:ShoppingCommandChange[]} | ShoppingCommandChange |
  {type:"saveItem"; draft:ShoppingEditorDraft} | {type:"draft"; draft?:ShoppingEditorDraft} |
  {type:"bought"; id:string; value:boolean} | {type:"select"; id:string; value:boolean} |
  {type:"quantity"; id:string; value:number} | {type:"delete"; id:string; confirmed:true} |
  {type:"catalogVisibility";id:string;hidden:boolean} | {type:"store"; value:string} | {type:"favorite"; id:string; value:boolean} | {type:"favorite"; product:ShoppingCatalogReference; value:boolean} |
  {type:"price"; id:string; value:number; unit:ShoppingUnit; observationId:string} |
  {type:"preferences";value:ShoppingPreferences} | {type:"budget";value?:ShoppingBudget} | {type:"dismissSuggestion";key:string} | {type:"tesoDraft";id:string;value?:ShoppingTesoDraft} |
  {type:"location"; id:string; aisle:string} | {type:"finish"; confirmed:true;receipt?:ShoppingBudget} |
  {type:"repeatPurchase"; purchaseId:string; ids:string[]} |
  {type:"category"; id:string; category:ShoppingCategory} |
  {type:"collapse"; category:ShoppingCategory; value:boolean} |
  {type:"reorderItems"; category:ShoppingCategory; ids:string[]} |
  {type:"reorderCategories"; ids:ShoppingCategory[]} |
  {type:"next"; ids:string[]; confirmed:true} |
  {type:"selectPrice"; id:string; priceId:string} |
  {type:"importLegacy"; sourceId:string; names:string[]; confirmed:true}
);
export const shoppingId = () => "shop_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2);
export const shoppingName = (s:string) => s.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g," ");
export const emptyShopping = ():ShoppingDocument => ({version:1,categoryOrder:SHOPPING_CATEGORIES.map(c=>c[0]),collapsed:[],items:[],operations:[]});
export function shoppingDecimal(value:string, optional=false):number|undefined {
  const s=value.trim(); if(!s && optional)return undefined;
  const spanishGrouped=/^\d{1,3}(?:\.\d{3})+,\d+$/.test(s);
  const integerGrouped=/^\d{1,3}(?:\.\d{3}){2,}$/.test(s);
  if(!/^\d+(?:[.,]\d+)?$/.test(s)&&!spanishGrouped&&!integerGrouped)throw Error("Introduce un número válido, por ejemplo 1,5 o 1.250,50.");
  // A single dot keeps its established decimal meaning; mixed Spanish grouping is unambiguous.
  const n=Number((spanishGrouped||integerGrouped?s.replace(/\./g,""):s).replace(",","."));
  if(!Number.isFinite(n)||n<=0||n>1e9)throw Error("La cantidad o el precio debe ser mayor que 0 y menor o igual a 1.000.000.000.");
  return n;
}
export const isShoppingMeasure = (unit:ShoppingUnit):unit is "kg"|"g"|"litros"|"ml" =>
  unit==="kg"||unit==="g"||unit==="litros"||unit==="ml";

export const SHOPPING_QUANTITY_ERROR="Usa una cantidad entera mayor que cero.";
export function isShoppingQuantity(value:number):boolean {
  return Number.isSafeInteger(value)&&value>=1&&value<=1e9;
}
export function shoppingQuantity(raw:string):number {
  const value=Number(raw);
  if(!/^\d+$/.test(raw.trim())||!isShoppingQuantity(value))throw Error(SHOPPING_QUANTITY_ERROR);
  return value;
}
export function stepShoppingQuantity(raw:string,direction:-1|1):string|undefined {
  const next=shoppingQuantity(raw)+direction;
  return isShoppingQuantity(next)?String(next):undefined;
}
/** Only called for an explicit step in the editor. The proposal is saved as a draft first. */
export function stepShoppingDraftQuantity(raw:string,direction:-1|1):string|undefined {
  const value=Number(raw.replace(",","."));
  if(/^\d+$/.test(raw)&&isShoppingQuantity(value))return stepShoppingQuantity(raw,direction);
  const suggested=direction===1?Math.ceil(value):Math.floor(value);
  return String(isShoppingQuantity(suggested)?suggested:1);
}
const categoryValid = (v:unknown):v is ShoppingCategory => SHOPPING_CATEGORIES.some(c=>c[0]===v);
const unitValid = (v:unknown):v is ShoppingUnit => SHOPPING_UNITS.includes(v as ShoppingUnit);
const positive = (v:unknown):v is number => typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1e9;
export function shoppingDate(value:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+"T12:00:00"),[y,m,day]=value.split("-").map(Number);
  return d.getFullYear()===y&&d.getMonth()+1===m&&d.getDate()===day;
}
const checkSize = (quantity:unknown,unit:unknown) => {
  if(quantity===undefined&&unit===undefined)return;
  if(!positive(quantity)||!unitValid(unit)||unit==="paquetes")throw Error("Indica tamaño y unidad verificables del envase.");
};
export function validateShopping(doc:ShoppingDocument):void {
  if (doc?.favorite !== undefined && typeof doc.favorite !== "boolean" || doc?.budget !== undefined
    && (!positive(doc.budget?.amount) || doc.budget.amount > 1_000_000 || !/^[A-Z]{3}$/.test(doc.budget.currency)))
    throw Error("El presupuesto o favorito de la lista no es válido.");
  if(doc?.version!==1||!Array.isArray(doc.items)||!Array.isArray(doc.operations)||doc.operations.some(id=>typeof id!=="string")
    ||!Array.isArray(doc.categoryOrder)||doc.categoryOrder.length!==12||new Set(doc.categoryOrder).size!==12||doc.categoryOrder.some(c=>!categoryValid(c))
    ||!Array.isArray(doc.collapsed)||doc.collapsed.some(c=>!categoryValid(c)))throw Error("La compra guardada no es válida. Se conserva sin modificar.");
  if(doc.store!==undefined&&typeof doc.store!=="string")throw Error("El supermercado guardado no es válido.");
  if(doc.purchases!==undefined&&(!Array.isArray(doc.purchases)||doc.purchases.some(p=>!p.id||!shoppingDate(p.date)||typeof p.store!=="string"||!Array.isArray(p.items))))throw Error("El historial guardado no es válido.");
  for(const purchase of doc.purchases||[])validateShopping({...emptyShopping(),items:purchase.items});
  if(doc.locations!==undefined&&(!Array.isArray(doc.locations)||doc.locations.some(p=>typeof p.store!=="string"||typeof p.itemId!=="string"||typeof p.aisle!=="string"||[p.x,p.y].some(n=>n!==undefined&&(typeof n!=="number"||!Number.isFinite(n))))))throw Error("La ubicación guardada no es válida.");
  if(doc.checkouts!==undefined&&(!Array.isArray(doc.checkouts)||doc.checkouts.some(p=>typeof p.store!=="string"||![p.x,p.y].every(Number.isFinite))))throw Error("La caja guardada no es válida.");
  const validMoney=(value:ShoppingBudget)=>value&&Number.isFinite(value.amount)&&value.amount>=0&&value.amount<=1e9&&/^[A-Z]{3}$/.test(value.currency);
  if(doc.budget!==undefined&&!validMoney(doc.budget))throw Error("Revisa el presupuesto y su moneda.");
  if(doc.preferences!==undefined&&(!doc.preferences||typeof doc.preferences.updatePrices!=="boolean"||typeof doc.preferences.recommendations!=="boolean"||!["metric","us"].includes(doc.preferences.measureSystem)))throw Error("Revisa las preferencias de compra.");
  if(doc.dismissedSuggestions!==undefined&&(!Array.isArray(doc.dismissedSuggestions)||doc.dismissedSuggestions.some(key=>typeof key!=="string")))throw Error("Las sugerencias guardadas no son válidas.");
  if(doc.purchases?.some(p=>p.receipt!==undefined&&!validMoney(p.receipt)))throw Error("Revisa el importe declarado del ticket.");
  const ids=new Set<string>();
  for(const item of doc.items){
    if(!item.id||ids.has(item.id)||!Number.isInteger(item.revision)||item.revision<1||typeof item.name!=="string"||!item.name.trim()
      ||!categoryValid(item.category)||!positive(item.quantity)||!unitValid(item.unit)||!Number.isFinite(item.order)
      ||[item.bought,item.usual,item.selected].some(v=>typeof v!=="boolean")||typeof item.notes!=="string"||!Array.isArray(item.prices))throw Error("Hay un artículo inválido. No se ha cambiado la lista.");
    if(item.intent!==undefined&&!["wish","consider"].includes(item.intent))throw Error("La intención de compra no es válida.");
    if([item.brand,item.variety,item.format].some(v=>v!==undefined&&typeof v!=="string")||item.favorite!==undefined&&typeof item.favorite!=="boolean")throw Error("La presentación guardada no es válida.");
    if([item.customCatalog,item.catalogHidden].some(v=>v!==undefined&&typeof v!=="boolean")||item.catalogStamp!==undefined&&!Number.isFinite(item.catalogStamp))throw Error("El catálogo personal no es válido.");
    ids.add(item.id); checkSize(item.packageQuantity,item.packageUnit);
    const priceIds=new Set<string>();
    for(const p of item.prices){
      if(!p.id||priceIds.has(p.id)||!positive(p.price)||typeof p.store!=="string"||!p.store.trim()||!/^[A-Z]{3}$/.test(p.currency)
        ||!shoppingDate(p.observedOn)||!unitValid(p.purchaseUnit)||typeof p.brand!=="string"||typeof p.format!=="string"||p.variety!==undefined&&typeof p.variety!=="string"||p.product!==undefined&&typeof p.product!=="string")throw Error("Hay un precio inválido. No se ha cambiado la lista.");
      checkSize(p.packageQuantity,p.packageUnit);priceIds.add(p.id);
    }
    if(item.selectedPriceId&&!priceIds.has(item.selectedPriceId))throw Error("El precio seleccionado ya no está disponible.");
  }
  if(doc.pendingEditor)validateEditorShape(doc.pendingEditor);
}
function validateEditorShape(d:ShoppingEditorDraft) {
  if([d?.customCatalog,d?.catalogOnly].some(v=>v!==undefined&&typeof v!=="boolean"))throw Error("El catálogo del borrador no es válido.");
  if(!d||!d.id||!d.observationId||!categoryValid(d.category)||!unitValid(d.unit)||!unitValid(d.packageUnit)||d.packageUnit as string==="paquetes"
    ||!unitValid(d.priceUnit)||d.priceUnit as string==="paquetes"||typeof d.usual!=="boolean"||d.variety!==undefined&&typeof d.variety!=="string"||d.favorite!==undefined&&typeof d.favorite!=="boolean"
    ||[d.name,d.quantity,d.packageQuantity,d.notes,d.store,d.price,d.currency,d.observedOn,d.priceQuantity,d.brand,d.format].some(v=>typeof v!=="string"))throw Error("El borrador no es válido.");
}
const catalogue:Partial<Record<ShoppingCategory,string[]>> = {
  produce:["manzana","manzanas","platano","platanos","tomate","tomates","patata","patatas","lechuga","cebolla","zanahoria"],
  bakery:["pan","baguette","bollos","croissant"],meat:["pollo","ternera","jamon","carne","pavo"],
  fish:["merluza","salmon","sardinas","pescado"],dairy:["leche","huevos","huevo","yogur","queso","mantequilla"],
  frozen:["helado","helados","guisantes congelados"],pantry:["azucar","sal","arroz","pasta","harina","lentejas","garbanzos","aceite","conservas"],
  drinks:["agua","cerveza","vino","zumo"],care:["champu","gel de ducha","pasta de dientes","desodorante"],
  cleaning:["detergente","lejia","lavavajillas","suavizante","papel higienico"],pets:["pienso","arena para gatos"],
};
export function suggestShoppingCategory(name:string,doc:ShoppingDocument):ShoppingCategory {
  const n=shoppingName(name),previous=doc.items.find(i=>shoppingName(i.name)===n);
  if(previous)return previous.category;
  // Exact local terms only; uncertain combinations stay in Otros.
  return (Object.entries(catalogue).find(([,names])=>names?.includes(n))?.[0] as ShoppingCategory)||"other";
}
export function shoppingEditor(item?:ShoppingItem):ShoppingEditorDraft {
  const last=item?.prices.find(p=>p.id===item.selectedPriceId)||item?.prices.at(-1);
  const measure=usableShoppingMeasure(item?.measureInput,item?.packageQuantity,item?.packageUnit);
  return {id:item?.id||shoppingId(),expectedRevision:item?.revision,name:item?.name||"",category:item?.category||"other",quantity:String(item?.quantity??1),unit:item?.unit||"unidades",
    ...(measure?{measureQuantity:measure.quantity,measureUnit:measure.unit}:{}),
    packageQuantity:item?.packageQuantity===undefined?"":String(item.packageQuantity),packageUnit:item?.packageUnit||"kg",notes:item?.notes||"",usual:item?.usual??true,
    store:item?.preferredStore||"",price:"",currency:last?.currency||"EUR",observedOn:localShoppingDate(),priceQuantity:"",priceUnit:"kg",brand:item?.brand??last?.brand??"",format:item?.format??last?.format??"",variety:item?.variety||"",favorite:item?.favorite||false,customCatalog:item?.customCatalog,observationId:shoppingId()};
}
export function localShoppingDate(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function editorItem(d:ShoppingEditorDraft,doc:ShoppingDocument):ShoppingItem {
  validateEditorShape(d);
  const old=doc.items.find(i=>i.id===d.id),name=d.name.trim();
  if(!name)throw Error("Escribe el nombre del producto.");
  if(old?.revision!==d.expectedRevision)throw Error("El artículo cambió durante la edición. Conserva el borrador y vuelve a abrir el artículo.");
  const measured=d.measureQuantity?.trim()?convertShoppingMeasure(shoppingDecimal(d.measureQuantity)!,d.measureUnit||d.packageUnit):undefined;
  const quantity=shoppingQuantity(d.quantity),size=d.measureQuantity!==undefined?measured?.quantity:shoppingDecimal(d.packageQuantity,true);
  const sizeUnit=measured?.unit??d.packageUnit;
  const measureInput=measured&&d.measureQuantity!==undefined?{quantity:d.measureQuantity.trim(),unit:d.measureUnit||d.packageUnit,canonicalQuantity:measured.quantity,canonicalUnit:measured.unit}:undefined;
  if(doc.items.some(i=>i.id!==d.id&&i.category===d.category&&shoppingName(i.name)===shoppingName(name)&&shoppingName(i.brand??i.prices.at(-1)?.brand??"")===shoppingName(d.brand)&&shoppingName(i.format??i.prices.at(-1)?.format??"")===shoppingName(d.format)&&shoppingName(i.variety||"")===shoppingName(d.variety||"")&&i.packageQuantity===size&&i.packageUnit===(size===undefined?undefined:sizeUnit)))throw Error("Ya existe esa presentación. Edita su fila para cambiar cantidad.");
  const prices=[...(old?.prices||[])];let selectedPriceId=old?.selectedPriceId;
  if(d.price.trim()){
    // A manually entered price may be useful before a supermarket is chosen.
    // Keep its origin explicit so it never masquerades as a store observation.
    const priceStore=d.store.trim()||"Sin supermercado";
    if(!/^[A-Z]{3}$/.test(d.currency.trim().toUpperCase()))throw Error("Usa una moneda de tres letras, por ejemplo EUR.");
    if(!shoppingDate(d.observedOn))throw Error("La fecha del precio debe ser AAAA-MM-DD y existir.");
    const explicitSize=d.pricePerPresentation?undefined:shoppingDecimal(d.priceQuantity,true);
    const priceSize=explicitSize??(isShoppingMeasure(d.unit)?1:size);
    const priceUnit=explicitSize!==undefined?d.priceUnit:isShoppingMeasure(d.unit)?d.unit:sizeUnit;
    prices.push({id:d.observationId,store:priceStore,price:shoppingDecimal(d.price)!,currency:d.currency.trim().toUpperCase(),observedOn:d.observedOn,
      purchaseUnit:d.unit,...(d.pricePerPresentation?{perPresentation:true as const,...(size!==undefined&&!isShoppingMeasure(d.unit)?{packageQuantity:size,packageUnit:sizeUnit}:{})}:{packageQuantity:priceSize,packageUnit:priceSize===undefined?undefined:priceUnit}),
      origin:"user",...(measureInput?{measureInput}:{}),brand:d.brand.trim(),format:d.format.trim(),variety:d.variety?.trim()||"",product:name});
    selectedPriceId=d.observationId;
  }
  return {...old,id:d.id,revision:(old?.revision||0)+1,name,category:d.category,quantity,unit:d.unit,
    packageQuantity:size,packageUnit:size===undefined?undefined:sizeUnit,measureInput,bought:old?.bought??false,usual:d.usual,selected:old?.selected??!d.catalogOnly,
    order:old?.category===d.category?old.order:Math.max(-1,...doc.items.filter(i=>i.category===d.category).map(i=>i.order))+1,notes:d.notes,preferredStore:d.store.trim(),prices,selectedPriceId,
    brand:d.brand.trim(),format:d.format.trim(),variety:d.variety?.trim()||"",favorite:d.favorite??old?.favorite??false,...((d.customCatalog||old?.customCatalog)?{customCatalog:true,catalogStamp:Date.now()}:{} )};
}
export function legacyShoppingCandidates(content:string):string[] {
  return [...new Set(content.split(/\r?\n/).map(s=>s.replace(/^\s*(?:[-•*]|\d+[.)])?\s*(?:\[[ xX]\])?\s*/,"").trim()).filter(Boolean))];
}
export function applyShoppingOperation(current:ShoppingDocument,op:ShoppingOperation):ShoppingDocument {
  validateShopping(current);
  if(!op.operationId||typeof op.operationId!=="string")throw Error("Falta el identificador de operación.");
  if(current.operations.includes(op.operationId))return current;
  if(op.type==="command"){
    if(!Array.isArray(op.changes)||!op.changes.length||op.changes.length>60||op.changes.some(change=>!change||!["saveItem","quantity","select","bought","favorite","listFavorite","budget","intent","considerItem","reorderItems"].includes(change.type)))throw Error("Orden de compras no válida.");
    const next=op.changes.reduce((doc,change,index)=>applyShoppingOperation(doc,{...change,operationId:op.operationId+":"+index} as ShoppingOperation),current);
    return {...next,operations:[...current.operations,op.operationId].slice(-200)};
  }
  const doc:ShoppingDocument=JSON.parse(JSON.stringify(current));
  const item=(id:string)=>{const i=doc.items.find(i=>i.id===id);if(!i)throw Error("El producto ya no está disponible.");return i;};
  const permutation=(before:string[],after:string[])=>before.length===after.length&&new Set(after).size===after.length&&after.every(id=>before.includes(id));
  switch(op.type){
    case "addCatalog": {
      if(!Array.isArray(op.products)||!op.products.length)throw Error("Selecciona productos antes de guardar.");
      const seen=new Set<string>();
      for(const product of op.products){
        if(!categoryValid(product.category)||!product.name?.trim())throw Error("Producto de catálogo inválido.");
        if(product.quantity!==undefined&&!isShoppingQuantity(product.quantity))throw Error(SHOPPING_QUANTITY_ERROR);
        const key=product.id||product.category+":"+shoppingName(product.name);
        if(seen.has(key))continue;seen.add(key);
        const matches=doc.items.filter(i=>product.id?i.id===product.id:i.category===product.category&&shoppingName(i.name)===shoppingName(product.name));
        if(matches.length>1)throw Error("Hay varias presentaciones de «"+product.name+"». Elige la presentación guardada.");
        const existing=matches[0];
        if(product.id&&!existing)throw Error("El producto guardado cambió. Revisa la selección.");
        if(existing){
          if(existing.selected)continue;
          if(!isShoppingQuantity(existing.quantity))throw Error("Corrige la cantidad antigua de «"+existing.name+"» antes de añadirlo.");
          existing.selected=true;existing.bought=false;
          if(product.quantity!==undefined)existing.quantity=product.quantity;
        }else{
          const draft={...shoppingEditor(),name:product.name,category:product.category,quantity:String(product.quantity??1)};
          doc.items.push(editorItem(draft,doc));
        }
      }
      break;
    }
    case "draft": if(op.draft){validateEditorShape(op.draft);if(doc.pendingEditor&&doc.pendingEditor.id!==op.draft.id)throw Error("Hay otro borrador pendiente. Recupéralo o descártalo antes de editar otro producto.");}doc.pendingEditor=op.draft;break;
    case "saveItem": {const next=editorItem(op.draft,doc);doc.items=doc.items.some(i=>i.id===next.id)?doc.items.map(i=>i.id===next.id?next:i):[...doc.items,next];if(doc.pendingEditor?.id===next.id)delete doc.pendingEditor;break;}
    // Status and participation do not conflict with an editor: saveItem retains their current values.
    case "bought": {if(typeof op.value!=="boolean")throw Error("Estado inválido.");item(op.id).bought=op.value;break;}
    case "select": {
      if(typeof op.value!=="boolean")throw Error("Selección inválida.");
      const selected=item(op.id);selected.selected=op.value;if(op.value)delete selected.intent;break;
    }
    case "listFavorite": if(typeof op.value!=="boolean")throw Error("Favorito inválido.");doc.favorite=op.value;break;
    case "budget": doc.budget={amount:op.amount,currency:op.currency};break;
    case "intent": {
      const current=item(op.id);
      if(!current.selected)current.intent=op.value;
      break;
    }
    case "considerItem": {
      if(doc.items.some(row=>row.id===op.draft.id))throw Error("La ficha del producto cambió.");
      doc.items.push({...editorItem({...op.draft,catalogOnly:true},doc),intent:op.value});
      break;
    }
    case "quantity": {if(!isShoppingQuantity(op.value))throw Error(SHOPPING_QUANTITY_ERROR);const i=item(op.id);i.quantity=op.value;i.revision++;break;}
    case "catalogVisibility": {if(typeof op.hidden!=="boolean")throw Error("Visibilidad inválida.");const i=item(op.id);i.catalogHidden=op.hidden;i.catalogStamp=Date.now();i.revision++;break;}
    case "store": if(typeof op.value!=="string")throw Error("Supermercado inválido.");doc.store=op.value.trim();break;
    case "favorite": {
      if(typeof op.value!=="boolean")throw Error("Favorito inválido.");
      if("product" in op){
        const p=op.product;if(!p||!categoryValid(p.category)||!p.name?.trim())throw Error("Producto de catálogo inválido.");
        const matches=doc.items.filter(i=>p.id?i.id===p.id:i.category===p.category&&shoppingName(i.name)===shoppingName(p.name));
        if(matches.length>1)throw Error("Hay varias presentaciones. Elige el producto guardado.");
        if(matches[0])matches[0].favorite=op.value;
        else{if(p.id)throw Error("El producto guardado cambió. Revisa el catálogo.");doc.items.push(editorItem({...shoppingEditor(),name:p.name,category:p.category,catalogOnly:true,favorite:op.value},doc));}
      }else item(op.id).favorite=op.value;
      break;
    }
    case "price": {
      const i=item(op.id);const priceStore=doc.store||"Sin supermercado";
      if(!positive(op.value)||op.unit!==i.unit||!op.observationId)throw Error("Introduce el precio de esta presentación.");
      const previous=shoppingPriceFor(i,priceStore);
      const p:ShoppingPrice={id:op.observationId,store:priceStore,price:op.value,origin:"user",currency:previous?.currency||"EUR",observedOn:localShoppingDate(),purchaseUnit:i.unit,perPresentation:true,...(i.packageQuantity!==undefined&&!isShoppingMeasure(i.unit)?{packageQuantity:i.packageQuantity,packageUnit:i.packageUnit}:{}),
        brand:i.brand??previous?.brand??"",format:i.format??previous?.format??""};
      p.product=i.name;p.variety=i.variety||"";p.brand=i.brand??i.prices.at(-1)?.brand??"";p.format=i.format??i.prices.at(-1)?.format??"";
      i.prices.push(p);i.selectedPriceId=p.id;i.catalogStamp=Date.now();break;
    }
    case "location": {item(op.id);if(!doc.store)throw Error("Selecciona un supermercado.");if(typeof op.aisle!=="string")throw Error("Ubicación inválida.");doc.locations=(doc.locations||[]).filter(l=>l.store!==doc.store||l.itemId!==op.id);if(op.aisle.trim())doc.locations.push({store:doc.store,itemId:op.id,aisle:op.aisle.trim()});break;}
    case "preferences": doc.preferences={...op.value};break;
    case "budget": if(op.value)doc.budget={...op.value};else delete doc.budget;break;
    case "dismissSuggestion": if(!op.key||op.key.length>500)throw Error("Sugerencia no válida.");doc.dismissedSuggestions=[...new Set([...(doc.dismissedSuggestions||[]),op.key])];break;
    case "tesoDraft": {const i=item(op.id);if(op.value){if(!validTesoFoodCode(op.value.code)||typeof op.value.comment!=="string"||op.value.comment.length>300||op.value.itemId!==i.id||op.value.name!==i.name||op.value.brand!==(i.brand||"")||op.value.format!==(i.format||"")||op.value.variety!==(i.variety||"")||!shoppingDate(op.value.date))throw Error("Revisa la valoración y la presentación del producto.");i.tesoDraft={...op.value};}else delete i.tesoDraft;break;}
    case "finish": {
      if(op.confirmed!==true)throw Error("Confirma el cierre de la compra.");
      if(doc.purchases?.some(p=>p.id===op.operationId))break;
      const picked=doc.items.filter(i=>i.selected&&i.bought);if(!picked.length)throw Error("No hay productos cogidos para guardar.");
      doc.purchases=[...(doc.purchases||[]),{id:op.operationId,date:localShoppingDate(),store:doc.store||"",items:JSON.parse(JSON.stringify(picked)),estimatedTotals:shoppingEstimate({...doc,items:picked}).totals,...(op.receipt?{receipt:{...op.receipt}}:{})}];
      for(const i of picked)i.selected=false;break;
    }
    case "repeatPurchase": {
      const purchase=doc.purchases?.find(row=>row.id===op.purchaseId);
      const ids=new Set(op.ids);
      const selected=purchase?.items.filter(row=>ids.has(row.id))??[];
      if(!ids.size||selected.length!==ids.size)throw Error("Selecciona productos de esta compra.");
      for(const snapshot of selected){
        const current=doc.items.find(row=>row.id===snapshot.id)??doc.items.find(row=>
          row.category===snapshot.category&&row.unit===snapshot.unit&&shoppingName(row.name)===shoppingName(snapshot.name)
          && shoppingName(row.brand??row.prices.at(-1)?.brand??"")===shoppingName(snapshot.brand??snapshot.prices.at(-1)?.brand??"")
          && shoppingName(row.format??row.prices.at(-1)?.format??"")===shoppingName(snapshot.format??snapshot.prices.at(-1)?.format??"")
          && shoppingName(row.variety??"")===shoppingName(snapshot.variety??"")
          && row.packageQuantity===snapshot.packageQuantity&&row.packageUnit===snapshot.packageUnit);
        if(!isShoppingQuantity((current??snapshot).quantity))throw Error("Este producto conserva una cantidad antigua. Indica una cantidad entera antes de repetirlo.");
        if(current){current.selected=true;current.bought=false;continue;}
        const restored:ShoppingItem=JSON.parse(JSON.stringify(snapshot));
        restored.revision++;
        restored.selected=true;restored.bought=false;
        restored.order=Math.max(-1,...doc.items.filter(row=>row.category===restored.category).map(row=>row.order))+1;
        doc.items.push(restored);
      }
      break;
    }
    case "delete": if(op.confirmed!==true)throw Error("Confirma la eliminación.");item(op.id);doc.items=doc.items.filter(i=>i.id!==op.id);break;
    case "category": {if(!categoryValid(op.category))throw Error("Categoría inválida.");const i=item(op.id);i.category=op.category;i.order=Math.max(-1,...doc.items.filter(other=>other.id!==i.id&&other.category===op.category).map(i=>i.order))+1;i.revision++;break;}
    case "collapse": if(!categoryValid(op.category)||typeof op.value!=="boolean")throw Error("Categoría inválida.");doc.collapsed=doc.collapsed.filter(c=>c!==op.category);if(op.value)doc.collapsed.push(op.category);break;
    case "reorderItems": {const group=doc.items.filter(i=>i.category===op.category);if(!categoryValid(op.category)||!permutation(group.map(i=>i.id),op.ids))throw Error("El bloque cambió. Repite el arrastre.");for(const i of group)i.order=op.ids.indexOf(i.id);break;}
    case "reorderCategories": if(!permutation(doc.categoryOrder,op.ids))throw Error("El orden de secciones no es válido.");doc.categoryOrder=op.ids;break;
    case "next": if(op.confirmed!==true||!op.ids.length)throw Error("Selecciona y confirma los productos habituales.");for(const id of op.ids){const i=item(id);if(!i.usual)throw Error("Selecciona solo productos habituales.");if(!isShoppingQuantity(i.quantity))throw Error("Indica una cantidad entera antes de repetir «"+i.name+"».");i.bought=false;i.selected=true;}break;
    case "selectPrice": {const i=item(op.id);if(!i.prices.some(p=>p.id===op.priceId))throw Error("Precio no disponible.");i.selectedPriceId=op.priceId;break;}
    case "importLegacy": throw Error("La incorporación requiere comprobar la nota de origen en el almacén.");
    default: throw Error("Operación de compra desconocida.");
  }
  doc.operations=[...doc.operations,op.operationId].slice(-200);validateShopping(doc);return doc;
}
export type ShoppingFilter="all"|"pending"|"bought";
export function visibleShopping(doc:ShoppingDocument,filter:ShoppingFilter) {
  let number=0;
  return doc.categoryOrder.map(category=>({category,items:doc.collapsed.includes(category)?[]:doc.items.filter(i=>i.category===category&&(filter==="all"||i.selected&&(filter==="bought"?i.bought:!i.bought)))
    .sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)).map(item=>({item,number:++number}))}));
}
/** Presentation only: never rewrite the user's ordering or duplicate catalog entries. */
export function groupedShopping(doc:ShoppingDocument,filter:ShoppingFilter){
  return [true,false].flatMap(bought=>visibleShopping(doc,filter).map(group=>({
    ...group,key:(bought?"bought:":"pending:")+group.category,
    items:group.items.filter(({item})=>item.selected&&item.bought===bought),
  })));
}
/** Exact decimal fractions from the existing numeric contract; no persisted data is rewritten. */
function shoppingFraction(value:number):[bigint,bigint]|null {
  if(!Number.isFinite(value)||value<0)return null;
  const match=String(value).match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);if(!match)return null;
  const scale=(match[2]?.length||0)-Number(match[3]||0),coefficient=BigInt(match[1]+(match[2]||""));
  return scale>=0?[coefficient,10n**BigInt(scale)]:[coefficient*10n**BigInt(-scale),1n];
}
const shoppingMinor=(numerator:bigint,denominator:bigint)=>(numerator*200n+denominator)/(denominator*2n);
function shoppingMoney(minor:bigint):number|undefined {
  const integer=Number(minor);if(!Number.isSafeInteger(integer))return undefined;
  const value=integer/100,fraction=shoppingFraction(value);
  return fraction&&shoppingMinor(...fraction)===minor?value:undefined;
}
export function normalizedShoppingPrice(p:ShoppingPrice):{value:number;unit:"kg"|"l"|"unidad"}|null {
  if(!positive(p.packageQuantity)||!p.packageUnit||!positive(p.price))return null;
  const price=shoppingFraction(p.price)!,quantity=shoppingFraction(p.packageQuantity)!;
  const divisor=p.packageUnit==="g"||p.packageUnit==="ml"?1000n:1n,multiplier=p.packageUnit==="docenas"?12n:1n;
  const value=Number(price[0]*quantity[1]*divisor)/Number(price[1]*quantity[0]*multiplier);
  if(!Number.isFinite(value))return null;
  return {value,unit:p.packageUnit==="kg"||p.packageUnit==="g"?"kg":p.packageUnit==="litros"||p.packageUnit==="ml"?"l":"unidad"};
}
export function comparableShoppingPrices(prices:ShoppingPrice[]) {
  const groups=new Map<string,ShoppingPrice[]>();
  for(const p of prices){const n=normalizedShoppingPrice(p);if(!n||!p.brand.trim()||!p.format.trim()||!p.product?.trim())continue;
    const key=[shoppingName(p.product),p.currency,n.unit,shoppingName(p.brand),shoppingName(p.format),shoppingName(p.variety||"")].join("|");groups.set(key,[...(groups.get(key)||[]),p]);}
  return [...groups.values()].filter(g=>g.length>1).map(g=>g.sort((a,b)=>normalizedShoppingPrice(a)!.value-normalizedShoppingPrice(b)!.value));
}
export function shoppingPriceFor(item:ShoppingItem,store?:string) {
  const equivalent=(p:ShoppingPrice)=>(!store||shoppingName(p.store)===shoppingName(store))
    &&(p.product===undefined||shoppingName(item.name)===shoppingName(p.product))
    &&(item.brand===undefined||shoppingName(item.brand)===shoppingName(p.brand))
    &&(item.format===undefined||shoppingName(item.format)===shoppingName(p.format))
    &&(item.variety===undefined||shoppingName(item.variety)===shoppingName(p.variety||""));
  const selected=item.prices.find(p=>p.id===item.selectedPriceId&&equivalent(p));
  return selected||[...item.prices].reverse().find(equivalent);
}
export function shoppingPresentationPrice(item:ShoppingItem,store?:string):ShoppingPrice|undefined {
  const price=shoppingPriceFor(item,store);
  if(!price||price.purchaseUnit!==item.unit)return undefined;
  if(price.perPresentation){if(!isShoppingMeasure(item.unit)&&price.packageQuantity!==undefined&&(price.packageQuantity!==item.packageQuantity||price.packageUnit!==item.packageUnit))return undefined;return price;}
  if(price.packageQuantity===undefined)return price;
  const sameBasis=isShoppingMeasure(item.unit)
    ? price.packageQuantity===1&&price.packageUnit===item.unit
    : price.packageQuantity===item.packageQuantity&&price.packageUnit===item.packageUnit;
  return sameBasis?price:undefined;
}
export function shoppingSubtotal(i:ShoppingItem,store?:string) {
  const p=shoppingPresentationPrice(i,store),price=p&&positive(p.price)?shoppingFraction(p.price):null;
  const amount=price&&isShoppingQuantity(i.quantity)?shoppingMoney(shoppingMinor(price[0]*BigInt(i.quantity),price[1])):undefined;
  return {amount,currency:p?.currency||"EUR"};
}
export function shoppingPreferences(doc?:ShoppingDocument):ShoppingPreferences{return {...defaultShoppingPreferences(),...doc?.preferences};}
export function shoppingOptionalAmount(raw:string):number|undefined {if(!raw.trim())return undefined;if(/^0+(?:[.,]0+)?$/.test(raw.trim()))return 0;return shoppingDecimal(raw);}
export function shoppingBudgetProjection(doc:ShoppingDocument){
  const total=shoppingEstimate(doc),cart=shoppingEstimate(doc,true),pending=shoppingEstimate({...doc,items:doc.items.filter(i=>!i.bought)}),budget=doc.budget;
  let margin:number|undefined;
  if(budget){const a=shoppingFraction(budget.amount)!,b=shoppingFraction(total.totals[budget.currency]||0)!;const cents=shoppingMinor(...a)-shoppingMinor(...b);const absolute=shoppingMoney(cents<0n?-cents:cents);if(absolute!==undefined)margin=cents<0n?-absolute:absolute;}
  return {total,cart,pending,budget,margin,partial:total.unknown>0||!!budget&&Object.keys(total.totals).some(c=>c!==budget.currency)};
}
export function shoppingEstimate(doc:ShoppingDocument,boughtOnly=false) {
  const totals:Record<string,number>={},minorTotals=new Map<string,{minor:bigint;count:number}>();let unknown=0;
  for(const i of doc.items.filter(i=>i.selected&&(!boughtOnly||i.bought))){
    const {amount,currency}=shoppingSubtotal(i,doc.store);
    if(amount===undefined){unknown++;continue;}
    const fraction=shoppingFraction(amount)!,previous=minorTotals.get(currency)||{minor:0n,count:0};
    minorTotals.set(currency,{minor:previous.minor+shoppingMinor(...fraction),count:previous.count+1});
  }
  for(const [currency,total]of minorTotals){const amount=shoppingMoney(total.minor);if(amount===undefined)unknown+=total.count;else totals[currency]=amount;}
  return {totals,unknown};
}
/** Future GO IA adapter accepts structured fields only. The caller must show this preview and confirm it. */
export function previewShoppingInput(doc:ShoppingDocument,input:{name:string;quantity?:string;unit?:ShoppingUnit;category?:ShoppingCategory;id?:string}) {
  const matches=doc.items.filter(i=>shoppingName(i.name)===shoppingName(input.name));
  if(!input.name.trim()||!input.quantity||!input.unit||matches.length&&!input.id)return {needsCorrection:true as const,message:"Confirma producto, cantidad y unidad; si ya existe, selecciona su fila."};
  const existing=input.id?doc.items.find(i=>i.id===input.id):undefined;
  if(input.id&&!existing)throw Error("El producto seleccionado ya no existe.");
  const draft={...shoppingEditor(existing),name:input.name,quantity:input.quantity,unit:input.unit,category:input.category||suggestShoppingCategory(input.name,doc)};
  editorItem(draft,doc);
  return {needsCorrection:false as const,requiresConfirmation:true as const,draft,operation:{type:"saveItem" as const,operationId:shoppingId(),draft}};
}
