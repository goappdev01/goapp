import type { GoEntry } from "@/components/AgendaOperativa";
import type { ShoppingRemoteSnapshot } from "./shoppingRemoteStore";

/** A checkpoint retains the exact inputs, including fields unknown to this client. */
export type ShoppingConflict = { id:string; listId:string; path:string[]; local:unknown; remote:unknown; base:unknown };
export type ShoppingRecoveryReview = {
  version:1; local:GoEntry[]; remote:ShoppingRemoteSnapshot; baseline:ShoppingRemoteSnapshot|null;
  localActiveListId:string|null; merged:GoEntry[]; conflicts:ShoppingConflict[];
};
export type ShoppingRecoveryChoices = Record<string,"local"|"remote">;
export const orderedShoppingValue = (value:unknown):unknown => Array.isArray(value)?value.map(orderedShoppingValue)
  :value&&typeof value==="object"?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,orderedShoppingValue(item)])):value;
export const sameShoppingValue = (a:unknown,b:unknown) => JSON.stringify(orderedShoppingValue(a))===JSON.stringify(orderedShoppingValue(b));
const clone=<T,>(value:T):T=>value===undefined?value:JSON.parse(JSON.stringify(value));
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const arrayKey=(path:string[],value:unknown):string|undefined=>{
  if(!object(value))return;
  const field=path.at(-1);
  if(field==="locations"&&typeof value.store==="string"&&typeof value.itemId==="string")return JSON.stringify([value.store,value.itemId]);
  if(field==="checkouts"&&typeof value.store==="string")return value.store;
  return typeof value.id==="string"&&value.id?value.id:undefined;
};
const keyed=(path:string[],value:unknown[]):boolean=>{
  const keys=value.map(item=>arrayKey(path,item));return keys.every(key=>key!==undefined)&&new Set(keys).size===keys.length;
};

/** Preserve independent fields and stable IDs; differing concurrent values require review even without a baseline. */
export function buildShoppingRecovery(local:GoEntry[],remote:ShoppingRemoteSnapshot,baseline:ShoppingRemoteSnapshot|null,localActiveListId:string|null,
  choices:ShoppingRecoveryChoices={}):ShoppingRecoveryReview {
  const conflicts:ShoppingConflict[]=[];
  function conflict(listId:string,path:string[],base:unknown,left:unknown,right:unknown):unknown{
    const id=JSON.stringify([listId,...path]);
    conflicts.push({id,listId,path,base:clone(base),local:clone(left),remote:clone(right)});
    return clone(choices[id]==="remote"?right:left);
  }
  function merge(listId:string,path:string[],base:unknown,left:unknown,right:unknown):unknown{
    if(sameShoppingValue(left,right))return clone(left);
    // These stamps describe storage, not a choice about a product. Keep exact originals in checkpoints.
    const stamp=path.at(-1);
    if(stamp==="createdAt"||stamp==="updatedAt"||stamp==="catalogStamp"){
      const time=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?value:typeof value==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(value)?Date.parse(value):NaN;
      const a=time(left),b=time(right);
      if(Number.isFinite(a)&&Number.isFinite(b))return clone(stamp==="createdAt"?(a<=b?left:right):(a>=b?left:right));
    }
    if(sameShoppingValue(left,base))return clone(right);
    if(sameShoppingValue(right,base))return clone(left);
    const field=path.at(-1);
    // Revisions are guards, not user data. Both original guards remain in the checkpoint.
    if(field==="revision"&&typeof left==="number"&&typeof right==="number")return Math.max(left,right)+1;
    if(path.length===2&&path[0]==="note"&&field==="operationId")return clone(right);
    if((object(base)||base===undefined)&&object(left)&&object(right)){
      const previous=object(base)?base:{},result:Record<string,unknown>={};
      for(const key of new Set([...Object.keys(right),...Object.keys(left),...Object.keys(previous)])){
        const value=merge(listId,[...path,key],previous[key],left[key],right[key]);
        if(value!==undefined)result[key]=value;
      }
      if(typeof left.revision==="number"&&typeof right.revision==="number"&&!sameShoppingValue(result,left)&&!sameShoppingValue(result,right))result.revision=Math.max(left.revision,right.revision)+1;
      return result;
    }
    if(Array.isArray(left)&&Array.isArray(right)&&(Array.isArray(base)||base===undefined)){
      const prior=Array.isArray(base)?base:[];
      if(field==="operations"&&[...prior,...left,...right].every(item=>typeof item==="string"))
        return [...new Set([...right,...left])];
      if(field==="collapsed"&&[...prior,...left,...right].every(item=>typeof item==="string"))
        return [...new Set([...right,...left])].filter(item=>merge(listId,[...path,item],prior.includes(item),left.includes(item),right.includes(item)));
      if([prior,left,right].every(items=>keyed(path,items))){
        const before=new Map(prior.map(item=>[arrayKey(path,item)!,item])),a=new Map(left.map(item=>[arrayKey(path,item)!,item])),b=new Map(right.map(item=>[arrayKey(path,item)!,item]));
        return [...new Set([...b.keys(),...a.keys(),...before.keys()])].flatMap(id=>{
          const value=merge(listId,[...path,id],before.get(id),a.get(id),b.get(id));return value===undefined?[]:[value];
        });
      }
    }
    return conflict(listId,path,base,left,right);
  }
  const a=new Map(local.map(row=>[row.id,row])),b=new Map(remote.lists.map(row=>[row.id,row])),prior=new Map((baseline?.lists??[]).map(row=>[row.id,row]));
  const merged:GoEntry[]=[];
  for(const id of new Set([...b.keys(),...a.keys()])){
    const left=a.get(id),right=b.get(id),base=prior.get(id);
    // Missing local storage does not mean an intentional deletion. Trash is an explicit row flag.
    if(!left){merged.push(clone(right!));continue;}
    if(!right){
      const value=base?conflict(id,[],base,left,undefined):clone(left);
      if(value)merged.push(value as GoEntry);continue;
    }
    const value=merge(id,[],base,left,right);
    if(value)merged.push(value as GoEntry);
  }
  return {version:1,local:clone(local),remote:clone(remote),baseline:clone(baseline),localActiveListId,merged,conflicts};
}
export function resolveShoppingRecovery(review:ShoppingRecoveryReview,choices:ShoppingRecoveryChoices):GoEntry[]{
  if(review.conflicts.some(field=>choices[field.id]!=="local"&&choices[field.id]!=="remote"))throw Error("Elige una versión para cada cambio antes de continuar.");
  if(review.conflicts.some(field=>field.path.length===0&&field.remote===undefined&&choices[field.id]==="remote"))throw Error("La lista ausente en GO debe conservarse desde este dispositivo; no se eliminará su copia.");
  return buildShoppingRecovery(review.local,review.remote,review.baseline,review.localActiveListId,choices).merged;
}

const fieldNames:Record<string,string>={quantity:"Cantidad",name:"Producto",unit:"Unidad",bought:"Cogido",selected:"En la lista",notes:"Notas",title:"Nombre de lista",store:"Supermercado",pendingEditor:"Borrador",prices:"Precios",deleted:"Papelera",estado:"Estado",categoryOrder:"Orden de categorías",order:"Orden",preferredStore:"Supermercado preferido",brand:"Marca",format:"Formato"};
export function shoppingConflictLabel(review:ShoppingRecoveryReview,field:ShoppingConflict):string{
  const row=review.local.find(row=>row.id===field.listId)||review.remote.lists.find(row=>row.id===field.listId);
  const items=[...(row?.note?.shopping?.items??[]),...(review.remote.lists.find(row=>row.id===field.listId)?.note?.shopping?.items??[])],item=items.find(item=>field.path.includes(item.id));
  return (row?.note?.title||"Lista")+" · "+(item?item.name+" · ":"")+(field.path.length?(fieldNames[field.path.at(-1)!]||"Detalle pendiente"):"Lista completa");
}
export function shoppingRecoveryValue(value:unknown):string{
  if(value===undefined)return "No figura en esta versión";
  if(value===null)return "Sin valor";
  if(typeof value==="boolean")return value?"Sí":"No";
  if(typeof value!=="object")return typeof value==="number"&&Math.abs(value)>1e11?"Información conservada":String(value);
  if(Array.isArray(value))return value.map(shoppingRecoveryValue).join(" · ")||"Vacío";
  const record=value as Record<string,unknown>;
  if(record.note&&typeof record.note==="object"){
    const note=record.note as {title?:string;shopping?:{items?:{name:string;quantity:number;unit:string;selected:boolean;bought:boolean}[]}};
    return (note.title||"Lista")+"\n"+(note.shopping?.items??[]).map(item=>item.name+" × "+item.quantity+" "+item.unit+(item.bought?" · Cogido":item.selected?" · Pendiente":" · Fuera de la lista")).join("\n");
  }
  if(typeof record.name==="string")return record.name+(typeof record.quantity==="number"?" × "+record.quantity+(typeof record.unit==="string"?" "+record.unit:""):"");
  if(typeof record.price==="number")return record.price+" "+(record.currency||"EUR")+(typeof record.store==="string"?" · "+record.store:"");
  if(typeof record.title==="string")return record.title;
  return "Información conservada";
}
