import {useEffect,useRef} from 'react';
import {type PrintOption,type PrintResultView,type PrintShop} from '@workspace/api-zod/go-print';
import type {DocumentSettingDraft} from './client-pricing';
import type {PublicProducts,ImmediateController} from './immediate';
import type {ClientReviewController} from './review-flow';
import {ClientReview,SessionDocumentPicker,immediateDocumentOptions} from './client-actions';
import {PrintLayoutControls,PreparedPaperPreview} from './print-adjustments';
import {changePrintingChoice,printingChoices} from './guided-order';
import type {Lang} from './types';
export function PrintResultWorkspace(p:{files:File[];settings:DocumentSettingDraft[];index:number;options:PrintOption[];products:PublicProducts|null;shop:PrintShop;controller:ImmediateController;review:ClientReviewController;lang:Lang;configurationError?:string;onSelect(index:number):void;onSetting(index:number,patch:Partial<DocumentSettingDraft>):void;onEdit(index:number):void;onAcceptConfiguration?(index:number):void;onCollection?():void;canCreateCollection?:boolean}){
 const saved=useRef(new Map<File,PrintResultView>()),es=p.lang==='es',choice=p.review.previewChoice;
 useEffect(()=>{if(p.files.length&&!choice)p.review.choosePreview('preview');},[choice,p.files.length,p.review.choosePreview]);
 if(!p.files.length)return null;
 const summary=<ClientReview files={p.files} settings={p.settings} options={p.options} products={p.products} shop={p.shop} controller={p.controller} lang={p.lang} onOptions={p.onEdit} configurationAccepted={p.files.every((_,i)=>p.review.configured(i)||p.review.state?.documents?.[i]?.configuration_accepted)} enforceReview={false} review={p.review.state} canCreateCollection={p.canCreateCollection} onCollection={p.onCollection}/>;
 if(choice==='skip')return <section className="paper-result-workspace"><button type="button" onClick={()=>p.review.choosePreview('preview')}>{es?'Visualizar':'Preview'}</button>{summary}</section>;
 const index=Math.min(p.index,p.files.length-1),file=p.files[index],draft=p.settings[index],d=p.review.state?.print_result?.documents[index];if(d?.plan)saved.current.set(file,d);const known=d?.plan?d:saved.current.get(file),plan=known?.plan;
 const choices=immediateDocumentOptions(p.options,p.products,draft),current=printingChoices(draft,choices);
 const sizes=[...new Set(choices.filter(o=>o.options.color_mode===current.color_mode&&o.options.sides===current.sides&&o.options.paper_type===current.paper_type).map(o=>o.options.paper_size))];
 return <section className="paper-result-workspace">
  <SessionDocumentPicker files={p.files} index={index} lang={p.lang} onSelect={p.onSelect}/>
  {Boolean(p.review.error)&&<p role="alert" className="notice error">{es?'No se pudo actualizar la composición. Conservamos tus ajustes.':'Could not update the layout. Your settings are preserved.'}<button type="button" onClick={p.review.refresh}>{es?'Reintentar':'Retry'}</button></p>}
  <PreparedPaperPreview result={d} controller={p.controller} lang={p.lang}/>
  <PrintLayoutControls draft={draft} plan={plan} total={p.review.sourcePageCount?.(index)??plan?.source_page_count??plan?.pages.length} lang={p.lang} busy={p.controller.sending} onChange={patch=>p.onSetting(index,patch)}/>
  {plan&&<>
   <p className="paper-dimensions">{plan.paper.name} · {plan.paper.width_mm} × {plan.paper.height_mm} mm · {draft.copies} {es?'copias':'copies'}</p>
   <section className="paper-result-settings" aria-label={es?'Ajustar impresión':'Adjust printing'}>
    <fieldset className="sheet-choice"><legend>{es?'Orientación':'Orientation'}</legend><div>{(['portrait','landscape'] as const).map(value=><button type="button" key={value} aria-pressed={(draft.orientation??'portrait')===value} onClick={()=>p.onSetting(index,{orientation:value})}>{value==='portrait'?(es?'Vertical':'Portrait'):(es?'Horizontal':'Landscape')}</button>)}</div></fieldset>
    <fieldset className="sheet-choice"><legend>{es?'Papel':'Paper'}</legend><div>{sizes.map(value=><button type="button" key={value} aria-pressed={current.paper_size===value} onClick={()=>p.onSetting(index,changePrintingChoice(draft,{paper_size:value},choices))}>{value}</button>)}</div></fieldset>
   </section>
  </>}
  {p.configurationError&&<p className="sheet-error" role="alert">{p.configurationError}</p>}
  {p.onAcceptConfiguration&&<button type="button" className={`acceptance-button ${p.review.configured(index)||p.review.state?.documents?.[index]?.configuration_accepted?'accepted':'pending'}`} disabled={p.controller.sending||p.review.saving} onClick={()=>p.onAcceptConfiguration?.(index)}>✓ {es?'Aceptar configuración':'Accept settings'}</button>}
  <button type="button" onClick={()=>p.review.choosePreview('skip')}>{es?'Continuar por el resumen':'Continue with summary'}</button>
  {summary}
 </section>;
}
