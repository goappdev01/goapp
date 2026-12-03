import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-web-test-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./src/api"; export {Documents} from "./src/public"; export {ErrorNotice} from "./src/shared";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'web.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',external:['react','react/jsx-runtime'],alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')}});
const web=await import(pathToFileURL(path.join(dir,'web.mjs')));
const access={business:'11111111-1111-4111-8111-111111111111',order:'22222222-2222-4222-8222-222222222222',token:'a'.repeat(43),control:'b'.repeat(43),pickup:'A123B456C789D012',lang:'en'};
test('private credentials stay in a fragment and read-only links do not gain control',()=>{
  const link=new URL(web.privateLink(access,'https://print.example','demo'));
  assert.equal(link.search,'');assert.equal(link.pathname,'/imprimir/demo');assert.deepEqual(web.parsePrivateLink(link.hash),access);
  const read=web.parsePrivateLink(new URL(web.privateLink({...access,control:undefined,pickup:undefined},link.origin,'demo')).hash);
  assert.equal(read.control,undefined);assert.equal(read.pickup,undefined);
  for(const hash of ['#token=secret',link.hash.replace('business=11111111','business=invalid'),link.hash.replace('token='+access.token,'token=bad')])assert.throws(()=>web.parsePrivateLink(hash));
});
test('quarantined, rejected, deleted and expired documents have no download controls in either language',()=>{
  const base={id:'doc',original_name:'<script>test</script>.pdf',mime_type:'application/pdf',size_bytes:100,uploaded:true,expires_at:new Date(Date.now()+3600000).toISOString()};
  for(const lang of ['es','en'])for(const status of ['quarantined','rejected','deleted']){
    const html=renderToStaticMarkup(React.createElement(web.Documents,{documents:[{...base,status}],lang,onDownload(){}}));
    assert.doesNotMatch(html,/<button/);assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);
  }
  const expired=renderToStaticMarkup(React.createElement(web.Documents,{documents:[{...base,status:'validated',expires_at:'2020-01-01T00:00:00Z'}],lang:'es',onDownload(){}}));assert.doesNotMatch(expired,/<button/);
  const valid=renderToStaticMarkup(React.createElement(web.Documents,{documents:[{...base,status:'validated'}],lang:'en',onDownload(){}}));assert.match(valid,/Download/);
});
test('conflict feedback tells both languages that the draft is preserved',()=>{
  for(const [lang,phrase] of [['es','Conservamos tus datos'],['en','Your draft is preserved']])assert.match(renderToStaticMarkup(React.createElement(web.ErrorNotice,{lang,error:new web.ApiError('PRINT_VERSION_CONFLICT',409)})),new RegExp(phrase));
});
test('API requests disable caches and cookies and retain structured conflict codes',async()=>{
  const original=globalThis.fetch;let captured;
  globalThis.fetch=async(url,options)=>{captured={url,options};return new Response(JSON.stringify({code:'PRINT_VERSION_CONFLICT'}),{status:409})};
  try {await assert.rejects(web.request('/api/go-print/example',web.json({expected_version:1})),error=>error.code==='PRINT_VERSION_CONFLICT'&&error.status===409);assert.equal(captured.options.cache,'no-store');assert.equal(captured.options.credentials,'omit');assert.equal(captured.options.referrerPolicy,'no-referrer')}
  finally{globalThis.fetch=original}
});
