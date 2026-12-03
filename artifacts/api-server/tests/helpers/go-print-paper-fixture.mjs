// TEST ONLY. The Python helper creates its own known pixels, never parses files.
import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
export async function paperFixture(command,{timeoutMs=120000,maxBytes=50*1048576}={}){
 const executable=process.env.GO_PRINT_TEST_PYTHON??(process.platform==='win32'?path.join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'):'python3');
 const bytes=await new Promise((resolve,reject)=>{const p=spawn(executable,[fileURLToPath(new URL('./go-print-paper-fixture.py',import.meta.url))],{windowsHide:true,stdio:['pipe','pipe','pipe']}),chunks=[];let size=0,error='';const timer=setTimeout(()=>{p.kill();reject(Error('SYNTHETIC_FIXTURE_TIMEOUT'));},timeoutMs);p.on('error',e=>{clearTimeout(timer);reject(e);});p.stdin.on('error',()=>{});p.stderr.on('data',b=>{error=(error+String(b)).slice(-2000);});p.stdout.on('data',b=>{size+=b.length;if(size>maxBytes){p.kill();reject(Error('SYNTHETIC_FIXTURE_TOO_LARGE'));return;}chunks.push(b);});p.on('close',code=>{clearTimeout(timer);code===0?resolve(Buffer.concat(chunks)):reject(Error('SYNTHETIC_FIXTURE_FAILED '+error));});p.stdin.end(JSON.stringify(command));});
 if(bytes.subarray(0,4).toString()!=='GPD1')throw Error('INVALID_SYNTHETIC_FIXTURE');let offset=4;const take=()=>{const length=bytes.readUInt32BE(offset);offset+=4;const value=bytes.subarray(offset,offset+length);offset+=length;return value;};const metadata=JSON.parse(take().toString()),pdf=Buffer.from(take()),previews=metadata.pages.map(()=>Buffer.from(take()));if(offset!==bytes.length)throw Error('INVALID_SYNTHETIC_FIXTURE');return {metadata,pdf,previews};
}
