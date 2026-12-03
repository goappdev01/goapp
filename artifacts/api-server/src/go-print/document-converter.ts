import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { DOCUMENT_SECURITY, normalizedDocumentMetadataSchema, type NormalizedDocumentMetadata,type PrintLayoutPlan } from "@workspace/api-zod/go-print";
import { printDigest } from "./files";
import { verifyNormalizedDocument } from "./document-artifact-verifier";

export type ConvertedDocument = { metadata:NormalizedDocumentMetadata; pdf:Buffer; previews:Buffer[] };
export interface DocumentConverter { convert(bytes:Buffer,mime:string,signal:AbortSignal):Promise<ConvertedDocument> }
export type ContainerCommand = (args:readonly string[],input:Buffer|undefined,limit:number,signal:AbortSignal)=>Promise<Buffer>;
export const runContainerCommand:ContainerCommand = (args,input,limit,signal)=>new Promise((resolve,reject)=>{
  if(process.platform!=="linux"||!/^unix:\/\/\//.test(process.env.DOCKER_HOST??"")){reject(Error("CONVERTER_LOCAL_DAEMON_REQUIRED"));return;}
  const child=spawn("docker",[...args],{stdio:["pipe","pipe","pipe"],windowsHide:true,env:{PATH:process.env.PATH,HOME:process.env.HOME,DOCKER_HOST:process.env.DOCKER_HOST,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}});
  const chunks:Buffer[]=[];let size=0,done=false;
  const finish=(error?:Error)=>{if(done)return;done=true;signal.removeEventListener("abort",abort);if(error){child.kill("SIGKILL");reject(error);}else resolve(Buffer.concat(chunks));};
  const abort=()=>finish(Error("CONVERSION_TIMEOUT"));signal.addEventListener("abort",abort,{once:true});if(signal.aborted){abort();return;}
  child.on("error",()=>finish(Error("CONVERTER_UNAVAILABLE")));
  child.stdout.on("data",c=>{size+=c.length;if(size>limit)finish(Error("CONVERSION_OUTPUT_LIMIT"));else chunks.push(c);});
  // Never copy native tool messages, paths or document content into application logs.
  child.stderr.resume();child.stdin.on("error",()=>{});
  child.on("close",code=>finish(code===0?undefined:Error("CONVERSION_FAILED")));
  child.stdin.end(input);
});
export function parseConversionEnvelope(bytes:Buffer,source:Buffer,converter:string):ConvertedDocument {
  if(bytes.length<16 || bytes.subarray(0,4).toString()!=="GPD1")throw Error("CONVERSION_INCOMPLETE");
  let offset=4;const take=(max:number)=>{if(offset+4>bytes.length)throw Error("CONVERSION_INCOMPLETE");const n=bytes.readUInt32BE(offset);offset+=4;if(n<1||n>max||offset+n>bytes.length)throw Error("CONVERSION_INCOMPLETE");const part=Buffer.from(bytes.subarray(offset,offset+n));offset+=n;return part;};
  const metadata=normalizedDocumentMetadataSchema.parse(JSON.parse(take(100000).toString("utf8")));
  if(metadata.source_sha256!==printDigest(source)||metadata.converter!==converter)throw Error("CONVERSION_SOURCE_MISMATCH");
  const pdf=take(DOCUMENT_SECURITY.maxArtifactBytes),previews=metadata.pages.map(()=>take(DOCUMENT_SECURITY.maxPreviewBytes));
  if(offset!==bytes.length||!pdf.subarray(0,8).toString().startsWith("%PDF-1.7")||!pdf.subarray(-8).toString().includes("%%EOF"))throw Error("CONVERSION_INCOMPLETE");
  for(const png of previews)if(!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error("CONVERSION_INCOMPLETE");
  const result={metadata,pdf,previews};verifyNormalizedDocument(result);return result;
}
export function conversionContainerArgs(image:string,name:string,mime:string) {
  if(!/^sha256:[a-f0-9]{64}$/.test(image)||!/^go-print-document-[a-f0-9-]{36}$/.test(name)||!["application/pdf","image/jpeg","image/png"].includes(mime))throw Error("INVALID_CONVERTER_CONFIGURATION");
  return ["run","--rm","--interactive","--pull=never","--log-driver=none","--name",name,"--label=go.imprimir.role=document-converter","--network=none","--read-only","--cap-drop=ALL","--security-opt=no-new-privileges:true","--user=65532:65532","--memory=512m","--memory-swap=512m","--cpus=1","--pids-limit=32","--ulimit=nofile=64:64","--ulimit=fsize=52428800:52428800","--ulimit=core=0:0","--tmpfs=/work:rw,noexec,nosuid,nodev,size=256m,mode=700,uid=65532,gid=65532","--env=LANG=C.UTF-8","--env=TZ=UTC",image,mime,image];
}
export class IsolatedDocumentConverter implements DocumentConverter {
  constructor(readonly image:string,private readonly command:ContainerCommand=runContainerCommand){if(!/^sha256:[a-f0-9]{64}$/.test(image))throw Error("CONVERTER_IMAGE_NOT_PINNED");}
  async convert(bytes:Buffer,mime:string,signal:AbortSignal):Promise<ConvertedDocument>{
    return this.run(bytes,mime,signal);
  }
  async render(bytes:Buffer,plan:PrintLayoutPlan,signal:AbortSignal):Promise<ConvertedDocument>{return this.run(bytes,'application/pdf',signal,plan);}
  private async run(bytes:Buffer,mime:string,signal:AbortSignal,plan?:PrintLayoutPlan):Promise<ConvertedDocument>{
    const info=JSON.parse((await this.command(["info","--format","{{json .}}"],undefined,65536,AbortSignal.any([signal,AbortSignal.timeout(5000)]))).toString());
    // This adapter is for a dedicated Linux rootless processing host, not the
    // shop's Windows machine. Refuse silently weakened container isolation.
    if(info.OSType!=="linux" || !info.SecurityOptions?.some((s:string)=>s==="name=rootless") || !info.SecurityOptions?.some((s:string)=>s.startsWith("name=seccomp")) || info.CgroupVersion!=="2" || !info.MemoryLimit || !info.SwapLimit || !info.PidsLimit || !info.CpuCfsQuota)throw Error("CONVERTER_ISOLATION_UNAVAILABLE");
    const name=`go-print-document-${randomUUID()}`,bounded=AbortSignal.any([signal,AbortSignal.timeout(DOCUMENT_SECURITY.conversionTimeoutMs)]);
    const args=conversionContainerArgs(this.image,name,mime);let input=bytes;if(plan){const json=Buffer.from(JSON.stringify(plan));if(json.length>250000)throw Error('INVALID_PRINT_LAYOUT');const length=Buffer.alloc(4);length.writeUInt32BE(json.length);input=Buffer.concat([Buffer.from('GPR1'),length,json,bytes]);args.push('--paper-result');}
    try{return parseConversionEnvelope(await this.command(args,input,DOCUMENT_SECURITY.maxDerivedBytes,bounded),bytes,this.image);}
    finally{
      if(input!==bytes)input.fill(0);
      // Killing the docker client alone does NOT stop a running container. An
      // independent bounded cleanup removes this exact generated name only.
      await this.command(["rm","--force",name],undefined,4096,AbortSignal.timeout(5000)).catch(()=>{});
    }
  }
}
