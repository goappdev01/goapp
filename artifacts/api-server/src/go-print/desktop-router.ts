import type {Router,Request,Response} from "express";
import { readFile } from "node:fs/promises";
import { printIdSchema,PrintRuleError,demoFixturePdf } from "@workspace/api-zod/go-print";
import type {PrintRuntime} from "./router";
import type {PrintAccess} from "./store";
import type {PrintDesktopStore} from "./desktop-store";
export type DesktopRuntime={store:PrintDesktopStore;origin:string;installer:string;shopOrigin?:string};
export function desktopOrigin(input:string){
 const u=new URL(input);if(u.username||u.password||u.search||u.hash||u.pathname!=="/"||(u.protocol!=="https:"&&!(u.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(u.hostname))))throw new PrintRuleError("DESKTOP_HTTPS_NOT_CONFIGURED");return u.origin;
}
type Handler=(req:Request,res:Response,r:PrintRuntime,a:PrintAccess)=>Promise<void>;
export function mountDesktopAgent(router:Router,route:(h:Handler)=>any){
 const desktop=(r:PrintRuntime)=>{if(!r.desktop)throw new PrintRuleError("DESKTOP_AGENT_NOT_CONFIGURED");desktopOrigin(r.desktop.origin);return r.desktop;};
 router.get("/businesses/:businessId/desktop",route(async(req,res,r,a)=>{
  const d=desktop(r);res.json({...await d.store.desktopStatus(printIdSchema.parse(req.params.businessId),a.identity),origin:d.origin});
 }));
 router.post("/businesses/:businessId/desktop/installer",route(async(req,res,r,a)=>{
  const d=desktop(r),origin=desktopOrigin(d.origin),browserOrigin=req.header("origin");
  if(browserOrigin&&browserOrigin!==origin)throw new PrintRuleError("DESKTOP_OPEN_AUTHORISED_ORIGIN");
  await d.store.desktopStatus(printIdSchema.parse(req.params.businessId),a.identity);
  const installer=await readFile(d.installer);if(installer.length>150*1048576||installer.subarray(0,2).toString()!=="MZ")throw new PrintRuleError("DESKTOP_INSTALLER_NOT_CONFIGURED");
  const bootstrap=await d.store.enrollment(printIdSchema.parse(req.params.businessId),a.identity,origin);
  const payload=Buffer.from(JSON.stringify(bootstrap)),length=Buffer.alloc(4);length.writeUInt32LE(payload.length);
  res.setHeader("Content-Disposition",'attachment; filename="GO-Imprimir-Instalar.exe"');res.setHeader("Referrer-Policy","no-referrer");
  res.type("application/octet-stream").send(Buffer.concat([installer,payload,length,Buffer.from("GOPRINTBOOT1")]));
 }));
 router.post("/desktop/redeem",route(async(req,res,r)=>{res.json(await desktop(r).store.redeem(req.body));}));
 router.put("/businesses/:businessId/desktop/agents/:agentId",route(async(req,res,r,a)=>{
  res.json(await desktop(r).store.desktopSettings(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.agentId),req.body,a.identity));
 }));
 router.post("/businesses/:businessId/desktop/jobs",route(async(req,res,r,a)=>{
  const d=desktop(r),publicUrl=new URL(d.shopOrigin??desktopOrigin(d.origin));
  if(!["https:","http:"].includes(publicUrl.protocol)||publicUrl.username||publicUrl.password||publicUrl.search||publicUrl.hash||publicUrl.pathname!=="/")throw new PrintRuleError("INVALID_SHOP_ORIGIN");
  res.json(await d.store.createDemoJob(printIdSchema.parse(req.params.businessId),req.body,a.identity,publicUrl.origin));
 }));
 router.delete("/businesses/:businessId/desktop/agents/:agentId",route(async(req,res,r,a)=>{res.json(await desktop(r).store.revokeDesktop(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.agentId),a.identity));}));
 router.post("/businesses/:businessId/desktop/jobs/:jobId/review",route(async(req,res,r,a)=>{if(req.body?.confirmed!==true)throw new PrintRuleError("INVALID_DEMO_REVIEW");res.json(await desktop(r).store.reviewDemo(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.jobId),a.identity));}));
 router.get("/businesses/:businessId/desktop/fixture.pdf",route(async(req,res,r,a)=>{
  await desktop(r).store.desktopStatus(printIdSchema.parse(req.params.businessId),a.identity);res.type("application/pdf").setHeader("Content-Disposition",'attachment; filename="GO-DEMO-ficticio.pdf"');res.send(Buffer.from(demoFixturePdf()));
 }));
 router.post("/businesses/:businessId/agents/:agentId/demo/next",route(async(req,res,r)=>{
  res.json(await desktop(r).store.nextDemo(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.agentId),req.header("x-go-print-agent-token")));
 }));
 router.post("/businesses/:businessId/agents/:agentId/demo/report",route(async(req,res,r)=>{
  res.json(await desktop(r).store.demoReport(printIdSchema.parse(req.params.businessId),printIdSchema.parse(req.params.agentId),req.header("x-go-print-agent-token"),req.body));
 }));
}
