import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react'),root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-result-web-'));after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe path');return rm(dir,{recursive:true,force:true});});
await build({stdin:{contents:'export * from "./src/print-result";export * from "./src/document-summary";export * from "./src/print-adjustments";export {documentSettingKey} from "./src/review-flow";export * from "./src/document-preview";export * from "./src/print-result-labels";export * from "../../lib/api-zod/src/go-print/print-layout";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'web.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(require.resolve(a.path)).href,external:true}));}}]});const m=await import(pathToFileURL(path.join(dir,'web.mjs'))),render=p=>renderToStaticMarkup(React.createElement(m.PrintResultWorkspace,p));
const id='11111111-1111-4111-8111-111111111111',hash='a'.repeat(64),option={id,business_id:id,active:true,label:'SYNTHETIC',currency:'EUR',options:{paper_size:'A4',paper_type:'SYNTHETIC PAPER',color_mode:'black_white',sides:'single'}};
const plan=m.preparePrintLayout({pages:[{number:1,width_pt:100,height_pt:100,size_basis:'document_points'}]},{name:'A4',width_mm:210,height_mm:297,imageable:{x:5,y:5,width:200,height:287},verified:true,printer_id:id,device_configuration_hash:hash},{},{orientation:'portrait',sides:'single',color_mode:'black_white'});
const result={policy:'optional_result_v1',decision:'preview',ready:true,confirmation_hash:hash,confirmed_at:null,documents:[{document_id:id,configuration_hash:hash,state:'ready',ready:true,reason:null,plan,plan_hash:hash,render_id:id,render_sha256:hash,preview_path:`/api/go-print/businesses/${id}/orders/${id}/documents/${id}/results/${id}`}]};
const props={files:[{name:'SYNTHETIC.pdf',type:'application/pdf',size:100}],settings:[{print_option_id:id,copies:'17',orientation:'portrait'}],index:0,options:[option,{...option,id:'77777777-7777-4777-8777-777777777777',options:{...option.options,paper_size:'A3'}}],products:null,shop:{business_id:id,max_copies:100},lang:'es',onSelect(){},onSetting(){},onEdit(){},controller:{view:{price:{total_minor:119,lines:[],items:[]},can_confirm:true,review:{print_result:result}},preparing:false,sending:false,items:{},setItems(){},cropConsent:false,setCropConsent(){},recordResultPage(){},submit(){},reviewAccess:{headers:{},path:'/api/go-print/orders/test'}},review:{state:{print_result:result},previewChoice:'preview',choosePreview(){},refresh(){},configured:()=>true}};
test('Visualizar opens the existing prepared workspace immediately, without an invitation or upload step',()=>{
 const html=render({...props,review:{...props.review,previewChoice:null}});assert.match(html,/integrated-paper-preview/);assert.match(html,/Tamaño de impresión/);assert.match(html,/Continuar por el resumen/);assert.doesNotMatch(html,/¿Quieres ver|Sí, previsualizar|No, continuar|Recomendado para comprobar|type="file"|Aceptar visualización/);assert.equal((html.match(/>GO</g)??[]).length,1);
});
test('No preview continues directly through one server-priced GO, without thumbnails or false visual acceptance',()=>{
 const r={...result,decision:'skip'};const html=render({...props,review:{...props.review,previewChoice:'skip',state:{print_result:r}}});assert.equal((html.match(/>GO</g)??[]).length,1);assert.match(html,/sin previsualizar/);assert.match(html,/1,19/);assert.doesNotMatch(html,/<img|<iframe|blob:|Visualización aceptada|disabled=""/);
});
test('preview contains in-place scale, actual size, margins, position, paper and orientation, and one final GO',()=>{
 const html=render(props);for(const text of ['Ajustar a página','Tamaño real','Porcentaje','Márgenes y desplazamiento','Desplazamiento horizontal','Horizontal','Vertical','Centrado','A4','A3'])assert.ok(html.includes(text),text);assert.equal((html.match(/>GO</g)??[]).length,1);assert.doesNotMatch(html,/Aceptar todas las visualizaciones|Aceptar visualización|type="file"|<object|<iframe/);
});
test('quarantine and unverified printable areas block both paths even when browser data contains a displayed price',()=>{
 for(const previewChoice of ['skip','preview']){const r={...result,ready:false,documents:result.documents.map(d=>({...d,ready:false,state:'blocked',reason:'DOCUMENT_NOT_VALIDATED',preview_path:null,plan:null}))};const html=render({...props,controller:{...props.controller,view:{...props.controller.view,can_confirm:false}},review:{...props.review,previewChoice,state:{print_result:r}}});assert.match(html,/disabled=""/);assert.doesNotMatch(html,/<img|blob:|<object|<iframe/);}
});
test('unknown original physical size never offers Actual size, and cropping requires explicit confirmation',()=>{
 const r={...result,documents:result.documents.map(d=>({...d,plan:{...plan,actual_size_verified:false,warnings:['POSSIBLE_CROP']}}))};let html=render({...props,review:{...props.review,state:{print_result:r}}});assert.doesNotMatch(html,/>Tamaño real</);assert.match(html,/He revisado los posibles recortes/);assert.match(html,/disabled=""/);html=render({...props,controller:{...props.controller,cropConsent:true},review:{...props.review,state:{print_result:r}}});assert.doesNotMatch(html,/disabled=""/);
});
test('prepared PNG fetch permits only the authenticated result route and cannot substitute original files or external images',async()=>{
 const original=globalThis.fetch,png=Uint8Array.from([137,80,78,71,13,10,26,10,0]),url=result.documents[0].preview_path+'/preview/1';try{globalThis.fetch=async()=>new Response(png,{headers:{'Content-Type':'image/png'}});assert.equal((await m.validatedPreviewPage(url,{},AbortSignal.timeout(1000))).blob.type,'image/png');for(const path of [url+'?token=secret',url.replace('/preview/1','/original'),url.replace('/api/go-print','https://other.invalid')])await assert.rejects(m.validatedPreviewPage(path,{},AbortSignal.timeout(1000)));}finally{globalThis.fetch=original;}
});
test('the same final command includes result fingerprint and scoped page evidence, without requiring every page',async()=>{
 const text=await readFile(path.join(root,'artifacts/go-print-web/src/immediate.tsx'),'utf8'),viewer=await readFile(path.join(root,'artifacts/go-print-web/src/document-preview.tsx'),'utf8');assert.match(text,/review_confirmation_hash:view.review.print_result.confirmation_hash/);assert.match(text,/preview_receipts:d.documents.map/);assert.match(viewer,/Ir a página/);assert.match(viewer,/setPage\(n=>n\+1\)/);assert.match(viewer,/setPage\(n=>n-1\)/);assert.match(viewer,/setZoom/);
});

test('configuration embeds the existing safe preview and page/percentage controls without an extra GO or upload screen',async()=>{
 const review={...props.review,sourcePageCount:()=>8},html=renderToStaticMarkup(React.createElement(m.DocumentPrintAdjustments,{file:props.files[0],index:0,draft:props.settings[0],lang:'es',controller:props.controller,review,onChange(){}}));for(const text of ['Todas las páginas','Seleccionar intervalo','Tamaño de impresión (%)','Ajustar a página','8 páginas seleccionadas de 8'])assert.ok(html.includes(text),text);assert.doesNotMatch(html,/>GO<|type="file"|<object|<iframe/);assert.match(await readFile(path.join(root,'artifacts/go-print-web/src/public.tsx'),'utf8'),/<DocumentPrintAdjustments/);
});
test('individual page ranges show their real count and one-page documents remain configurable',()=>{
 for(const [total,range,count] of [[8,{from:3,to:8},6],[1,{from:1,to:1},1]]){const draft={...props.settings[0],layout:m.printLayoutSettingsSchema.parse({page_range:range})},html=renderToStaticMarkup(React.createElement(m.PrintLayoutControls,{draft,total,lang:'es',onChange(){}}));assert.match(html,/Página inicial/);assert.match(html,/Página final/);assert.ok(html.includes(`${count} ${count===1?'página seleccionada':'páginas seleccionadas'} de ${total}`));assert.equal(m.printAdjustmentError(draft,total,'es'),'');}
 const invalid={...props.settings[0],layout:m.printLayoutSettingsSchema.parse({page_range:{from:3,to:9}})};assert.match(m.printAdjustmentError(invalid,8,'es'),/entre 1 y 8/);assert.match(m.printAdjustmentError(invalid,undefined,'es'),/análisis seguro/);const html=renderToStaticMarkup(React.createElement(m.PrintLayoutControls,{draft:invalid,total:8,lang:'es',onChange(){}}));assert.match(html,/Intervalo de páginas no válido/);assert.doesNotMatch(html,/pendiente del análisis seguro/);
});
test('25, 35, 50, 85 and 100 percent are editable in configuration and unknown source pages are never fabricated',()=>{
 for(const percent of [25,35,50,85,100]){const draft={...props.settings[0],layout:m.printLayoutSettingsSchema.parse({mode:'scale',scale_percent:percent})},html=renderToStaticMarkup(React.createElement(m.PrintLayoutControls,{draft,lang:'es',onChange(){}}));assert.ok(html.includes(`value="${percent}"`));assert.match(html,/sin deformar/);assert.match(html,/pendiente del análisis seguro/);assert.doesNotMatch(html,/Seleccionar intervalo|Tamaño real/);}
});
test('range and scale are part of each document version and preserve unrelated document signatures',()=>{
 const a={...props.settings[0]},b={...props.settings[0],copies:'2'},previous=m.documentSettingKey(b),changed={...a,layout:m.printLayoutSettingsSchema.parse({page_range:{from:3,to:8},mode:'scale',scale_percent:35})};assert.notEqual(m.documentSettingKey(changed),m.documentSettingKey(a));assert.equal(m.documentSettingKey(b),previous);assert.match(m.printPageLabel({...plan,source_page_count:8},{...plan.pages[0],source_page:3},'es'),/Original 3/);
});

test('document summary separates paper, printing, layout and server price, including true pending values',()=>{
 const component=p=>renderToStaticMarkup(React.createElement(m.DocumentSummaryBlocks,{name:'SYNTHETIC.pdf',draft:{...props.settings[0],layout:m.printLayoutSettingsSchema.parse({mode:'scale',scale_percent:35,page_range:{from:3,to:8}})},options:[option],products:null,lang:'es',...p}));
 let html=component({});for(const title of ['Documento','Papel','Impresión','Tamaño y ajuste','Precio'])assert.ok(html.includes(`<h4>${title}</h4>`));assert.match(html,/Disponibilidad pendiente/);assert.match(html,/Cálculo pendiente/);assert.match(html,/Pendientes de análisis/);assert.doesNotMatch(html,/A4 · Blanco|17 copias|0,00/);
 html=component({sourcePages:8,line:{options_snapshot:{grammage:75},page_count:6,printed_sides:102,physical_sheets:51,line_total_minor:119}});for(const text of ['75 g/m²','35 %','3–8 (6)','1,19','Hojas físicas'])assert.ok(html.includes(text),text);assert.match(html,/<dt>Copias<\/dt><dd>17<\/dd>/);
});
test('Options has a direct Visualizar action and the prepared workspace retains explicit settings acceptance',async()=>{
 const source=await readFile(path.join(root,'artifacts/go-print-web/src/public.tsx'),'utf8');assert.match(source,/className="options-visualize"/);assert.match(source,/reviewFlow.choosePreview\('preview'\);navigation.jump\(\['review'\]\)/);assert.match(source,/onAcceptConfiguration=\{acceptConfiguration\}/);
 const html=render({...props,onAcceptConfiguration(){},review:{...props.review,configured:()=>false,saving:false}});assert.match(html,/Aceptar configuración/);assert.equal((html.match(/>GO</g)??[]).length,1);assert.doesNotMatch(html,/¿Quieres ver|Sí, previsualizar|No, continuar/);
});
test('internal previews need an explicit source contract and provenance, and cannot be injected into customer paths',async()=>{
 const original=globalThis.fetch,url=`/__demo/preview/results/${id}/preview/1`,png=Uint8Array.from([137,80,78,71,13,10,26,10,0]);try{
  globalThis.fetch=async()=>new Response(png,{headers:{'Content-Type':'image/png'}});await assert.rejects(m.validatedPreviewPage(url,{},AbortSignal.timeout(1000)));await assert.rejects(m.validatedPreviewPage(url,{},AbortSignal.timeout(1000),true));
  globalThis.fetch=async()=>new Response(png,{headers:{'Content-Type':'image/png','X-Go-Preview-Provenance':'generated_synthetic_v1'}});assert.equal((await m.validatedPreviewPage(url,{},AbortSignal.timeout(1000),true)).blob.type,'image/png');await assert.rejects(m.validatedPreviewPage(result.documents[0].preview_path+'/preview/1',{},AbortSignal.timeout(1000),true));
 }finally{globalThis.fetch=original;}
});

