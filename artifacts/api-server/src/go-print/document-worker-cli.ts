import { createPrintPool } from "@workspace/db/go-print";
import { printIdSchema } from "@workspace/api-zod/go-print";
import {PrintResultStore} from './print-result-store';
import {processPrintResult} from './print-result-worker';
import { SupabasePrintStorage } from "./files";
import { ClamAvScanner, unixClamTransport } from "./document-scanner";
import { IsolatedDocumentConverter } from "./document-converter";
import { processPrintDocument } from "./document-worker";
import { runPrintCleanup } from "./router";

async function main(){
  if(process.platform!=="linux"||process.env.GO_PRINT_DOCUMENT_WORKER_ENABLED!=="1")throw Error("DOCUMENT_WORKER_NOT_AUTHORIZED");
  const env=(key:string)=>{const v=process.env[key];if(!v)throw Error("DOCUMENT_WORKER_NOT_CONFIGURED");return v;};
  const businesses=env("GO_PRINT_DOCUMENT_BUSINESSES").split(",").map(b=>printIdSchema.parse(b));
  const pool=createPrintPool(env("GO_PRINT_DATABASE_URL")),store=new PrintResultStore(pool),
    storage=new SupabasePrintStorage(env("SUPABASE_URL"),env("GO_PRINT_STORAGE_SERVICE_KEY")),
    scanner=new ClamAvScanner(unixClamTransport(env("GO_PRINT_CLAMAV_SOCKET")),env("GO_PRINT_CLAMAV_APPROVED_VERSIONS").split(",")),
    converter=new IsolatedDocumentConverter(env("GO_PRINT_CONVERTER_IMAGE"));
  let stop=false;const shutdown=new AbortController();
  for(const signal of ["SIGTERM","SIGINT"] as const)process.on(signal,()=>{stop=true;shutdown.abort();});
  try{while(!stop){
    for(const business of businesses){if(stop)break;
      await store.sweepDocumentSecurity(business);await store.sweepTemporary(business);
      await processPrintDocument(store,storage,scanner,converter,business,AbortSignal.any([shutdown.signal,AbortSignal.timeout(240000)]));
      await processPrintResult(store,storage,scanner,converter,business,AbortSignal.any([shutdown.signal,AbortSignal.timeout(240000)]));
      await runPrintCleanup(store,storage,business);
    }
    if(!stop)await new Promise<void>(r=>{const finish=()=>{clearTimeout(timer);shutdown.signal.removeEventListener("abort",finish);r();};const timer=setTimeout(finish,2000);shutdown.signal.addEventListener("abort",finish,{once:true});});
  }}finally{await pool.end();}
}
main().catch(()=>{console.error("[GO Print] Document worker unavailable; documents remain blocked.");process.exitCode=1;});
