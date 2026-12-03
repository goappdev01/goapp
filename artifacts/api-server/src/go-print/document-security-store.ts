import { randomUUID } from "node:crypto";
import {
  DOCUMENT_SECURITY, normalizedDocumentMetadataSchema, securityScanReportSchema,
  PrintRuleError, type PrintDocument, type SecurityScanReport, type NormalizedDocumentMetadata,
  type DocumentSecurityState,
} from "@workspace/api-zod/go-print";
import { PrintOperationsStore } from "./operations-store";
import { type PrintAccess, type PrintIdentity, type Tx } from "./store";
import { printDigest, type PrintAnalysis, type PrintStorage } from "./files";

const fail=(code:string):never=>{throw new PrintRuleError(code);};
export type DocumentJob = {business:string;order:string;document:string;lease:string;source_key:string;source_sha256:string;mime:string;size:number;expires_at:string};
export type StoredArtifact = {id:string;key:string;sha256:string;size_bytes:number;mime_type:"application/pdf"|"image/png"};
export type SecurityArtifacts = {print:StoredArtifact;previews:StoredArtifact[]};

export class PrintDocumentSecurityStore extends PrintOperationsStore {
  protected override documentExpiry(now:Date,days:number,identity:PrintIdentity,requestedDeadline:string|null=null){return super.documentExpiry(now,requestedDeadline||(identity&&!identity.anonymous)?days:Math.min(days,1),identity,requestedDeadline);}
  protected override async assertDocumentReady(tx:Tx,business:string,order:string,doc:{id:string;sha256:unknown;storage_key:unknown}){
    try{await this.printableDocument(tx,business,order,doc);}catch{fail("DOCUMENT_NOT_VALIDATED");}
  }
  override async get(business:string,order:string,access:PrintAccess){
    const result=await super.get(business,order,access);
    return this.tx(business,access.identity,async tx=>{
      const {raw}=await this.row(tx,business,order);await this.authorize(tx,raw,access,"read");
      const rows=(await tx.q(`select s.document_id,s.state,f.status as file_state,f.expires_at from go_print_private.document_security s left join go_print_private.file_objects f on f.business_id=s.business_id and f.storage_key=s.artifacts->'print'->>'key' where s.business_id=$1 and s.order_id=$2`,[business,order])).rows;
      return {...result,documents:result.documents.map(d=>{
        const document=d as typeof d&{id:string;status:string};
        if(document.status!=="validated")return d;const state=rows.find(s=>s.document_id===document.id);
        return state?.state==="validated"&&state.file_state==="stored"&&(state.expires_at as Date)>tx.now?d:{...d,status:"quarantined",analysis_reason:"DOCUMENT_NOT_READY"};
      })};
    });
  }
  override async finishUpload(business:string,order:string,doc:PrintDocument,lease:string,digest:string|null,analysis:PrintAnalysis,stored:boolean,identity:PrintIdentity){
    // No synchronous analyzer, staff click or public JSON can release originals.
    const result=await super.finishUpload(business,order,doc,lease,digest,analysis.verdict==="rejected"?analysis:{verdict:"unavailable",reason:"ASYNC_ANALYSIS_REQUIRED"},stored,identity);
    if(stored&&digest&&result.status==="quarantined")await this.tx(business,null,async tx=>{await this.row(tx,business,order,true);await this.enqueue(tx,business,order,doc.id);});
    return result;
  }
  private async enqueue(tx:Tx,business:string,order:string,document?:string){
    await tx.q(`insert into go_print_private.document_security(business_id,order_id,document_id,source_key,source_sha256)
      select d.business_id,d.order_id,d.id,d.storage_key,d.sha256 from public.print_documents d
      join go_print_private.document_receipts r on r.business_id=d.business_id and r.document_id=d.id
      where d.business_id=$1 and d.order_id=$2 and ($3::uuid is null or d.id=$3) and d.status='quarantined' and d.sha256 is not null and r.uploaded_at is not null and d.expires_at>now()
      on conflict(document_id) do nothing`,[business,order,document??null]);
  }
  async claimDocument(business:string):Promise<DocumentJob|null>{
    return this.tx(business,null,async tx=>{
      // Recover uploads interrupted between receipt commit and job creation.
      const candidate=(await tx.q(`select o.id from public.print_orders o where o.business_id=$1 and o.status in ('recibido','pendiente_revision','propuesta_alternativa') and exists(
        select 1 from public.print_documents d join go_print_private.document_receipts r on r.business_id=d.business_id and r.document_id=d.id
        left join go_print_private.document_security s on s.document_id=d.id and s.business_id=d.business_id
        where d.business_id=o.business_id and d.order_id=o.id and d.status='quarantined' and d.expires_at>now() and r.uploaded_at is not null and d.sha256 is not null
        and (s.document_id is null or (s.state in ('queued','scanning','converting','blocked','analysis_error','conversion_error') and s.attempts<3 and s.retry_at<=now() and (s.lease_until is null or s.lease_until<=now()))))
        order by o.created_at,o.id for update skip locked limit 1`,[business])).rows[0];
      if(!candidate)return null;
      await this.enqueue(tx,business,candidate.id as string);
      const row=(await tx.q(`select s.*,d.mime_type,d.size_bytes,d.expires_at from go_print_private.document_security s
        join public.print_documents d on d.id=s.document_id and d.business_id=s.business_id
        where s.business_id=$1 and s.order_id=$2 and d.status='quarantined' and d.expires_at>now() and s.state in ('queued','scanning','converting','blocked','analysis_error','conversion_error')
        and s.attempts<3 and s.retry_at<=now() and (s.lease_until is null or s.lease_until<=now()) order by s.created_at,s.document_id for update of s,d skip locked limit 1`,[business,candidate.id])).rows[0];
      if(!row)return null;
      const lease=randomUUID();
      await tx.q("update go_print_private.file_objects set status='delete_pending' where business_id=$1 and document_id=$2 and storage_key<>$3 and status<>'deleted'",[business,row.document_id,row.source_key]);
      await tx.q(`update go_print_private.document_security set state='scanning',reason='PREPARING_DOCUMENT',attempts=attempts+1,scan_report=null,artifact_scans=null,artifacts=null,metadata=null,lease_id=$3,lease_until=now()+interval '300 seconds' where business_id=$1 and document_id=$2`,[business,row.document_id,lease]);
      await this.audit(tx,business,candidate.id as string,"document_scanning","OK",row.document_id as string,"worker");
      return {business,order:candidate.id as string,document:row.document_id as string,lease,source_key:row.source_key as string,source_sha256:row.source_sha256 as string,mime:row.mime_type as string,size:Number(row.size_bytes),expires_at:(row.expires_at as Date).toISOString()};
    });
  }
  private async lockJob(tx:Tx,job:DocumentJob){
    await this.row(tx,job.business,job.order,true);
    const row=(await tx.q(`select s.*,d.status as document_status,d.storage_key,d.sha256,d.expires_at from go_print_private.document_security s join public.print_documents d on d.business_id=s.business_id and d.id=s.document_id
      where s.business_id=$1 and s.order_id=$2 and s.document_id=$3 for update of s,d`,[job.business,job.order,job.document])).rows[0];
    if(!row||row.lease_id!==job.lease||!row.lease_until||(row.lease_until as Date)<=tx.now)fail("DOCUMENT_SECURITY_LEASE_EXPIRED");
    if(row.document_status!=="quarantined"||row.storage_key!==job.source_key||row.sha256!==job.source_sha256||(row.expires_at as Date)<=tx.now)fail("DOCUMENT_SOURCE_CHANGED");
    return row;
  }
  async converting(job:DocumentJob,report:SecurityScanReport){
    const checked=securityScanReportSchema.parse(report);
    return this.tx(job.business,null,async tx=>{
      const row=await this.lockJob(tx,job);if(row.state!=="scanning")fail("DOCUMENT_SECURITY_STATE_CONFLICT");
      if(checked.sha256!==job.source_sha256)fail("DOCUMENT_INTEGRITY_FAILED");
      const age=tx.now.getTime()-Date.parse(checked.signatures_at);
      if(age< -300000||age>DOCUMENT_SECURITY.signatureMaxAgeHours*3600000||Math.abs(tx.now.getTime()-Date.parse(checked.scanned_at))>60000)fail("SCANNER_SIGNATURES_STALE");
      await tx.q("update go_print_private.document_security set state='converting',scan_report=$3 where business_id=$1 and document_id=$2",[job.business,job.document,JSON.stringify(checked)]);
      await this.audit(tx,job.business,job.order,"document_converting","OK",job.document,"worker");
    });
  }
  async reserveArtifacts(job:DocumentJob,metadata:NormalizedDocumentMetadata,files:{sha256:string;size_bytes:number;mime_type:"application/pdf"|"image/png"}[]):Promise<SecurityArtifacts>{
    const checked=normalizedDocumentMetadataSchema.parse(metadata);
    if(checked.source_sha256!==job.source_sha256||files.length!==checked.pages.length+1||files[0]?.mime_type!=="application/pdf"||files.slice(1).some(f=>f.mime_type!=="image/png"))fail("INVALID_DOCUMENT_ARTIFACT");
    if(files.some((f,i)=>!Number.isSafeInteger(f.size_bytes)||f.size_bytes<1||f.size_bytes>(i?DOCUMENT_SECURITY.maxPreviewBytes:DOCUMENT_SECURITY.maxArtifactBytes)||!/^[a-f0-9]{64}$/.test(f.sha256))||files.reduce((n,f)=>n+f.size_bytes,0)>DOCUMENT_SECURITY.maxDerivedBytes)fail("CONVERSION_OUTPUT_LIMIT");
    return this.tx(job.business,null,async tx=>{
      const row=await this.lockJob(tx,job);if(row.state!=="converting")fail("DOCUMENT_SECURITY_STATE_CONFLICT");
      const artifacts:StoredArtifact[]=[];
      for(const f of files){const id=randomUUID(),key=`${job.business}/${job.order}/${job.document}/${id}.bin`;
        await tx.q("insert into go_print_private.file_objects(business_id,order_id,document_id,storage_key,lease_id,expires_at) values($1,$2,$3,$4,$5,now()+interval '5 minutes')",[job.business,job.order,job.document,key,job.lease]);
        artifacts.push({...f,id,key});
      }
      const result={print:artifacts[0],previews:artifacts.slice(1)};
      await tx.q("update go_print_private.document_security set artifacts=$3,metadata=$4,artifact_scans=null where business_id=$1 and document_id=$2",[job.business,job.document,JSON.stringify(result),JSON.stringify(checked)]);
      return result;
    });
  }
  async publishDocument(job:DocumentJob){
    return this.tx(job.business,null,async tx=>{
      const row=await this.lockJob(tx,job);if(row.state!=="converting"||!row.artifacts||!row.scan_report||!Array.isArray(row.artifact_scans))fail("DOCUMENT_SECURITY_STATE_CONFLICT");
      const metadata=normalizedDocumentMetadataSchema.parse(row.metadata),artifacts=row.artifacts as SecurityArtifacts;
      if(metadata.source_sha256!==job.source_sha256||artifacts.previews.length!==metadata.pages.length)fail("INVALID_DOCUMENT_ARTIFACT");
      const report=securityScanReportSchema.parse(row.scan_report);
      if((row.artifact_scans as unknown[]).length!==metadata.pages.length+1)fail("INVALID_DOCUMENT_ARTIFACT");
      if([artifacts.print,...artifacts.previews].some((file,i)=>securityScanReportSchema.parse((row.artifact_scans as unknown[])[i]).sha256!==file.sha256))fail("DOCUMENT_INTEGRITY_FAILED");
      for(const scan of row.artifact_scans as unknown[]){const s=securityScanReportSchema.parse(scan);if(tx.now.getTime()-Date.parse(s.scanned_at)>240000||tx.now.getTime()-Date.parse(s.signatures_at)>DOCUMENT_SECURITY.signatureMaxAgeHours*3600000)fail("SCANNER_SIGNATURES_STALE");}
      if(tx.now.getTime()-Date.parse(report.signatures_at)>DOCUMENT_SECURITY.signatureMaxAgeHours*3600000)fail("SCANNER_SIGNATURES_STALE");
      await tx.q("update go_print_private.document_security set state='validated',reason='DOCUMENT_READY',lease_id=null,lease_until=null where business_id=$1 and document_id=$2",[job.business,job.document]);
      await tx.q("update public.print_documents set status='validated',page_count=$3,validated_at=now() where business_id=$1 and id=$2",[job.business,job.document,metadata.pages.length]);
      await tx.q("update go_print_private.document_receipts set analysis_reason='ANALYSIS_VALIDATED' where business_id=$1 and document_id=$2",[job.business,job.document]);
      await tx.q("update go_print_private.file_objects set status='stored',expires_at=$4 where business_id=$1 and document_id=$2 and lease_id=$3",[job.business,job.document,job.lease,job.expires_at]);
      await this.audit(tx,job.business,job.order,"document_released","OK",job.document,"worker");
    });
  }
  async sealArtifacts(job:DocumentJob,reports:SecurityScanReport[]){
    const checked=reports.map(r=>securityScanReportSchema.parse(r));
    await this.tx(job.business,null,async tx=>{
      const row=await this.lockJob(tx,job),metadata=normalizedDocumentMetadataSchema.parse(row.metadata);
      if(row.state!=="converting"||!row.artifacts||checked.length!==metadata.pages.length+1)fail("INVALID_DOCUMENT_ARTIFACT");
      const files=row.artifacts as SecurityArtifacts;if([files.print,...files.previews].some((file,i)=>file.sha256!==checked[i].sha256))fail("DOCUMENT_INTEGRITY_FAILED");
      await tx.q("update go_print_private.document_security set artifact_scans=$3 where business_id=$1 and document_id=$2",[job.business,job.document,JSON.stringify(checked)]);
    });
  }
  async failDocument(job:DocumentJob,state:Extract<DocumentSecurityState,"rejected"|"blocked"|"analysis_error"|"conversion_error">,reason:string){
    if(!/^[A-Z_]{1,100}$/.test(reason))reason="DOCUMENT_PROCESSING_FAILED";
    return this.tx(job.business,null,async tx=>{
      const row=await this.lockJob(tx,job);
      // A source can be rejected by the second scan while converting too.
      if(!["scanning","converting"].includes(row.state as string))fail("DOCUMENT_SECURITY_STATE_CONFLICT");
      await tx.q("update go_print_private.document_security set state=$3,reason=$4,lease_id=null,lease_until=null,retry_at=now()+interval '5 minutes' where business_id=$1 and document_id=$2",[job.business,job.document,state,reason]);
      await tx.q("update go_print_private.document_receipts set analysis_reason=$3 where business_id=$1 and document_id=$2",[job.business,job.document,reason]);
      await tx.q("update go_print_private.file_objects set status='delete_pending' where business_id=$1 and document_id=$2 and (storage_key<>$3 or $4) and status<>'deleted'",[job.business,job.document,job.source_key,state==="rejected"]);
      if(state==="rejected")await tx.q("update public.print_documents set status='rejected',page_count=null,validated_at=null where business_id=$1 and id=$2",[job.business,job.document]);
      await this.audit(tx,job.business,job.order,"document_blocked",reason,job.document,"worker");
    });
  }
  protected override async printableDocument(tx:Tx,business:string,order:string,doc:{id:string;sha256:unknown;storage_key:unknown}){
    const row=(await tx.q(`select s.* from go_print_private.document_security s where business_id=$1 and order_id=$2 and document_id=$3 and state='validated'`,[business,order,doc.id])).rows[0];
    if(!row||row.source_sha256!==doc.sha256||row.source_key!==doc.storage_key)fail("NORMALIZED_DOCUMENT_REQUIRED");
    const metadata=normalizedDocumentMetadataSchema.parse(row.metadata),artifacts=row.artifacts as SecurityArtifacts;
    const f=artifacts.print;
    if(!f||f.mime_type!=="application/pdf"||metadata.source_sha256!==doc.sha256)fail("NORMALIZED_DOCUMENT_REQUIRED");
    const present=(await tx.q("select storage_key from go_print_private.file_objects where business_id=$1 and document_id=$2 and storage_key=$3 and status='stored' and expires_at>now()",[business,doc.id,f.key])).rows[0];
    if(!present)fail("DOCUMENT_EXPIRED");
    return {...f,artifact:{id:f.id,format:"raster_pdf_v1" as const,source_sha256:doc.sha256 as string}};
  }
  override async download(business:string,order:string,document:string,access:PrintAccess){
    const doc=await super.download(business,order,document,access);
    return this.tx(business,access.identity,async tx=>{const result=await this.printableDocument(tx,business,order,doc);return {...doc,storage_key:result.key,sha256:result.sha256,size_bytes:result.size_bytes,mime_type:"application/pdf" as const};});
  }
  async documentSecurity(business:string,order:string,document:string,access:PrintAccess,page?:number){
    return this.tx(business,access.identity,async tx=>{
      const {raw}=await this.row(tx,business,order);await this.authorize(tx,raw,access,"read");
      return this.documentSecurityInTx(tx,business,order,document,page);
    });
  }
  protected async documentSecurityInTx(tx:Tx,business:string,order:string,document:string,page?:number){
      const row=(await tx.q(`select d.*,s.state as security_state,s.artifacts,s.metadata from public.print_documents d left join go_print_private.document_security s on s.document_id=d.id and s.business_id=d.business_id where d.business_id=$1 and d.order_id=$2 and d.id=$3`,[business,order,document])).rows[0];
      if(!row)fail("PRINT_DOCUMENT_NOT_FOUND");
      const ready=row.status==="validated"&&row.security_state==="validated"&&(row.expires_at as Date)>tx.now;
      if(!ready){if(page!==undefined)fail("DOCUMENT_NOT_VALIDATED");return {state:row.status==="deleted"||(row.expires_at as Date)<=tx.now?"expired":row.security_state??"blocked",ready:false};}
      const result=await this.printableDocument(tx,business,order,{id:document,sha256:row.sha256,storage_key:row.storage_key}),metadata=normalizedDocumentMetadataSchema.parse(row.metadata);
      if(page!==undefined){if(!Number.isInteger(page)||page<1||page>metadata.pages.length)fail("INVALID_DOCUMENT_PAGE");return {state:"validated",ready:true,file:(row.artifacts as SecurityArtifacts).previews[page-1]};}
      return {state:"validated",ready:true,page_count:metadata.pages.length,pages:metadata.pages,artifact_id:result.id};
  }
  async invalidateIntegrity(business:string,order:string,document:string){
    await this.tx(business,null,async tx=>{
      await this.row(tx,business,order,true);
      await tx.q("update go_print_private.document_security set state='blocked',reason='DOCUMENT_INTEGRITY_FAILED',lease_id=null,lease_until=null where business_id=$1 and document_id=$2 and state='validated'",[business,document]);
      await tx.q("update go_print_private.dispatch_jobs set state='error',error_code='DOCUMENT_INTEGRITY_FAILED',updated_at=now() where business_id=$1 and document_id=$2 and state='pending'",[business,document]);
      await this.audit(tx,business,order,"document_integrity_failed","DOCUMENT_INTEGRITY_FAILED",document,"worker");
    });
  }
  async secureDocumentBytes(storage:PrintStorage,business:string,order:string,document:string,access:PrintAccess,page?:number){
    const state=await this.documentSecurity(business,order,document,access,page);if(!state.ready)fail("DOCUMENT_NOT_VALIDATED");
    const source=await super.download(business,order,document,access),file=page!==undefined?state.file:await this.tx(business,access.identity,tx=>this.printableDocument(tx,business,order,source));
    if(!file)throw new PrintRuleError("DOCUMENT_NOT_VALIDATED");
    const original=await this.readIntegrityBytes(storage,business,order,document,source.storage_key,source.sha256!,source.size_bytes,DOCUMENT_SECURITY.maxArtifactBytes);original.fill(0);
    const bytes=await this.readIntegrityBytes(storage,business,order,document,file.key,file.sha256,file.size_bytes,page===undefined?DOCUMENT_SECURITY.maxArtifactBytes:DOCUMENT_SECURITY.maxPreviewBytes);
    // Recheck expiry/revocation/removal after I/O; never serve a stale permission.
    if(!(await this.documentSecurity(business,order,document,access)).ready){bytes.fill(0);fail("DOCUMENT_NOT_VALIDATED");}
    return bytes;
  }
  async readIntegrityBytes(storage:PrintStorage,business:string,order:string,document:string,key:string,hash:string,size:number|undefined,max:number){
    let bytes:Buffer;
    try{bytes=await storage.get(key,max);}catch(e){if((e as {code?:string}).code==="STORED_FILE_SIZE_MISMATCH")await this.invalidateIntegrity(business,order,document);throw e;}
    if((size!==undefined&&bytes.length!==size)||printDigest(bytes)!==hash){bytes.fill(0);await this.invalidateIntegrity(business,order,document);fail("DOCUMENT_INTEGRITY_FAILED");}
    return bytes;
  }
  override async remove(business:string,order:string,document:string,access:PrintAccess){
    await super.remove(business,order,document,access);
    await this.tx(business,access.identity,async tx=>{await this.row(tx,business,order,true);await tx.q("update go_print_private.document_security set state='expired',reason='DOCUMENT_EXPIRED',lease_id=null,lease_until=null where business_id=$1 and document_id=$2 and state<>'expired'",[business,document]);});
  }
  async sweepDocumentSecurity(business:string){
    return this.tx(business,null,async tx=>{
      // Keep order/history metadata while removing originals and derivatives
      // after completed usage. Only documents created by this pipeline qualify.
      const completed=(await tx.q(`select o.id from public.print_orders o left join go_print_private.operation_books b on b.business_id=o.business_id where o.business_id=$1 and exists(select 1 from go_print_private.document_security s join public.print_documents d on d.business_id=s.business_id and d.id=s.document_id
        where s.business_id=o.business_id and s.order_id=o.id and d.status<>'deleted' and s.lease_id is null)
        and (o.status in ('entregado','rechazado','cancelado') or (exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=o.business_id and j.order_id=o.id) and not exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=o.business_id and j.order_id=o.id and j.state not in ('completed','error'))))
        and o.updated_at+make_interval(mins=>coalesce(b.retention_minutes,60))<now() and not exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=o.business_id and j.order_id=o.id and j.updated_at+make_interval(mins=>coalesce(b.retention_minutes,60))>now())
        order by o.id for update of o skip locked limit 20`,[business])).rows;
      for(const o of completed){
        await tx.q("update public.print_documents d set status='deleted' where business_id=$1 and order_id=$2 and status<>'deleted' and exists(select 1 from go_print_private.document_security s where s.business_id=d.business_id and s.document_id=d.id and s.lease_id is null)",[business,o.id]);
        await tx.q("update go_print_private.file_objects f set status='delete_pending' where business_id=$1 and order_id=$2 and status<>'deleted' and exists(select 1 from public.print_documents d where d.business_id=f.business_id and d.id=f.document_id and d.status='deleted')",[business,o.id]);
        await this.audit(tx,business,o.id as string,"document_retention_elapsed","OK",null,"worker");
      }
      // Same order-first locking as uploads, dispatch and cleanup; skip busy work.
      const orders=(await tx.q(`select o.id from public.print_orders o where o.business_id=$1 and exists(select 1 from go_print_private.document_security s join public.print_documents d on d.business_id=s.business_id and d.id=s.document_id
        where s.business_id=o.business_id and s.order_id=o.id and s.state<>'expired' and (d.status='deleted' or d.expires_at<=now() or (s.attempts>=3 and s.state in ('scanning','converting') and s.lease_until<=now()))) order by o.id for update skip locked limit 20`,[business])).rows;
      for(const order of orders){
        await tx.q(`update go_print_private.document_security s set state=case when d.status='deleted' or d.expires_at<=now() then 'expired' else 'blocked' end,
          reason=case when d.status='deleted' or d.expires_at<=now() then 'DOCUMENT_EXPIRED' else 'PROCESSING_RETRY_LIMIT' end,lease_id=null,lease_until=null
          from public.print_documents d where d.business_id=$1 and d.order_id=$2 and s.business_id=d.business_id and s.document_id=d.id and s.state<>'expired'
          and (d.status='deleted' or d.expires_at<=now() or (s.attempts>=3 and s.state in ('scanning','converting') and s.lease_until<=now()))`,[business,order.id]);
      }
      return {orders:orders.length};
    });
  }
  protected override cleanupPredicate(){return `and (f.expires_at<=now() or not exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=f.business_id and j.document_id=f.document_id and j.state not in ('completed','error')))
    and not exists(select 1 from go_print_private.document_security s where s.business_id=f.business_id and s.document_id=f.document_id and s.lease_until>now())`;}
}
