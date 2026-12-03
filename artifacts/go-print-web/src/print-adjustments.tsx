import {useRef,type ReactNode} from 'react';
import {printLayoutSettingsSchema,selectedPrintPages,type PrintLayoutPlan,type PrintResultView} from '@workspace/api-zod/go-print';
import type {DocumentSettingDraft} from './client-pricing';
import type {ImmediateController} from './immediate';
import type {ClientReviewController} from './review-flow';
import {SafeDocumentPreview} from './document-preview';
import {resultFailure,resultWarning} from './print-result-labels';
import type {Lang} from './types';

export function printAdjustmentError(draft:DocumentSettingDraft,total:number|undefined,lang:Lang){
 const es=lang==='es',parsed=printLayoutSettingsSchema.safeParse(draft.layout??{});
 if(!parsed.success)return es?'Revisa el intervalo, el porcentaje y los márgenes.':'Check the page range, percentage and margins.';
 if(parsed.data.page_range){if(!total)return es?'El intervalo estará disponible tras el análisis seguro.':'Page ranges are available after safe analysis.';try{selectedPrintPages(total,parsed.data.page_range);}catch{return es?`Indica un intervalo entre 1 y ${total}.`:`Enter a range between 1 and ${total}.`;}}
 return '';
}
export function printPageLabel(plan:PrintLayoutPlan,page:PrintLayoutPlan['pages'][number],lang:Lang){const es=lang==='es';return `${page.source_page?`${es?'Original':'Source'} ${page.source_page} · `:''}${es?'Hoja':'Sheet'} ${page.sheet} · ${page.face==='front'?(es?'anverso':'front'):(es?'reverso':'back')}`;}

/** Shared controls for configuration and the existing full review workspace. */
export function PrintLayoutControls(p:{draft:DocumentSettingDraft;total?:number;plan?:PrintLayoutPlan|null;lang:Lang;busy?:boolean;compact?:boolean;quantityControl?:ReactNode;onChange(patch:Partial<DocumentSettingDraft>):void}){
 const es=p.lang==='es',layout=p.draft.layout??printLayoutSettingsSchema.parse({}),range=layout.page_range;
 const change=(patch:Partial<typeof layout>)=>p.onChange({layout:{...layout,...patch}});
 const issue=printAdjustmentError(p.draft,p.total,p.lang);let count:number|undefined;try{if(p.total)count=selectedPrintPages(p.total,range).count;}catch{}
 const percentage=<label className="field"><span>{p.compact?(es?'Tamaño (%)':'Size (%)'):(es?'Tamaño de impresión (%)':'Print size (%)')}</span><input aria-label={es?'Tamaño de impresión (%)':'Print size (%)'} type="number" min={10} max={400} step={1} inputMode="decimal" disabled={p.busy} value={layout.scale_percent} onChange={e=>change({mode:'scale',scale_percent:Number(e.target.value)})}/></label>;
 return <section className="paper-result-settings document-print-adjustments" data-compact={p.compact||undefined} aria-label={es?'Páginas y tamaño de impresión':'Pages and print size'}>
  {p.compact?<label className="field compact-page-choice"><span>{es?'Páginas':'Pages'}</span><select aria-label={es?'Páginas':'Pages'} disabled={p.busy} value={range?'range':'all'} onChange={e=>{if(e.target.value==='all')change({page_range:null});else if(p.total)change({page_range:range??{from:1,to:p.total}});}}><option value="all">{es?'Todas las páginas':'All pages'}</option><option value="range" disabled={!p.total}>{es?'Seleccionar intervalo':'Select range'}</option></select></label>:<fieldset className="sheet-choice" disabled={p.busy}><legend>{es?'Páginas':'Pages'}</legend><div>
   <button type="button" aria-pressed={!range} onClick={()=>change({page_range:null})}>{es?'Todas las páginas':'All pages'}</button>
   {p.total&&<button type="button" aria-pressed={Boolean(range)} onClick={()=>change({page_range:range??{from:1,to:p.total!}})}>{es?'Seleccionar intervalo':'Select range'}</button>}
  </div></fieldset>}
  {range&&<div className="paper-result-fields page-range-fields">
   <label className="field">{p.compact?(es?'Desde':'From'):(es?'Página inicial':'First page')}<input type="number" inputMode="numeric" step={1} min={1} max={p.total} disabled={p.busy} value={range.from} onChange={e=>change({page_range:{...range,from:Number(e.target.value)}})}/></label>
   <label className="field">{p.compact?(es?'Hasta':'To'):(es?'Página final':'Last page')}<input type="number" inputMode="numeric" step={1} min={1} max={p.total} disabled={p.busy} value={range.to} onChange={e=>change({page_range:{...range,to:Number(e.target.value)}})}/></label>
  </div>}
  <p role="status" className="page-selection-count">{count!==undefined?(es?`${count} ${count===1?'página seleccionada':'páginas seleccionadas'} de ${p.total}`:`${count} selected ${count===1?'page':'pages'} of ${p.total}`):p.total?(es?'Intervalo de páginas no válido.':'Invalid page range.'):(es?'Número de páginas pendiente del análisis seguro.':'Page count pending safe analysis.')}</p>
  {p.compact&&<div className="compact-quantity-row">{p.quantityControl}{percentage}</div>}
  <fieldset className="sheet-choice" disabled={p.busy}><legend>{es?'Escala':'Scale'}</legend><div>
   {(['fit','actual','scale'] as const).filter(mode=>mode!=='actual'||p.plan?.actual_size_verified).map(mode=><button type="button" key={mode} aria-pressed={layout.mode===mode} onClick={()=>change({mode})}>{mode==='fit'?(es?'Ajustar a página':'Fit to page'):mode==='actual'?(es?'Tamaño real':'Actual size'):(es?'Porcentaje':'Percentage')}</button>)}
  </div></fieldset>
  {!p.compact&&percentage}
  {(!p.compact||layout.mode==='scale'&&!p.plan?.actual_size_verified)&&<p className="print-size-mode">{layout.mode==='fit'?(es?'Ajuste proporcional al papel. Editar el porcentaje activa la escala personalizada.':'Proportional fit to paper. Editing the percentage selects custom scaling.'):layout.mode==='actual'?(es?'100 % del tamaño físico original verificado.':'100% of the verified original physical size.'):p.plan?.actual_size_verified?(es?`${layout.scale_percent} % del tamaño original, sin deformar.`:`${layout.scale_percent}% of the original size, preserving proportions.`):(es?`${layout.scale_percent} % de la base normalizada, sin deformar. Tamaño físico original sin verificar.`:`${layout.scale_percent}% of the normalized base, preserving proportions. Original physical size is unverified.`)}</p>}
  {p.plan&&<>
   <details className="print-position-settings" open={p.compact?undefined:true}><summary hidden={!p.compact}>{es?'Márgenes y posición':'Margins and position'}</summary>
   <fieldset className="sheet-choice" disabled={p.busy}><legend>{es?'Posición':'Position'}</legend><div>
    <button type="button" aria-pressed={layout.centered} onClick={()=>change({centered:true,offset_x_mm:0,offset_y_mm:0})}>{es?'Centrado':'Centred'}</button>
    <button type="button" aria-pressed={!layout.centered} onClick={()=>change({centered:false,offset_x_mm:0,offset_y_mm:0})}>{es?'Desde el margen':'From margin'}</button>
   </div></fieldset>
   <details open={p.compact||undefined}><summary hidden={p.compact}>{es?'Márgenes y desplazamiento':'Margins and position'}</summary><div className="paper-result-fields">
    {(['top','right','bottom','left'] as const).map((edge,i)=><label className="field" key={edge}>{(es?['Superior','Derecho','Inferior','Izquierdo']:['Top','Right','Bottom','Left'])[i]} (mm)<input type="number" min={0} max={1499} step={.5} inputMode="decimal" disabled={p.busy} value={layout.margins_mm[edge]} onChange={e=>change({margins_mm:{...layout.margins_mm,[edge]:Number(e.target.value)}})}/></label>)}
    <label className="field">{es?'Desplazamiento horizontal (mm)':'Horizontal offset (mm)'}<input type="number" min={-1500} max={1500} step={.5} inputMode="decimal" disabled={p.busy} value={layout.offset_x_mm} onChange={e=>change({offset_x_mm:Number(e.target.value)})}/></label>
    <label className="field">{es?'Desplazamiento vertical (mm)':'Vertical offset (mm)'}<input type="number" min={-1500} max={1500} step={.5} inputMode="decimal" disabled={p.busy} value={layout.offset_y_mm} onChange={e=>change({offset_y_mm:Number(e.target.value)})}/></label>
   </div></details>
   </details>
  </>}
  {issue&&<p className="sheet-error" role="alert">{issue}</p>}
 </section>;
}
export function PreparedPaperPreview(p:{result:PrintResultView|undefined;controller:ImmediateController;lang:Lang;compact?:boolean}){
 const d=p.result,es=p.lang==='es';return <div className="integrated-paper-preview">
  {d?.ready&&d.preview_path?<SafeDocumentPreview path={d.preview_path} headers={p.controller.reviewAccess?.headers??{}} lang={p.lang} thumbnail compact={p.compact} configurationHash={d.configuration_hash} paperResult pageLabels={d.plan?.pages.map(page=>printPageLabel(d.plan!,page,p.lang))} onPageShown={r=>p.controller.recordResultPage(d.document_id,r)}/>:<p role="status" className="notice warning">{p.controller.preparing||d?.state==='queued'||d?.state==='rendering'?(es?'Actualizando la composición sobre papel…':'Updating the paper layout…'):resultFailure(d?.reason,p.lang)}</p>}
  {d?.plan&&<><p className="paper-dimensions">{d.plan.paper.name} · {d.plan.paper.width_mm} × {d.plan.paper.height_mm} mm</p>{d.plan.warnings.map(code=><p key={code} className="notice warning">{resultWarning(code,p.lang)}</p>)}</>}
 </div>;
}
export function DocumentPrintAdjustments(p:{file:File;index:number;draft:DocumentSettingDraft;lang:Lang;controller:ImmediateController;review:ClientReviewController;busy?:boolean;quantityControl?:ReactNode;onChange(patch:Partial<DocumentSettingDraft>):void}){
 const known=useRef(new Map<File,PrintLayoutPlan>()),d=p.review.state?.print_result?.documents[p.index];if(d?.plan)known.current.set(p.file,d.plan);
 return <section className="document-print-setup">
  <PrintLayoutControls compact quantityControl={p.quantityControl} draft={p.draft} total={p.review.sourcePageCount(p.index)} plan={d?.plan??known.current.get(p.file)} lang={p.lang} busy={p.busy} onChange={p.onChange}/>
  {Boolean(p.review.error)&&<p role="alert" className="notice error">{p.lang==='es'?'No se pudo actualizar la vista. Conservamos tus ajustes.':'Could not update the preview. Your settings are preserved.'}<button type="button" onClick={p.review.refresh}>{p.lang==='es'?'Reintentar':'Retry'}</button></p>}
  <PreparedPaperPreview compact result={d} controller={p.controller} lang={p.lang}/>
 </section>;
}
