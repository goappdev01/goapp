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
