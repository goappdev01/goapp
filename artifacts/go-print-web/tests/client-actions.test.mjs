import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react');
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-actions-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./src/client-actions";export * from "./src/orbit-model";export * from "./src/public";export * from "./src/orbital";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'actions.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,'actions.mjs')));
const render=(C,p)=>renderToStaticMarkup(React.createElement(C,p));
const business='11111111-1111-4111-8111-111111111111';
const shop={business_id:business,enabled:true,max_files:5,max_file_bytes:20971520,max_order_bytes:52428800,max_copies:100};
const file=(name)=>({name,type:'application/pdf',size:120,lastModified:10});
const a=file('Alpha.pdf'),b=file('Beta.pdf');
const option=(id,size,color='black_white')=>({id,business_id:business,label:size,active:true,currency:'EUR',options:{paper_size:size,paper_type:'TEST PAPER',color_mode:color,sides:'single'}});
const options=[option('77777777-7777-4777-8777-777777777777','A4'),option('88888888-8888-4888-8888-888888888888','A3','color')];
const settings=[{print_option_id:options[0].id,copies:'17',orientation:'portrait'},{print_option_id:options[1].id,copies:'1',orientation:'landscape'}];
const common={files:[a,b],settings,index:0,lang:'es',busy:false,onSelect(){},onSetting(){}};
const controller={view:null,error:null,preparing:false,sending:false,attempted:false,items:{},setItems(){},submit(){},retry(){}};
test('six stable satellites and central GO keep their functions with existing immediate or collection orders',()=>{
 for(const automatic of [false,true]) {const tree=m.clientActionTree(['black_white','color'],automatic);assert.deepEqual(tree.children.map(n=>n.id),['documents','options','copies','deadline','review','tracking']);assert.equal(m.orbitAt(tree,['tracking','status']).id,'status');assert.equal(m.orbitAt(tree,['deadline','quote']).id,'quote');}
});
test('empty actions do not open editors or order panels; document management can start selection',()=>{
 for(const id of ['options','copies','review'])assert.equal(m.clientAction(id,0,0),'none');
 assert.equal(m.clientAction('documents',0,0),'pick');assert.equal(m.clientAction('tracking',0,0),'none');assert.equal(m.clientAction('deadline',0,0),'none');
 for(const count of [1,2,5])for(const id of ['documents','options','copies','review'])assert.equal(m.clientAction(id,count,0),id);
 assert.equal(m.clientAction('tracking',0,1),'tracking');
});
test('duplicate picker events neither duplicate files nor consume limits; metadata validation remains enforced',()=>{
 assert.deepEqual(m.appendSessionFiles([],[a]),[a]);
 assert.deepEqual(m.appendSessionFiles([a],[a,{...a},b,b],shop),[a,b]);
 assert.throws(()=>m.appendSessionFiles([],Array.from({length:6},(_,i)=>file(i+'.pdf')),shop),/FILE_COUNT_EXCEEDED/);
 assert.throws(()=>m.appendSessionFiles([],[{...a,size:shop.max_file_bytes+1}],shop),/FILE_SIZE_EXCEEDED/);
 assert.throws(()=>m.appendSessionFiles([],[{...a,type:'text/html',name:'a.html'}],shop),/FILE_TYPE_NOT_SUPPORTED/);
});
test('selection follows file identity across removals without transferring the settings of another document',()=>{
 assert.equal(m.selectedSessionIndex([a,b],b),1);assert.equal(m.selectedSessionIndex([b],b),0);assert.equal(m.selectedSessionIndex([a],b),0);
 const drafts=new Map([[a,settings[0]],[b,settings[1]]]);assert.equal(drafts.get(b).copies,'1');assert.equal(drafts.get(a).copies,'17');
});
test('Documents contains only document management; no options, upload form, price, copies or confirmation',()=>{
 const html=render(m.ClientDocuments,{...common,onRemove(){},onAdd(){}});assert.match(html,/Alpha.pdf/);assert.match(html,/Beta.pdf/);assert.match(html,/Añadir documentos/);assert.match(html,/Eliminar/);assert.doesNotMatch(html,/type="file"|type="number"|type="submit"|Tamaño|Orientación|Total|>GO</);
});
test('Options exposes only offered settings for the selected file, not copies, upload or GO',()=>{
 for(const index of [0,1]){const html=render(m.ClientOptions,{...common,index,options,products:null});assert.match(html,/Orientación/);assert.match(html,/Tamaño/);if(index===0)assert.match(html,/Blanco y negro/);else assert.doesNotMatch(html,/Blanco y negro/);assert.match(html,/Horizontal/);assert.doesNotMatch(html,/type="file"|type="number"|type="submit"|>GO<|Total|Subir archivo/);}
});
test('Copies shows the chosen quantity with tactile plus/minus and no print options or submit button',()=>{
 const first=render(m.ClientCopies,{...common,maxCopies:100});assert.match(first,/value="17"/);assert.match(first,/Aumentar copias: Alpha.pdf/);assert.match(first,/Reducir copias: Alpha.pdf/);
 const second=render(m.ClientCopies,{...common,index:1,maxCopies:100});assert.match(second,/value="1"/);assert.match(second,/Aumentar copias: Beta.pdf/);assert.doesNotMatch(second,/Tamaño|Orientación|type="file"|type="submit"|>GO</);
});
test('all four document panels render nothing when their content is empty',()=>{
 const p={...common,files:[],settings:[]};for(const C of [m.ClientDocuments,m.ClientOptions,m.ClientCopies,m.ClientReview])assert.equal(render(C,{...p,onRemove(){},onAdd(){},options,products:null,shop,maxCopies:100,controller,onOptions(){}}),'');
});
test('Review alone contains one GO and summary, without upload, copy editing or a second sheet',()=>{
 const html=render(m.ClientReview,{...common,options,products:null,shop,controller,onOptions(){}});assert.equal((html.match(/>GO</g)??[]).length,1);assert.match(html,/<dt>Copias<\/dt><dd>17<\/dd>/);assert.match(html,/<dt>Copias<\/dt><dd>1<\/dd>/);assert.match(html,/Precio pendiente/);assert.match(html,/disabled=""/);assert.doesNotMatch(html,/type="file"|type="number"|Subir archivo|<img|blob:/);
});
test('server quarantine blocks closed-price submission and never enables previews or downloads',()=>{
 const html=render(m.ClientReview,{...common,options,products:null,shop,controller:{...controller,view:{price:null,can_confirm:false,reason:'DOCUMENT_NOT_VALIDATED',fixture_only:false}},onOptions(){}});assert.match(html,/Análisis de seguridad pendiente/);assert.match(html,/Precio cerrado e impresión bloqueados/);assert.match(html,/disabled=""/);assert.doesNotMatch(html,/<img|<iframe|href=|blob:/);
});
test('Review uses only the server total, displays changes and disables confirmation while recalculating',()=>{
 const view={price:{total_minor:9876,lines:[],items:[]},can_confirm:true,reason:null,fixture_only:false};
 const ready=render(m.ClientReview,{...common,options,products:null,shop,controller:{...controller,view},onOptions(){}});assert.match(ready,/98,76/);assert.doesNotMatch(ready,/disabled=""/);
 const pending=render(m.ClientReview,{...common,options,products:null,shop,controller:{...controller,view:null,preparing:true},onOptions(){}});assert.match(pending,/Calculando/);assert.match(pending,/disabled=""/);assert.doesNotMatch(pending,/98,76/);
});
test('collection summary cannot confirm an immediate order and exposes its independent continuation',()=>{
 const html=render(m.ClientReview,{...common,options,products:null,shop,controller,collection:true,onCollection(){},onOptions(){}});assert.match(html,/Continuar pedido para recoger/);assert.doesNotMatch(html,/>GO<|type="submit"|Pago en el establecimiento/);
});
test('unconfigured complete products and modes never enter the basic options of another service',()=>{
 const product={id:'photo',active:true,retired:false,pricing_kind:'complete'};const products={products:[product],product_options:[{product_id:'photo',option_id:options[1].id}]};
 assert.deepEqual(m.immediateDocumentOptions(options,products,settings[0]).map(o=>o.id),[options[0].id]);assert.deepEqual(m.immediateDocumentOptions(options,products,{...settings[1],product_ids:['photo']}).map(o=>o.id),[options[1].id]);
});
test('private recovery accepts only the same shop/business and well-formed tokens; it never enumerates orders',()=>{
 const origin='http://127.0.0.1:5190',slug='demo-gregorio';const href=origin+'/imprimir/'+slug+'#business='+business+'&order=22222222-2222-4222-8222-222222222222&token='+'a'.repeat(43);
 assert.equal(m.parseClientTrackingLink(href,origin,slug,business).control,undefined);
 for(const value of [href.replace(origin,'https://external.invalid'),href.replace(slug,'another-shop'),href.replace(business,'33333333-3333-4333-8333-333333333333'),href.replace('a'.repeat(43),'short')])assert.throws(()=>m.parseClientTrackingLink(value,origin,slug,business));
});
test('public shell keeps a single hidden native picker and no empty print forms at startup',()=>{
 const html=render(m.PublicShop,{slug:'demo-gregorio',lang:'es',initialAccess:null});assert.equal((html.match(/type="file"/g)??[]).length,1);assert.match(html,/multiple=""/);assert.match(html,/hidden=""/);assert.doesNotMatch(html,/Tu impresión|<form|Subir archivo/);
});
test('core short action is a direct picker and long press cannot invoke an alternative print action',async()=>{
 const source=await readFile(path.join(root,'artifacts/go-print-web/src/public.tsx'),'utf8'),shell=await readFile(path.join(root,'artifacts/go-print-web/src/orbital.tsx'),'utf8');assert.match(source,/fileInput.current\?\.click\(\)/);assert.match(source,/onOrbitAction=\{orbitAction\}/);assert.doesNotMatch(source,/<ImmediateSheet/);assert.match(shell,/510/);assert.match(shell,/if \(longPress.current\)/);assert.match(shell,/onOrbitAction\?\.\(item.id\)/);
});
test('unavailable central AI offers only its honest status and return, without print or draft forms',()=>{
 for(const lang of ['es','en']){const html=render(m.AiWorkspace,{lang,audience:'client',compact:true,draft:'',onDraft(){},onClose(){}});assert.match(html,lang==='es'?/IA no disponible/:/AI unavailable/);assert.doesNotMatch(html,/<form|<input|<textarea|Subir archivo|Print now|Enviar a IA/);}
});


