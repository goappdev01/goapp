import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,copyFile,rm,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {build} from 'esbuild';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../../../',import.meta.url));
let manifest;try{manifest=JSON.parse(await readFile(path.join(root,'artifacts/go-print-agent/dist/windows/installer-manifest.json'),'utf8'));}catch{}
const available=process.platform==='win32'&&Boolean(manifest?.payload_directory);
let temporary;
after(async()=>{if(temporary)await rm(temporary,{recursive:true,force:true});});
test('compiled Windows host: real discovery, DPAPI across processes and synthetic XPS rendering; never spools', {skip:!available},async t=>{
 temporary=await mkdtemp(path.join(root,'.cache/go-print-native-host-'));
 const host=path.join(temporary,'GOImprimir.exe');await copyFile(path.join(manifest.payload_directory,'GOImprimir.exe'),host);
 const run=(exe,args,input)=>{const result=spawnSync(exe,args,{input:input===undefined?undefined:JSON.stringify(input),encoding:'utf8',windowsHide:true,timeout:30000,shell:false});assert.equal(result.status,0,result.stderr||result.error?.message);return JSON.parse(result.stdout);};
 await build({stdin:{contents:'export {inventorySchema,demoManifestSchema,canonicalPrintJSON} from "./lib/api-zod/src/go-print/index";export {createDemoAsset} from "./artifacts/api-server/src/go-print/desktop-assets";export {nativeDemoPayload} from "./artifacts/go-print-agent/src/desktop";',resolveDir:root,loader:'ts'},outfile:path.join(temporary,'runtime.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'}});
 const m=await import(pathToFileURL(path.join(temporary,'runtime.mjs'))),hash=b=>createHash('sha256').update(b).digest('hex');
 await t.test('single EXE payload validates without installing or changing startup',()=>{assert.deepEqual(run(path.join(root,'artifacts/go-print-agent/dist/windows/GO-Imprimir-Instalar.exe'),['--verify-package']),{payload_verified:true,installation_performed:false});});
 await t.test('real Windows discovery matches the inventory contract and does not print',()=>{assert.equal(run(host,['--self-check']).physical_printing,false);const devices=run(host,['--discover']);assert.ok(Array.isArray(devices));m.inventorySchema.parse({devices});});
 await t.test('the exact installed queue reference resolves, and an unknown receipt never counts as printed',()=>{const devices=run(host,['--discover']);if(devices.length){const result=run(host,['--status-job'],{queue:devices[0].queue,spool_id:'2147483647',job_id:randomUUID()});assert.equal(result.state,'uncertain');}});
 await t.test('DPAPI stores only encrypted identity and reads it from a fresh process',async()=>{const fake={credential:{token:'FICTIONAL-TEST-NOT-A-CREDENTIAL',business:randomUUID()}};assert.equal(run(host,['--credential-save'],fake).saved,true);const bytes=await readFile(path.join(temporary,'data/identity.dpapi'));assert.equal(bytes.includes(Buffer.from(fake.credential.token)),false);assert.deepEqual(run(host,['--credential-read']),fake);});
 await t.test('a downloaded, origin-pinned bootstrap validates without installation',async()=>{
  const bootstrap={version:1,origin:manifest.authorised_origin,business:randomUUID(),enrollment:randomUUID(),ticket:'x'.repeat(43),shop_slug:'synthetic-test',expires_at:new Date(Date.now()+60000).toISOString()};
  const source=await readFile(path.join(root,'artifacts/go-print-agent/dist/windows/GO-Imprimir-Instalar.exe')),payload=Buffer.from(JSON.stringify(bootstrap)),length=Buffer.alloc(4);length.writeUInt32LE(payload.length);const exe=path.join(temporary,'setup.exe');await writeFile(exe,Buffer.concat([source,payload,length,Buffer.from('GOPRINTBOOT1')]));assert.equal(run(exe,['--verify-bootstrap']).installation_performed,false);
 });
 await t.test('each closed fixture renders a single XPS page without selecting or calling a printer',async()=>{
  for(const kind of ['shop_qr','test_page','fixture_pdf']){const url=kind==='shop_qr'?'https://example.invalid/imprimir/synthetic-test':null,a=m.createDemoAsset(kind,url),job=m.demoManifestSchema.parse({version:1,id:randomUUID(),business:randomUUID(),agent:randomUUID(),queue:'NOT A REAL PRINTER',kind,asset_sha256:a.hash,shop_url:url,expires_at:new Date(Date.now()+60000).toISOString(),copies:1}),envelope={manifest:job,manifest_hash:hash(m.canonicalPrintJSON(job))};const result=run(host,['--render-demo-only'],m.nativeDemoPayload(envelope));assert.equal(result.physical_printing,false);const bytes=await readFile(result.file);assert.equal(bytes.subarray(0,2).toString(),'PK');assert.ok(bytes.length>1000);await rm(result.file);}
 });
});
