import type { ShoppingItem } from "./shoppingNote";
export type ShoppingTesoDraft={itemId:string;name:string;brand:string;format:string;variety:string;code:number;comment:string;date:string};
export const validTesoFoodCode=(code:number)=>Number.isInteger(code)&&code>=11&&code<=99&&code%10>=1&&code%10<=9;
export function makeShoppingTesoDraft(item:ShoppingItem,code:number,comment:string,date:string):ShoppingTesoDraft{
 if(!validTesoFoodCode(code))throw Error("Elige un código válido: decena y unidad del 1 al 9.");
 if(comment.length>300)throw Error("El comentario admite hasta 300 caracteres.");
 return {itemId:item.id,name:item.name,brand:item.brand||"",format:item.format||"",variety:item.variety||"",code,comment:comment.trim(),date};
}
export function canPrepareShoppingRating(context:string){return /^(live|demo):USER$/.test(context)||context==="live:ADMIN";}
/** No endpoint is enabled: public identity, moderation and RLS still require Nelson. */
export const SHOPPING_PUBLIC_RATINGS_AVAILABLE=false;

export type ShoppingPublicTesoEntry={ratingId:string;canonicalProductId:string;presentationId:string;gtin?:string;name:string;brand:string;format:string;code:number;comment:string;date:string;validRatingsCount:number;insufficientData:boolean};
export type ShoppingTesoDirectoryQuery={text?:string;brand?:string;format?:string;code?:number};
/** Search a supplied public projection only. Never receives a shopping document. No averages or invented meanings. */
export function filterShoppingTesoDirectory(records:readonly ShoppingPublicTesoEntry[],query:ShoppingTesoDirectoryQuery){
 const norm=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
 if(query.code!==undefined&&!validTesoFoodCode(query.code))throw Error("El código TESO debe tener decena y unidad del 1 al 9.");
 return records.filter(r=>r&&[r.ratingId,r.canonicalProductId,r.presentationId,r.name,r.brand,r.format,r.comment,r.date].every(value=>typeof value==="string")&&r.comment.length<=300&&validTesoFoodCode(r.code)&&Number.isSafeInteger(r.validRatingsCount)&&r.validRatingsCount>=0
  &&(!query.code||r.code===query.code)&&(!query.text||norm(r.name).includes(norm(query.text)))&&(!query.brand||norm(r.brand).includes(norm(query.brand)))&&(!query.format||norm(r.format).includes(norm(query.format))))
  .map(r=>({ratingId:r.ratingId,canonicalProductId:r.canonicalProductId,presentationId:r.presentationId,...(r.gtin?{gtin:r.gtin}:{}),name:r.name,brand:r.brand,format:r.format,code:r.code,comment:r.comment,date:r.date,validRatingsCount:r.validRatingsCount,insufficientData:r.insufficientData}));
}
export function previewShoppingTesoPublicDraft(draft:ShoppingTesoDraft,reference:{canonicalProductId:string;presentationId:string;gtin?:string},actor:"consumer"|"business"|"brand"|"store"|"admin",confirmed:boolean){
 if(actor!=="consumer")throw Error("Solo consumidores autorizados pueden publicar valoraciones.");
 if(confirmed!==true)throw Error("Confirma expresamente la publicación.");
 if(!reference.canonicalProductId||!reference.presentationId||!validTesoFoodCode(draft.code)||draft.comment.length>300)throw Error("Falta identificar el producto o revisar la valoración.");
 // This minimized preview is not permission to write. A future endpoint must revalidate JWT, identity, consent, moderation and RLS.
 return {version:1 as const,canonicalProductId:reference.canonicalProductId,presentationId:reference.presentationId,...(reference.gtin?{gtin:reference.gtin}:{}),name:draft.name,brand:draft.brand,format:draft.format,variety:draft.variety,code:draft.code,comment:draft.comment,date:draft.date};
}
