import type {OperationPrice, PrintLayoutPlan, PrintOption} from '@workspace/api-zod/go-print';
import {printLayoutSettingsSchema} from '@workspace/api-zod/go-print';
import type {DocumentSettingDraft} from './client-pricing';
import type {PublicProducts} from './immediate';
import {printingChoices} from './guided-order';
import {clientFormatLabel, clientPrintVariants, selectedClientVariant,clientVariantFinish} from './client-print-catalog';
import {money} from './i18n';
import type {Lang} from './types';

/** Settings are descriptive; only a current server price line can supply money. */
export function DocumentSummaryBlocks(p:{name:string;draft:DocumentSettingDraft;options:PrintOption[];products:PublicProducts|null;lang:Lang;sourcePages?:number;plan?:PrintLayoutPlan|null;line?:OperationPrice['lines'][number]}) {
 const es=p.lang==='es',pending=es?'Pendiente':'Pending',d=p.draft,o=printingChoices(d,p.options),variant=selectedClientVariant(clientPrintVariants(p.options,p.products),d,p.products);
 const grams=p.line?.options_snapshot.grammage??variant?.grammage;
 const finish=p.line?.options_snapshot.finish??clientVariantFinish(variant,d,p.products),products=p.products?.products.filter(v=>d.product_ids?.includes(v.id))??[];
 const materials=products.filter(v=>v.pricing_kind==='complete'||v.component==='material_upgrade'),extras=products.filter(v=>!materials.includes(v));
 const parsed=printLayoutSettingsSchema.safeParse(d.layout??{}),layout=parsed.success?parsed.data:null,range=layout?.page_range;
 const pages=p.sourcePages??p.plan?.source_page_count??p.plan?.pages.length;
 const validPages=Number.isInteger(pages)&&pages!>0,selection=validPages&&(!range||range.from>=1&&range.to<=pages!&&range.from<=range.to)?range?`${range.from}–${range.to} (${range.to-range.from+1})`:(es?'Todas':'All'):pending;
 const value=(text:string|undefined|null)=>text||pending;
 const row=(label:string,text:string)=><div key={label}><dt>{label}</dt><dd>{text}</dd></div>;
 const block=(title:string,rows:ReturnType<typeof row>[])=><section className="document-summary-block"><h4>{title}</h4><dl>{rows}</dl></section>;
 return <div className="document-summary-blocks">
  {block(es?'Documento':'Document',[
   row(es?'Archivo':'File',p.name),row(es?'Páginas':'Pages',validPages?String(pages):(es?'Pendientes de análisis':'Awaiting analysis')),
   row(es?'Selección':'Selection',selection),
  ])}
  {block(es?'Papel':'Paper',[
   row(es?'Formato':'Size',value(o.paper_size?clientFormatLabel(o.paper_size,p.products):null)),
   row(es?'Tipo':'Type',/(?:^|[·|\s])DEMO\s*$/i.test(o.paper_type??'')?(es?'Oferta pendiente de configurar':'Paper offer not configured'):value(o.paper_type)),
   row(es?'Gramaje':'Weight',grams!=null?`${grams} g/m²`:(es?'Disponibilidad pendiente':'Availability pending')),
   ...(finish?[row(es?'Acabado':'Finish',finish)]:[]),
   ...materials.map((v,i)=>row(`${es?'Producto':'Product'}${materials.length>1?` ${i+1}`:''}`,v.name)),
  ])}
  {block(es?'Impresión':'Printing',[
   row(es?'Color':'Colour',o.color_mode==='color'?(es?'Color':'Colour'):o.color_mode==='black_white'?(es?'Blanco y negro':'Black & white'):pending),
   row(es?'Orientación':'Orientation',d.orientation==='landscape'?(es?'Horizontal':'Landscape'):d.orientation==='portrait'?(es?'Vertical':'Portrait'):pending),
   row(es?'Caras':'Sides',o.sides==='double'?(es?'Doble cara':'Double sided'):o.sides==='single'?(es?'Una cara':'Single sided'):pending),
   row(es?'Copias':'Copies',d.copies),
   ...(p.line?[row(es?'Caras impresas':'Printed sides',String(p.line.printed_sides)),row(es?'Hojas físicas':'Physical sheets',String(p.line.physical_sheets))]:[]),
  ])}
  {extras.length>0&&block(es?'Servicios':'Services',extras.map((v,i)=>row(`${es?'Servicio':'Service'} ${i+1}`,v.name)))}
  {block(es?'Tamaño y ajuste':'Size and layout',[
   row(es?'Ajuste':'Sizing',!layout?pending:layout.mode==='fit'?(es?'Ajustar a página':'Fit to page'):layout.mode==='actual'?(es?'Tamaño real':'Actual size'):`${layout.scale_percent} %`),
   ...(p.plan?[row(es?'Escala aplicada':'Applied scale',p.plan.pages.length===1?`${Math.round(p.plan.pages[0].scale*10000)/100} %`:(es?'Según cada página':'Per page'))]:[]),
   row(es?'Márgenes solicitados':'Requested margins',layout?`${layout.margins_mm.top} / ${layout.margins_mm.right} / ${layout.margins_mm.bottom} / ${layout.margins_mm.left} mm`:pending),
   row(es?'Área imprimible':'Printable area',p.plan?.paper.verified?(es?'Perfil verificado':'Verified profile'):(es?'Pendiente de comprobar':'Verification pending')),
   ...(layout?[row(es?'Posición':'Position',`${layout.centered?(es?'Centrado':'Centred'):(es?'Desde el margen':'From margin')}${layout.offset_x_mm||layout.offset_y_mm?` (${layout.offset_x_mm}, ${layout.offset_y_mm} mm)`:''}`)]:[]),
  ])}
  {block(es?'Precio':'Price',[row(es?'Documento':'Document',p.line?money(p.line.line_total_minor,'EUR',p.lang):(es?'Cálculo pendiente':'Calculation pending'))])}
 </div>;
}
