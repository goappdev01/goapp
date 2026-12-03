import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-layout-test-'));
after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unsafe path');return rm(dir,{recursive:true,force:true});});
await build({entryPoints:[path.join(root,'lib/api-zod/src/go-print/index.ts')],outfile:path.join(dir,'layout.mjs'),bundle:true,format:'esm',platform:'node'});
const {preparePrintLayout,printLayoutSettingsSchema,printCounts,selectedPrintPages}=await import(pathToFileURL(path.join(dir,'layout.mjs')));
const profile=(width_mm=210,height_mm=297)=>({name:'SYNTHETIC',width_mm,height_mm,imageable:{x:5,y:5,width:width_mm-10,height:height_mm-10},verified:true,printer_id:null,device_configuration_hash:null});
const metadata=(w=210,h=297,pages=1)=>({pages:Array.from({length:pages},(_,i)=>({number:i+1,width_pt:w*72/25.4,height_pt:h*72/25.4,width_px:100,height_px:100,size_basis:'document_points'}))});
const options={orientation:'portrait',sides:'single',color_mode:'black_white'};
test('fit uses the printable rectangle, preserves aspect ratio and centres without changing the original metadata',()=>{
 const input=metadata(),before=JSON.stringify(input),p=preparePrintLayout(input,profile(),{},options),r=p.pages[0];assert.equal(r.content.x,5);assert.equal(r.content.width,200);assert.ok(Math.abs(r.content.width/r.content.height-210/297)<.00001);assert.equal(r.warnings.includes('POSSIBLE_CROP'),false);assert.equal(JSON.stringify(input),before);
});
test('actual size never silently shrinks, detects possible clipping and requires a verified physical source size',()=>{
 const p=preparePrintLayout(metadata(),profile(),{mode:'actual'},options);assert.equal(p.pages[0].scale,1);assert.equal(p.pages[0].content.width,210);assert.ok(p.warnings.includes('POSSIBLE_CROP'));
 const unknown=metadata();delete unknown.pages[0].size_basis;assert.throws(()=>preparePrintLayout(unknown,profile(),{mode:'actual'},options),/SOURCE_SIZE_UNVERIFIED/);assert.equal(preparePrintLayout(unknown,profile(),{},options).actual_size_verified,false);
});
test('A4 portrait/landscape, A3, photographic formats and explicitly dimensioned half sheets use their actual configured geometry',()=>{
 for(const [w,h] of [[210,297],[297,210],[297,420],[148.5,210],[100,150],[150,200],[200,300]]){const p=preparePrintLayout(metadata(w,h),profile(w,h),{}, {...options,orientation:w>h?'landscape':'portrait'});assert.equal(p.paper.width_mm,w);assert.equal(p.paper.height_mm,h);assert.ok(p.pages[0].content.x>=4.999&&p.pages[0].content.y>=4.999);assert.ok(Math.abs(Math.min(p.pages[0].content.x,p.pages[0].content.y)-5)<.00001);assert.equal(p.pages[0].warnings.includes('POSSIBLE_CROP'),false);}
});
test('duplex keeps page order and distinguishes page, printed face, sheet, binding and copies including odd pages',()=>{
 const p=preparePrintLayout(metadata(210,297,3),profile(),{}, {...options,sides:'double',duplex_binding:'short_edge'});assert.deepEqual(p.pages.map(p=>[p.number,p.sheet,p.face]),[[1,1,'front'],[2,1,'back'],[3,2,'front']]);assert.equal(p.sheets_per_copy,2);assert.equal(p.binding,'short_edge');
 for(const qty of [1,17,100])assert.deepEqual(printCounts(3,qty,'double'),{printed_sides:3*qty,physical_sheets:2*qty});
});
test('scale, margins and offsets are deterministic, warn about clipping and reject impossible printable rectangles',()=>{
 const s=printLayoutSettingsSchema.parse({mode:'scale',scale_percent:200,centered:false,offset_x_mm:10,margins_mm:{top:12,right:8,bottom:12,left:8}}),p=preparePrintLayout(metadata(100,100),profile(),s,options);assert.equal(p.pages[0].content.x,18);assert.equal(p.pages[0].content.y,12);assert.equal(p.pages[0].content.width,200);assert.ok(p.warnings.includes('POSSIBLE_CROP'));assert.ok(p.warnings.includes('SIGNIFICANT_SCALING'));assert.deepEqual(p,preparePrintLayout(metadata(100,100),profile(),s,options));
 assert.throws(()=>preparePrintLayout(metadata(),profile(),{margins_mm:{top:150,right:0,bottom:150,left:0}},options),/PRINT_LAYOUT_MARGINS_INVALID/);assert.throws(()=>preparePrintLayout(metadata(),profile(),{scale_percent:NaN},options));
});
test('unknown printer margins remain explicitly unverified and cannot be presented as exact physical output',()=>{
 const p=preparePrintLayout(metadata(),{...profile(),imageable:null,verified:false},{},options);assert.ok(p.warnings.includes('PRINTABLE_AREA_UNVERIFIED'));assert.equal(p.paper.verified,false);assert.throws(()=>preparePrintLayout(metadata(),{...profile(),imageable:{x:10,y:0,width:210,height:297}},{},options));
});

test('page intervals preserve source identities while renumbering printed faces and charging only selected pages',()=>{
 const input=metadata(210,297,8),before=JSON.stringify(input),p=preparePrintLayout(input,profile(),{page_range:{from:3,to:8}}, {...options,sides:'double'});assert.deepEqual(p.pages.map(p=>p.source_page),[3,4,5,6,7,8]);assert.deepEqual(p.pages.map(p=>p.number),[1,2,3,4,5,6]);assert.equal(p.source_page_count,8);assert.equal(p.sheets_per_copy,3);assert.deepEqual(printCounts(p.pages.length,17,'double'),{printed_sides:102,physical_sheets:51});assert.equal(JSON.stringify(input),before);assert.deepEqual(selectedPrintPages(8,null),{from:1,to:8,count:8});
});
test('one-page ranges are valid and invalid or unverified intervals fail rather than being silently clamped',()=>{
 assert.equal(preparePrintLayout(metadata(210,297,1),profile(),{page_range:{from:1,to:1}},options).pages.length,1);for(const range of [{from:0,to:1},{from:2,to:1},{from:1,to:9},{from:1.5,to:3}])assert.throws(()=>preparePrintLayout(metadata(210,297,8),profile(),{page_range:range},options));assert.throws(()=>selectedPrintPages(0,{from:1,to:1}),/DOCUMENT_PAGE_COUNT_UNAVAILABLE/);
});
test('25, 35, 85 and 100 percent scale both dimensions equally and remain independent of fit and paper orientation',()=>{
 for(const percent of [25,35,85,100])for(const [w,h] of [[210,297],[297,210],[297,420]]){const p=preparePrintLayout(metadata(100,150),profile(w,h),{mode:'scale',scale_percent:percent}, {...options,orientation:w>h?'landscape':'portrait'}),box=p.pages[0].content;assert.equal(box.width,percent);assert.equal(box.height,1.5*percent);assert.equal(p.pages[0].scale,percent/100);assert.ok(Math.abs(box.width/box.height-2/3)<1e-8);}assert.notEqual(preparePrintLayout(metadata(100,150),profile(),{mode:'fit'},options).pages[0].scale,1);
});
