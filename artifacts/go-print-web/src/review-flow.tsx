import {useEffect,useRef,useState} from "react";
import type {OrderReview,DocumentReview} from "@workspace/api-zod/go-print";
import type {DocumentSettingDraft} from "./client-pricing";
import type {ImmediateController} from "./immediate";
import {ApiError,json,request} from "./api";
import {SafeDocumentPreview,type PreviewReceipt} from "./document-preview";
import type {Lang} from "./types";

export function documentSettingKey(s:DocumentSettingDraft){return JSON.stringify({option:s.print_option_id,copies:Number(s.copies),orientation:s.orientation??"portrait",binding:s.duplex_binding??"long_edge",layout:s.layout??null,products:[...(s.product_ids??[])].sort(),...(s.print_option_id?{}:{paper:s.paper_size,color:s.color_mode,sides:s.sides,type:s.paper_type})});}
export function hasViewedDocument(d:DocumentReview,receipts:PreviewReceipt[]){return d.preview.ready&&d.preview.page_count>0&&new Set(receipts.filter(r=>Number.isInteger(r.page)&&r.page>=1&&r.page<=d.preview.page_count&&r.configuration_hash===d.configuration_hash&&r.document_revision===d.document_revision&&r.artifact_revision===d.preview.artifact_revision).map(r=>r.page)).size===d.preview.page_count;}
export function reviewFailure(error:unknown,lang:Lang){const es=lang==="es",code=error instanceof ApiError?error.code:"";return code==="DOCUMENT_REVIEW_CHANGED"?(es?"El documento o su configuración han cambiado. Vuelve a comprobarlo.":"The document or settings changed. Check it again."):code==="DOCUMENT_PAGES_NOT_VIEWED"?(es?"Visualiza todas las páginas antes de aceptar.":"View all pages before accepting."):code==="DOCUMENT_CONFIGURATION_REQUIRED"?(es?"Acepta primero la configuración del documento.":"Accept this document's settings first."):code==="DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED"?(es?"Falta aceptar la visualización de los documentos.":"Document preview acceptance is pending."):code==="DOCUMENT_PREVIEW_UNAVAILABLE"||code==="DOCUMENT_SECURITY_NOT_CONFIGURED"?(es?"Vista previa segura no disponible. Conservamos tu configuración.":"A safe preview is unavailable. Your settings are preserved."):(es?"No se pudo guardar la aceptación. Tus ajustes siguen guardados; vuelve a intentarlo.":"Acceptance could not be saved. Your settings are preserved; please retry.");}
export function useClientReview(files:File[],settings:DocumentSettingDraft[],controller:ImmediateController,enabled:boolean){
 const [accepted,setAccepted]=useState(new Map<File,string>()),[data,setData]=useState<OrderReview|null>(null),[dataKey,setDataKey]=useState(""),[error,setError]=useState<unknown>(null),[saving,setSaving]=useState(false),[shown,setShown]=useState<Record<string,PreviewReceipt[]>>({});
 const [previewChoice,setPreviewChoice]=useState<'preview'|'skip'|null>(null),choiceOrder=useRef('');
 const epoch=useRef(0),lock=useRef(false),current=useRef(""),boundConfigurations=useRef(new Map<File,string>()),pageCounts=useRef(new Map<File,number>());
 const path=controller.reviewAccess?.path??"",headers=JSON.stringify(controller.reviewAccess?.headers??{}),settingKey=JSON.stringify(settings.map(documentSettingKey)),fileKey=JSON.stringify(files.map(f=>[f.name,f.size,f.lastModified,f.type])),key=path+":"+fileKey+":"+settingKey;
 current.current=key;const acceptedKey=JSON.stringify(files.map((f,i)=>accepted.get(f)===documentSettingKey(settings[i])));
 const configured=(index:number)=>accepted.get(files[index])===documentSettingKey(settings[index]);
 async function sync(){
  if(!enabled||!path||controller.preparing||!controller.view)return null;
  const captured=key,generation=epoch.current;
  let next=await request<OrderReview>(path+"/review",{headers:JSON.parse(headers)});
  if(generation!==epoch.current||captured!==current.current)return null;
  for(const [i,d] of next.documents.entries())if(files[i]){if(d.preview.ready&&Number.isInteger(d.preview.page_count)&&d.preview.page_count>0)pageCounts.current.set(files[i],d.preview.page_count);else if(['expired','rejected','conversion_error','blocked'].includes(d.preview.state))pageCounts.current.delete(files[i]);}
  for(const [i,d] of next.documents.entries())if(files[i]&&configured(i)){
   const bound=boundConfigurations.current.get(files[i]);if(bound&&bound!==d.configuration_hash){setAccepted(previous=>{const value=new Map(previous);value.delete(files[i]);return value;});continue;}
   if(!d.configuration_accepted){await request(path+`/documents/${d.document_id}/configuration/accept`,json({configuration_hash:d.configuration_hash},JSON.parse(headers)));next=await request<OrderReview>(path+"/review",{headers:JSON.parse(headers)});}
   boundConfigurations.current.set(files[i],d.configuration_hash);
  }
  if(next.print_result&&next.can_accept){
   if(previewChoice&&next.print_result.decision!==previewChoice){await request(path+'/results/decision',json({decision:previewChoice},JSON.parse(headers)));}
   const result=await request<NonNullable<OrderReview['print_result']>>(path+'/results/prepare',json({},JSON.parse(headers)));next={...next,print_result:result};
   if(result.ready&&result.decision&&(!controller.view.can_confirm||controller.view.review?.print_result?.confirmation_hash!==result.confirmation_hash))await controller.refresh();
  }
  if(generation===epoch.current&&captured===current.current){setData(next);setDataKey(captured);setError(null);}return next;
 }
 useEffect(()=>{++epoch.current;setData(null);setError(null);if(!enabled||!files.length){setShown({});setAccepted(new Map());boundConfigurations.current.clear();pageCounts.current.clear();setPreviewChoice(null);choiceOrder.current='';return;}
  if(path&&choiceOrder.current&&choiceOrder.current!==path)setPreviewChoice(null);if(path)choiceOrder.current=path;
  let alive=true,timer:ReturnType<typeof setTimeout>|undefined;
  const update=async()=>{try{const value=await sync();if(alive&&value?.print_result?.documents.some(d=>['queued','rendering'].includes(d.state)))timer=setTimeout(()=>void update(),1500);else if(alive&&value?.documents.some(d=>!d.preview.ready&&["queued","scanning","converting"].includes(d.preview.state)))timer=setTimeout(()=>void update(),15000);}catch(e){if(alive)setError(e);}};
  void update();return()=>{alive=false;if(timer)clearTimeout(timer);};
 },[key,enabled,controller.preparing,controller.view?.order.version,controller.view?.review?.set_hash,controller.view?.review?.set_accepted,acceptedKey,previewChoice]);
 useEffect(()=>{setAccepted(previous=>new Map([...previous].filter(([f])=>files.includes(f))));for(const file of boundConfigurations.current.keys())if(!files.includes(file))boundConfigurations.current.delete(file);for(const file of pageCounts.current.keys())if(!files.includes(file))pageCounts.current.delete(file);},[fileKey]);
 async function act(work:()=>Promise<void>){if(lock.current)return;lock.current=true;setSaving(true);setError(null);try{await work();}catch(e){setError(e);}finally{lock.current=false;setSaving(false);}}
 const state=dataKey===key?data:null;
 return {state,error,saving,configured,sourcePageCount:(index:number)=>pageCounts.current.get(files[index]),
  previewChoice:previewChoice??state?.print_result?.decision??null,choosePreview:setPreviewChoice,
  acceptConfiguration:(index:number)=>{boundConfigurations.current.delete(files[index]);setAccepted(previous=>new Map(previous).set(files[index],documentSettingKey(settings[index])));},
  refresh:()=>void act(async()=>{await sync();}),
  pageShown:(document:string,receipt:PreviewReceipt)=>{const d=state?.documents.find(v=>v.document_id===document);if(!d||receipt.configuration_hash!==d.configuration_hash||receipt.document_revision!==d.document_revision||d.preview.artifact_revision&&receipt.artifact_revision!==d.preview.artifact_revision)return;setShown(previous=>({...previous,[document]:[...(previous[document]??[]).filter(r=>r.page!==receipt.page),receipt]}));},
  viewed:(d:DocumentReview)=>hasViewedDocument(d,shown[d.document_id]??[]),
  acceptVisual:(d:DocumentReview)=>act(async()=>{const receipts=shown[d.document_id]??[];if(!hasViewedDocument(d,receipts))throw new ApiError("DOCUMENT_PAGES_NOT_VIEWED",409);await request(path+`/documents/${d.document_id}/visual/accept`,json({configuration_hash:d.configuration_hash,document_revision:d.document_revision,artifact_revision:d.preview.artifact_revision,receipts:receipts.map(r=>r.token)},JSON.parse(headers)));await sync();}),
  acceptSet:(onAccepted:()=>void)=>act(async()=>{if(!state)throw new ApiError("DOCUMENT_VISUAL_ACCEPTANCE_REQUIRED",409);await request(path+"/review/accept",json({set_hash:state.set_hash},JSON.parse(headers)));await sync();await controller.refresh();if(key===current.current)onAccepted();}),
 };
}
export type ClientReviewController=ReturnType<typeof useClientReview>;
export function reviewDescription(d:DocumentReview,lang:Lang){const es=lang==='es',c=d.configuration,o=c.options as Record<string,unknown>,products=(c.products??[]) as {name:string;grammage?:number;finish?:string}[];return [o.paper_size,o.color_mode==='color'?(es?'Color':'Colour'):(es?'Blanco y negro':'Black & white'),c.orientation==='landscape'?(es?'Horizontal':'Landscape'):(es?'Vertical':'Portrait'),o.sides==='double'?(es?'Doble cara':'Double sided'):(es?'Una cara':'Single sided'),o.paper_type,...((c.layout as {page_range?:{from:number;to:number}}|undefined)?.page_range?[(es?"Páginas ":"Pages ")+(c.layout as {page_range:{from:number;to:number}}).page_range.from+"–"+(c.layout as {page_range:{from:number;to:number}}).page_range.to]:[]),...products.map(p=>[p.name,p.grammage?`${p.grammage} g/m²`:'',p.finish].filter(Boolean).join(' · '))].filter(Boolean).join(' · ');}
export function VisualizeWorkspace({files,settings,controller,review,lang,onEdit,onSummary}:{files:File[];settings:DocumentSettingDraft[];controller:ImmediateController;review:ClientReviewController;lang:Lang;onEdit(index:number):void;onSummary():void}){
 const es=lang==="es";if(!files.length)return null;
 return <section className="client-action visual-workspace" aria-label={es?"Visualizar":"Preview"}>
  {Boolean(review.error)&&<p className="notice error" role="alert">{reviewFailure(review.error,lang)} <button type="button" onClick={review.refresh}>{es?"Reintentar":"Retry"}</button></p>}
  {files.map((file,i)=>{const d=review.state?.documents[i],preview=controller.documentPreviews?.[i],configured=d?.configuration_accepted;return <article className="visual-document" key={i}><h3>{file.name}</h3><p>{settings[i].copies} {es?"copias":"copies"}</p>
   {d&&<p>{reviewDescription(d,lang)}</p>}<p className={`acceptance-status ${configured?"accepted":"pending"}`}>{configured?(es?"✓ Configuración aceptada":"✓ Settings accepted"):(es?"Configuración pendiente":"Settings pending")}</p>
   <button type="button" onClick={()=>onEdit(i)}>{es?"Editar configuración":"Edit settings"}</button>
   {preview&&d?<SafeDocumentPreview {...preview} lang={lang} thumbnail configurationHash={d.configuration_hash} colorMode={(d.configuration.options as {color_mode?:string})?.color_mode} onPageShown={r=>review.pageShown(d.document_id,r)}/>:<p role="status">{controller.preparing?(es?"Guardando documentos…":"Saving documents…"):(es?"Vista previa segura no disponible. Conservamos tus ajustes.":"Safe preview unavailable. Your settings are preserved.")}</p>}
   {d?.preview.ready?<button type="button" className={`acceptance-button ${d.visual_accepted?"accepted":"pending"}`} aria-pressed={d.visual_accepted} disabled={review.saving||!d.configuration_accepted||!review.viewed(d)||d.visual_accepted} onClick={()=>void review.acceptVisual(d)}>{d.visual_accepted?(es?"✓ Visualización aceptada":"✓ Preview accepted"):(es?"✓ Aceptar visualización":"✓ Accept preview")}</button>:<p className="acceptance-status pending">{es?"Visualización pendiente: el documento necesita análisis y renderizado seguros.":"Preview pending: safe analysis and rendering are required."}</p>}
  </article>;})}
  <button type="button" className={`acceptance-button set-acceptance ${review.state?.set_accepted?"accepted":"pending"}`} aria-pressed={Boolean(review.state?.set_accepted)} disabled={review.saving||!review.state?.all_visuals_accepted} onClick={()=>void review.acceptSet(onSummary)}>{review.state?.set_accepted?(es?"✓ Conjunto aceptado · continuar":"✓ All accepted · continue"):(es?"✓ Aceptar todas las visualizaciones":"✓ Accept all previews")}</button>
 </section>;
}
export function OrderAcceptanceSummary({path,send,lang}:{path:string;send:<T>(path:string,init?:RequestInit)=>Promise<T>;lang:Lang}){
 const [value,setValue]=useState<OrderReview|null>(null),[failed,setFailed]=useState(false),es=lang==='es';
 useEffect(()=>{let alive=true;setValue(null);setFailed(false);void send<OrderReview>(path+'/review?history=1').then(v=>{if(alive)setValue(v);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[path,send]);
 if(failed)return <p className="notice error">{es?'No se pudieron consultar las aceptaciones del pedido.':'Could not load order acceptances.'}</p>;
 if(!value?.required)return null;
 const date=(s:string|null)=>s?new Date(s).toLocaleString(es?'es-ES':'en-GB'):'';
 if(value.print_result)return <section className="order-acceptances"><h3>{es?'Configuración confirmada':'Confirmed print settings'}</h3>{value.documents.map(d=>{const result=value.print_result!.documents.find(r=>r.document_id===d.document_id);return <article key={d.document_id}><h4>{d.name}</h4><p>{reviewDescription(d,lang)} · {String(d.configuration.copies)} {es?'copias':'copies'}</p>{result?.plan&&<p>{result.plan.settings.mode==='fit'?(es?'Ajustar a página':'Fit to page'):result.plan.settings.mode==='actual'?(es?'Tamaño real':'Actual size'):`${result.plan.settings.scale_percent}%`} · {result.plan.paper.width_mm} × {result.plan.paper.height_mm} mm</p>}<p>{result?.preview_choice==='skip'?(es?'El cliente continuó sin previsualizar.':'The customer continued without preview.'):(result?.viewed_pages?.length?(es?'Páginas mostradas: ':'Pages displayed: ')+result.viewed_pages.join(', '):(es?'Sin constancia de páginas mostradas.':'No page-display evidence.'))}</p>{!result?.ready&&<p>{es?'La vista previa no está disponible actualmente.':'The preview is currently unavailable.'}</p>}</article>;})}<p>{value.print_result.confirmed_at?(es?'Confirmado: ':'Confirmed: ')+date(value.print_result.confirmed_at):(es?'Confirmación pendiente':'Confirmation pending')}</p></section>;
 return <section className="order-acceptances"><h3>{es?'Aceptaciones del cliente':'Customer acceptances'}</h3>{value.documents.map(d=><article key={d.document_id}><h4>{d.name}</h4><p>{reviewDescription(d,lang)} · {String(d.configuration.copies)} {es?'copias':'copies'}</p><p>{d.configuration_accepted?(es?'✓ Configuración aceptada':'✓ Settings accepted'):(es?'Configuración pendiente':'Settings pending')} {date(d.configuration_accepted_at)}</p><p>{d.visual_accepted?(es?'✓ Visualización aceptada':'✓ Preview accepted'):(es?'Visualización pendiente':'Preview pending')} {date(d.visual_accepted_at)}</p>{!d.preview.ready&&<p>{es?'El archivo no dispone actualmente de una vista previa válida.':'The file currently has no valid preview.'}</p>}</article>)}
  <p>{value.set_accepted?(es?'✓ Conjunto aceptado':'✓ All previews accepted'):(es?'Conjunto pendiente':'Set acceptance pending')} {date(value.set_accepted_at)}</p>
  {!!value.history?.length&&<details><summary>{es?'Historial de aceptaciones':'Acceptance history'}</summary><ol>{value.history.map((r,i)=><li key={i}>{value.documents.find(d=>d.document_id===r.document_id)?.name??(es?'Documento retirado':'Removed document')} · {r.kind==='visual'?(es?'Visualización':'Preview'):(es?'Configuración':'Settings')} · {date(r.accepted_at)} · {r.actor_kind==='guest'?(es?'Invitado':'Guest'):(es?'Cliente':'Customer')}{!r.current?(es?' · anterior':' · previous'):''}</li>)}</ol></details>}
 </section>;
}

