import { printQrReferenceSchema, type PrintQrReference } from "@workspace/api-zod/go-print";
import { ApiError, json, parsePrivateLink, privateLink, request } from "./api";
import type { Lang, PrivateAccess } from "./types";
export type { PrintQrReference };
export function parsePrintQr(value: string, origin: string): PrintQrReference {
  try {
    if (value.length>2048 || value.trim()!==value || !/^https?:\/\//.test(value)) throw Error();
    const url=new URL(value), base=new URL(origin);
    if (url.origin!==base.origin || url.username || url.password || url.search) throw Error();
    const path=url.pathname.match(/^\/imprimir\/([a-z0-9-]+)\/?$/);
    if (!path) throw Error();
    if (!url.hash) return printQrReferenceSchema.parse({kind:"shop",slug:path[1]});
    const params=new URLSearchParams(url.hash.slice(1));
    if ([...params.keys()].some((k,i,all)=>all.indexOf(k)!==i || !["business","order","token","control","pickup","lang","account"].includes(k))) throw Error();
    const access=parsePrivateLink(url.hash);
    if (!access) throw Error();
    // Legacy management links are accepted, but never forward their control or pickup secrets.
    return printQrReferenceSchema.parse({kind:"order",slug:path[1],business:access.business,order:access.order,...(access.token?{token:access.token}:{})});
  } catch { throw new ApiError("INVALID_PRINT_QR",400); }
}
export function qrAccess(reference: Extract<PrintQrReference,{kind:"order"}>,lang:Lang): PrivateAccess {
  return {business:reference.business,order:reference.order,...(reference.token?{token:reference.token}:{}),lang};
}
export function shopQrLink(origin:string,slug:string) {
  const ref=printQrReferenceSchema.parse({kind:"shop",slug});
  return new URL(`/imprimir/${ref.slug}`,origin).href;
}
export function qrDestination(reference:PrintQrReference,origin:string,lang:Lang,staff=false) {
  if(reference.kind==="shop")return shopQrLink(origin,reference.slug);
  const url=new URL(privateLink(qrAccess(reference,lang),origin,reference.slug));
  if(staff){url.pathname+="/panel";url.hash=new URLSearchParams({business:reference.business,order:reference.order,account:"1",lang}).toString();}
  return url.href;
}
export async function resolvePrintQr(reference:PrintQrReference,audience:"client"|"staff",send=request) {
  const result=await send<{kind:"shop"|"order";slug:string;business:string;order?:string;expires_at?:string}>("/api/go-print/qr/resolve",json({reference:audience==="staff"&&reference.kind==="order"?{...reference,token:undefined}:reference,audience}));
  if(!result || result.kind!==reference.kind || result.slug!==reference.slug || (reference.kind==="order" && (result.business!==reference.business || result.order!==reference.order)))throw new ApiError("PRINT_QR_NOT_CONFIGURED",503);
  return result;
}
