import { normalizedShoppingPrice, shoppingPresentationPrice, shoppingSubtotal, isShoppingMeasure, type ShoppingItem } from "./shoppingNote";
import { multiplyShoppingMeasure, usableShoppingMeasure } from "./shoppingMeasures";
export function shoppingProductFacts(item:ShoppingItem,store?:string){
 const price=shoppingPresentationPrice(item,store),original=usableShoppingMeasure(item.measureInput,item.packageQuantity,item.packageUnit);
 const normalized=price?normalizedShoppingPrice(price.perPresentation?item.packageQuantity&&item.packageUnit?{...price,packageQuantity:item.packageQuantity,packageUnit:item.packageUnit}:isShoppingMeasure(item.unit)||item.unit==="unidades"||item.unit==="docenas"?{...price,packageQuantity:1,packageUnit:item.unit}:price:price):null;
 const totalContent=item.packageQuantity&&item.packageUnit?{quantity:multiplyShoppingMeasure(item.packageQuantity,String(item.quantity)),unit:item.packageUnit}:undefined;
 return {subtotal:shoppingSubtotal(item,store),totalContent,original,normalized,
  per100:normalized&&(normalized.unit==="kg"||normalized.unit==="l")?{value:normalized.value/10,unit:normalized.unit==="kg"?"100 g":"100 ml"}:undefined};
}
