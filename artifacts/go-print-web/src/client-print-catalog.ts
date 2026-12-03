import type {PrintOption,PrintProduct} from '@workspace/api-zod/go-print';
import type {PublicProducts} from './immediate';
import type {DocumentSettingDraft} from './client-pricing';

export type ClientPrintVariant={option:PrintOption;products:PrintProduct[];grammage:number|null;finish:string;photo:boolean};
const offered=(p:PrintProduct)=>p.active&&!p.retired&&p.unit_price_minor!==null;
const dimensions=(name:string,products:PublicProducts|null)=>products?.formats?.find(f=>f.name===name);
export function clientFormatLabel(name:string,products:PublicProducts|null){const f=dimensions(name,products);return f?`${name} · ${f.width_mm} × ${f.height_mm} mm`:name;}
function compatible(p:PrintProduct,o:PrintOption,grammage:number|null,finish:string){return (!p.sizes.length||p.sizes.includes(o.options.paper_size))&&(!p.paper_type||p.paper_type===o.options.paper_type)&&(!p.color_modes.length||p.color_modes.includes(o.options.color_mode))&&(!p.sides.length||p.sides.includes(o.options.sides))&&(p.grammage===null||p.grammage===grammage)&&(!p.finish||p.finish===finish);}
export function clientPrintVariants(options:PrintOption[],catalog:PublicProducts|null):ClientPrintVariant[]{
 const products=catalog?.products.filter(offered)??[],mapping=catalog?.product_options??[],result:ClientPrintVariant[]=[];
 for(const option of options.filter(o=>o.active)){
  // Keep test records intact, but never present a demo-only material as an offer.
  if(/(?:^|[·|\s])DEMO\s*$/i.test(option.options.paper_type))continue;
  if(!['A4','A3'].includes(option.options.paper_size)&&!dimensions(option.options.paper_size,catalog))continue;
  const links=mapping.filter(m=>m.option_id===option.id),complete=products.filter(p=>p.pricing_kind==='complete'&&links.some(m=>m.product_id===p.id));
  const bases=links.length?complete.map(p=>[p]):[[],...products.filter(p=>p.pricing_kind==='supplement'&&p.component==='material_upgrade'&&compatible(p,option,p.grammage,p.finish??'')).map(p=>[p])];
  for(const material of bases){const grammage=material[0]?.grammage??null,finish=material[0]?.finish??'';if(material.some(p=>!compatible(p,option,grammage,finish)))continue;
   result.push({option,products:material,grammage,finish,photo:/foto|photo/i.test(option.options.paper_size+' '+material.map(p=>p.category+' '+p.name+' '+p.paper_type).join(' '))});
  }
 }
 return result;
}
export function selectedClientVariant(variants:ClientPrintVariant[],draft:DocumentSettingDraft,catalog:PublicProducts|null){
 const materialIds=(catalog?.products??[]).filter(p=>draft.product_ids?.includes(p.id)&&(p.pricing_kind==='complete'||p.component==='material_upgrade')).map(p=>p.id);
 return variants.find(v=>v.option.id===draft.print_option_id&&v.products.length===materialIds.length&&v.products.every(p=>materialIds.includes(p.id)));
}
export function clientVariantFinish(v:ClientPrintVariant|undefined,draft:DocumentSettingDraft,catalog:PublicProducts|null){return v?.finish||(catalog?.products.find(p=>p.component==='finishing'&&draft.product_ids?.includes(p.id))?.finish??'');}
export function variantFinishes(v:ClientPrintVariant,draft:DocumentSettingDraft,catalog:PublicProducts|null){
 const values=[v.finish,...(catalog?.products??[]).filter(p=>offered(p)&&p.pricing_kind==='supplement'&&p.component==='finishing'&&p.finish&&(!v.finish||v.finish===p.finish)&&compatible(p,v.option,v.grammage,p.finish)).map(p=>p.finish!)];return [...new Set(values)];
}
export function chooseClientVariant(v:ClientPrintVariant,draft:DocumentSettingDraft,catalog:PublicProducts|null):Partial<DocumentSettingDraft>{
 const extras=(catalog?.products??[]).filter(p=>offered(p)&&draft.product_ids?.includes(p.id)&&p.pricing_kind==='supplement'&&p.component!=='material_upgrade'&&compatible(p,v.option,v.grammage,v.finish||p.finish||''));
 return {...v.option.options,print_option_id:v.option.id,product_ids:[...v.products,...extras].map(p=>p.id)};
}
export function chooseClientFinish(v:ClientPrintVariant,finish:string,draft:DocumentSettingDraft,catalog:PublicProducts|null):Partial<DocumentSettingDraft>{
 const current=chooseClientVariant(v,draft,catalog),without=(current.product_ids??[]).filter(id=>!catalog?.products.some(p=>p.id===id&&p.component==='finishing'));
 const extra=finish!==v.finish?catalog?.products.find(p=>offered(p)&&p.pricing_kind==='supplement'&&p.component==='finishing'&&p.finish===finish&&compatible(p,v.option,v.grammage,finish)):undefined;
 return {...current,product_ids:extra?[...without,extra.id]:without};
}
export function clientCatalogError(options:PrintOption[],catalog:PublicProducts|null,draft:DocumentSettingDraft,lang:'es'|'en'){
 return selectedClientVariant(clientPrintVariants(options,catalog),draft,catalog)?'':lang==='es'?'Selecciona un papel y una modalidad ofertados por la imprenta.':'Select paper and a print service offered by the shop.';
}
