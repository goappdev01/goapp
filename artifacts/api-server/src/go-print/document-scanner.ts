import { createConnection } from "node:net";
import { DOCUMENT_SECURITY, type SecurityScanReport } from "@workspace/api-zod/go-print";
import { printDigest } from "./files";

export type MalwareResult = { verdict: "clean"; report: SecurityScanReport } |
  { verdict: "infected" | "indeterminate"; reason: string };
export interface MalwareScanner { scan(bytes: Buffer, signal: AbortSignal): Promise<MalwareResult> }
export type ClamTransport = (command: "PING" | "VERSION" | "INSTREAM", bytes: Buffer | undefined, signal: AbortSignal) => Promise<string>;

// clamd has no native authentication. Production deliberately accepts only a
// local Unix socket owned by the isolated processing host, never a public TCP URL.
export function unixClamTransport(socketPath: string): ClamTransport {
  if (!socketPath.startsWith("/") || socketPath.includes("\0")) throw Error("INVALID_CLAM_SOCKET");
  return (command, bytes, signal) => new Promise((resolve,reject)=>{
    const socket=createConnection({path:socketPath}),parts:Buffer[]=[];let length=0,done=false;
    const finish=(error?:Error,value?:string)=>{if(done)return;done=true;signal.removeEventListener("abort",abort);socket.destroy();if(error)reject(error);else resolve(value!);};
    const abort=()=>finish(Error("SCAN_TIMEOUT"));
    signal.addEventListener("abort",abort,{once:true});if(signal.aborted){abort();return;}
    socket.once("error",()=>finish(Error("SCANNER_UNAVAILABLE")));
    socket.on("data",(chunk:Buffer)=>{length+=chunk.length;if(length>4096){finish(Error("INVALID_SCAN_RESPONSE"));return;}parts.push(chunk);if(chunk.includes(0)){const reply=Buffer.concat(parts);const end=reply.indexOf(0);if(end!==reply.length-1){finish(Error("INVALID_SCAN_RESPONSE"));return;}finish(undefined,reply.subarray(0,end).toString("utf8"));}});
    socket.once("end",()=>{if(!done)finish(Error("INCOMPLETE_SCAN_RESPONSE"));});
    socket.once("connect",()=>{void (async()=>{
      const write=(data:Buffer)=>new Promise<void>((ok,no)=>socket.write(data,e=>e?no(e):ok()));
      await write(Buffer.from(`z${command}\0`));
      if(command==="INSTREAM"){
        if(!bytes?.length)throw Error("EMPTY_SCAN_INPUT");
        for(let offset=0;offset<bytes.length;offset+=65536){if(signal.aborted)throw Error("SCAN_TIMEOUT");const chunk=bytes.subarray(offset,offset+65536),size=Buffer.alloc(4);size.writeUInt32BE(chunk.length);await write(size);await write(chunk);}
        await write(Buffer.alloc(4));
      }
    })().catch(()=>finish(Error("SCAN_TRANSPORT_ERROR")));});
  });
}
export function parseClamVersion(value:string, approved:readonly string[], now:Date): Omit<SecurityScanReport,"scanned_at"|"verdict"|"sha256"> {
  const match=/^ClamAV ([0-9][0-9A-Za-z.+_-]{0,79})\/([0-9]{1,15})\/(.{1,100})$/.exec(value);
  if(!match || !approved.includes(match[1]))throw Error("SCANNER_VERSION_NOT_APPROVED");
  // clamd is explicitly configured with TZ=UTC on the processing host.
  const date=Date.parse(match[3].replace(/\s+UTC$/," ")+" UTC"),age=now.getTime()-date;
  if(!Number.isFinite(date)||age < -300000 || age>DOCUMENT_SECURITY.signatureMaxAgeHours*3600000)throw Error("SCANNER_SIGNATURES_STALE");
  return {engine:"ClamAV",version:match[1],database_version:match[2],signatures_at:new Date(date).toISOString()};
}
export class ClamAvScanner implements MalwareScanner {
  constructor(private readonly transport:ClamTransport,private readonly approvedVersions:readonly string[],private readonly clock=()=>new Date()){
    if(!approvedVersions.length || approvedVersions.some(v=>!/^\d+\.\d+\.\d+(?:[.+_-][A-Za-z0-9._-]+)?$/.test(v)))throw Error("SCANNER_VERSION_NOT_CONFIGURED");
  }
  async scan(bytes:Buffer,signal:AbortSignal):Promise<MalwareResult>{
    try{
      if(!bytes.length || bytes.length>DOCUMENT_SECURITY.maxArtifactBytes)return {verdict:"indeterminate",reason:"SCAN_SIZE_LIMIT"};
      const bounded=AbortSignal.any([signal,AbortSignal.timeout(DOCUMENT_SECURITY.scanTimeoutMs)]);
      if(await this.transport("PING",undefined,bounded)!=="PONG")throw Error("SCANNER_UNAVAILABLE");
      const version=await this.transport("VERSION",undefined,bounded),report=parseClamVersion(version,this.approvedVersions,this.clock());
      const reply=await this.transport("INSTREAM",bytes,bounded);
      if(/^stream: [^\r\n\0]{1,200} FOUND$/.test(reply))return {verdict:"infected",reason:"MALWARE_DETECTED"};
      if(reply!=="stream: OK")throw Error("SCAN_INDETERMINATE");
      // A signature reload while scanning is treated as indeterminate, not guessed.
      if(await this.transport("VERSION",undefined,bounded)!==version)throw Error("SCANNER_DATABASE_CHANGED");
      return {verdict:"clean",report:{...report,sha256:printDigest(bytes),scanned_at:this.clock().toISOString(),verdict:"clean"}};
    }catch(e){const message=e instanceof Error?e.message:"";return {verdict:"indeterminate",reason:/^[A-Z_]{1,100}$/.test(message)?message:"SCANNER_UNAVAILABLE"};}
  }
}
