import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react'),root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-preview-'));
after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe test directory');return rm(dir,{recursive:true,force:true});});
await build({entryPoints:[path.join(root,'artifacts/go-print-web/src/document-preview.tsx')],outfile:path.join(dir,'preview.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(require.resolve(a.path)).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,'preview.mjs'))),id='11111111-1111-4111-8111-111111111111',url=`/api/go-print/businesses/${id}/orders/${id}/documents/${id}/preview/1`,png=Uint8Array.from([137,80,78,71,13,10,26,10,0]);
test('preview begins with preparation and never renders an uploaded original',()=>{
 const html=renderToStaticMarkup(React.createElement(m.SafeDocumentPreview,{path:url.replace('/preview/1',''),headers:{'X-GO-Print-Token':'test-secret'},lang:'es'}));assert.match(html,/Preparando documento/);assert.doesNotMatch(html,/<img|<iframe|<object|test-secret|blob:|ClamAV|cuarentena/i);
});
test('document statuses remain understandable without implementation details',()=>{
 for(const lang of ['es','en'])for(const state of ['queued','scanning','converting','validated','rejected','blocked','analysis_error','conversion_error','expired']){
  const text=m.documentPreparationMessage(state,lang);assert.ok(text.length>8);assert.doesNotMatch(text,/ClamAV|Docker|\.bin|\/run\/|sha256|scanner/i);
 }
 assert.match(m.documentPreparationMessage('validated','es'),/listo/);assert.match(m.documentPreparationMessage('conversion_error','es'),/otro/);
});
test('only authorized normalized PNG endpoints are fetched without cookies, redirects or referrers',async()=>{
 const original=globalThis.fetch;let seen;globalThis.fetch=async(path,init)=>{seen={path,init};return new Response(png,{headers:{'Content-Type':'image/png'}});};
 try{const image=await m.validatedPreviewBytes(url,{'X-GO-Print-Token':'private-test'},AbortSignal.timeout(1000));assert.equal(image.type,'image/png');assert.equal(image.size,png.length);assert.equal(seen.path,url);assert.equal(seen.init.headers['X-GO-Print-Token'],'private-test');for(const [key,value] of Object.entries({credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'}))assert.equal(seen.init[key],value);assert.ok(!seen.path.includes('private-test'));
  for(const path of ['https://evil.invalid/file.pdf','/uploads/original.pdf',url+'?token=private-test',url.replace('preview/1','download')])await assert.rejects(m.validatedPreviewBytes(path,{},AbortSignal.timeout(1000)));
 }finally{globalThis.fetch=original;}
});
test('HTML fallbacks, original files, forged MIME, overlarge previews and denied access stay blocked',async()=>{
 const original=globalThis.fetch;
 try{for(const response of [new Response('<html>fallback</html>',{headers:{'Content-Type':'text/html'}}),new Response('%PDF-1.7',{headers:{'Content-Type':'application/pdf'}}),new Response('not PNG',{headers:{'Content-Type':'image/png'}}),new Response(new Uint8Array(2*1024*1024+1),{headers:{'Content-Type':'image/png'}}),new Response('',{status:423})]){globalThis.fetch=async()=>response;await assert.rejects(m.validatedPreviewBytes(url,{},AbortSignal.timeout(1000)));}}
 finally{globalThis.fetch=original;}
});
