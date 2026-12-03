import {test} from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import express from "express";
import {createHash,randomUUID} from "node:crypto";
import {localPrintPostgres} from "../../tests/helpers/go-print-native.mjs";
import {testPdf} from "../../tests/helpers/go-print-files.mjs";
import * as f from "../../tests/helpers/go-print-fixture.mjs";
const root=fileURLToPath(new URL("../../../../",import.meta.url));
test("Immediate printing: real PostgreSQL, scoped API, immutable prices and simulated agent",async t=>{
 const dir=await mkdtemp(path.join(root,".cache/go-print-immediate-test-")),local=await localPrintPostgres(root),pool=local.pool;let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await local.stop();await rm(dir,{recursive:true,force:true});});
 await build({stdin:{contents:'export * from "./artifacts/api-server/src/go-print/index"; export * from "./lib/api-zod/src/go-print/index"; export * from "./artifacts/go-print-agent/src/agent";',resolveDir:root,loader:"ts"},outfile:path.join(dir,"runtime.mjs"),bundle:true,platform:"node",format:"esm",external:["@replit/connectors-sdk"],alias:{"@workspace/api-zod/go-print":path.join(root,"lib/api-zod/src/go-print/index.ts"),"@workspace/db/go-print":path.join(root,"lib/db/src/go-print.ts")},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
 const m=await import(pathToFileURL(path.join(dir,"runtime.mjs")));
 for(const sql of ["tests/go-print-bootstrap.sql","migrations/20261014224133_go_print_stage1.sql","migrations/20261015065239_go_print_stage2.sql","migrations/20261015221344_go_print_pricing.sql","migrations/20261018011115_go_print_immediate_dispatch.sql","migrations/20261018023712_go_print_device_inventory.sql"])await pool.query(await readFile(path.join(root,"artifacts/api-server/supabase",sql),"utf8"));
 await pool.query("insert into auth.users(id) values($1),($2)",[f.ids.owner,f.ids.otherCustomer]);
 await pool.query("insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)",[f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
 await pool.query("insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'instant-test',true,'Europe/Madrid',30,7,100),($2,'other-test',true,'Europe/Madrid',30,7,100)",[f.ids.business,f.ids.otherBusiness]);
 const options={paper_size:"A4",paper_type:"SYNTHETIC PAPER",color_mode:"black_white",sides:"single"};
 await pool.query("insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'TEST ONLY',$3,true,'EUR')",[f.ids.option,f.ids.business,options]);
 const bytes=testPdf(),sha=createHash("sha256").update(bytes).digest("hex");
 const store=new m.PrintOperationsStore(pool,{name:"EXPLICIT_SYNTHETIC_SIMULATION",documents:new Map([[sha,{page_count:1,mime_type:"application/pdf"}]])});
 const objects=new Map(),storage={async put(key,data){objects.set(key,Buffer.from(data));},async get(key){if(!objects.has(key))throw Error("Missing");return Buffer.from(objects.get(key));},async delete(key){objects.delete(key);}};
 const identity={id:f.ids.owner,anonymous:false},other={id:f.ids.otherCustomer,anonymous:false};
 const tariffs={business_id:f.ids.business,expected_version:0,currency:"EUR",items:[{id:randomUUID(),...options,billing_unit:"printed_side",unit_price_minor:7,active:true}]};
 await store.setTariffs(f.ids.business,tariffs,identity);
 const app=express();app.use(express.json());app.use("/api/go-print",m.createPrintRouter({store,storage,analyzer:m.unavailablePrintAnalyzer,async resolveIdentity(value){return value==="Bearer test-owner"?identity:value==="Bearer other"?other:null;}}));
 server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));const base="http://127.0.0.1:"+server.address().port+"/api/go-print",businessPath="/businesses/"+f.ids.business;
 async function http(url,body,headers={},method=body===undefined?"GET":"POST"){const r=await fetch(base+url,{method,headers:{...(body!==undefined?{"Content-Type":"application/json"}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,value:await r.json()};}
 let agent,printer,book,receipt,access,view;
 await t.test("business permissions and empty configuration never invent products or printer evidence",async()=>{
  assert.equal((await http(businessPath+"/operations")).status,403);
  assert.equal((await http(businessPath+"/operations",undefined,{Authorization:"Bearer other"})).status,403);
  const value=await http(businessPath+"/operations",undefined,{Authorization:"Bearer test-owner"});assert.equal(value.status,200);assert.equal(value.value.products.length,0);assert.equal(value.value.printers.length,0);
 });
 await t.test("pair agent and save a printer: browser assertions cannot confirm driver capabilities",async()=>{
  agent=await store.registerAgent(f.ids.business,{name:"TEST SIMULATED AGENT",mode:"simulated"},identity);
  printer={id:randomUUID(),name:"SYNTHETIC QUEUE",model:"NOT A REAL PRINTER",queue:"SIM-ONLY",connection:"memory",enabled:true,agent_id:agent.id,mode:"simulated",profiles:[{...options,grammage:null}],capability_source:"simulated",min_copies:1,max_copies:100,min_sheets:1,max_sheets:1000,priority:1};
  book=await store.saveOperations(f.ids.business,{business_id:f.ids.business,expected_version:0,products:[],printers:[printer],rules:[],retention_minutes:0},identity);
  assert.equal(book.printers[0].capability_source,"unverified");
  await assert.rejects(()=>store.reportCapabilities(f.ids.business,agent.id,"x".repeat(43),{printers:[printer]}),/PRINT_AUTH_REQUIRED/);
  await store.reportCapabilities(f.ids.business,agent.id,agent.token,{printers:[printer]});
  book=await store.operations(f.ids.business,identity);printer=book.printers[0];assert.equal(printer.capability_source,"simulated");
 });
 const command=(copies=3)=>({business_id:f.ids.business,language:"es",documents:[{original_name:"FICTIONAL-blank.pdf",mime_type:"application/pdf",size_bytes:bytes.length,print_option_id:f.ids.option,copies,product_ids:[]}],items:[]});
 await t.test("create an immediate draft without a collection date; old business limits still apply",async()=>{
  const response=await http(businessPath+"/immediate/drafts",command());assert.equal(response.status,201,JSON.stringify(response));receipt=response.value;access={identity:null,upload_token:receipt.upload_token};
  assert.equal(receipt.order.fulfilment_mode,"immediate");assert.equal(receipt.order.requested_deadline_at,null);
  assert.equal((await store.queue(f.ids.business,identity)).length,0);
  await assert.rejects(()=>store.createImmediate(f.ids.business,command(101),null),/COPY_LIMIT_EXCEEDED/);
 });
 await t.test("unknown files remain quarantined; only the explicitly authorized fixture gains simulation-only pricing",async()=>{
  const doc=receipt.documents[0],lease=await store.beginUpload(f.ids.business,receipt.order.id,doc.id,access);
  await storage.put(lease.document.storage_key,bytes);
  await store.finishUpload(f.ids.business,receipt.order.id,lease.document,lease.lease_id,sha,await m.unavailablePrintAnalyzer.analyze(bytes,"application/pdf"),true,null);
  const regular=await store.get(f.ids.business,receipt.order.id,access);assert.equal(regular.documents[0].status,"quarantined");
  await assert.rejects(()=>store.download(f.ids.business,receipt.order.id,doc.id,{identity}),/DOCUMENT_NOT_VALIDATED/);
  view=await store.immediateView(f.ids.business,receipt.order.id,access);assert.equal(view.fixture_only,true);assert.equal(view.price.total_minor,21);
  await assert.rejects(()=>store.immediateView(f.ids.otherBusiness,receipt.order.id,access),/PRINT_ORDER_NOT_FOUND/);
 });
 await t.test("selection edits reuse uploaded files, enforce control access and reject stale versions",async()=>{
  const original=view.order.version,selection={expected_version:original,lines:[{document_id:receipt.documents[0].id,print_option_id:f.ids.option,copies:17,product_ids:[]}],items:[]};
  await assert.rejects(()=>store.updateImmediateSelection(f.ids.business,receipt.order.id,selection,{identity:null,tracking_token:receipt.tracking_token}),/PRINT_ORDER_NOT_FOUND/);
  await store.updateImmediateSelection(f.ids.business,receipt.order.id,selection,access);
  assert.equal(objects.size,1);view=await store.immediateView(f.ids.business,receipt.order.id,access);assert.equal(view.price.total_minor,119);assert.equal(view.price.lines[0].copies,17);
  await assert.rejects(()=>store.updateImmediateSelection(f.ids.business,receipt.order.id,selection,access),/PRINT_VERSION_CONFLICT/);
  await store.updateImmediateSelection(f.ids.business,receipt.order.id,{...selection,expected_version:view.order.version,lines:selection.lines.map(l=>({...l,copies:3}))},access);view=await store.immediateView(f.ids.business,receipt.order.id,access);
 });
 await t.test("GO recalculates on the server and rejects browser amounts or old tariff confirmations",async()=>{
  await assert.rejects(()=>store.submitImmediate(f.ids.business,receipt.order.id,{expected_version:view.order.version,calculation_hash:view.calculation_hash,expected_total_minor:1},access),/PRINT_PRICE_CHANGED/);
  await store.setTariffs(f.ids.business,{...tariffs,expected_version:1,items:tariffs.items.map(v=>({...v,unit_price_minor:9}))},identity);
  await assert.rejects(()=>store.submitImmediate(f.ids.business,receipt.order.id,{expected_version:view.order.version,calculation_hash:view.calculation_hash,expected_total_minor:21},access),/PRINT_PRICE_CHANGED/);
  view=await store.immediateView(f.ids.business,receipt.order.id,access);assert.equal(view.price.total_minor,27);
  await store.submitImmediate(f.ids.business,receipt.order.id,{expected_version:view.order.version,calculation_hash:view.calculation_hash,expected_total_minor:27},access);
  assert.equal((await store.queue(f.ids.business,identity)).length,1);
 });
 await t.test("accepted conditions survive later price changes; two staff clicks create exactly one job",async()=>{
  await store.setTariffs(f.ids.business,{...tariffs,expected_version:2,items:tariffs.items.map(v=>({...v,unit_price_minor:99}))},identity);
  const saved=await store.immediateView(f.ids.business,receipt.order.id,access);assert.equal(saved.price.total_minor,27);
  const command={business_id:f.ids.business,order_id:receipt.order.id,expected_version:saved.order.version,overrides:[]};
  const [a,b]=await Promise.all([store.dispatch(f.ids.business,receipt.order.id,command,identity),store.dispatch(f.ids.business,receipt.order.id,command,identity)]);
  assert.equal(a.jobs[0].id,b.jobs[0].id);assert.equal(a.jobs.length,1);assert.equal(b.jobs.length,1);
  await assert.rejects(()=>store.dispatch(f.ids.business,receipt.order.id,command,other),/PRINT_ACCESS_DENIED/);
 });
 let queued;
 await t.test("authenticated agent fetches only its leased document and maps all parameters without a physical printer",async()=>{
  const adapter=new m.SimulatedQueueAdapter([printer]),journal=new m.FileDispatchJournal(path.join(dir,"journal"));
  const runner=new m.LocalPrintAgent(f.ids.business,agent.id,adapter,journal);
  const leased=await store.nextJob(f.ids.business,agent.id,agent.token);assert.ok(leased);
  assert.equal(await store.nextJob(f.ids.business,agent.id,agent.token),null);
  assert.equal(m.manifestDigest(leased.manifest),leased.manifest_hash);
  const content=await store.jobDocument(f.ids.business,agent.id,leased.manifest.job_id,agent.token,leased.lease_token);
  const receipt1=await runner.execute(leased.manifest,leased.manifest_hash,()=>storage.get(content.storage_key));
  assert.equal(receipt1.state,"enqueued");assert.equal(adapter.submissions.size,1);assert.equal(adapter.submissions.get(leased.manifest.job_id).job.copies,3);
  await runner.execute(leased.manifest,leased.manifest_hash,()=>{throw Error("A retry cannot download or resubmit");});assert.equal(adapter.submissions.size,1);
  await store.reportJob(f.ids.business,agent.id,agent.token,{job_id:leased.manifest.job_id,lease_token:leased.lease_token,...receipt1,code:null});
  const panel=await store.immediateView(f.ids.business,receipt.order.id,{identity});assert.equal(panel.jobs[0].state,"enqueued");
  adapter.advance(leased.manifest.job_id,"processing");const processing=await runner.observe(leased.manifest,leased.manifest_hash,receipt1.spool_id);
  await store.reportJob(f.ids.business,agent.id,agent.token,{job_id:leased.manifest.job_id,lease_token:leased.lease_token,...processing,code:null});
  adapter.advance(leased.manifest.job_id,"completed");const complete=await runner.observe(leased.manifest,leased.manifest_hash,receipt1.spool_id);
  await store.reportJob(f.ids.business,agent.id,agent.token,{job_id:leased.manifest.job_id,lease_token:leased.lease_token,...complete,code:null});
  queued=leased;
 });
 await t.test("completed queue receipts are not reprinted; temporary documents are deleted after configured use",async()=>{
  await assert.rejects(()=>store.reportJob(f.ids.business,agent.id,agent.token,{job_id:queued.manifest.job_id,lease_token:queued.lease_token,state:"enqueued",spool_id:"OTHER",code:null}),/INVALID_JOB_TRANSITION/);
  assert.equal(objects.size,1);
  const sweep=await store.sweepTemporary(f.ids.business);assert.equal(sweep.due,1);
  const deleted=await m.runPrintCleanup(store,storage,f.ids.business);assert.equal(deleted.removed,1);assert.equal(objects.size,0);
  const document=(await store.get(f.ids.business,receipt.order.id,access)).documents[0];assert.equal(document.status,"deleted");
  const plan=await store.dispatchPlan(f.ids.business,receipt.order.id,{business_id:f.ids.business,order_id:receipt.order.id,expected_version:view.order.version,overrides:[]},identity);assert.equal(plan.jobs[0].state,"completed");assert.equal(plan.price.total_minor,27);assert.equal(plan.can_print,false);
  assert.equal((await store.sweepTemporary(f.ids.business)).due,0);
  const queue=await store.queue(f.ids.business,identity);assert.equal(queue[0].execution_state,"completed");assert.equal(queue[0].immediate_total_minor,27);
 });
 await t.test("additional products persist per business; photographic material replaces base and retirement removes its offered options",async()=>{
  let current=await store.operations(f.ids.business,identity);
  const photo={id:randomUUID(),name:"SYNTHETIC PHOTO 10x15 160g",description:"FICTITIOUS TEST ONLY",category:"TEST",pricing_kind:"complete",component:"printing_material",unit_price_minor:23,billing_unit:"physical_sheet",sizes:["10x15"],paper_type:"PHOTOGRAPHIC MATTE",grammage:160,finish:"matte",color_modes:["color"],sides:["single"],printer_ids:[],preferred_printer_id:null,active:true,retired:false};
  const command={business_id:f.ids.business,expected_version:current.version,products:[photo],printers:current.printers,rules:[],retention_minutes:0};
  await assert.rejects(()=>store.saveOperations(f.ids.business,command,other),/PRINT_ACCESS_DENIED/);
  await store.saveOperations(f.ids.business,command,identity);current=await store.operations(f.ids.business,identity);assert.deepEqual(current.products[0],photo);
  const publicProducts=await store.publicOperations("instant-test");assert.equal(publicProducts.products.length,1);assert.equal(publicProducts.products[0].printer_ids,undefined);assert.equal((await store.publicOperations("other-test")).products.length,0);
  const photoOption=publicProducts.product_options.find(m=>m.product_id===photo.id).option_id;
  const received=await store.createImmediate(f.ids.business,{business_id:f.ids.business,language:"es",documents:[{original_name:"FICTITIOUS-PHOTO.pdf",mime_type:"application/pdf",size_bytes:bytes.length,print_option_id:photoOption,copies:17,product_ids:[photo.id],orientation:"landscape"}],items:[]},null),scope={identity:null,upload_token:received.upload_token};
  const lease=await store.beginUpload(f.ids.business,received.order.id,received.documents[0].id,scope);await storage.put(lease.document.storage_key,bytes);await store.finishUpload(f.ids.business,received.order.id,lease.document,lease.lease_id,sha,await m.unavailablePrintAnalyzer.analyze(bytes,"application/pdf"),true,null);
  const price=await store.immediateView(f.ids.business,received.order.id,scope);assert.equal(price.price.total_minor,17*23);assert.equal(price.price.lines[0].base_snapshot,null);assert.equal(price.price.lines[0].options_snapshot.grammage,160);assert.equal(price.price.lines[0].options_snapshot.orientation,"landscape");assert.equal(price.price.lines[0].options_snapshot.finish,"matte");
  await store.submitImmediate(f.ids.business,received.order.id,{expected_version:price.order.version,calculation_hash:price.calculation_hash,expected_total_minor:price.price.total_minor},scope);
  const planned=await store.dispatchPlan(f.ids.business,received.order.id,{business_id:f.ids.business,order_id:received.order.id,expected_version:price.order.version,overrides:[]},identity);assert.equal(planned.can_print,false);assert.equal(planned.plan[0].reason,"NO_COMPATIBLE_PRINTER");
  await store.saveOperations(f.ids.business,{...command,expected_version:current.version,products:[{...photo,active:false,retired:true}]},identity);
  assert.equal((await store.publicOperations("instant-test")).products.length,0);assert.ok(!(await store.catalog("instant-test")).options.some(o=>o.id===photoOption));
  assert.equal((await store.immediateView(f.ids.business,received.order.id,scope)).price.total_minor,17*23);
 });
 await t.test("Windows inventory is authenticated, business scoped and never published to guests",async()=>{
  const win=await store.registerAgent(f.ids.business,{name:"TEST WINDOWS DISCOVERY",mode:"windows"},identity);
  const device={queue:"EXACT SYNTHETIC QUEUE",name:"TEST ONLY",model:"TEST DRIVER",connection:"USB TEST",connection_kind:"usb",status:"SIMULATED TRANSPORT",online:null,formats:[{driver_id:"ISOA4",width_mm:210,height_mm:297}],colors:["Monochrome"],sides:["OneSided"],orientations:["Portrait"],media:["Plain"],bins:Array.from({length:5},(_,i)=>({id:"TEST-BIN-"+i,name:"Bin "+i})),max_copies:100,error:null};
  await assert.rejects(()=>store.reportInventory(f.ids.business,win.id,"x".repeat(43),{devices:[device]}),/PRINT_AUTH_REQUIRED/);
  await assert.rejects(()=>store.reportInventory(f.ids.otherBusiness,win.id,win.token,{devices:[device]}),/PRINT_AUTH_REQUIRED/);
  await store.reportInventory(f.ids.business,win.id,win.token,{devices:[device]});
  const current=await store.operations(f.ids.business,identity);assert.equal(current.agents.find(a=>a.id===win.id).inventory[0].queue,device.queue);
  assert.equal((await store.operations(f.ids.otherBusiness,other)).agents.length,0);
  assert.equal((await store.publicOperations("instant-test")).agents,undefined);
  assert.ok(current.agents.every(a=>a.token===undefined&&a.token_hash===undefined));
  await assert.rejects(()=>store.refreshDevices(f.ids.business,other),/PRINT_ACCESS_DENIED/);
  await store.refreshDevices(f.ids.business,identity);assert.ok((await store.agentConfiguration(f.ids.business,win.id,win.token)).refresh_requested_at);
  const p=m.printerSchema.parse({...printer,id:randomUUID(),name:"TEST WINDOWS",queue:device.queue,model:device.model,connection:device.connection,mode:"windows",agent_id:win.id,profiles:[{...options,grammage:null,orientation:"portrait"}],formats:[{name:"A4",...device.formats[0]}],media_mappings:[{paper_type:options.paper_type,driver_id:"Plain"}],trays:device.bins.map((b,i)=>({id:"tray"+i,name:b.name,driver_id:b.id,enabled:i===0,paper_size:"A4",paper_type:options.paper_type,grammage:null,finish:"",operator_confirmed:true})),capability_source:"driver"});
  const save=async(printers)=>{const b=await store.operations(f.ids.business,identity);return store.saveOperations(f.ids.business,{business_id:b.business_id,expected_version:b.version,products:b.products,printers,rules:b.rules,retention_minutes:b.retention_minutes},identity);};
  await assert.rejects(()=>save([...current.printers,{...p,profiles:[{...p.profiles[0],color_mode:"color"}]}]),/DEVICE_CAPABILITY_MISMATCH/);
  await save([...current.printers,p]);let saved=await store.operations(f.ids.business,identity);assert.equal(saved.printers.find(v=>v.id===p.id).capability_source,"unverified");assert.equal(saved.printers.find(v=>v.id===p.id).trays.length,5);
  await store.reportCapabilities(f.ids.business,win.id,win.token,{printers:[p]});saved=await store.operations(f.ids.business,identity);assert.equal(saved.printers.find(v=>v.id===p.id).capability_source,"driver");
  const c={printer_id:p.id,request_key:randomUUID(),profile_index:0,copies:17,physical_confirmed:false};
  await assert.rejects(()=>store.requestPrinterCheck(f.ids.business,c,other),/PRINT_ACCESS_DENIED/);
  const [check,duplicate]=await Promise.all([store.requestPrinterCheck(f.ids.business,c,identity),store.requestPrinterCheck(f.ids.business,c,identity)]);assert.equal(check.id,duplicate.id);
  const cfg=await store.agentConfiguration(f.ids.business,win.id,win.token),pending=cfg.checks.find(v=>v.id===check.id);assert.equal(pending.settings.copies,17);assert.equal(pending.settings.tray_id,"TEST-BIN-0");
  await assert.rejects(()=>store.reportPrinterCheck(f.ids.business,agent.id,agent.token,{id:check.id,state:"passed",code:"TEST_ONLY",configuration_hash:pending.settings.configuration_hash}),/PRINT_ACCESS_DENIED/);
  await store.reportPrinterCheck(f.ids.business,win.id,win.token,{id:check.id,state:"passed",code:"DRIVER_TICKET_VALIDATED_NO_PHYSICAL_PRINT",configuration_hash:pending.settings.configuration_hash});
  const checked=(await store.operations(f.ids.business,identity)).printer_checks.find(v=>v.id===check.id);assert.equal(checked.result.physical_sent,false);assert.equal(checked.result.queue_received,false);
  const physical=await store.requestPrinterCheck(f.ids.business,{...c,request_key:randomUUID(),physical_confirmed:true},identity);assert.equal(physical.state,"blocked");assert.equal(physical.result.physical_sent,false);
  const db=await pool.connect();try{await db.query("begin;set local role go_print_backend");await db.query("select set_config('go_print.business_id',$1,true)",[f.ids.otherBusiness]);assert.equal((await db.query("select id from go_print_private.printer_checks")).rows.length,0);}finally{await db.query("rollback");db.release();}
 });
 await t.test("unknown quarantined files never obtain a fixed price or dispatch and abandoned drafts are erased",async()=>{
  const otherBytes=testPdf("/Rotate 0"),draft=await store.createImmediate(f.ids.business,{...command(),documents:[{...command().documents[0],size_bytes:otherBytes.length}]},null),scope={identity:null,upload_token:draft.upload_token};
  const lease=await store.beginUpload(f.ids.business,draft.order.id,draft.documents[0].id,scope);await storage.put(lease.document.storage_key,otherBytes);await store.finishUpload(f.ids.business,draft.order.id,lease.document,lease.lease_id,createHash("sha256").update(otherBytes).digest("hex"),await m.unavailablePrintAnalyzer.analyze(otherBytes,"application/pdf"),true,null);
  const pending=await store.immediateView(f.ids.business,draft.order.id,scope);assert.equal(pending.price,null);assert.equal(pending.fixture_only,false);
  await assert.rejects(()=>store.submitImmediate(f.ids.business,draft.order.id,{expected_version:pending.order.version,calculation_hash:"a".repeat(64),expected_total_minor:1},scope),/PRINT_PRICE_CHANGED/);
  await store.abandonImmediate(f.ids.business,draft.order.id,scope);await store.sweepTemporary(f.ids.business);await m.runPrintCleanup(store,storage,f.ids.business);
  assert.equal((await store.get(f.ids.business,draft.order.id,scope)).documents[0].status,"deleted");assert.equal((await store.queue(f.ids.business,identity)).some(o=>o.id===draft.order.id),false);
 });
 await t.test('public format dimensions are scoped, omit conflicting or disabled mappings and reveal no device identifiers',async()=>{
  const b=await store.operations(f.ids.business,identity),sim=b.printers.find(p=>p.mode==='simulated'),format={name:'Medio folio',driver_id:'PRIVATE-DRIVER',width_mm:148,height_mm:216};
  const p={...sim,formats:[{name:'A4',driver_id:'PRIVATE-A4',width_mm:210,height_mm:297},format]},otherPrinter={...p,id:randomUUID(),name:'PRIVATE NAME',queue:'PRIVATE QUEUE',formats:[{...format,width_mm:150}]},disabled={...p,id:randomUUID(),enabled:false,formats:[{name:'PRIVATE DISABLED FORMAT',driver_id:'PRIVATE',width_mm:100,height_mm:150}]};
  await store.saveOperations(f.ids.business,{business_id:f.ids.business,expected_version:b.version,products:b.products,printers:[p,otherPrinter,disabled],rules:[],retention_minutes:b.retention_minutes},identity);
  const response=await http('/shops/instant-test/products');assert.equal(response.status,200);assert.deepEqual(response.value.formats,[{name:'A4',width_mm:210,height_mm:297}]);assert.doesNotMatch(JSON.stringify(response.value.formats),/PRIVATE|queue|agent|driver|216/);
  const isolated=await http('/shops/other-test/products');assert.deepEqual(isolated.value.formats,[]);
 });
});



