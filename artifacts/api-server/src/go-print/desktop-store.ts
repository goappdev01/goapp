import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { PrintOperationsStore } from "./operations-store";
import { printDigest } from "./files";
import type { PrintIdentity } from "./store";
import { PrintRuleError, desktopRedeemSchema, desktopSettingsSchema, demoPrintCommandSchema, demoReportSchema, demoManifestSchema, canonicalPrintJSON, printIdSchema,isVirtualPrintDevice } from "@workspace/api-zod/go-print";
import { createDemoAsset } from "./desktop-assets";
const fail=(code:string):never=>{throw new PrintRuleError(code);};

export class PrintDesktopStore extends PrintOperationsStore {
 async enrollment(business:string,identity:PrintIdentity,origin:string){
  return this.tx(business,identity,async tx=>{
   await this.staff(tx,business);
   const shop=(await tx.q("select slug from public.print_shops where business_id=$1 and enabled",[business])).rows[0];if(!shop)fail("PRINT_ACCESS_DENIED");
   const count=await tx.q("select count(*)::int as n from go_print_private.agent_enrollments where business_id=$1 and used_at is null and expires_at>now()",[business]);
   if(Number(count.rows[0].n)>=10)fail("DESKTOP_ENROLLMENT_RATE_LIMIT");
   const id=randomUUID(),ticket=randomBytes(32).toString("base64url"),expires=new Date(tx.now.getTime()+15*60000);
   await tx.q("insert into go_print_private.agent_enrollments(id,business_id,ticket_hash,created_by,expires_at) values($1,$2,$3,$4,$5)",[id,business,printDigest(ticket),identity!.id,expires]);
   return {version:1 as const,origin,business,enrollment:id,ticket,expires_at:expires.toISOString(),shop_slug:shop.slug as string};
  });
 }
 async redeem(input:unknown){
  const c=desktopRedeemSchema.parse(input);
  return this.tx(c.business,null,async tx=>{
   await tx.q("select pg_advisory_xact_lock(hashtextextended($1,19))",[c.business+":"+c.device]);
   const row=(await tx.q("select * from go_print_private.agent_enrollments where business_id=$1 and id=$2 for update",[c.business,c.enrollment])).rows[0];
   if(!row||!timingSafeEqual(Buffer.from(String(row.ticket_hash),"hex"),Buffer.from(printDigest(c.ticket),"hex"))||new Date(row.expires_at as string)<=tx.now)fail("DESKTOP_ENROLLMENT_EXPIRED");
   // Recheck the original, server-recorded issuer with GO's existing company
   // authorisation function. The browser cannot nominate this identity or role.
   const issuer={id:row.created_by as string,anonymous:false};
   await tx.q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[issuer.id,JSON.stringify({is_anonymous:false})]);
   await this.staff({...tx,identity:issuer},c.business);
   if(!(await tx.q("select business_id from public.print_shops where business_id=$1 and enabled",[c.business])).rows.length)fail("PRINT_ACCESS_DENIED");
   if(row.agent_id){
    if(row.device_id!==c.device||row.credential_hash!==c.token_hash)fail("PRINT_ACCESS_DENIED");
    if(!(await tx.q("select id from go_print_private.local_agents where business_id=$1 and id=$2 and enabled and demo_only and token_hash=$3",[c.business,row.agent_id,c.token_hash])).rows.length)fail("PRINT_ACCESS_DENIED");
    return {id:row.agent_id,business:c.business,demo_only:true};
   }
   const prior=(await tx.q("select a.id from go_print_private.local_agents a join go_print_private.agent_enrollments e on e.business_id=a.business_id and e.agent_id=a.id where a.business_id=$1 and a.enabled and a.demo_only and e.device_id=$2 order by e.used_at desc limit 1 for update of a",[c.business,c.device])).rows[0];
   const id=(prior?.id as string|undefined)??randomUUID();
   if(prior)await tx.q("update go_print_private.local_agents set token_hash=$3,name=$4 where business_id=$1 and id=$2",[c.business,id,c.token_hash,c.name]);
   else{await tx.q("insert into go_print_private.local_agents(id,business_id,name,mode,token_hash,demo_only) values($1,$2,$3,'windows',$4,true)",[id,c.business,c.name,c.token_hash]);await tx.q("insert into go_print_private.desktop_agent_settings(business_id,agent_id) values($1,$2)",[c.business,id]);}
   await tx.q("update go_print_private.agent_enrollments set agent_id=$3,device_id=$4,credential_hash=$5,used_at=now() where business_id=$1 and id=$2",[c.business,c.enrollment,id,c.device,c.token_hash]);
   return {id,business:c.business,demo_only:true};
  });
 }
 async desktopStatus(business:string,identity:PrintIdentity){
  return this.tx(business,identity,async tx=>{
   await this.staff(tx,business);
   await tx.q("update go_print_private.demo_print_jobs set state='uncertain',error_code='DELIVERY_NOT_ACKNOWLEDGED',updated_at=now() where business_id=$1 and state='pending' and claimed_at<now()-interval '60 seconds'",[business]);
   await tx.q("update go_print_private.demo_print_jobs j set state='uncertain',error_code='DESKTOP_AGENT_OFFLINE',updated_at=now() from go_print_private.local_agents a where j.business_id=$1 and a.business_id=j.business_id and a.id=j.agent_id and j.state in ('enqueued','processing') and (not a.enabled or a.last_seen_at<now()-interval '90 seconds')",[business]);
   const agents=await tx.q("select a.id,a.name,a.enabled,a.last_seen_at,a.inventory,a.inventory_at,s.version,s.demo_enabled,s.queues from go_print_private.local_agents a join go_print_private.desktop_agent_settings s on s.business_id=a.business_id and s.agent_id=a.id where a.business_id=$1 and a.demo_only order by a.name,a.id",[business]);
   const jobs=await tx.q("select id,agent_id,state,spool_id,error_code,created_at,manifest->>'queue' as queue,manifest->>'kind' as kind from go_print_private.demo_print_jobs where business_id=$1 order by created_at desc,id desc limit 30",[business]);
   return {agents:agents.rows,jobs:jobs.rows};
  });
 }
 async desktopSettings(business:string,id:string,input:unknown,identity:PrintIdentity){
  const c=desktopSettingsSchema.parse(input);printIdSchema.parse(id);
  return this.tx(business,identity,async tx=>{
   await this.staff(tx,business);
   const a=(await tx.q("select a.*,s.version from go_print_private.local_agents a join go_print_private.desktop_agent_settings s on s.business_id=a.business_id and s.agent_id=a.id where a.business_id=$1 and a.id=$2 and a.enabled and a.demo_only for update of s",[business,id])).rows[0];
   if(!a)fail("PRINT_ACCESS_DENIED");if(a.version!==c.version)fail("PRINT_VERSION_CONFLICT");
   const inventory=a.inventory as {queue:string}[];
   if(c.queues.some(q=>!inventory.some(d=>d.queue===q)))fail("PRINTER_NOT_ASSOCIATED");
   if(c.demo_enabled&&!c.queues.length)fail("PRINTER_NOT_ASSOCIATED");
   await tx.q("update go_print_private.desktop_agent_settings set version=version+1,demo_enabled=$3,queues=$4 where business_id=$1 and agent_id=$2",[business,id,c.demo_enabled,JSON.stringify(c.queues)]);
   return {saved:true,version:c.version+1};
  });
 }
 async revokeDesktop(business:string,id:string,identity:PrintIdentity){
  printIdSchema.parse(id);return this.tx(business,identity,async tx=>{await this.staff(tx,business);await tx.q("update go_print_private.local_agents set enabled=false where business_id=$1 and id=$2 and demo_only",[business,id]);await tx.q("update go_print_private.desktop_agent_settings set demo_enabled=false,version=version+1 where business_id=$1 and agent_id=$2",[business,id]);await tx.q("update go_print_private.demo_print_jobs set state='error',error_code='AGENT_REVOKED' where business_id=$1 and agent_id=$2 and state='pending' and claimed_at is null",[business,id]);await tx.q("update go_print_private.demo_print_jobs set state='uncertain',error_code='AGENT_REVOKED',updated_at=now() where business_id=$1 and agent_id=$2 and state in ('pending','enqueued','processing') and claimed_at is not null",[business,id]);return {revoked:true};});
 }
 async reviewDemo(business:string,id:string,identity:PrintIdentity){
  printIdSchema.parse(id);return this.tx(business,identity,async tx=>{await this.staff(tx,business);await tx.q("update go_print_private.demo_print_jobs set state='error',error_code='OPERATOR_REVIEWED',updated_at=now() where business_id=$1 and id=$2 and state='uncertain'",[business,id]);return {reviewed:true};});
 }
 async createDemoJob(business:string,input:unknown,identity:PrintIdentity,origin:string){
  const c=demoPrintCommandSchema.parse(input);
  return this.tx(business,identity,async tx=>{
   await this.staff(tx,business);await tx.q("select pg_advisory_xact_lock(hashtextextended($1,19))",[business]);
   const previous=(await tx.q("select * from go_print_private.demo_print_jobs where business_id=$1 and request_key=$2",[business,c.request_key])).rows[0];
   if(previous){const m=demoManifestSchema.parse(previous.manifest);if(m.kind!==c.kind||m.queue!==c.queue||m.agent!==c.agent_id)fail("PRINT_VERSION_CONFLICT");return {id:previous.id,state:previous.state,duplicate_prevented:true};}
   const a=(await tx.q("select a.*,s.demo_enabled,s.queues from go_print_private.local_agents a join go_print_private.desktop_agent_settings s on s.business_id=a.business_id and s.agent_id=a.id where a.business_id=$1 and a.id=$2 and a.enabled and a.demo_only",[business,c.agent_id])).rows[0];
   if(!a||a.demo_enabled!==true||!(a.queues as string[]).includes(c.queue))fail("DEMO_MODE_DISABLED");
   if(!a.last_seen_at||tx.now.getTime()-new Date(a.last_seen_at as string).getTime()>60000)fail("DESKTOP_AGENT_OFFLINE");
   const device=(a.inventory as {queue:string;model:string;connection:string;online:boolean|null;error:string|null}[]).find(d=>d.queue===c.queue);
   if(!device)throw new PrintRuleError("PRINTER_DRIVER_REJECTED");
   if(device.online===false||device.error)fail("PRINTER_DRIVER_REJECTED");
   if(isVirtualPrintDevice(device))fail("DEMO_PHYSICAL_PRINTER_REQUIRED");
   const active=(await tx.q("select id,state from go_print_private.demo_print_jobs where business_id=$1 and agent_id=$2 and manifest->>'queue'=$3 and state in ('pending','enqueued','processing','uncertain') order by created_at desc limit 1",[business,c.agent_id,c.queue])).rows[0];
   if(active)return {id:active.id,state:active.state,duplicate_prevented:true};
   const shop=(await tx.q("select slug from public.print_shops where business_id=$1 and enabled",[business])).rows[0];if(!shop)fail("PRINT_ACCESS_DENIED");
   const id=randomUUID(),shopUrl=c.kind==="shop_qr"?new URL("/imprimir/"+shop.slug,origin).href:null;
   const asset=createDemoAsset(c.kind,shopUrl);
   const manifest=demoManifestSchema.parse({version:1,id,business,agent:c.agent_id,queue:c.queue,kind:c.kind,asset_sha256:asset.hash,shop_url:shopUrl,expires_at:new Date(tx.now.getTime()+5*60000).toISOString(),copies:1});
   const hash=printDigest(canonicalPrintJSON(manifest));
   await tx.q("insert into go_print_private.demo_print_jobs(id,business_id,agent_id,request_key,manifest,manifest_hash,expires_at,created_by) values($1,$2,$3,$4,$5,$6,$7,$8)",[id,business,c.agent_id,c.request_key,JSON.stringify(manifest),hash,manifest.expires_at,identity!.id]);
   return {id,state:"pending",duplicate_prevented:false};
  });
 }
 async nextDemo(business:string,id:string,token:string|undefined){
  return this.tx(business,null,async tx=>{
   const agent=await this.agent(tx,business,id,token);if(!agent.demo_only)fail("PRINT_ACCESS_DENIED");
   const settings=(await tx.q("select * from go_print_private.desktop_agent_settings where business_id=$1 and agent_id=$2",[business,id])).rows[0];
   await tx.q("update go_print_private.demo_print_jobs set state='error',error_code='DEMO_JOB_EXPIRED',updated_at=now() where business_id=$1 and agent_id=$2 and state='pending' and claimed_at is null and expires_at<=now()",[business,id]);
   if(!settings?.demo_enabled)return null;
   const row=(await tx.q("select * from go_print_private.demo_print_jobs where business_id=$1 and agent_id=$2 and state='pending' and claimed_at is null and expires_at>now() order by created_at,id for update skip locked limit 1",[business,id])).rows[0];
   if(!row)return null;const manifest=demoManifestSchema.parse(row.manifest);
   if(!(settings.queues as string[]).includes(manifest.queue))fail("PRINTER_NOT_ASSOCIATED");
   await tx.q("update go_print_private.demo_print_jobs set claimed_at=now(),updated_at=now() where business_id=$1 and id=$2",[business,row.id]);
   return {manifest,manifest_hash:row.manifest_hash};
  });
 }
 async demoReport(business:string,id:string,token:string|undefined,input:unknown){
  const c=demoReportSchema.parse(input);
  return this.tx(business,null,async tx=>{
   const a=await this.agent(tx,business,id,token);if(!a.demo_only)fail("PRINT_ACCESS_DENIED");
   const row=(await tx.q("select * from go_print_private.demo_print_jobs where business_id=$1 and agent_id=$2 and id=$3 and claimed_at is not null for update",[business,id,c.id])).rows[0];if(!row)fail("PRINT_ACCESS_DENIED");
   if(row.spool_id&&row.spool_id!==c.spool_id)fail("PRINT_VERSION_CONFLICT");
   if(["completed","error"].includes(row.state as string))return {recorded:true};
   if(c.state==="completed"&&c.code!=="WINDOWS_QUEUE_COMPLETED")fail("INVALID_COMPLETION_EVIDENCE");
   const ranks:Record<string,number>={pending:0,enqueued:1,processing:2,uncertain:2,completed:3,error:3};
   if(ranks[c.state]<ranks[row.state as string])return {recorded:true};
   await tx.q("update go_print_private.demo_print_jobs set state=$4,spool_id=coalesce(spool_id,$5),error_code=$6,updated_at=now() where business_id=$1 and agent_id=$2 and id=$3",[business,id,c.id,c.state,c.spool_id,c.code]);
   return {recorded:true};
  });
 }
}
