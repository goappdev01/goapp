import { printIdSchema } from "@workspace/api-zod/go-print";
import type { PrivateAccess } from "./types";
export class ApiError extends Error { constructor(public code: string, public status: number) { super(code); } }
let personalToken: string | null = null, personalId: string | null = null, personalEpoch = 0;
export function setPersonalOrderIdentity(id: string | null, token: string | null) {
  if (id !== personalId) personalEpoch++;
  personalId = id; personalToken = token;
}
export function personalOrderHeaders(path: string, headers?: HeadersInit) {
  const next = new Headers(headers);
  if (personalToken && !next.has("Authorization") && (path === "/api/go-print/qr/resolve" || /^\/api\/go-print\/businesses\/[a-f\d-]{36}\/(orders|pricing\/orders|immediate\/drafts)$/.test(path)))
    next.set("Authorization", `Bearer ${personalToken}`);
  return next;
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const epoch = personalEpoch;
  const headers = personalToken && options.method === "POST" ? personalOrderHeaders(path,options.headers) : options.headers;
  const response = await fetch(path,{...options,headers,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
  const binary=response.ok&&new Headers(options.headers).get("Accept")==="application/octet-stream"&&/\/desktop\/installer$/.test(path);
  const payload = binary?await response.blob():await response.json().catch(()=>null);
  if (epoch !== personalEpoch && /^\/api\/go-print\/(accounts\/|qr\/|businesses\/.*\/(orders|immediate|pricing)\b)/.test(path)) throw new ApiError("ACCOUNT_SESSION_CHANGED",401);
  if (!response.ok) throw new ApiError(payload?.code ?? (typeof payload?.error === "string" ? payload.error : "REQUEST_FAILED"),response.status);
  return payload as T;
}
export const json = (body: unknown, headers: Record<string,string> = {}): RequestInit => ({method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
export const businessPath = (id: string) => `/api/go-print/businesses/${printIdSchema.parse(id)}`;
export const orderPath = (access: Pick<PrivateAccess,"business" | "order">) => `${businessPath(access.business)}/orders/${printIdSchema.parse(access.order)}`;
export const privateHeaders = (access: PrivateAccess): Record<string,string> => ({...(access.token?{"X-GO-Print-Token":access.token}:personalToken?{Authorization:`Bearer ${personalToken}`} : {}),...(access.control?{"X-GO-Print-Upload-Token":access.control}:{})});
export function privateLink(access: PrivateAccess, origin: string, slug: string) {
  const url = new URL(`/imprimir/${encodeURIComponent(slug)}`,origin);
  url.hash = new URLSearchParams({business:access.business,order:access.order,...(access.token?{token:access.token}:{account:"1"}),lang:access.lang,
    ...(access.control?{control:access.control}:{}),...(access.pickup?{pickup:access.pickup}:{})}).toString();
  return url.href;
}
export function parsePrivateLink(hash: string): PrivateAccess | null {
  if (!hash) return null;
  const params = new URLSearchParams(hash.replace(/^#/,"")), business=params.get("business"),order=params.get("order"),token=params.get("token"),control=params.get("control"),pickup=params.get("pickup");
  if (!printIdSchema.safeParse(business).success || !printIdSchema.safeParse(order).success || (token===null ? params.get("account")!=="1" || control!==null : !/^[A-Za-z\d_-]{43}$/.test(token)) ||
    (control!==null&&!/^[A-Za-z\d_-]{43}$/.test(control)) || (pickup!==null&&!/^[A-F\d]{16}$/.test(pickup))) throw new ApiError("INVALID_PRIVATE_LINK",400);
  return {business:business!,order:order!,...(token?{token}:{}),...(control?{control}:{}),...(pickup?{pickup}:{}),lang:params.get("lang")==="en"?"en":"es"};
}
export async function copyText(value: string) {
  if (!navigator.clipboard) throw new ApiError("COPY_MANUALLY",400);
  await navigator.clipboard.writeText(value);
}
