// Explicit local acceptance runner: actual native engines, selected files, no provider call or database write.
import {build} from 'esbuild';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),vision=args.includes('--prepare-vision');
const files=args.filter(v=>v!=='--prepare-vision');
if(!files.length) throw Error('Usage: node scripts/check-catalog-native.mjs [--prepare-vision] image.jpg image.png document.pdf');
const dir=await mkdtemp(path.join(tmpdir(),'go-native-acceptance-'));
try{
 await build({entryPoints:['src/lib/catalogDocument.ts'],outfile:path.join(dir,'document.mjs'),bundle:true,platform:'node',format:'esm'});
 const {extractCatalogDocument,catalogVisionImage}=await import(pathToFileURL(path.join(dir,'document.mjs')));
 for(const file of files){
  const bytes=await readFile(file),source=/\.pdf$/i.test(file)?'pdf':'image';
  const mime=source==='pdf'?'application/pdf':/\.png$/i.test(file)?'image/png':'image/jpeg';
  const started=Date.now();
  const result=await extractCatalogDocument(source,mime,bytes.toString('base64'));
  const report={file:path.basename(file),sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,
   elapsedMs:Date.now()-started,...result};
  if(vision&&source==='image'){
   const prepared=await catalogVisionImage(mime,bytes.toString('base64'));
   const pixels=Buffer.from(prepared.split(',')[1],'base64');
   if(pixels.includes(Buffer.from('Exif\0\0'))) throw Error('EXIF must not reach the provider');
   report.visionPreparation={bytes:pixels.length,exif:false,providerCalls:0};
  }
  await writeFile(file+'.native.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,services:undefined,rows:result.services.length,examples:result.services.slice(0,2).map(r=>({name:r.name,price:r.price}))}));
 }
}finally{await rm(dir,{recursive:true,force:true});}
