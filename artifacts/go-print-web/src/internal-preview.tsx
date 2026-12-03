import {useEffect,useRef,useState} from 'react';
import type {PrintResultView,PrintOption} from '@workspace/api-zod/go-print';
import type {DocumentSettingDraft} from './client-pricing';
import type {Lang} from './types';
import {json} from './api';
import {PrintLayoutControls,printPageLabel} from './print-adjustments';
import {SafeDocumentPreview} from './document-preview';
import {DocumentSummaryBlocks} from './document-summary';
import {FloatingNavigation} from './floating-navigation';
import {resultWarning} from './print-result-labels';

type InternalResult=PrintResultView&{source_page_count:number;provenance:'generated_synthetic_v1'};
export function InternalPreviewWorkspace(p:{lang:Lang;headers:Record<string,string>;send<T>(path:string,init?:RequestInit):Promise<T>;onClose():void}){
 const es=p.lang==='es',[document,setDocument]=useState('synthetic-one'),[paper,setPaper]=useState('A4');
 const [draft,setDraft]=useState<DocumentSettingDraft>({print_option_id:'',copies:'1',orientation:'portrait',color_mode:'color',sides:'single'});
 const [result,setResult]=useState<InternalResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0),[accepted,setAccepted]=useState('');
 const send=useRef(p.send);send.current=p.send;
 const modal=useRef<HTMLDivElement>(null),close=useRef(p.onClose);close.current=p.onClose;
 useEffect(()=>{
  const previous=window.document.activeElement as HTMLElement|null;modal.current?.focus();
  const keyboard=(e:KeyboardEvent)=>{
   if((window.document.activeElement as HTMLElement|null)?.closest('.document-viewer'))return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close.current();}
   if(e.key==='Tab'){const controls=[...modal.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);const first=controls[0],last=controls.at(-1);if(e.shiftKey&&window.document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&window.document.activeElement===last){e.preventDefault();first?.focus();}}
  };window.document.addEventListener('keydown',keyboard,true);return()=>{window.document.removeEventListener('keydown',keyboard,true);previous?.focus();};
 },[]);
 const key=JSON.stringify({document,paper,...draft}),headers=JSON.stringify(p.headers);
 useEffect(()=>{
  let alive=true;const abort=new AbortController();setResult(null);setAccepted('');setError(false);setBusy(true);
  const timer=setTimeout(()=>void send.current<InternalResult>('/__demo/preview/compose',{
   ...json({document,paper,orientation:draft.orientation,color_mode:draft.color_mode,sides:draft.sides,copies:Number(draft.copies),layout:draft.layout??{}}),signal:abort.signal,
  }).then(v=>{if(alive&&v.provenance==='generated_synthetic_v1')setResult(v);}).catch(()=>{if(alive)setError(true);}).finally(()=>{if(alive)setBusy(false);}),350);
  return()=>{alive=false;clearTimeout(timer);abort.abort();};
 },[key,retry,headers]);
 const patch=(v:Partial<DocumentSettingDraft>)=>setDraft(old=>({...old,...v}));
 const select=(label:string,value:string,values:[string,string][],change:(v:string)=>void)=><label className="field"><span>{label}</span><select aria-label={label} value={value} onChange={e=>change(e.target.value)}>{values.map(([v,text])=><option key={v} value={v}>{text}</option>)}</select></label>;
 const name=document==='synthetic-one'?(es?'Documento sintético de una página':'One-page synthetic document'):(es?'Documento sintético de tres páginas':'Three-page synthetic document');
 const option={id:'internal-synthetic',active:true,options:{paper_size:paper,paper_type:es?'Perfil de ensayo':'Rehearsal profile',color_mode:draft.color_mode,sides:draft.sides}} as PrintOption;
 return <div ref={modal} tabIndex={-1} className="internal-preview-workspace" role="dialog" aria-modal="true" aria-label={es?'Ensayo interno de previsualización':'Internal preview rehearsal'}>
  <div className="internal-preview-content client-configuration">
   <h2>{es?'Ensayo interno':'Internal rehearsal'}</h2>
   <p className="notice warning">{es?'Documento sintético generado por GO. Sin pedido, precio ni impresión física. Área imprimible de ensayo: 5 mm; no es un perfil de impresora verificado.':'GO-generated synthetic document. No order, price or physical printing. Rehearsal printable area: 5 mm; not a verified printer profile.'}</p>
   <div className="compact-option-grid">
    {select(es?'Documento':'Document',document,[['synthetic-one',es?'Una página':'One page'],['synthetic-three',es?'Tres páginas':'Three pages']],v=>{setDocument(v);patch({layout:undefined});})}
    {select(es?'Formato':'Size',paper,[['A4','A4'],['A3','A3']],setPaper)}
    {select(es?'Orientación':'Orientation',draft.orientation!,[['portrait',es?'Vertical':'Portrait'],['landscape',es?'Horizontal':'Landscape']],v=>patch({orientation:v as 'portrait'|'landscape'}))}
    {select(es?'Color':'Colour',draft.color_mode!,[['color',es?'Color':'Colour'],['black_white',es?'Blanco y negro':'Black & white']],v=>patch({color_mode:v as 'color'|'black_white'}))}
    {select(es?'Caras':'Sides',draft.sides!,[['single',es?'Una cara':'Single sided'],['double',es?'Doble cara':'Double sided']],v=>patch({sides:v as 'single'|'double'}))}
   </div>
   <PrintLayoutControls compact draft={draft} total={document==='synthetic-one'?1:3} plan={result?.plan} lang={p.lang} onChange={patch}/>
   {busy&&<p role="status">{es?'Preparando composición…':'Preparing layout…'}</p>}
   {error&&<p role="alert" className="notice error">{es?'No se pudo generar este ensayo. Revisa el intervalo y los márgenes.':'Unable to generate this rehearsal. Check the range and margins.'}<button type="button" onClick={()=>setRetry(n=>n+1)}>{es?'Reintentar':'Retry'}</button></p>}
   {result?.ready&&result.preview_path&&<>
    <SafeDocumentPreview path={result.preview_path} headers={p.headers} lang={p.lang} internalSynthetic thumbnail paperResult configurationHash={result.configuration_hash} pageLabels={result.plan?.pages.map(page=>printPageLabel(result.plan!,page,p.lang))}/>
    {result.plan?.warnings.map(code=><p className="notice warning" key={code}>{resultWarning(code,p.lang)}</p>)}
    <button type="button" className={`acceptance-button ${accepted===result.configuration_hash?'accepted':'pending'}`} onClick={()=>void send.current<{configuration_hash:string}>(result.preview_path!+'/accept',json({configuration_hash:result.configuration_hash})).then(v=>setAccepted(v.configuration_hash)).catch(()=>setError(true))}>✓ {accepted===result.configuration_hash?(es?'Ensayo aceptado':'Rehearsal accepted'):(es?'Aceptar visualización de ensayo':'Accept rehearsal preview')}</button>
    <DocumentSummaryBlocks name={name} draft={draft} options={[{...option,id:draft.print_option_id}]} products={null} lang={p.lang} sourcePages={result.source_page_count} plan={result.plan}/>
   </>}
  </div>
  <FloatingNavigation lang={p.lang} audience="staff" depth={0} overlayOpen onBack={p.onClose} onHome={p.onClose}/>
 </div>;
}

/** Hidden unless this server explicitly offers the internal, authorised route. */
export function InternalPreviewLauncher(p:{lang:Lang;headers:Record<string,string>;send<T>(path:string,init?:RequestInit):Promise<T>}){
 const [available,setAvailable]=useState(false),[open,setOpen]=useState(false),send=useRef(p.send);send.current=p.send;
 const key=JSON.stringify(p.headers);
 useEffect(()=>{let alive=true;setAvailable(false);void send.current<{available:boolean}>('/__demo/preview/capabilities').then(v=>{if(alive)setAvailable(v.available===true);}).catch(()=>{});return()=>{alive=false;};},[key]);
 if(!available)return null;
 return <><button type="button" onClick={()=>setOpen(true)}>{p.lang==='es'?'Ensayo interno de previsualización':'Internal preview rehearsal'}</button>{open&&<InternalPreviewWorkspace {...p} onClose={()=>setOpen(false)}/>}</>;
}
