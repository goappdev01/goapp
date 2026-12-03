import {test,after} from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import {renderToStaticMarkup} from "react-dom/server";
const require=createRequire(import.meta.resolve("react-dom/server")),React=require("react");
const root=fileURLToPath(new URL("../../../",import.meta.url)),dir=await mkdtemp(path.join(root,".cache/go-print-immediate-web-"));after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./src/immediate";export * from "./src/operations-workspace";export * from "./src/orbit-model";export * from "./src/guided-order";export * from "./src/staff-state";export * from "./src/pickup-qr";export * from "./src/printer-setup";',resolveDir:path.join(root,"artifacts/go-print-web"),loader:"tsx"},outfile:path.join(dir,"web.mjs"),bundle:true,platform:"node",format:"esm",jsx:"automatic",alias:{"@workspace/api-zod/go-print":path.join(root,"lib/api-zod/src/go-print/index.ts")},plugins:[{name:"single-react",setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,"web.mjs")));
const business="11111111-1111-4111-8111-111111111111",optionId="77777777-7777-4777-8777-777777777777";
const option={id:optionId,business_id:business,label:"TEST",options:{paper_size:"A4",paper_type:"TEST PAPER",color_mode:"black_white",sides:"single"},active:true,currency:"EUR"};
const catalog={shop:{business_id:business,max_files:5,max_file_bytes:20*1048576,max_order_bytes:50*1048576,max_copies:100},options:[option]};
const controller={view:null,preparing:false,sending:false,error:null,attempted:false,items:{},setItems(){},submit(){},retry(){},reset(){}};
const props={catalog,products:{business_id:business,products:[],product_options:[],simulation_available:false,version:0},baseOptions:[option],files:[{name:"SYNTHETIC.pdf",type:"application/pdf",size:1}],settings:[{print_option_id:"",copies:"1"}],controller,lang:"es",onFiles(){},onRemove(){},onSetting(){}};
const render=(Component,properties)=>renderToStaticMarkup(React.createElement(Component,properties));
test("immediate sheet has one GO, no collection date, special negotiation, library or previous tracking",()=>{
 const html=render(m.ImmediateSheet,props);assert.equal((html.match(/class="primary sheet-go"/g)??[]).length,1);assert.doesNotMatch(html,/datetime-local|Recogida solicitada|presupuesto especial|Biblioteca personal|enlace privado|A3[^<]*checked/);assert.match(html,/Imprimir ahora/);assert.match(html,/Pago en el establecimiento/);assert.match(html,/Vista previa bloqueada/);assert.match(html,/Precio pendiente de confirmar/);assert.doesNotMatch(html,/<img|blob:/);
 assert.match(html,/aria-label="Reducir copias:/);assert.match(html,/aria-label="Aumentar copias:/);
});
test("required choices stay unselected and immediate validation requires no invented date",()=>{
 const html=render(m.ImmediateSheet,{...props,controller:{...controller,attempted:true}});assert.match(html,/sheet-error/);assert.doesNotMatch(html,/aria-pressed="true"/);
 const settings=[{print_option_id:optionId,copies:"17"}];assert.equal(m.orderSheetErrors(props.files,settings,[option],"",100,"es",true).valid,true);assert.equal(m.orderSheetErrors(props.files,settings,[option],"",100,"es",false).valid,false);
});
test("only server-calculated price is presented and preparation cannot be confirmed",()=>{
 const view={price:{currency:"EUR",total_minor:170,lines:[{line_total_minor:170}]},fixture_only:false,fixture_documents:[]};const html=render(m.ImmediateSheet,{...props,settings:[{print_option_id:optionId,copies:"17"}],controller:{...controller,view}});assert.match(html,/1,70/);assert.match(html,/aceptas el importe mostrado/);
 const preparing=render(m.ImmediateSheet,{...props,controller:{...controller,view,preparing:true}});assert.match(preparing,/Calculando/);assert.match(preparing,/class="primary sheet-go"[^>]*disabled/);assert.doesNotMatch(preparing,/1,70/);
});
test("products and printer configuration are real scoped orbital destinations and unavailable to guests",()=>{
 const tree=m.staffOrbitTree(true),shop=m.orbitAt(tree,["shop"]);for(const id of ["products","printers","routing","tariffs"])assert.equal(m.orbitAt(tree,["shop",id]).id,id);assert.equal(shop.children.length,6);assert.throws(()=>m.orbitAt(m.staffOrbitTree(false),["shop","printers"]));
});
test("an immediate professional order exposes printing and documents without collection or quote negotiation",()=>{
 const tree=m.staffOrbitTree(true,true,true);const detail=m.orbitAt(tree,["orders","orders_all","detail"]);assert.deepEqual(detail.children.map(node=>node.id),["detail_summary","detail_documents","detail_print"]);assert.throws(()=>m.orbitAt(tree,["orders","orders_all","detail","detail_quote"]));
 assert.equal(m.orbitAt(m.staffOrbitTree(true,true),["orders","orders_all","detail","detail_quote"]).id,"detail_quote");
});
test("products are compact editable rows; there is no invented active product or price",()=>{
 const editor={book:{business_id:business,version:0,retention_minutes:null,products:[],printers:[],rules:[]},agents:[],simulation:false,prices:{},sizeTexts:{},localError:"",pair:null};const html=render(m.OperationsWorkspace,{view:"products",editor,lang:"es",busy:false,catalog,perform(){}});assert.match(html,/Añadir producto/);assert.match(html,/<th>Precio/);assert.match(html,/Guardar configuración/);assert.doesNotMatch(html,/0,10|fotográfico|SIMULADOR/);
 const printer=render(m.OperationsWorkspace,{view:"printers",editor,lang:"es",busy:false,catalog,perform(){}});assert.match(printer,/Añadir impresora/);assert.match(printer,/confirmarse por el agente y el controlador/);assert.doesNotMatch(printer,/Preparar cola ficticia/);
});
test("immediate states filter separately from collection and quotation workflows",()=>{
 const common={status:"recibido",quote_status:"pending",fulfilment_mode:"immediate"},orders=[{...common,id:"complete",execution_state:"completed"},{...common,id:"active",execution_state:"processing"},{...common,id:"new",execution_state:"submitted"},{...common,id:"scheduled",fulfilment_mode:"collection",status:"preparado"}];assert.deepEqual(m.staffQueueOrders(orders,"orders_closed").map(v=>v.id),["complete"]);assert.deepEqual(m.staffQueueOrders(orders,"production_working").map(v=>v.id),["active"]);assert.deepEqual(m.staffQueueOrders(orders,"orders_pending").map(v=>v.id),["new"]);assert.deepEqual(m.staffQueueOrders(orders,"collections_ready").map(v=>v.id),["scheduled"]);assert.equal(m.staffQueueOrders(orders,"orders_quotes").length,0);
});
test("collection QR carries only scoped pickup code; never tracking or upload credentials",()=>{
 const code="0123456789ABCDEF",payload=m.pickupPayload(business,code);assert.deepEqual(JSON.parse(payload),{go_print_pickup:1,business,code});assert.doesNotMatch(payload,/token|control|upload/);assert.equal(m.pickupInput(payload,business),code);assert.throws(()=>m.pickupInput(payload,"22222222-2222-4222-8222-222222222222"));assert.throws(()=>m.pickupPayload(business,"BAD"));assert.equal(m.pickupInput("0123 4567 89AB CDEF",business),"0123 4567 89AB CDEF");
});
test("manual flow preserves error drafts and separate short GO and offline long press",async()=>{
 const source=await readFile(path.join(root,"artifacts/go-print-web/src/immediate.tsx"),"utf8"),orbital=await readFile(path.join(root,"artifacts/go-print-web/src/orbital.tsx"),"utf8");assert.match(source,/\/selection/);assert.match(source,/uploaded\.has\(document.id\)/);assert.match(source,/inFlight.current/);assert.match(source,/calculation_hash: view.calculation_hash/);assert.match(source,/input.clear\(\)/);assert.match(orbital,/510/);assert.match(orbital,/onNewOrder\(\)/);assert.match(orbital,/AI not connected|IA sin conectar/);
});
test("printer inventory provides business association and never invents a connected Gregorio machine",()=>{
 const editor={book:{business_id:business,printers:[]},agents:[],checks:[],simulation:false};
 const html=render(m.DeviceInventory,{editor,lang:"es",busy:false});assert.match(html,/Detectar impresoras/);assert.match(html,/Esperando impresoras del agente Windows/);assert.doesNotMatch(html,/HP M1212|DNP|Develop/);
 const device={queue:"EXACT TEST QUEUE",name:"TEST ONLY",model:"TEST DRIVER",connection:"USB TEST",connection_kind:"usb",status:"TEST",online:null,formats:[{driver_id:"ISOA4",width_mm:210,height_mm:297}],colors:["Monochrome"],sides:["OneSided"],orientations:["Portrait"],media:["Plain"],bins:[],max_copies:17,error:null};
 const associated=m.printerFromDevice(device,{id:"33333333-3333-4333-8333-333333333333",mode:"windows"});assert.equal(associated.queue,device.queue);assert.equal(associated.enabled,false);assert.equal(associated.capability_source,"unverified");assert.equal(associated.profiles.length,0);assert.equal(associated.max_copies,17);assert.equal(associated.formats[0].width_mm,210);
 const detected=render(m.DeviceInventory,{editor:{...editor,agents:[{id:associated.agent_id,name:"Agent",mode:"windows",inventory:[device]}]},lang:"es",busy:false});assert.match(detected,/Asociar al establecimiento/);assert.match(detected,/TEST DRIVER/);
});
test("compact printer editor keeps arbitrary trays and separates stock declarations from physical print tests",()=>{
 const p={id:"44444444-4444-4444-8444-444444444444",name:"TEST",queue:"TEST",profiles:[{paper_size:"A4",paper_type:"MATTE",grammage:160,color_mode:"color",sides:"double",orientation:"landscape",duplex_binding:"short_edge",finish:"matte"}],formats:[{name:"A4",driver_id:"ISOA4",width_mm:210,height_mm:297}],media_mappings:[],trays:Array.from({length:5},(_,i)=>({id:"bin"+i,name:"TEST BIN "+i,driver_id:null,enabled:false,paper_size:"A4",paper_type:"MATTE",grammage:160,finish:"matte",operator_confirmed:false}))};
 const html=render(m.PrinterDeviceEditor,{printer:p,editor:{book:{products:[]},agents:[],checks:[]},lang:"es",busy:false});assert.equal((html.match(/He comprobado el papel cargado/g)??[]).length,5);assert.match(html,/210.*297/);assert.match(html,/Probar impresora/);assert.match(html,/sin imprimir/);assert.match(html,/prueba física permanece bloqueada/);assert.match(html,/Borde corto/);
});
test("customer orientation and duplex binding remain independent choices without changing economic settings",()=>{
 const html=render(m.ImmediateSheet,{...props,settings:[{print_option_id:optionId,copies:"17",orientation:"landscape",sides:"double",duplex_binding:"short_edge"}]});assert.match(html,/aria-pressed="true">Horizontal/);assert.match(html,/aria-pressed="true">Borde corto/);assert.match(html,/value="17"/);assert.doesNotMatch(html,/datetime-local|<img|blob:/);
});

