import type { SavedService } from "@/contexts/GoBusinessConfigContext";
import type { CatalogImportService } from "./catalogImport";
import type { BusinessConfig } from "@/contexts/GoBusinessConfigContext";
import type { BookableItem } from "./booking";

export const legacyCatalogId=(businessId:string,name:string)=>businessId+"_service_"+Array.from(name.normalize("NFKC").trim().toLowerCase()).map(c=>c.codePointAt(0)!.toString(16)).join("_");
export const catalogServiceId=(businessId:string,service:SavedService)=>service.catalogId??legacyCatalogId(businessId,service.name);
const nameKey=(name:string)=>name.normalize("NFKC").trim().toLocaleLowerCase("es");
/** Review may only update an explicitly chosen existing identity; default duplicates are skipped. Existing timing/photos/capacity stay intact. */
export function mergeReviewedCatalog(existing:SavedService[],rows:(CatalogImportService & {updateId?:string})[],businessId:string):SavedService[] {
  const result=existing.map(v=>({...v,catalogId:catalogServiceId(businessId,v)}));
  for(const row of rows){
    if(row.name.trim().length<2||!Number.isFinite(row.price)||row.price<0||row.price>100000||!Number.isInteger(row.duration)||row.duration<1||row.duration>1440)
      throw new Error("Revisa nombre, precio y duración antes de guardar.");
    const title=row.variant?`${row.name.trim()} (${row.variant.trim()})`:row.name.trim();
    const match=result.findIndex(v=>nameKey(v.name)===nameKey(title));
    if(row.updateId){
      const index=result.findIndex(v=>v.catalogId===row.updateId);
      if(index<0||match>=0&&match!==index)throw new Error("El catálogo ha cambiado. Revisa de nuevo la propuesta.");
      result[index]={...result[index],name:title,price:row.price,duration:row.duration,description:row.description,category:row.category};
    }else if(match<0) result.push({catalogId:legacyCatalogId(businessId,title),name:title,price:row.price,duration:row.duration,description:row.description,category:row.category,capacity:1});
  }
  return result;
}
export function mergeReviewedBusinessCatalog(config:BusinessConfig,rows:CatalogImportService[],businessId:string):BusinessConfig {
  const products=[...(config.catalogProducts??[])];
  for(const row of rows.filter(v=>v.kind==="product")){
    const title=row.variant?`${row.name.trim()} (${row.variant.trim()})`:row.name.trim();
    const index=products.findIndex(v=>nameKey(v.title)===nameKey(title)&&nameKey(String(v.catalogMetadata?.category??""))===nameKey(row.category??""));
    const previous=row.updateId?products.find(v=>v.id===row.updateId):undefined;
    if(row.updateId&&!previous)throw Error("El producto ha cambiado. Revisa la propuesta.");
    if(previous && index>=0 && products[index].id!==previous.id)throw Error("Ya existe otro producto con ese nombre y categoría.");
    if(!row.name.trim()||row.name.trim().length>120||!Number.isFinite(row.price)||row.price<0||row.price>100000||row.duration!==0)throw Error("Revisa el nombre y precio del producto.");
    if(index>=0&&!row.updateId)continue;
    const product:BookableItem={...previous,id:previous?.id??businessId+"_product_"+legacyCatalogId("",title+"|"+(row.category??"")),businessId,title,
      description:row.description,type:"product",catalogKind:"product",durationMinutes:0,price:row.price,priceKnown:true,currency:"EUR",customerCapacity:previous?.customerCapacity??1,unitQuantity:previous?.unitQuantity??1,paymentRequired:previous?.paymentRequired??false,active:previous?.active??true,visible:previous?.visible??true,
      catalogMetadata:{...previous?.catalogMetadata,category:row.category,variant:row.variant,
        ...(row.menuSectionOrder!==undefined?{menuSectionOrder:row.menuSectionOrder}:{}),
        ...(row.menuItemOrder!==undefined?{menuItemOrder:row.menuItemOrder}:{}),
        ...(row.menuSourceOrder!==undefined?{menuSourceOrder:row.menuSourceOrder}:{}),
        categoryConfirmed:row.categoryConfirmed===true&&!!row.category?.trim()}};
    if(previous)products[products.indexOf(previous)]=product;else products.push(product);
  }
  const serviceRows=rows.filter(v=>v.kind!=="product");
  return {...config,services:serviceRows.length?mergeReviewedCatalog(config.services,serviceRows,businessId):config.services,catalogProducts:products};
}
