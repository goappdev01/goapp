import type { MeasureUnit } from "./shoppingNote";
export const SHOPPING_DISPLAY_UNITS=["g","kg","ml","litros","unidades","docenas","oz","lb","US fl oz","US pt","US qt","US gal"] as const;
export type ShoppingDisplayUnit=typeof SHOPPING_DISPLAY_UNITS[number];
export type ShoppingMeasureInput={quantity:string;unit:ShoppingDisplayUnit;canonicalQuantity:number;canonicalUnit:MeasureUnit};
// NIST HB44 Appendix C: avoirdupois mass and U.S. liquid volume, never imperial gallons.
const US:Partial<Record<ShoppingDisplayUnit,{factor:string;unit:"g"|"ml"}>>={
 oz:{factor:"28.349523125",unit:"g"},lb:{factor:"453.59237",unit:"g"},
 "US fl oz":{factor:"29.5735295625",unit:"ml"},"US pt":{factor:"473.176473",unit:"ml"},
 "US qt":{factor:"946.352946",unit:"ml"},"US gal":{factor:"3785.411784",unit:"ml"},
};
/** Exact terminating conversion before returning the existing numeric storage contract. */
export function multiplyShoppingMeasure(value:number,factor:string){
 const parts=(text:string)=>{const m=text.match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);if(!m)throw Error("Medida no válida.");return {digits:BigInt(m[1]+(m[2]||"")),scale:(m[2]?.length||0)-Number(m[3]||0)};};
 const a=parts(String(value)),b=parts(factor),scale=a.scale+b.scale,raw=String(a.digits*b.digits);
 return Number(scale>0?raw.padStart(scale+1,"0").slice(0,-scale)+"."+raw.padStart(scale+1,"0").slice(-scale):raw+"0".repeat(-scale));
}
export function convertShoppingMeasure(quantity:number,unit:ShoppingDisplayUnit):{quantity:number;unit:MeasureUnit}{
 if(!Number.isFinite(quantity)||quantity<=0||!SHOPPING_DISPLAY_UNITS.includes(unit))throw Error("Indica contenido y unidad válidos.");
 const us=US[unit],converted=us?multiplyShoppingMeasure(quantity,us.factor):quantity;
 if(!Number.isFinite(converted)||converted<=0||converted>1e9)throw Error("El contenido convertido supera el tamaño admitido.");
 return {quantity:converted,unit:us?.unit??unit as MeasureUnit};
}
export function usableShoppingMeasure(input:ShoppingMeasureInput|undefined,quantity:number|undefined,unit:MeasureUnit|undefined){
 return input&&input.canonicalQuantity===quantity&&input.canonicalUnit===unit&&SHOPPING_DISPLAY_UNITS.includes(input.unit)?input:undefined;
}
