import {test,after} from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {mkdtemp,rm,mkdir,writeFile,readdir} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import http from "node:http";
const root=fileURLToPath(new URL("../../../",import.meta.url)),dir=await mkdtemp(path.join(root,".cache/go-print-dispatch-unit-"));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./lib/api-zod/src/go-print/index"; export * from "./artifacts/go-print-agent/src/agent"; export * from "./artifacts/go-print-agent/src/windows";',resolveDir:root,loader:"ts"},outfile:path.join(dir,"runtime.mjs"),bundle:true,platform:"node",format:"esm",alias:{"@workspace/api-zod/go-print":path.join(root,"lib/api-zod/src/go-print/index.ts")}});
const m=await import(pathToFileURL(path.join(dir,"runtime.mjs")));
const business=randomUUID(),agent=randomUUID(),option=randomUUID();
const options={paper_size:"A4",paper_type:"SYNTHETIC",color_mode:"black_white",sides:"double",grammage:null};
const base={id:randomUUID(),paper_size:"A4",paper_type:"SYNTHETIC",color_mode:"black_white",sides:"double",billing_unit:"physical_sheet",unit_price_minor:7,active:true};
const tariffs={business_id:business,version:1,currency:"EUR",items:[base,{...base,id:randomUUID(),paper_size:"A3",color_mode:"color",sides:"single",unit_price_minor:113}]};
const line=(patch={})=>({document_id:randomUUID(),print_option_id:option,options:{...options},page_count:3,copies:1,product_ids:[],...patch});
const product=(patch={})=>({id:randomUUID(),name:"SYNTHETIC PRODUCT",description:"TEST ONLY",category:"TEST",pricing_kind:"complete",component:"printing_material",unit_price_minor:23,billing_unit:"physical_sheet",sizes:["A4"],paper_type:"SYNTHETIC",grammage:160,color_modes:["black_white"],sides:["double"],printer_ids:[],preferred_printer_id:null,active:true,retired:false,...patch});
const printer=(patch={})=>({id:randomUUID(),name:"TEST ONLY QUEUE",model:"",queue:"SIM-UNIT",connection:"memory",enabled:true,agent_id:agent,mode:"simulated",profiles:[{...options}],capability_source:"simulated",min_copies:1,max_copies:100,min_sheets:1,max_sheets:1000,priority:0,...patch});
const book=(patch={})=>m.operationBookSchema.parse({business_id:business,version:1,products:[],printers:[],rules:[],...patch});
test("ordinary calculations reuse existing tariffs for 1, 17 and 100 copies and odd duplex pages",()=>{
 for(const copies of [1,17,100]){const price=m.calculateOperationPrice(book(),tariffs,[line({copies})],[]);assert.equal(price.total_minor,2*copies*7);assert.equal(price.lines[0].physical_sheets,2*copies);assert.equal(price.lines[0].printed_sides,3*copies);}
 const price=m.calculateOperationPrice(book(),tariffs,[line({options:{...options,paper_size:"A3",color_mode:"color",sides:"single"}})],[]);assert.equal(price.total_minor,339);
});
test("configured complete photographic/grammage products replace the base instead of double charging",()=>{
 for(const grammage of [100,120,160,200]){const p=product({grammage,paper_type:"PHOTOGRAPHIC MATTE",sizes:["10x15"]}),l=line({options:{...options,paper_size:"10x15",paper_type:p.paper_type,grammage},product_ids:[p.id],copies:17});const price=m.calculateOperationPrice(book({products:[p]}),tariffs,[l],[]);assert.equal(price.total_minor,2*17*23);assert.equal(price.lines[0].base_snapshot,null);}
});
test("incremental supplements and independent quantities are exact; conflicting materials are rejected",()=>{
 const p=product({pricing_kind:"supplement",component:"material_upgrade",grammage:120,unit_price_minor:3}),extra=product({pricing_kind:"independent",component:"service",billing_unit:"item",grammage:null,unit_price_minor:51}),l=line({options:{...options,grammage:120},product_ids:[p.id]});
 const price=m.calculateOperationPrice(book({products:[p,extra]}),tariffs,[l],[{product_id:extra.id,quantity:2}]);assert.equal(price.total_minor,14+6+102);
 assert.throws(()=>m.calculateOperationPrice(book({products:[p]}),tariffs,[{...l,product_ids:[p.id,p.id]}],[]),/PRODUCT_DOUBLE_CHARGE/);
 const full=product({grammage:120});assert.throws(()=>m.calculateOperationPrice(book({products:[p,full]}),tariffs,[{...l,product_ids:[p.id,full.id]}],[]),/PRODUCT_DOUBLE_CHARGE/);
});
test("prices are not invented, missing/inactive products fail and extra monetary precision is rejected",()=>{
 const p=product({active:false,unit_price_minor:null});assert.throws(()=>m.calculateOperationPrice(book({products:[p]}),tariffs,[line({product_ids:[p.id]})],[]),/PRODUCT_UNAVAILABLE/);
 assert.throws(()=>m.productSchema.parse({...p,active:true}));
 assert.throws(()=>m.decimalToPrintMinor("0.001"),/PRINT_INVALID_MONEY/);
 assert.equal(m.decimalToPrintMinor("0.00"),0);
 assert.throws(()=>m.calculateOperationPrice(book(),{...tariffs,items:[]},[line()],[]),/PRINT_TARIFF_MISSING/);
});
test("routing always checks technical profiles before applying deterministic priorities",()=>{
 const good=printer(),incompatible=printer({priority:100,profiles:[{...options,paper_size:"A3"}]}),b=book({printers:[incompatible,good]});
 assert.equal(m.planPrintDispatch(b,[line()])[0].printer.id,good.id);
 assert.equal(m.planPrintDispatch(book({printers:[printer({capability_source:"unverified"})]}),[line()])[0].reason,"NO_COMPATIBLE_PRINTER");
 const configured=printer({priority:10}),withRule=book({printers:[good,configured],rules:[{id:randomUUID(),name:"TEST VOLUME RULE",enabled:true,priority:50,printer_id:good.id,product_id:null,paper_size:"A4",paper_type:null,color_mode:null,sides:null,grammage:null,min_sheets:2,max_sheets:1000}]});
 assert.equal(m.planPrintDispatch(withRule,[line()])[0].printer.id,good.id);
});
test("a configured volume rule can use the whole multi-document order without bypassing compatibility",()=>{
 const a=printer({priority:20}),b=printer({priority:0}),lines=[line({page_count:101}),line({page_count:101})];
 const configured=book({printers:[a,b],rules:[{id:randomUUID(),name:"ORDER VOLUME TEST",enabled:true,priority:50,printer_id:b.id,product_id:null,paper_size:null,paper_type:null,color_mode:null,sides:null,grammage:null,min_sheets:100,max_sheets:null,volume_scope:"order"}]});
 assert.equal(m.planPrintDispatch(configured,lines)[0].printer.id,b.id);
 const perDocument=book({...configured,rules:configured.rules.map(r=>({...r,volume_scope:"document"}))});assert.equal(m.planPrintDispatch(perDocument,lines)[0].printer.id,a.id);
});
test("multi-document assignment respects aggregate physical-sheet capacity and manual compatibility",()=>{
 const a=printer({max_sheets:2,priority:10}),b=printer({max_sheets:10}),lines=[line(),line()],configured=book({printers:[a,b]});
 const plan=m.planPrintDispatch(configured,lines);assert.equal(new Set(plan.map(item=>item.printer.id)).size,2);
 assert.equal(m.planPrintDispatch(configured,[lines[0]],[{document_id:lines[0].document_id,printer_id:b.id}])[0].printer.id,b.id);
 assert.throws(()=>m.planPrintDispatch(book({printers:[printer({id:a.id,max_copies:1})]}),[line({copies:17})],[{document_id:lines[0].document_id,printer_id:a.id}]),/INVALID_PRINTER_OVERRIDE/);
});
test("no incompatible override, excessive copies or unknown paper can be dispatched",()=>{
 const p=printer(),l=line({copies:1000});assert.equal(m.planPrintDispatch(book({printers:[p]}),[l],[{document_id:l.document_id,printer_id:p.id}])[0].reason,"PRINTER_OVERRIDE_INCOMPATIBLE");
 assert.equal(m.planPrintDispatch(book({printers:[p]}),[line({options:{...options,grammage:200}})])[0].printer,null);
});
const payload=Buffer.from("synthetic bytes never sent to Windows"),manifest=(p,patch={})=>({schema_version:1,business_id:business,order_id:randomUUID(),job_id:randomUUID(),document_id:randomUUID(),printer_id:p.id,agent_id:agent,sha256:createHash("sha256").update(payload).digest("hex"),size_bytes:payload.length,mime_type:"application/pdf",queue:p.queue,mode:p.mode,authorization:"simulation_fixture",options:{...options},copies:1,page_count:3,printed_sides:3,physical_sheets:2,expires_at:new Date(Date.now()+60000).toISOString(),...patch});
test("simulated agent preserves copies, duplex and paper and submits once under concurrent retries",async()=>{
 const p=printer(),adapter=new m.SimulatedQueueAdapter([p]),runner=new m.LocalPrintAgent(business,agent,adapter,new m.FileDispatchJournal(path.join(dir,randomUUID()))),job=manifest(p),hash=m.manifestDigest(job);
 const [a,b]=await Promise.all([runner.execute(job,hash,async()=>Buffer.from(payload)),runner.execute(job,hash,async()=>{throw Error("duplicate");})]);assert.equal(a.spool_id,b.spool_id);assert.equal(adapter.submissions.size,1);assert.deepEqual(adapter.submissions.get(job.job_id).job.options,options);assert.equal(a.state,"enqueued");
});
test("agent restart never resubmits an uncertain spool attempt, even if the first transport failed",async()=>{
 const p=printer(),adapter=new m.SimulatedQueueAdapter([p]),journal=new m.FileDispatchJournal(path.join(dir,randomUUID())),runner=new m.LocalPrintAgent(business,agent,adapter,journal),job=manifest(p),hash=m.manifestDigest(job);
 adapter.submit=async()=>{throw Error("transport lost after a possible send");};
 await assert.rejects(()=>runner.execute(job,hash,async()=>Buffer.from(payload)));
 const restarted=new m.LocalPrintAgent(business,agent,adapter,journal),result=await restarted.execute(job,hash,async()=>{throw Error("must not reload");});assert.equal(result.state,"uncertain");
});
test("durable agent delivery survives a failed HTTP acknowledgement without fetching or spooling twice",async t=>{
 const p=printer(),adapter=new m.SimulatedQueueAdapter([p]),journal=new m.FileDispatchJournal(path.join(dir,randomUUID())),runner=new m.LocalPrintAgent(business,agent,adapter,journal),job=manifest(p);
 const envelope={manifest:job,manifest_hash:m.manifestDigest(job),lease_token:"x".repeat(43)};let claims=0,downloads=0,reports=0;
 const server=http.createServer(async(req,res)=>{res.setHeader("Content-Type","application/json");if(req.url.endsWith("/next")){claims++;res.end(JSON.stringify(envelope));}else if(req.url.endsWith("/document")){downloads++;res.end(payload);}else{reports++;for await(const _ of req){}res.statusCode=reports===1?503:200;res.end("{}");}});
 server.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));t.after(()=>new Promise(r=>server.close(r)));
 const config={origin:"http://127.0.0.1:"+server.address().port,business,id:agent,token:"y".repeat(43)};
 await assert.rejects(()=>m.pollAgentOnce(config,runner),/AGENT_REPORT_FAILED/);assert.equal((await journal.pending()).length,1);
 const next=await m.pollAgentOnce(config,runner);assert.equal(next.receipt.state,"enqueued");assert.equal(claims,1);assert.equal(downloads,1);assert.equal(adapter.submissions.size,1);
 adapter.advance(job.job_id,"completed");await next.report(await runner.observe(job,envelope.manifest_hash,next.receipt.spool_id));assert.equal((await journal.pending()).length,0);
});
test("agent rejects cross-business, modified, expired or physically unauthorised jobs before opening content",async()=>{
 const p=printer(),runner=new m.LocalPrintAgent(business,agent,new m.SimulatedQueueAdapter([p]),new m.FileDispatchJournal(path.join(dir,randomUUID())));
 for(const patch of [{business_id:randomUUID()},{agent_id:randomUUID()},{expires_at:"2020-01-01T00:00:00Z"},{mode:"windows",authorization:"simulation_fixture"}]){const job=manifest(p,patch);await assert.rejects(()=>runner.execute(job,m.manifestDigest(job),async()=>{throw Error("must not load");}));}
 assert.equal(m.safeAgentOrigin("https://print.example",false),"https://print.example");
 assert.throws(()=>m.safeAgentOrigin("http://100.105.48.111:5185",false),/AGENT_REQUIRES_HTTPS/);
});
test("Windows adapter uses an explicit queue and validated PrintTicket parameters; tests never invoke Windows",async()=>{
 const p=printer({mode:"windows",capability_source:"driver"}),job=manifest(p,{authorization:"validated",artifact:{id:randomUUID(),format:"raster_pdf_v1",source_sha256:createHash("sha256").update(payload).digest("hex")}}),calls=[];
 const transport=async(operation,payload)=>{calls.push({operation,payload});return operation==="validate"?{compatible:true}:operation==="spool"?{spool_id:42}:{state:"processing"};};
 const renderer={async render(_bytes,_mime,directory){const target=path.join(directory,"synthetic.xps");await writeFile(target,"TEST ONLY");return {xps_path:target,async cleanup(){}};}};
 const adapter=new m.WindowsQueueAdapter([p],path.join(dir,"render"),transport,renderer,true,{[p.id]:[{paper_type:"SYNTHETIC",driver_media_type:"Plain"}]});
 await assert.rejects(()=>adapter.submit({...job,artifact:undefined},Buffer.from(payload)),/NORMALIZED_DOCUMENT_REQUIRED/);assert.equal(calls.length,0);
 await assert.rejects(()=>adapter.submit(job,Buffer.from("tampered synthetic bytes")),/STORED_FILE_HASH_MISMATCH/);assert.equal(calls.filter(c=>c.operation==="spool").length,0);
 const result=await adapter.submit(job,Buffer.from(payload));assert.equal(result.state,"enqueued");assert.equal(result.spool_id,"42");
 const spool=calls.find(call=>call.operation==="spool");assert.equal(spool.payload.job.copies,1);assert.equal(spool.payload.job.options.sides,"double");assert.equal(spool.payload.job.queue,p.queue);
 assert.deepEqual(await readdir(path.join(dir,"render")),[]);
 const unavailable=new m.WindowsQueueAdapter([p],dir,transport,undefined,false);
 await assert.rejects(()=>unavailable.submit(job,Buffer.from(payload)),/PHYSICAL_PRINTING_NOT_AUTHORISED/);
});
test("queue acknowledgement is not completion and a disappeared Windows job remains uncertain",async()=>{
 assert.equal(m.validJobTransition("pending","completed"),false);assert.equal(m.validJobTransition("enqueued","processing"),true);assert.equal(m.validJobTransition("completed","enqueued"),false);
 const p=printer({mode:"windows",capability_source:"driver"}),job=manifest(p,{authorization:"validated"});
 const adapter=new m.WindowsQueueAdapter([p],dir,async()=>({state:"missing"}),undefined,false);
 assert.equal((await adapter.status(job,"42")).state,"uncertain");
});

test('prepared paper jobs require an exact renderer and pass the approved geometry unchanged; tests never invoke Windows',async()=>{
 const p=printer({mode:'windows',capability_source:'driver'}),paper={plan_hash:'a'.repeat(64),render_id:randomUUID(),width_mm:210,height_mm:297,imageable:{x:5,y:5,width:200,height:287},scale_percent:100,pages_per_sheet:1};
 const job=manifest(p,{authorization:'validated',artifact:{id:paper.render_id,format:'raster_pdf_v1',source_sha256:'b'.repeat(64)},paper_result:paper}),calls=[];
 const transport=async(operation,payload)=>{calls.push({operation,payload});return operation==='validate'?{compatible:true}:{spool_id:42};};
 let rendered=0,matching=true;
 const renderer={exactPaperLayout:true,async render(_bytes,_mime,directory,received){rendered++;assert.deepEqual(received.paper_result,paper);const target=path.join(directory,'synthetic.xps');await writeFile(target,'SYNTHETIC XPS TEST DOUBLE');return {xps_path:target,paper_result:{plan_hash:matching?paper.plan_hash:'c'.repeat(64),width_mm:210,height_mm:297},async cleanup(){}};}};
 const make=r=>new m.WindowsQueueAdapter([p],path.join(dir,'paper-result'),transport,r,true,{[p.id]:[{paper_type:'SYNTHETIC',driver_media_type:'Plain'}]});
 await assert.rejects(()=>make({...renderer,exactPaperLayout:false}).submit(job,Buffer.from(payload)),/EXACT_PAPER_RENDERER_REQUIRED/);assert.equal(rendered,0);assert.equal(calls.length,0);
 matching=false;await assert.rejects(()=>make(renderer).submit(job,Buffer.from(payload)),/PRINT_RESULT_CHANGED/);assert.equal(calls.filter(c=>c.operation==='spool').length,0);
 matching=true;const receipt=await make(renderer).submit(job,Buffer.from(payload));assert.equal(receipt.state,'enqueued');assert.deepEqual(calls.find(c=>c.operation==='spool').payload.job.paper_result,paper);assert.ok(calls.filter(c=>c.operation==='validate').every(c=>JSON.stringify(c.payload.job.paper_result)===JSON.stringify(paper)));assert.deepEqual(await readdir(path.join(dir,'paper-result')),[]);
});

