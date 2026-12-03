import type {PrintOption} from '@workspace/api-zod/go-print';
import type {DocumentSettingDraft} from './client-pricing';
import type {ImmediateController,PublicProducts} from './immediate';
import type {Lang} from './types';
import {printingChoices} from './guided-order';
import {clientPrintVariants,selectedClientVariant,clientVariantFinish,clientFormatLabel,variantFinishes,chooseClientVariant,chooseClientFinish,type ClientPrintVariant} from './client-print-catalog';

export function CompactPrintChoices(p:{draft:DocumentSettingDraft;options:PrintOption[];products:PublicProducts|null;lang:Lang;busy:boolean;controller?:ImmediateController;onChange(patch:Partial<DocumentSettingDraft>):void}){
 const es=p.lang==='es',variants=clientPrintVariants(p.options,p.products),selected=selectedClientVariant(variants,p.draft,p.products),choice=printingChoices(p.draft,p.options),finish=clientVariantFinish(selected,p.draft,p.products);
 const unique=<T,>(v:T[])=>[...new Set(v)];
 if(!variants.length)return <p className="notice warning" role="alert">{!p.options.some(o=>o.active)?(es?'Esta imprenta no tiene modalidades de impresión disponibles.':'This shop has no printing options available.'):(es?'Falta configurar la oferta de papeles y formatos de esta imprenta.':'This shop must configure its paper and format catalogue.')}</p>;
 const bySize=variants.filter(v=>v.option.options.paper_size===choice.paper_size),byColour=bySize.filter(v=>v.option.options.color_mode===choice.color_mode),bySides=byColour.filter(v=>v.option.options.sides===choice.sides),byPaper=bySides.filter(v=>v.option.options.paper_type===choice.paper_type);
 const material=byPaper.filter(v=>v.grammage===(selected?.grammage??null)),finishes=unique(material.flatMap(v=>variantFinishes(v,p.draft,p.products))),sizes=unique(variants.map(v=>v.option.options.paper_size));
 const score=(v:ClientPrintVariant)=>{const o=v.option.options;return (o.paper_size===choice.paper_size?64:0)+(o.paper_type===choice.paper_type?32:0)+(o.color_mode===choice.color_mode?16:0)+(o.sides===choice.sides?8:0)+(v.grammage===(selected?.grammage??null)?4:0)+(v.finish===finish?2:0)+(v===selected?1:0);};
 function choose(candidates:ClientPrintVariant[]){const next=[...candidates].sort((a,b)=>score(b)-score(a)||a.option.id.localeCompare(b.option.id)||a.products.map(p=>p.id).join().localeCompare(b.products.map(p=>p.id).join()))[0];if(next)p.onChange(chooseClientVariant(next,p.draft,p.products));}
 function select(label:string,value:string,values:string[],onChange:(v:string)=>void,names:(v:string)=>string=v=>v){return values.length?<label className="field"><span>{label}</span><select aria-label={label} disabled={p.busy} value={values.includes(value)?value:''} onChange={e=>onChange(e.target.value)}>{!values.includes(value)&&<option value="" disabled>{es?'Selecciona':'Select'}</option>}{values.map(v=><option key={v} value={v}>{names(v)}</option>)}</select></label>:null;}
 const photo=sizes.filter(size=>variants.some(v=>v.option.options.paper_size===size&&v.photo)),regular=sizes.filter(size=>!photo.includes(size));
 const finishName=(v:string)=>!v?(es?'Sin acabado adicional':'No additional finish'):/^(mate|matte)$/i.test(v)?(es?'Mate':'Matte'):/^(brillo|brillante|glossy|gloss)$/i.test(v)?(es?'Brillo':'Glossy'):v;
 const services=p.products?.products.filter(v=>v.active&&!v.retired&&v.unit_price_minor!==null&&v.pricing_kind==='supplement'&&v.component!=='material_upgrade'&&!v.finish&&!v.grammage&&(!v.sizes.length||v.sizes.includes(choice.paper_size))&&(!v.paper_type||v.paper_type===choice.paper_type)&&(!v.color_modes.length||v.color_modes.includes(choice.color_mode as 'black_white'|'color'))&&(!v.sides.length||v.sides.includes(choice.sides as 'single'|'double')))??[];
 const same=material.filter(v=>v.finish===(selected?.finish??''));
 return <>
  <div className="compact-option-grid">
   <label className="field"><span>{es?'Tamaño':'Size'}</span><select aria-label={es?'Tamaño':'Size'} value={sizes.includes(choice.paper_size)?choice.paper_size:''} disabled={p.busy} onChange={e=>choose(variants.filter(v=>v.option.options.paper_size===e.target.value))}>
    {!sizes.includes(choice.paper_size)&&<option value="" disabled>{es?'Selecciona':'Select'}</option>}
    {regular.map(size=><option key={size} value={size}>{clientFormatLabel(size,p.products)}</option>)}
    {photo.length>0&&<optgroup label={es?'Fotografía':'Photography'}>{photo.map(size=><option key={size} value={size}>{clientFormatLabel(size,p.products)}</option>)}</optgroup>}
   </select></label>
   {select(es?'Orientación':'Orientation',p.draft.orientation??'',['portrait','landscape'],v=>p.onChange({orientation:v as 'portrait'|'landscape'}),v=>v==='portrait'?(es?'Vertical':'Portrait'):(es?'Horizontal':'Landscape'))}
   {select(es?'Color':'Colour',choice.color_mode,unique(bySize.map(v=>v.option.options.color_mode)),value=>choose(bySize.filter(v=>v.option.options.color_mode===value)),v=>v==='color'?(es?'Color':'Colour'):(es?'Blanco y negro':'Black & white'))}
   {select(es?'Caras':'Sides',choice.sides,unique(byColour.map(v=>v.option.options.sides)),value=>choose(byColour.filter(v=>v.option.options.sides===value)),v=>v==='single'?(es?'Una cara':'Single sided'):(es?'Doble cara':'Double sided'))}
   {choice.sides==='double'&&select(es?'Volteo':'Binding',p.draft.duplex_binding??'long_edge',['long_edge','short_edge'],v=>p.onChange({duplex_binding:v as 'long_edge'|'short_edge'}),v=>v==='long_edge'?(es?'Borde largo':'Long edge'):(es?'Borde corto':'Short edge'))}
   <div className="compact-paper-row">{select(es?'Papel':'Paper',choice.paper_type,unique(bySides.map(v=>v.option.options.paper_type)),value=>choose(bySides.filter(v=>v.option.options.paper_type===value)))}</div>
   {byPaper.some(v=>v.grammage!==null)?select(es?'Gramaje':'Weight',String(selected?.grammage??''),unique(byPaper.map(v=>String(v.grammage??''))),value=>choose(byPaper.filter(v=>String(v.grammage??'')===value)),v=>v?`${v} g/m²`:(es?'Disponibilidad pendiente':'Availability pending')):<p className="grammage-pending" role="status">{es?'Gramaje: disponibilidad pendiente':'Paper weight: availability pending'}</p>}
   {finishes.some(Boolean)&&select(es?'Acabado':'Finish',finish,finishes,value=>{const exact=material.find(v=>v.finish===value);if(exact)choose([exact]);else if(selected)p.onChange(chooseClientFinish(selected,value,p.draft,p.products));},finishName)}
   {same.length>1&&select(es?'Servicio':'Service',selected?.option.id??'',unique(same.map(v=>v.option.id)),id=>choose(same.filter(v=>v.option.id===id)),id=>{const v=same.find(v=>v.option.id===id);return v?.products[0]?.name??v?.option.label??(es?'Impresión':'Printing');})}
  </div>
  {!selected&&<p className="sheet-error" role="alert">{es?'Selecciona un papel y una modalidad disponibles.':'Select an available paper and print service.'}</p>}
  {services.length>0&&<details className="compact-option-extras"><summary>{es?'Servicios adicionales':'Additional services'}</summary><fieldset disabled={p.busy}>{services.map(v=><label className="check-line" key={v.id}><input type="checkbox" checked={p.draft.product_ids?.includes(v.id)??false} onChange={e=>p.onChange({product_ids:e.target.checked?[...(p.draft.product_ids??[]).filter(id=>!p.products?.products.some(other=>other.id===id&&other.pricing_kind==='supplement'&&other.component===v.component)),v.id]:(p.draft.product_ids??[]).filter(id=>id!==v.id)})}/>{v.name}</label>)}</fieldset></details>}
  {p.controller&&p.products?.products.some(v=>v.active&&!v.retired&&v.pricing_kind==='independent')&&<details className="compact-option-extras"><summary>{es?'Productos del pedido':'Order products'}</summary>{p.products.products.filter(v=>v.active&&!v.retired&&v.pricing_kind==='independent').map(v=><label className="field" key={v.id}>{v.name}<input type="number" min={0} max={10000} step={1} inputMode="numeric" value={p.controller!.items[v.id]??'0'} disabled={p.busy} onChange={e=>p.controller!.setItems(previous=>({...previous,[v.id]:e.target.value}))}/></label>)}</details>}
 </>;
}
