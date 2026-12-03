import { DOCUMENT_SECURITY } from "@workspace/api-zod/go-print";
import { PrintDocumentSecurityStore } from "./document-security-store";
import { preflightPrintFile, printDigest, type PrintStorage } from "./files";
import type { MalwareScanner, MalwareResult } from "./document-scanner";
import type { DocumentConverter, ConvertedDocument } from "./document-converter";
import { verifyNormalizedDocument } from "./document-artifact-verifier";

async function bounded<T>(work:(signal:AbortSignal)=>Promise<T>,signal:AbortSignal,ms:number,code:string):Promise<T>{
  if(signal.aborted)throw Error(code);
  const abort=new AbortController(),combined=AbortSignal.any([signal,abort.signal]);let timer:ReturnType<typeof setTimeout>|undefined;
  const cancelled=new Promise<never>((_,reject)=>{const cancel=()=>reject(Error(code));combined.addEventListener("abort",cancel,{once:true});if(combined.aborted)cancel();timer=setTimeout(()=>abort.abort(),ms);});
  try{return await Promise.race([work(combined),cancelled]);}finally{if(timer)clearTimeout(timer);abort.abort();}
}
export async function processPrintDocument(store:PrintDocumentSecurityStore,storage:PrintStorage,scanner:MalwareScanner,converter:DocumentConverter,business:string,signal:AbortSignal=AbortSignal.timeout(240000)){
  const job=await store.claimDocument(business);if(!job)return false;
  let source:Buffer|undefined,converted:ConvertedDocument|undefined,phase:"scanning"|"converting"="scanning";
  try{
    source=await storage.get(job.source_key,job.size);
    if(source.length!==job.size||printDigest(source)!==job.source_sha256)throw Error("DOCUMENT_INTEGRITY_FAILED");
    preflightPrintFile(source,job.mime);
    const scan=await bounded(s=>scanner.scan(source!,s),signal,DOCUMENT_SECURITY.scanTimeoutMs,"SCAN_TIMEOUT");
    if(scan.verdict!=="clean"){
      await store.failDocument(job,scan.verdict==="infected"?"rejected":"blocked",scan.reason);return true;
    }
    await store.converting(job,scan.report);phase="converting";
    converted=await bounded(s=>converter.convert(source!,job.mime,s),signal,DOCUMENT_SECURITY.conversionTimeoutMs,"CONVERSION_TIMEOUT");
    verifyNormalizedDocument(converted);
    if(converted.metadata.source_sha256!==job.source_sha256)throw Error("CONVERSION_SOURCE_MISMATCH");
    const files=[converted.pdf,...converted.previews],reports=[];
    if(converted.previews.length!==converted.metadata.pages.length)throw Error("CONVERSION_INCOMPLETE");
    for(const bytes of files){
      const result:MalwareResult=await bounded(s=>scanner.scan(bytes,s),signal,DOCUMENT_SECURITY.scanTimeoutMs,"SCAN_TIMEOUT");
      if(result.verdict!=="clean"){await store.failDocument(job,result.verdict==="infected"?"rejected":"blocked",result.reason);return true;}
      reports.push(result.report);
    }
    const artifacts=await store.reserveArtifacts(job,converted.metadata,files.map((bytes,i)=>({sha256:printDigest(bytes),size_bytes:bytes.length,mime_type:i===0?"application/pdf":"image/png"})));
    const targets=[artifacts.print,...artifacts.previews];
    for(const [i,file] of targets.entries()){
      if(signal.aborted)throw Error("DOCUMENT_PROCESSING_TIMEOUT");
      await storage.put(file.key,files[i],file.mime_type);
      const stored=await storage.get(file.key,file.size_bytes),ok=stored.length===file.size_bytes&&printDigest(stored)===file.sha256;stored.fill(0);if(!ok)throw Error("DOCUMENT_INTEGRITY_FAILED");
    }
    // Re-read the immutable original after scanning/conversion to reject TOCTOU
    // changes. No document is released until every derivative is scanned/stored.
    const original=await storage.get(job.source_key,job.size),same=original.length===job.size&&printDigest(original)===job.source_sha256;original.fill(0);if(!same)throw Error("DOCUMENT_INTEGRITY_FAILED");
    if(signal.aborted)throw Error("DOCUMENT_PROCESSING_TIMEOUT");
    await store.sealArtifacts(job,reports);await store.publishDocument(job);
  }catch(e){
    const raw=e instanceof Error?e.message:"",code=/^[A-Z_]{1,100}$/.test(raw)?raw:"DOCUMENT_PROCESSING_FAILED";
    // Lease loss means another worker/removal already owns the outcome. Never
    // publish late output, force a transition, or rewrite the original.
    await store.failDocument(job,code==="DOCUMENT_INTEGRITY_FAILED"?"blocked":phase==="scanning"?"analysis_error":"conversion_error",code).catch(()=>{});
  }finally{source?.fill(0);converted?.pdf.fill(0);converted?.previews.forEach(p=>p.fill(0));}
  return true;
}
