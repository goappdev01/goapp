import {spawn} from "node:child_process";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {mkdir,readdir,readFile,open,unlink} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import QRCode from "qrcode";
import {desktopBootstrapSchema,demoManifestSchema,demoRaster,canonicalPrintJSON,type DemoManifest} from "@workspace/api-zod/go-print";
import {FileDispatchJournal,safeAgentOrigin} from "./agent";
type Credential={origin:string;business:string;id:string;token:string;device:string;shop_slug:string};
type Envelope={manifest:DemoManifest;manifest_hash:string};
export type NativeDemoHost=(operation:string,payload:unknown)=>Promise<any>;
export function runNativeDemoHost(host:string,operation:string,payload:unknown):Promise<any>{
 return new Promise((resolve,reject)=>{
  const child=spawn(host,[operation],{windowsHide:true,shell:false,stdio:["pipe","pipe","pipe"]});let out="",err="";
  const timer=setTimeout(()=>{child.kill();reject(Error("WINDOWS_DEMO_TIMEOUT"));},45000);
  child.on("error",reject);child.stdout.setEncoding("utf8");child.stderr.setEncoding("utf8");
  child.stdout.on("data",data=>{out+=data;if(out.length>1048576){child.kill();reject(Error("WINDOWS_RESPONSE_TOO_LARGE"));}});child.stderr.on("data",data=>{err=(err+data).slice(-200);});
  child.on("close",code=>{clearTimeout(timer);if(code!==0){reject(Error(/^[A-Z_]+$/.test(err.trim())?err.trim():"WINDOWS_DEMO_ERROR"));return;}try{resolve(JSON.parse(out));}catch{reject(Error("INVALID_WINDOWS_RESPONSE"));}});
  child.stdin.on("error",()=>{});child.stdin.end(JSON.stringify(payload));
 });
}
export function nativeDemoPayload(envelope:Envelope,checkExpiry=true){
 const manifest=demoManifestSchema.parse(envelope.manifest);
 if(createHash("sha256").update(canonicalPrintJSON(manifest)).digest("hex")!==envelope.manifest_hash)throw Error("DEMO_MANIFEST_CHANGED");
 if(checkExpiry&&Date.parse(manifest.expires_at)<=Date.now())throw Error("DEMO_JOB_EXPIRED");
 let matrix;
 if(manifest.kind==="shop_qr"){
  if(!manifest.shop_url)throw Error("INVALID_DEMO_QR");const u=new URL(manifest.shop_url);
  if(!["http:","https:"].includes(u.protocol)||u.username||u.password||u.search||u.hash||!/^\/imprimir\/[a-z0-9-]+$/.test(u.pathname))throw Error("INVALID_DEMO_QR");
  matrix=QRCode.create(u.href,{errorCorrectionLevel:"M"}).modules;
 }else if(manifest.shop_url!==null)throw Error("INVALID_DEMO_FIXTURE");
 const raster=demoRaster(manifest.kind,matrix),hash=createHash("sha256").update(raster.pixels).digest("hex");
 if(hash!==manifest.asset_sha256)throw Error("DEMO_ASSET_CHANGED");
 return {job:manifest,manifest_hash:envelope.manifest_hash,raster:{width:raster.width,height:raster.height,pixels:Buffer.from(raster.pixels).toString("base64")}};
}
export async function executeDemoEnvelope(envelope:Envelope,scope:Credential,journal:FileDispatchJournal,native:NativeDemoHost){
 const m=demoManifestSchema.parse(envelope.manifest);
 if(m.business!==scope.business||m.agent!==scope.id)throw Error("AGENT_SCOPE_MISMATCH");
 const payload=nativeDemoPayload(envelope,false),claim=await journal.claim(m.id,envelope.manifest_hash);
 if(!claim.fresh){
  if(!claim.record.spool_id)return {id:m.id,state:"uncertain",spool_id:null,code:"PREVIOUS_SPOOL_RESULT_UNKNOWN"};
  const observed=await native("--status-job",{queue:m.queue,spool_id:claim.record.spool_id,job_id:m.id});
  const state=["enqueued","processing","completed","error","uncertain"].includes(observed.state)?observed.state:"uncertain";
  return {id:m.id,state,spool_id:claim.record.spool_id,code:state==="completed"?"WINDOWS_QUEUE_COMPLETED":state==="uncertain"?"WINDOWS_JOB_NOT_VERIFIABLE":state==="error"?"WINDOWS_QUEUE_ERROR":null};
 }
 if(Date.parse(m.expires_at)<=Date.now())return {id:m.id,state:"error",spool_id:null,code:"DEMO_JOB_EXPIRED"};
 try{
  const receipt=await native("--demo-spool",payload);
  if(!/^[1-9][0-9]{0,9}$/.test(String(receipt.spool_id)))throw Error("SPOOL_RECEIPT_REQUIRED");
  await journal.save(m.id,{manifest_hash:envelope.manifest_hash,phase:"receipt",state:"enqueued",spool_id:String(receipt.spool_id)});
  return {id:m.id,state:"enqueued",spool_id:String(receipt.spool_id),code:null};
 }catch(error){return {id:m.id,state:"uncertain",spool_id:null,code:error instanceof Error&&/^[A-Z_]+$/.test(error.message)?error.message:"WINDOWS_DEMO_ERROR"};}
}
export async function runInstalledDesktop(){
 if(process.platform!=="win32")throw Error("WINDOWS_REQUIRED");
 const home=path.resolve(import.meta.dirname,".."),host=path.join(home,"GOImprimir.exe"),dataDir=path.join(home,"data");
 const native:NativeDemoHost=(operation,payload)=>runNativeDemoHost(host,operation,payload);
 let state=await native("--credential-read",{}),credential:Credential|undefined=state.credential;
 if(!credential){
  const bootstrap=desktopBootstrapSchema.parse(state.bootstrap);safeAgentOrigin(bootstrap.origin,true);
  const pending=state.pending??{token:randomBytes(32).toString("base64url"),device:state.device??randomUUID()};
  await native("--credential-save",{...state,pending});
  let grantRejected=false;
  try {
  const response=await fetch(bootstrap.origin+"/api/go-print/desktop/redeem",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({business:bootstrap.business,enrollment:bootstrap.enrollment,ticket:bootstrap.ticket,device:pending.device,token_hash:createHash("sha256").update(pending.token).digest("hex"),name:os.hostname().slice(0,160)}),redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!response.ok){grantRejected=[403,409].includes(response.status);throw Error("DESKTOP_ENROLLMENT_FAILED");}const paired=await response.json() as {id:string;business:string;demo_only:boolean};
  if(paired.business!==bootstrap.business||paired.demo_only!==true)throw Error("AGENT_SCOPE_MISMATCH");
  credential={origin:bootstrap.origin,business:bootstrap.business,id:paired.id,token:pending.token,device:pending.device,shop_slug:bootstrap.shop_slug};
  }catch(error){
   const previous=state.previous_credential as Credential|undefined;
   if(!grantRejected||!previous||previous.business!==bootstrap.business||previous.origin!==bootstrap.origin)throw error;
   credential=previous;
  }
  await native("--credential-save",{credential});
 }
 safeAgentOrigin(credential.origin,true);const c=credential;
 const api=async(part:string,payload:unknown)=>{
  const response=await fetch(c.origin+`/api/go-print/businesses/${c.business}/agents/${c.id}`+part,{method:"POST",headers:{"Content-Type":"application/json","x-go-print-agent-token":c.token},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error("DESKTOP_CONNECTION_REJECTED");return response.json() as Promise<any>;
 };
 const journal=new FileDispatchJournal(path.join(dataDir,"journal")),deliveries=path.join(dataDir,"deliveries");await mkdir(deliveries,{recursive:true});
 let stopped=false,lastInventory=0;process.on("SIGTERM",()=>{stopped=true;});process.on("SIGINT",()=>{stopped=true;});
 while(!stopped){
  try{
   if(Date.now()-lastInventory>15000){await api("/inventory",{devices:await native("--discover",{})});lastInventory=Date.now();}
   const files=(await readdir(deliveries)).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n));
   let envelope:Envelope|undefined,file:string|undefined;
   for(const name of files){const candidate=JSON.parse(await readFile(path.join(deliveries,name),"utf8")) as Envelope;if(candidate.manifest.agent===c.id&&candidate.manifest.business===c.business){file=path.join(deliveries,name);envelope=candidate;break;}}
   if(!envelope){
    const next=await api("/demo/next",{});if(next){envelope=next;const id=demoManifestSchema.parse(next.manifest).id;file=path.join(deliveries,id+".json");const f=await open(file,"wx",0o600);try{await f.writeFile(JSON.stringify(envelope));await f.sync();}finally{await f.close();}}
   }
   if(envelope&&file){
    const report=await executeDemoEnvelope(envelope,c,journal,native);await api("/demo/report",report);
    if(["completed","error","uncertain"].includes(report.state))await unlink(file);
   }
   console.log("DESKTOP_CONNECTED");
  }catch(error){console.log(error instanceof Error&&/^[A-Z_]+$/.test(error.message)?error.message:"DESKTOP_AGENT_ERROR");}
  await new Promise(r=>setTimeout(r,2000));
 }
}
