import type {ConvertedDocument} from './document-converter';
import type {MalwareScanner} from './document-scanner';
import type {PrintStorage} from './files';
import {printDigest} from './files';
import {PrintResultStore} from './print-result-store';
import {verifyNormalizedDocument} from './document-artifact-verifier';
import type {PrintLayoutPlan} from '@workspace/api-zod/go-print';
export interface PrintResultConverter{render(bytes:Buffer,plan:PrintLayoutPlan,signal:AbortSignal):Promise<ConvertedDocument>}
export async function processPrintResult(store:PrintResultStore,storage:PrintStorage,scanner:MalwareScanner,converter:PrintResultConverter,business:string,signal:AbortSignal=AbortSignal.timeout(240000)){
 const job=await store.claimResult(business);if(!job)return false;let source:Buffer|undefined,result:ConvertedDocument|undefined;
 const bounded=async<T>(work:(s:AbortSignal)=>Promise<T>,ms:number):Promise<T>=>{if(signal.aborted)throw Error("PRINT_RESULT_TIMEOUT");let timer:ReturnType<typeof setTimeout>|undefined;const controller=new AbortController(),combined=AbortSignal.any([signal,controller.signal]);let cancel=()=>{};const abort=new Promise<never>((_,reject)=>{cancel=()=>reject(Error('PRINT_RESULT_TIMEOUT'));combined.addEventListener('abort',cancel,{once:true});if(combined.aborted)cancel();timer=setTimeout(()=>controller.abort(),ms);});try{return await Promise.race([work(combined),abort]);}finally{if(timer)clearTimeout(timer);combined.removeEventListener('abort',cancel);controller.abort();}};
 try{
  source=await store.readIntegrityBytes(storage,business,job.order,job.document,job.source.key,job.source.sha256,job.source.size_bytes,20*1048576);
  const scan=await bounded(s=>scanner.scan(source!,s),30000);if(scan.verdict!=='clean')throw Error(scan.reason);
  result=await bounded(s=>converter.render(source!,job.plan,s),120000);verifyNormalizedDocument(result);
  if(result.metadata.source_sha256!==job.source.sha256)throw Error('DOCUMENT_INTEGRITY_FAILED');
  const files=[result.pdf,...result.previews],reports=[];
  for(const bytes of files){const scan=await bounded(s=>scanner.scan(bytes,s),30000);if(scan.verdict!=='clean')throw Error(scan.reason);reports.push(scan.report);}
  const targets=await store.reserveResult(job,result.metadata,files.map((b,i)=>({sha256:printDigest(b),size_bytes:b.length,mime_type:i?'image/png':'application/pdf'})));
  for(const [i,file] of [targets.print,...targets.previews].entries()){if(signal.aborted)throw Error('PRINT_RESULT_TIMEOUT');await storage.put(file.key,files[i],file.mime_type);const saved=await storage.get(file.key,file.size_bytes);const valid=printDigest(saved)===file.sha256&&saved.length===file.size_bytes;saved.fill(0);if(!valid)throw Error('DOCUMENT_INTEGRITY_FAILED');}
  const original=await store.readIntegrityBytes(storage,business,job.order,job.document,job.source.key,job.source.sha256,job.source.size_bytes,20*1048576);original.fill(0);if(signal.aborted)throw Error('PRINT_RESULT_TIMEOUT');await store.publishResult(job,reports);
 }catch(e){await store.failResult(job,e instanceof Error?e.message:'PRINT_RESULT_UNAVAILABLE').catch(()=>{});}finally{source?.fill(0);result?.pdf.fill(0);result?.previews.forEach(b=>b.fill(0));}return true;
}
