/** Manual nail-service fields keep incomplete text separate from confirmed numeric values. */
export function parseNailsDurationInput(raw:string):number|undefined{
  const text=raw.trim();if(!/^\d+$/.test(text))return;
  const value=Number(text);return Number.isSafeInteger(value)&&value>0?value:undefined;
}
export function parseNailsPriceInput(raw:string):number|undefined{
  const text=raw.trim();if(!/^\d+(?:[.,]\d+)?$/.test(text))return;
  const value=Number(text.replace(",","."));return Number.isFinite(value)&&value>=0?value:undefined;
}
export type NailsServiceInput={duration:number;price:number;durationInput?:string;priceInput?:string};
export function nailsServiceInputValues(service:NailsServiceInput){
  // Existing or reviewed imported values are already explicit; opening the form does not require retyping them.
  const duration=service.durationInput===undefined
    ?Number.isSafeInteger(service.duration)&&service.duration>0?service.duration:undefined
    :parseNailsDurationInput(service.durationInput);
  const price=service.priceInput===undefined
    ?Number.isFinite(service.price)&&service.price>=0?service.price:undefined
    :parseNailsPriceInput(service.priceInput);
  return {duration,price,invalid:duration===undefined?"duration" as const:price===undefined?"price" as const:undefined};
}
