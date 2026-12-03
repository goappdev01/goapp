import { useEffect,useRef,useState } from "react";
import { FloatingNavigation } from "./floating-navigation";
import { useSurfaceViewport } from "./staff-mobile";
import { startQrCamera } from "./qr-camera";
import { parsePrintQr,type PrintQrReference } from "./qr-links";
import { ErrorNotice } from "./shared";
import { ApiError } from "./api";
import type { Lang } from "./types";

const qrPrintStyle = `@media print {
      @page { size: auto; margin: 0; }
      html, body { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; background: white !important; }
      body > :not(#go-shop-qr-print) { display: none !important; }
      #go-shop-qr-print { display: block !important; width: 100%; padding: 15mm; box-sizing: border-box; background: white; break-inside: avoid; }
      #go-shop-qr-print img { display: block; width: 80mm; max-width: 100%; height: auto; margin: 0 auto; image-rendering: pixelated; }
    }`;

export async function printQrImage(image: string, runtime = {document, openDialog: () => window.print()}): Promise<void> {
  if(!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image))throw Error("QR_IMAGE_REQUIRED");
  const sheet=runtime.document.createElement("div"),style=runtime.document.createElement("style"),qr=runtime.document.createElement("img");
  sheet.id="go-shop-qr-print";sheet.style.display="none";
  style.textContent=qrPrintStyle;qr.src=image;qr.alt="";
  sheet.append(style,qr);runtime.document.body.append(sheet);
  try {await qr.decode();runtime.openDialog();} // A dialog is never a print receipt.
  finally {sheet.remove();} // Cancellation restores the same page and session.
}

export function QrCode({value,lang,label,printable=false}:{value:string;lang:Lang;label:string;printable?:boolean}) {
  const [image,setImage]=useState(""),[failed,setFailed]=useState(false);
  const [printFailed,setPrintFailed]=useState(false),printing=useRef(false);
  useEffect(()=>{let alive=true;setImage("");setFailed(false);
    import("qrcode").then(({default:q})=>q.toDataURL(value,{width:260,margin:3,errorCorrectionLevel:"M"})).then(url=>{if(alive)setImage(url);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};
  },[value]);
  async function save() {
    if(!image)return;
    const bytes=Uint8Array.from(atob(image.split(",")[1]),c=>c.charCodeAt(0)),file=new File([bytes],"GO-Imprimir-QR.png",{type:"image/png"});
    try {if(navigator.canShare?.({files:[file]})&&navigator.share)await navigator.share({files:[file],title:label});
      else {const a=document.createElement("a");a.href=image;a.download="GO-Imprimir-QR.png";document.body.append(a);a.click();a.remove();}}
    catch(error){if((error as Error).name!=="AbortError")setFailed(true);}
  }
  async function print() {
    if(!printable||!image||printing.current)return;
    printing.current=true;setPrintFailed(false);
    try {await printQrImage(image);} catch {setPrintFailed(true);} finally {printing.current=false;}
  }
  return <div className="go-qr-code">{image&&<><img src={image} width={260} height={260} alt={label}/><button type="button" onClick={()=>void save()}>{lang==="es"?"Guardar o compartir QR":"Save or share QR"}</button>{printable&&<button type="button" onClick={()=>void print()}>{lang==="es"?"Imprimir QR":"Print QR"}</button>}</>}{failed&&<p role="status">{lang==="es"?"No se pudo preparar el QR. Puedes guardar el enlace.":"Could not prepare the QR. You can save the link."}</p>}{printFailed&&<p role="alert">{lang==="es"?"No se pudo abrir la impresión. Inténtalo de nuevo.":"Could not open printing. Please try again."}</p>}</div>;
}
export function QrAccessControl({lang,onRevoke}:{lang:Lang;onRevoke:()=>Promise<{revoked:boolean}>}) {
  const es=lang==="es",lock=useRef(false);
  const [ask,setAsk]=useState(false),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState<unknown>(null);
  async function revoke(){if(lock.current)return;lock.current=true;setBusy(true);setError(null);
    try{const result=await onRevoke();if(result?.revoked!==true)throw new ApiError("PRINT_QR_NOT_CONFIGURED",503);setDone(true);setAsk(false);}catch(e){setError(e);}finally{lock.current=false;setBusy(false);}}
  return <details className="workspace-section qr-access-control"><summary>{es?"Acceso privado":"Private access"}</summary><ErrorNotice error={error} lang={lang}/>{done?<p role="status">{es?"QR y enlaces de invitado revocados. El pedido se conserva.":"QR and guest links revoked. The order is retained."}</p>:ask?<><p>{es?"El QR y los enlaces de invitado dejarán de abrir este pedido.":"The QR and guest links will no longer open this order."}</p><div className="button-row"><button disabled={busy} onClick={()=>setAsk(false)}>{es?"Conservar acceso":"Keep access"}</button><button disabled={busy} className="danger-button" onClick={()=>void revoke()}>{es?"Confirmar revocación":"Confirm revocation"}</button></div></>:<button onClick={()=>setAsk(true)}>{es?"Revocar QR y enlaces":"Revoke QR and links"}</button>}</details>;
}
export function qrCameraMessage(name:string,lang:Lang) {
  const es=lang==="es";
  if(name==="InsecureContext")return es?"La cámara necesita una conexión HTTPS. Puedes abrir el enlace recibido o usar la cámara del iPhone.":"The camera requires HTTPS. Open the received link or use your iPhone camera.";
  if(name==="NotAllowedError"||name==="SecurityError")return es?"Cámara no autorizada. Permite su uso en el navegador o abre el enlace recibido.":"Camera access denied. Allow it in your browser or open the received link.";
  return es?"Cámara no disponible. Puedes abrir el enlace recibido.":"Camera unavailable. You can open the received link.";
}
export function QrLauncher({lang,audience,onRead}:{lang:Lang;audience:"client"|"staff";onRead:(ref:PrintQrReference)=>Promise<void>}) {
  const [open,setOpen]=useState(false);
  const [portal,setPortal]=useState<typeof import("react-dom").createPortal>();
  async function launch(){const {createPortal}=await import("react-dom");setPortal(()=>createPortal);setOpen(true);}
  return <><button type="button" className="toolbar-button" onClick={()=>void launch()}>{lang==="es"?"Leer QR":"Scan QR"}</button>{open&&portal&&portal(<QrReader lang={lang} audience={audience} onRead={onRead} onClose={()=>setOpen(false)}/>,document.body)}</>;
}
export function QrReader({lang,audience,onRead,onClose}:{lang:Lang;audience:"client"|"staff";onRead:(ref:PrintQrReference)=>Promise<void>;onClose:()=>void}) {
  const root=useRef<HTMLElement>(null),video=useRef<HTMLVideoElement>(null),stop=useRef<()=>void>(()=>{}),busy=useRef(false);
  const [attempt,setAttempt]=useState(0),[message,setMessage]=useState(""),[error,setError]=useState<unknown>(null),[working,setWorking]=useState(false);
  useSurfaceViewport(true,root,String(attempt));
  useEffect(()=>{const previous=document.activeElement,app=document.getElementById("root"),wasInert=app?.inert??false;if(app)app.inert=true;root.current?.focus();return()=>{if(app)app.inert=wasInert;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
  async function accept(value:string){if(busy.current)return;busy.current=true;setWorking(true);stop.current();setMessage("");setError(null);
    try{await onRead(parsePrintQr(value,location.origin));onClose();}catch(e){setError(e);}finally{busy.current=false;setWorking(false);}}
  useEffect(()=>{if(!video.current)return;stop.current=startQrCamera(video.current,value=>void accept(value),name=>setMessage(qrCameraMessage(name,lang)));
    const hide=()=>{if(document.visibilityState!=="visible")stop.current();};document.addEventListener("visibilitychange",hide);
    return()=>{stop.current();document.removeEventListener("visibilitychange",hide);};
  },[attempt]);
  async function pasted(){stop.current();try{if(!navigator.clipboard?.readText)throw Error();const text=await navigator.clipboard.readText();await accept(text);}catch{setMessage(lang==="es"?"Abre el enlace recibido desde Mensajes, Mail o la cámara.":"Open the received link from Messages, Mail or your camera.");}}
  return <main ref={root} role="dialog" aria-modal="true" tabIndex={-1} onKeyDown={e=>{
    if(e.key==="Escape"){e.stopPropagation();onClose();}
    if(e.key==="Tab"){const buttons=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')],i=buttons.indexOf(document.activeElement as HTMLButtonElement);if(i<0||(e.shiftKey?i===0:i===buttons.length-1)){e.preventDefault();buttons[e.shiftKey?buttons.length-1:0]?.focus();}}
  }} aria-label={lang==="es"?"Leer QR":"Scan QR"} className="orbital-shell qr-reader-surface" data-floating-navigation="true"><section className="work-window"><header className="work-header"><h1>{lang==="es"?"Leer QR":"Scan QR"}</h1></header><div className="work-body"><video ref={video} hidden={Boolean(message||error)} autoPlay playsInline muted aria-label={lang==="es"?"Vista de cámara":"Camera preview"}/>{message&&<p role="status">{message}</p>}{working&&<p role="status">{lang==="es"?"Comprobando acceso…":"Checking access…"}</p>}<ErrorNotice error={error} lang={lang}/><div className="button-row"><button disabled={working} onClick={()=>{stop.current();setError(null);setMessage("");setAttempt(n=>n+1);}}>{lang==="es"?"Volver a escanear":"Scan again"}</button><button disabled={working} onClick={()=>void pasted()}>{lang==="es"?"Abrir enlace copiado":"Open copied link"}</button></div></div></section><FloatingNavigation lang={lang} audience={audience} depth={1} onBack={onClose} onHome={onClose}/></main>;
}
