import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react'),root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-review-web-'));
after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe test directory');return rm(dir,{recursive:true,force:true});});
await build({stdin:{contents:'export * from "./src/review-flow";export * from "./src/client-actions";export * from "./src/document-preview";export * from "./src/orbit-model";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'review.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(require.resolve(a.path)).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,'review.mjs'))),render=(C,p)=>renderToStaticMarkup(React.createElement(C,p));
const id='11111111-1111-4111-8111-111111111111',optionId='77777777-7777-4777-8777-777777777777',hash='a'.repeat(64),source='b'.repeat(64);
const option={id:optionId,business_id:id,label:'SYNTHETIC ONLY',active:true,currency:'EUR',options:{paper_size:'A4',paper_type:'SYNTHETIC PAPER',color_mode:'black_white',sides:'single'}};
const files=[{name:'FIRST.pdf',size:123,type:'application/pdf',lastModified:10},{name:'SECOND.pdf',size:123,type:'application/pdf',lastModified:11}],settings=[{print_option_id:optionId,copies:'17',orientation:'portrait'},{print_option_id:optionId,copies:'1',orientation:'landscape'}];
const doc={document_id:id,name:'FIRST.pdf',configuration_hash:hash,document_revision:source,configuration_revision:1,configuration:{...settings[0],copies:17,options:option.options,products:[]},configuration_accepted:true,configuration_accepted_at:new Date().toISOString(),visual_accepted:false,visual_accepted_at:null,preview:{ready:true,state:'validated',page_count:2,artifact_revision:id}};
const receipt=page=>({token:'x'.repeat(43),configuration_hash:hash,document_revision:source,artifact_revision:id,page});
const state={required:true,can_accept:true,documents:[doc,{...doc,name:'SECOND.pdf',document_id:optionId}],set_hash:hash,all_configured:true,all_visuals_accepted:false,set_accepted:false,set_accepted_at:null};
const controller={view:null,error:null,preparing:false,sending:false,attempted:false,items:{},documentPreviews:[],setItems(){},submit(){},retry(){}};
const review={state,error:null,saving:false,configured:()=>true,viewed:()=>false,refresh(){},acceptVisual(){},acceptSet(){}};
test('defaults select a published compatible modality only, prefer A4 mono simplex and never invent an active service',()=>{
 assert.equal(m.defaultDocumentSetting([],null).print_option_id,'');const colour={...option,id:'colour',options:{...option.options,paper_size:'A3',color_mode:'color',sides:'double'}};
 const d=m.defaultDocumentSetting([colour,option],null);assert.equal(d.print_option_id,optionId);assert.equal(d.orientation,'portrait');assert.equal(d.copies,'1');
 const only=m.defaultDocumentSetting([colour],null);assert.equal(only.print_option_id,'colour');assert.equal(only.duplex_binding,'long_edge');
});
test('configuration signatures retain individual choices and invalidate changes to copies, material, orientation or binding',()=>{
 const a={...settings[0],product_ids:['y','x'],duplex_binding:'long_edge'};assert.equal(m.documentSettingKey(a),m.documentSettingKey({...a,copies:17,product_ids:['x','y']}));
 for(const patch of [{copies:'100'},{orientation:'landscape'},{product_ids:['x']},{duplex_binding:'short_edge'},{print_option_id:'another'}])assert.notEqual(m.documentSettingKey(a),m.documentSettingKey({...a,...patch}));
 assert.notEqual(m.documentSettingKey(settings[0]),m.documentSettingKey(settings[1]));
});
test('visual acceptance requires loaded receipts for every current page and the exact source, artifact and configuration',()=>{
 assert.equal(m.hasViewedDocument(doc,[receipt(1)]),false);assert.equal(m.hasViewedDocument(doc,[receipt(1),receipt(1)]),false);assert.equal(m.hasViewedDocument(doc,[receipt(1),receipt(2)]),true);
 assert.equal(m.hasViewedDocument(doc,[receipt(1),receipt(3)]),false);
 for(const patch of [{configuration_hash:'c'.repeat(64)},{document_revision:'c'.repeat(64)},{artifact_revision:optionId}])assert.equal(m.hasViewedDocument(doc,[receipt(1),{...receipt(2),...patch}]),false);
 assert.equal(m.hasViewedDocument({...doc,preview:{...doc.preview,ready:false}},[receipt(1),receipt(2)]),false);
});
test('Visualizar has no GO or submit; unsafe files retain a visible block and cannot be visually accepted',()=>{
 const html=render(m.VisualizeWorkspace,{files,settings,controller,review:{...review,state:{...state,documents:state.documents.map(d=>({...d,preview:{ready:false,state:'queued',page_count:0,artifact_revision:null}}))}},lang:'es',onEdit(){},onSummary(){}});
 assert.match(html,/FIRST.pdf/);assert.match(html,/SECOND.pdf/);assert.match(html,/17 copias/);assert.match(html,/análisis y renderizado seguros/);assert.match(html,/Aceptar todas las visualizaciones/);assert.doesNotMatch(html,/>GO<|type="submit"|<img|blob:|<iframe|<object|Subir archivo/);assert.match(html,/set-acceptance[^>]*disabled/);
});
test('individual and general visual controls reflect pending/accepted separately without sending an order',()=>{
 const html=render(m.VisualizeWorkspace,{files,settings,controller,review,lang:'es',onEdit(){},onSummary(){}});assert.equal((html.match(/Aceptar visualización</g)??[]).length,2);assert.match(html,/acceptance-button pending[^>]*disabled/);
 const accepted={...state,documents:state.documents.map(d=>({...d,visual_accepted:true})),all_visuals_accepted:true,set_accepted:true};const done=render(m.VisualizeWorkspace,{files,settings,controller,review:{...review,state:accepted,viewed:()=>true},lang:'es',onEdit(){},onSummary(){}});assert.match(done,/Conjunto aceptado · continuar/);assert.match(done,/set-acceptance accepted|accepted set-acceptance/);assert.doesNotMatch(done,/>GO<|type="submit"/);
});
test('only final summary exposes one GO, gated by both server price and full review acceptance',()=>{
 const shop={business_id:id,slug:'SYNTHETIC-SHOP',max_copies:100},view={price:{total_minor:9876,lines:[],items:[]},can_confirm:true,reason:null,fixture_only:false};
 const p={files,settings,options:[option],products:null,shop,lang:'es',onOptions(){},controller:{...controller,view},enforceReview:true};
 const pending=render(m.ClientReview,{...p,review:state});assert.equal((pending.match(/>GO</g)??[]).length,1);assert.match(pending,/98,76/);assert.match(pending,/disabled=""/);
 const done=render(m.ClientReview,{...p,review:{...state,set_accepted:true}});assert.doesNotMatch(done,/disabled=""/);assert.match(done,/Resumen y precio/);assert.match(done,/Pago en el establecimiento/);
});
test('safe preview receipt header is parsed without accepting unsupported bytes or inventing a receipt',async()=>{
 const original=globalThis.fetch,png=Uint8Array.from([137,80,78,71,13,10,26,10,0]),url=`/api/go-print/businesses/${id}/orders/${id}/documents/${id}/preview/2`;
 try{globalThis.fetch=async()=>new Response(png,{headers:{'Content-Type':'image/png','X-GO-Preview-Receipt':Buffer.from(JSON.stringify(receipt(1))).toString('base64url')}});const value=await m.validatedPreviewPage(url,{},AbortSignal.timeout(1000));assert.equal(value.receipt.page,2);assert.equal(value.receipt.configuration_hash,hash);
  globalThis.fetch=async()=>new Response(png,{headers:{'Content-Type':'image/png','X-GO-Preview-Receipt':'malformed'}});assert.equal((await m.validatedPreviewPage(url,{},AbortSignal.timeout(1000))).receipt,undefined);
 }finally{globalThis.fetch=original;}
});
test('guided picker advances directly, preserves one draft for file changes and keeps internal orbit routes compatible',async()=>{
 const sourceText=await readFile(path.join(root,'artifacts/go-print-web/src/public.tsx'),'utf8'),immediate=await readFile(path.join(root,'artifacts/go-print-web/src/immediate.tsx'),'utf8');
 assert.match(sourceText,/setConfigurationError\(""\);navigation.jump\(\["options"\]\)/);assert.match(sourceText,/setSelectedFile\(files\[next\]\)/);assert.match(sourceText,/<VisualizeWorkspace/);assert.match(immediate,/immediatePath\(d.access\)\+"\/documents"/);assert.match(immediate,/uploaded.has\(document.id\)/);
 assert.equal(m.clientOrbitTree(false).children.find(n=>n.id==='review').label[0],'Visualizar');assert.equal(m.clientOrbitTree(false).children.find(n=>n.id==='review').label[1],'Preview');
});
test('selected style wins on touch hover/focus, with no selected-state animation or change to orbital geometry',async()=>{
 const css=await readFile(path.join(root,'artifacts/go-print-web/src/styles.css'),'utf8');assert.match(css,/button\[aria-pressed="true"\]:is\(:hover,:active,:focus,:focus-visible\)/);assert.match(css,/box-shadow:0 0 0 1px #f0d779; transition:none/);assert.match(css,/\.document-viewer.*position:fixed/);assert.match(css,/\.viewer-scroll.*overflow:auto/);
});
