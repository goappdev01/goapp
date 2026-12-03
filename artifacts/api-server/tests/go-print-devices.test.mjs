import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-device-unit-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./lib/api-zod/src/go-print/index";export * from "./artifacts/go-print-agent/src/windows";export * from "./artifacts/go-print-agent/src/setup";',resolveDir:root,loader:'ts'},outfile:path.join(dir,'runtime.mjs'),bundle:true,platform:'node',format:'esm',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')}});
const m=await import(pathToFileURL(path.join(dir,'runtime.mjs')));
const profile={paper_size:'A4',paper_type:'TEST PAPER',color_mode:'black_white',sides:'single',grammage:null,orientation:'portrait'};
const device={queue:'EXACT TEST QUEUE',name:'TEST',model:'SIMULATED DRIVER',connection:'TEST',connection_kind:'usb',status:'TEST ONLY',online:null,formats:[{driver_id:'ISOA4',width_mm:210,height_mm:297},{driver_id:'HALF_CUSTOM',width_mm:148,height_mm:210},{driver_id:'PHOTO',width_mm:100,height_mm:150}],colors:['Monochrome','Color'],sides:['OneSided','TwoSidedLongEdge'],orientations:['Portrait','Landscape'],media:['Plain','PhotographicGlossy','PhotographicMatte'],bins:Array.from({length:5},(_,i)=>({id:'TEST-BIN-'+i,name:'Test bin '+i})),max_copies:100,error:null};
const printer=()=>m.printerSchema.parse({id:randomUUID(),name:'TEST ONLY',model:'',queue:device.queue,connection:'TEST',enabled:true,agent_id:randomUUID(),mode:'windows',profiles:[profile],capability_source:'driver',min_copies:1,max_copies:100,min_sheets:1,max_sheets:1000,priority:0,formats:[{name:'A4',...device.formats[0]}],media_mappings:[{paper_type:'TEST PAPER',driver_id:'Plain'}]});
const line=(options=profile)=>({document_id:randomUUID(),print_option_id:randomUUID(),options,page_count:3,copies:17,product_ids:[]});
test('inventory keeps exact queues and dimensions; rejects duplicate queues and invented missing sizes',()=>{
 assert.equal(m.inventorySchema.parse({devices:[device]}).devices[0].queue,device.queue);
 assert.throws(()=>m.inventorySchema.parse({devices:[device,device]}));
 assert.equal(m.deviceSupportsProfile(device,profile,printer()),true);
 assert.equal(m.deviceSupportsProfile({...device,formats:[]},profile,printer()),false);
 assert.equal(m.deviceSupportsProfile({...device,online:false},profile,printer()),false);
 assert.equal(m.deviceSupportsProfile(device,profile,{...printer(),formats:[{name:'A4',driver_id:'ISOA4',width_mm:148,height_mm:210}]}),false);
});
test('portrait, landscape and short-edge binding are independent; unsupported driver combinations fail',()=>{
 const p=printer();assert.equal(m.deviceSupportsProfile(device,{...profile,orientation:'landscape'},p),true);
 assert.equal(m.deviceSupportsProfile(device,{...profile,sides:'double',duplex_binding:'short_edge'},p),false);
 assert.equal(m.printerCompatible(p,line({...profile,orientation:'landscape'})),false);
 assert.equal(m.printerCompatible({...p,profiles:[{...profile,orientation:'landscape'}]},line({...profile,orientation:'landscape'})),true);
 assert.equal(m.samePrintProfile({...profile,sides:'double',duplex_binding:'long_edge'},{...profile,sides:'double',duplex_binding:'short_edge'}),false);
});
test('orientation and binding preserve the configured server price without additional or duplicate charges',()=>{
 const business=randomUUID(),book=m.operationBookSchema.parse({business_id:business,version:1,products:[],printers:[],rules:[]});
 const tariff={business_id:business,version:1,currency:'EUR',items:[{id:randomUUID(),paper_size:'A4',paper_type:'TEST PAPER',color_mode:'black_white',sides:'double',billing_unit:'physical_sheet',unit_price_minor:7,active:true}]};
 const selected=line({...profile,sides:'double',orientation:'landscape',duplex_binding:'short_edge'});
 const price=m.calculateOperationPrice(book,tariff,[selected],[]);assert.equal(price.total_minor,238);assert.equal(price.lines[0].physical_sheets,34);assert.equal(price.lines[0].options_snapshot.orientation,'landscape');assert.equal(price.lines[0].options_snapshot.duplex_binding,'short_edge');
});
test('five bins and arbitrary exact half-sheet/photo dimensions can be configured without fixed machine slots',()=>{
 const p=printer();p.trays=device.bins.map((b,i)=>({id:'tray'+i,name:b.name,driver_id:b.id,enabled:true,paper_size:'A4',paper_type:'TEST PAPER',grammage:null,finish:'',operator_confirmed:true}));
 assert.equal(m.printerSchema.parse(p).trays.length,5);
 assert.equal(m.selectPrintTray(p,profile).driver_id,'TEST-BIN-0');
 assert.equal(m.deviceSupportsProfile(device,{...profile,paper_size:'Medio folio confirmado'},{...p,formats:[{name:'Medio folio confirmado',...device.formats[1]}]}),true);
 for(const [name,w,h] of [['10x15',100,150],['15x20',150,200],['20x30',200,300]]) {
  assert.equal(m.formatMappingSchema.parse({name,driver_id:'TEST DRIVER',width_mm:w,height_mm:h}).width_mm,w);
 }
});
test('loaded stock and matte/glossy finishes must match; no compatible tray blocks routing',()=>{
 const p=printer();p.trays=[{id:'one',name:'Tray',driver_id:'TEST-BIN-0',enabled:true,paper_size:'A4',paper_type:'TEST PAPER',grammage:160,finish:'matte',operator_confirmed:true}];p.profiles=[{...profile,grammage:160,finish:'matte'}];
 assert.equal(m.printerCompatible(p,line({...profile,grammage:160,finish:'matte'})),true);
 assert.equal(m.printerCompatible(p,line({...profile,grammage:160,finish:'glossy'})),false);
 assert.equal(m.printerCompatible({...p,trays:p.trays.map(t=>({...t,operator_confirmed:false}))},line({...profile,grammage:160,finish:'matte'})),false);
 assert.equal(m.printerCompatible({...p,trays:p.trays.map(t=>({...t,driver_id:null}))},line({...profile,grammage:160,finish:'matte'})),false);
});
test('orientation/material priorities never bypass compatibility or aggregate sheet limits',()=>{
 const p=printer(),other={...printer(),priority:99,profiles:[{...profile,orientation:'landscape'}]};
 const b=m.operationBookSchema.parse({business_id:randomUUID(),version:1,products:[],printers:[p,other],rules:[]});
 assert.equal(m.planPrintDispatch(b,[line()])[0].printer.id,p.id);
 assert.throws(()=>m.planPrintDispatch(b,[line()], [{document_id:'missing',printer_id:other.id}]),/INVALID_PRINTER_OVERRIDE/);
});
test('Windows preflight transmits exact size, orientation, binding, bin and copies without spooling',async()=>{
 const p=printer(),calls=[];p.profiles=[{...profile,sides:'double',orientation:'landscape',duplex_binding:'short_edge'}];p.trays=[{id:'a',name:'Tray',driver_id:'TEST-BIN-0',enabled:true,paper_size:'A4',paper_type:'TEST PAPER',grammage:null,finish:'',operator_confirmed:true}];
 const adapter=new m.WindowsQueueAdapter([p],dir,async(op,payload)=>{calls.push({op,payload});return {compatible:true};},undefined,false);
 await adapter.preflight(p,p.profiles[0],17,'TEST-BIN-0');
 assert.equal(calls.length,1);assert.equal(calls[0].op,'validate');assert.equal(calls[0].payload.job.options.orientation,'landscape');assert.equal(calls[0].payload.job.options.duplex_binding,'short_edge');assert.equal(calls[0].payload.job.tray_id,'TEST-BIN-0');assert.equal(calls[0].payload.job.copies,17);assert.equal(calls[0].payload.driver_size.width_mm,210);
 await assert.rejects(()=>adapter.preflight(p,{...profile,grammage:160},1,'TEST-BIN-0'),/TRAY_STOCK_UNCONFIRMED|GRAMMAGE_DRIVER_UNCONFIRMED/);
 await assert.rejects(()=>adapter.preflight(p,profile,101,'TEST-BIN-0'),/COPY_LIMIT_EXCEEDED/);
});
test('Windows setup synchronises scoped inventory/configuration without fetching or submitting a document',async()=>{
 const p=printer(),calls=[],priorFetch=globalThis.fetch;
 const hash=createHash('sha256').update(m.printDeviceSettingsJSON(p)).digest('hex');
 globalThis.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,async json(){return url.endsWith('/configuration')?{printers:[p],checks:[{id:randomUUID(),printer_id:p.id,settings:{configuration_hash:hash,options:profile,copies:1,tray_id:null}}]}:{};}};}; 
 try {
  const adapter=new m.WindowsQueueAdapter([],dir,async op=>op==='discover'?[device]:{compatible:true},undefined,false);
  const result=await m.syncWindowsSetup({origin:'https://test.invalid',business:randomUUID(),id:p.agent_id,token:'TEST TOKEN'},adapter);
  assert.equal(result.physical_printing,false);assert.ok(calls.some(c=>c.url.endsWith('/inventory')));assert.ok(calls.some(c=>c.url.endsWith('/check')));assert.ok(calls.every(c=>!c.url.includes('/document')&&!c.url.includes('/next')));assert.ok(calls.every(c=>c.init.headers['x-go-print-agent-token']==='TEST TOKEN'));
 }finally{globalThis.fetch=priorFetch;}
});


