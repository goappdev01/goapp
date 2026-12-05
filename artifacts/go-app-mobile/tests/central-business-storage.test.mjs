import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
const load=(file,imports={})=>{const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,console,require:key=>{if(key in imports)return imports[key];if(key==='./goSectorData')return sectorAPI;throw Error('Unexpected '+key)}});return exports};
// Load the real sector policy/table without mounting unrelated React hooks.
const sectorAPI=(()=>{
 const source=ts.createSourceFile('goSectorData.ts',readFileSync('data/goSectorData.ts','utf8'),ts.ScriptTarget.Latest,true);
 const selected=source.statements.filter(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='businessActivityUsesFloorPlan'||ts.isVariableStatement(node)&&node.declarationList.declarations.some(declaration=>declaration.name.getText(source)==='SECTORS'));
 assert.equal(selected.length,2);const exports={};vm.runInNewContext(ts.transpileModule(selected.map(node=>node.getText(source)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports});return exports;
})();
const owner='11111111-1111-4111-8111-111111111111',company='22222222-2222-4222-8222-222222222222',prefix='go_owner_business_demo_v1:'+owner;
const clone=v=>JSON.parse(JSON.stringify(v));
const initial={businessName:'',address:'',cartaUrl:'',sectorId:null,subId:null,plantillaItems:[],activeDays:[0,1,2,3,4],openFrom:'09:00',openTo:'20:00',daySchedules:{},services:[],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,bookingEnabled:false,completedSteps:[],paymentMethod:null,isBusinessActive:false,staffSchedules:{}};
const local=(map=new Map())=>({map,getItem:async k=>map.get(k)??null,setItem:async(k,v)=>{map.set(k,v)}});
function service(){const documents=new Map();let online=true,failDirectory=false;return{documents,setOnline:v=>online=v,setDirectoryFailure:v=>failDirectory=v,transport:{
 read:async id=>{if(!online)throw Error('Sin conexión');return clone(documents.get(id)??{revision:0,payload:null})},
 write:async(id,payload,expected)=>{if(!online)throw Error('Sin conexión');if(id==='catalog'&&failDirectory)throw Error('Directory unavailable');const current=documents.get(id)??{revision:0,payload:null};if(current.revision!==expected){if(current.revision===expected+1&&JSON.stringify(current.payload)===JSON.stringify(payload))return clone(current);throw Object.assign(Error('Changed'),{status:409})}const next={revision:expected+1,payload:clone(payload)};documents.set(id,next);return clone(next)}
}}}
function instance(server,device=local()){
 const core=load('data/businessDemoStore.ts'),central=load('data/centralBusinessStorage.ts'),warnings=[];let authorized=true;
 const canUse=()=>authorized,storage=central.createCentralBusinessStorage({ownerUserId:owner,local:device,remote:server.transport,canUse,onRecoveryDiagnostic:diagnostic=>warnings.push(diagnostic),
 normalizeLocal:async(id,raw)=>core.createBusinessDemoStore({ownerUserId:owner,companyId:id==='legacy'?undefined:id,storage:device,initialConfig:initial,canUse}).validateSnapshot(raw)});
 const make=()=>core.createBusinessDemoStore({ownerUserId:owner,companyId:company,storage,initialConfig:initial,keepBackup:true,canUse});
 const catalog=load('data/businessDemoCatalog.ts',{'./businessDemoStore':core,'./goSectorData':{}}).createBusinessDemoCatalog({ownerUserId:owner,storage,initialConfig:initial,canUse,serverBookings:false});
 return{core,storage,make,catalog,device,warnings,revoke:()=>authorized=false};
}
async function seedDevice(device){const core=load('data/businessDemoStore.ts'),store=core.createBusinessDemoStore({ownerUserId:owner,companyId:company,storage:device,initialConfig:initial,canUse:()=>true});
 await store.updateConfig({businessName:'Restaurante preservado',sectorId:'restauracion',subId:'restaurante',completedSteps:[0,1,2,3,4,5,6,7]});
 await store.saveFloorPlan({id:store.planId,businessId:store.businessId,canvasWidth:480,canvasHeight:360,layout:{mode:'automatic',version:2,aspect:1.3},elements:[{id:'unchanged-table',type:'mesa',label:'Mesa',capacity:4,x:150,y:90,width:90,height:70,status:'disponible'}]});
 await device.setItem(prefix+':catalog',JSON.stringify({version:1,ownerUserId:owner,selected:company,companies:[{id:company,name:'Restaurante preservado',createdAt:1,archived:false}]}));return clone(store.getSnapshot());}

test('two cold independent clients recover eight steps, exact floor geometry, mode and IDs through the shared authority',async()=>{
 const server=service(),device=local(),original=await seedDevice(device),raw=new Map(device.map),a=instance(server,device);
 await a.storage.prepare();const b=instance(server),restored=await b.make().load();assert.deepEqual(clone(restored),original);
 assert.deepEqual(clone(restored.config.completedSteps),[0,1,2,3,4,5,6,7]);assert.equal(restored.plan.layout.mode,'automatic');assert.equal(restored.plan.elements[0].id,'unchanged-table');
 for(const [key,value]of raw)assert.equal(device.map.get(key),value,'Legacy records and backups remain byte-identical');
 const storeA=a.make();await storeA.load();await storeA.updateConfig({address:'Updated remotely'});assert.equal((await b.make().load()).config.address,'Updated remotely');
 const editor=b.make();const plan=(await editor.load()).plan;plan.layout.mode='manual';plan.canvasWidth=620;plan.elements[0].x=240;await editor.saveFloorPlan(plan);
 const cold=await instance(server).make().load();assert.equal(cold.plan.layout.mode,'manual');assert.equal(cold.plan.canvasWidth,620);assert.equal(cold.plan.elements[0].x,240);
});
test('a fresh tablet never seeds or replaces an empty central company and outage never looks like empty success',async()=>{
 const server=service(),f=instance(server);assert.equal(await f.storage.getItem(prefix+':catalog'),null);assert.equal(server.documents.size,0);
 server.setOnline(false);await assert.rejects(f.storage.getItem(prefix),/conexión/);await assert.rejects(f.storage.setItem(prefix,'{}'),/conexión/);assert.equal(server.documents.size,0);
});
test('the actual shared company catalog survives a second device, selection, creation and cold reopen without duplicate IDs',async()=>{
 const server=service(),device=local();await seedDevice(device);const a=instance(server,device),b=instance(server);
 await a.catalog.load();await b.catalog.load();assert.equal(b.catalog.getSelectedId(),company);assert.equal(b.catalog.getSelectedStore().getSnapshot().config.businessName,'Restaurante preservado');
 const id=await b.catalog.create('Another activity');assert.notEqual(id,company);await a.catalog.load();assert.equal(a.catalog.getSelectedId(),id);
 await a.catalog.select(company);await a.catalog.getSelectedStore().updateConfig({businessName:'Renamed remotely'});
 const cold=instance(server);await cold.catalog.load();assert.equal(cold.catalog.getSelectedId(),company);assert.equal(cold.catalog.getSelectedStore().getSnapshot().config.businessName,'Renamed remotely');assert.equal(cold.catalog.getCompanies().length,2);assert.equal(new Set(cold.catalog.getCompanies().map(c=>c.id)).size,2);
 assert.deepEqual(clone(cold.catalog.getSelectedStore().getSnapshot().config.completedSteps),[0,1,2,3,4,5,6,7]);
});
test('CAS rejects stale writes and different local historical versions are preserved, not reimported over central data',async()=>{
 const server=service(),device=local();await seedDevice(device);const a=instance(server,device);await a.storage.prepare();
 const b=instance(server),key=prefix+':'+company;const old=JSON.parse(await b.storage.getItem(key));
 const latest=JSON.parse(await a.storage.getItem(key));latest.config.businessName='Latest';await a.storage.setItem(key,JSON.stringify(latest));
 old.config.businessName='Stale';await assert.rejects(b.storage.setItem(key,JSON.stringify(old)),e=>e.status===409);assert.equal(server.documents.get(company).payload.config.businessName,'Latest');
 const historical=local(new Map([...device.map].filter(([key])=>!key.endsWith(':central-adopted')))),cold=instance(server,historical);
 await cold.storage.prepare();assert.equal(cold.warnings.length,1);assert.equal(JSON.parse(historical.map.get(key)).config.businessName,'Restaurante preservado');assert.equal(JSON.parse(await cold.storage.getItem(key)).config.businessName,'Latest');
});
test('directory failure recovers after retry without orphaning an adopted company or duplicating IDs',async()=>{
 const server=service(),device=local();await seedDevice(device);const a=instance(server,device);server.setDirectoryFailure(true);
 await assert.rejects(a.storage.prepare(),/Directory/);assert.equal(device.map.has(prefix+':'+company+':central-adopted'),false);
 server.setDirectoryFailure(false);await a.storage.prepare();assert.deepEqual(server.documents.get('catalog').payload.companies.map(c=>c.id),[company]);
});
test('identity change and foreign namespaces deny access; provider uses central transport and keeps booking activation disabled',async()=>{
 const f=instance(service());await assert.rejects(f.storage.getItem('go_owner_business_demo_v1:other:backup'),/otra/);f.revoke();await assert.rejects(f.storage.getItem(prefix),/sesión/);
 const provider=readFileSync('contexts/OwnerBusinessDemoContext.tsx','utf8');assert.match(provider,/storage = createCentralBusinessStorage/);assert.match(provider,/remote: businessDocumentApi\(userId\)/);assert.match(provider,/serverBookings: false/);assert.doesNotMatch(provider,/storage: AsyncStorage, initialConfig/);
});
test('legacy migration while the same store is loading validates without re-entering its pending I/O queue',{timeout:3000},async()=>{
 const server=service(),device=local(),core=load('data/businessDemoStore.ts'),original=core.createBusinessDemoStore({ownerUserId:owner,storage:device,initialConfig:initial,canUse:()=>true});
 await original.updateConfig({businessName:'Legacy preserved',completedSteps:[0,1,2,3,4,5,6,7]});const f=instance(server,device);
 const loading=f.core.createBusinessDemoStore({ownerUserId:owner,storage:f.storage,initialConfig:initial,canUse:()=>true});
 const recovered=await loading.load();assert.equal(recovered.config.businessName,'Legacy preserved');assert.deepEqual(clone(recovered.config.completedSteps),[0,1,2,3,4,5,6,7]);
});
test('a missing primary record recovers an existing local backup without changing it and reports its age',async()=>{
 const server=service(),device=local(),original=await seedDevice(device);const key=prefix+':'+company;
 device.map.set(key+':backup',device.map.get(key));device.map.delete(key);device.map.set(prefix+':catalog:backup',device.map.get(prefix+':catalog'));device.map.delete(prefix+':catalog');const before=new Map(device.map),f=instance(server,device);
 await f.catalog.load();assert.equal(f.catalog.getSelectedStore().getSnapshot().config.businessName,'Restaurante preservado');assert.deepEqual(clone(f.catalog.getSelectedStore().getSnapshot().plan),original.plan);
 assert.ok(f.warnings.some(item=>item.code==='local_document_backup'));for(const [key,value]of before)assert.equal(device.map.get(key),value);
});
test('restaurant group capacity and area persist through the existing central adapter to a cold independent client',async()=>{
 const server=service(),device=local();await seedDevice(device);const a=instance(server,device);await a.storage.prepare();const key=prefix+':'+company,document=JSON.parse(await a.storage.getItem(key));
 document.config.plantillaItems=[{id:'tables',label:'Sala',elementType:'mesa',count:5,capacity:4,zone:'Sala principal'}];document.plan.elements[0].zone='Sala principal';
 await a.storage.setItem(key,JSON.stringify(document));const b=instance(server),restored=await b.make().load();assert.equal(restored.config.plantillaItems[0].count,5);assert.equal(restored.config.plantillaItems[0].capacity,4);assert.equal(restored.config.plantillaItems[0].zone,'Sala principal');assert.equal(restored.plan.elements[0].zone,'Sala principal');
});

test('wizard speed: queued text edits coalesce, preserve all patch fields, respect interleaved stores and confirm central writes',async()=>{
 const server=service(),device=local();await seedDevice(device);const a=instance(server,device);await a.storage.prepare();const store=a.make();await store.load();const b=a.make();await b.load();
 let reads=0,writes=0;const read=server.transport.read,write=server.transport.write;server.transport.read=async(...args)=>{reads++;await new Promise(r=>setTimeout(r,20));return read(...args)};server.transport.write=async(...args)=>{writes++;await new Promise(r=>setTimeout(r,20));return write(...args)};
 const start=performance.now(),pending=[];for(let i=1;i<=20;i++)pending.push(store.updateConfig({businessName:'Restaurant '+i}));pending.push(store.updateConfig({address:'Local address'}));await Promise.all(pending);await store.flushConfig();
 console.log(JSON.stringify({scenario:'21 queued central edits',ms:performance.now()-start,reads,writes}));assert.equal(writes,1);assert.equal(reads,1);assert.equal(store.getSnapshot().config.businessName,'Restaurant 20');assert.equal(store.getSnapshot().config.address,'Local address');
 const first=store.updateConfig({businessName:'Before barrier'}),middle=b.updateConfig({businessName:'Other instance'}),last=store.updateConfig({businessName:'After barrier'});await Promise.all([first,middle,last]);assert.equal((await b.load()).config.businessName,'After barrier');
 const count=writes;await store.updateConfig({businessName:'After barrier'});assert.equal(writes,count,'No-op patches do not PUT or create backups');
});
test('wizard speed: navigation flush retains failed edits, retries connectivity safely and never silently retries a CAS conflict',async()=>{
 const server=service(),a=instance(server),store=a.make();await store.updateConfig({businessName:'Acknowledged'});server.setOnline(false);await assert.rejects(store.updateConfig({businessName:'Pending',address:'Pending address'}));await assert.rejects(store.flushConfig(),/conexión/);assert.equal(store.getSnapshot().config.businessName,'Acknowledged');server.setOnline(true);await store.flushConfig();assert.equal((await instance(server).make().load()).config.businessName,'Pending');
 const original=server.transport.write;server.transport.write=async()=>{throw Object.assign(Error('Changed elsewhere'),{status:409})};await assert.rejects(store.updateConfig({businessName:'Conflicting edit'}));server.transport.write=original;await assert.rejects(store.flushConfig(),e=>e.status===409);assert.equal((await instance(server).make().load()).config.businessName,'Pending');
});

test('wizard speed: an edit arriving during a flush must also be acknowledged; clearing an optional field keeps its semantics',async()=>{
 const server=service(),store=instance(server).make();await store.updateConfig({businessName:'Initial',whatsapp:'123'});const read=server.transport.read;let release;const gate=new Promise(r=>release=r);server.transport.read=async(...args)=>{await gate;return read(...args)};
 const first=store.updateConfig({businessName:'First'});let flushed=false;const flush=store.flushConfig().then(()=>flushed=true);await new Promise(r=>setImmediate(r));const last=store.updateConfig({businessName:'Latest',whatsapp:undefined});assert.equal(flushed,false);release();await Promise.all([first,last,flush]);assert.equal(store.getSnapshot().config.businessName,'Latest');assert.notEqual(store.getSnapshot().config.whatsapp,'123');const cold=await instance(server).make().load();assert.equal(cold.config.businessName,'Latest');assert.notEqual(cold.config.whatsapp,'123');
});
test('wizard speed: a remote no-op refresh publishes the current document without issuing another write',async()=>{
 const server=service(),a=instance(server).make(),b=instance(server).make();await a.updateConfig({businessName:'Old'});await b.updateConfig({businessName:'Remote latest'});let notified=0;a.subscribe(()=>notified++);const write=server.transport.write;let writes=0;server.transport.write=async(...args)=>{writes++;return write(...args)};await a.updateConfig({businessName:'Remote latest'});assert.equal(notified,1);assert.equal(writes,0);assert.equal(a.getSnapshot().config.businessName,'Remote latest');
});

test('reviewed catalogue import preserves service identities, photos and bookings through two cold devices',async()=>{
 const server=service(),first=instance(server),a=first.make();await a.updateConfig({services:[{name:'Corte',price:20,duration:30,capacity:2,photoUri:'demo-catalog:corte-caballero',photoUris:['demo-catalog:corte-caballero']}]});
 const review=load('data/catalogReview.ts'),before=clone(a.getSnapshot()),id=review.catalogServiceId(a.businessId,before.config.services[0]);
 await a.transformConfig(config=>review.mergeReviewedBusinessCatalog(config,[{name:'Corte',price:25,duration:30,capacity:1,kind:'service',description:'Revisado',updateId:id},{name:'Croquetas',price:8.5,duration:0,capacity:1,kind:'product',category:'Tapas',description:''},{name:'Corte',price:100,duration:30,capacity:1,description:'Duplicado omitido'}],a.businessId));
 const b=instance(server).make();await b.load();const saved=b.getSnapshot();assert.equal(saved.config.services.length,1);assert.equal(saved.config.services[0].catalogId,id);assert.equal(saved.config.services[0].price,25);assert.equal(saved.config.services[0].capacity,2);assert.deepEqual(clone(saved.config.services[0].photoUris),['demo-catalog:corte-caballero']);assert.equal(saved.config.catalogProducts.length,1);assert.equal(saved.config.catalogProducts[0].durationMinutes,0);assert.deepEqual(clone(saved.bookings),before.bookings);
 await assert.rejects(a.transformConfig(config=>review.mergeReviewedBusinessCatalog(config,[{name:'Otro',price:1,duration:20,capacity:1,description:'',updateId:'foreign'}],a.businessId)),/catálogo ha cambiado/);
});

test('28 reviewed restaurant products survive durable central-storage restart and two cold clients without becoming reservation services (isolated SQL database)',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),path=await import('node:path');
 const {PGlite}=createRequire(path.join(process.cwd(),'../api-server/package.json'))('@electric-sql/pglite');
 const dir=await mkdtemp(path.join(tmpdir(),'go-catalog-persistence-'));let db=new PGlite(dir);
 const server={transport:{read:async id=>{const r=(await db.query('select revision,payload from docs where id=$1',[id])).rows[0];return r??{revision:0,payload:null};},
  write:async(id,payload,expected)=>{const r=await db.query('insert into docs(id,revision,payload) values($1,1,$2) on conflict(id) do update set revision=docs.revision+1,payload=excluded.payload where docs.revision=$3 returning revision,payload',[id,payload,expected]);if(!r.rows.length)throw Object.assign(Error('Changed'),{status:409});return r.rows[0];}}};
 try{
  await db.exec('create table docs(id text primary key,revision integer,payload jsonb)');
  const first=instance(server),a=first.make();await a.updateConfig({sectorId:'restauracion',subId:'restaurante',services:[{catalogId:'existing-reservation-service',name:'Reserva de mesa existente',duration:60,price:0,capacity:4}]});
  const before=clone(a.getSnapshot()),review=load('data/catalogReview.ts');
  const rows=Array.from({length:28},(_,i)=>({name:`Producto independiente ${i+1}`,price:4.5+i,duration:0,capacity:1,kind:'product',category:i<14?'Entrantes':'Platos',variant:i===0?'Grande':'',description:`Descripción explícita ${i+1}`}));
  await a.transformConfig(config=>review.mergeReviewedBusinessCatalog(config,rows,a.businessId));const ids=a.getSnapshot().config.catalogProducts.map(p=>p.id);
  await db.close();db=new PGlite(dir);
  const b=instance(server).make();await b.load();const saved=b.getSnapshot();assert.equal(saved.config.catalogProducts.length,28);assert.deepEqual(clone(saved.config.services),before.config.services);assert.deepEqual(clone(saved.bookings),before.bookings);
  assert.ok(saved.config.catalogProducts.every(p=>p.catalogKind==='product'&&p.durationMinutes===0));assert.equal(saved.config.catalogProducts[0].catalogMetadata.variant,'Grande');assert.equal(saved.config.catalogProducts[0].description,rows[0].description);assert.equal(saved.config.catalogProducts[0].price,4.5);
  await b.transformConfig(config=>review.mergeReviewedBusinessCatalog(config,rows,b.businessId));
  const cold=instance(server).make();await cold.load();assert.deepEqual(clone(cold.getSnapshot().config.catalogProducts.map(p=>p.id)),clone(ids));assert.equal(cold.getSnapshot().config.catalogProducts.length,28);
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
});


test('historical differences are acknowledged once across cold starts without changing either business version',async()=>{
 const server=service(),device=local();await seedDevice(device);await instance(server,device).catalog.load();
 const latest=clone(server.documents.get(company));latest.revision++;latest.payload.config.businessName='Central authority';server.documents.set(company,latest);
 device.map.delete(prefix+':'+company+':central-adopted');const original=device.map.get(prefix+':'+company),a=instance(server,device);
 const before=JSON.stringify([...server.documents]);await Promise.all([a.storage.prepare(),a.storage.prepare(),a.catalog.load()]);
 assert.equal(a.warnings.filter(item=>item.code==='local_version_preserved').length,1);assert.equal(device.map.get(prefix+':'+company),original);
 assert.equal(JSON.stringify([...server.documents]),before);const b=instance(server,device);await b.catalog.load();
 assert.equal(b.catalog.getSelectedStore().getSnapshot().config.businessName,'Central authority');assert.equal(b.warnings.length,0);
 assert.equal(JSON.stringify([...server.documents]),before);assert.equal(device.map.get(prefix+':'+company),original);
});
test('a stale local legacy reference is diagnostic only and never creates an empty business beside valid central companies',async()=>{
 const server=service(),source=local();await seedDevice(source);await instance(server,source).catalog.load();
 const device=local(),historical={version:1,ownerUserId:owner,selected:'legacy',companies:[{id:'legacy',name:'Old unavailable document',archived:false,createdAt:0}]};
 device.map.set(prefix+':catalog',JSON.stringify(historical));const before=JSON.stringify([...server.documents]),f=instance(server,device);
 await f.catalog.load();await f.catalog.load();assert.equal(f.catalog.getSelectedId(),company);assert.equal(f.catalog.getSelectedStore().getSnapshot().config.completedSteps.length,8);
 assert.equal(f.warnings.length,1);assert.equal(f.warnings[0].code,'local_document_unavailable');assert.equal(server.documents.has('legacy'),false);
 assert.equal(JSON.stringify([...server.documents]),before);assert.equal(device.map.get(prefix+':catalog'),JSON.stringify(historical));
});
test('a missing centrally referenced company fails closed instead of returning or writing an empty configuration',async()=>{
 const server=service(),source=local();await seedDevice(source);await instance(server,source).catalog.load();server.documents.delete(company);
 const device=local(),before=JSON.stringify([...server.documents]),f=instance(server,device);
 await assert.rejects(f.catalog.load(),/No se pudo recuperar una empresa guardada/);
 await assert.rejects(f.make().updateConfig({businessName:'Must never replace the missing document'}),/No se pudo recuperar una empresa guardada/);
 assert.equal(JSON.stringify([...server.documents]),before);assert.equal(device.map.size,0);
});
test('unreadable historical indexes and records cannot block valid central data or leak into diagnostics',async()=>{
 const server=service(),source=local();await seedDevice(source);await instance(server,source).catalog.load();const central=JSON.stringify([...server.documents]);
 for(const damaged of ['catalog','legacy','company']){
  const device=local();if(damaged==='catalog')device.map.set(prefix+':catalog','broken private text');
  else if(damaged==='legacy')device.map.set(prefix,'broken private text');
  else {device.map.set(prefix+':catalog',source.map.get(prefix+':catalog'));device.map.set(prefix+':'+company,'broken private text');}
  const f=instance(server,device);await f.catalog.load();assert.equal(f.catalog.getSelectedId(),company);
  assert.ok(f.warnings.length);assert.equal(JSON.stringify(f.warnings).includes('private text'),false);assert.equal(JSON.stringify([...server.documents]),central);
 }
});
test('acknowledging a historical conflict never suppresses a later changed recoverable source',async()=>{
 const server=service(),device=local();await seedDevice(device);await instance(server,device).catalog.load();device.map.delete(prefix+':'+company+':central-adopted');
 const key=prefix+':'+company,localCopy=JSON.parse(device.map.get(key));localCopy.config.address='Historical copy';device.map.set(key,JSON.stringify(localCopy));
 await instance(server,device).catalog.load();localCopy.config.address='Changed historical copy';device.map.set(key,JSON.stringify(localCopy));
 const b=instance(server,device);await b.catalog.load();assert.equal(b.warnings[0].code,'local_version_preserved');
 assert.notEqual(b.catalog.getSelectedStore().getSnapshot().config.address,'Changed historical copy');assert.equal(JSON.parse(device.map.get(key)).config.address,'Changed historical copy');
});

test('three consecutive bookings survive a durable SQL restart, share Calendar/Landing projection and respect cancellation and deliberate removal',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),path=await import('node:path');
 const {PGlite}=createRequire(path.join(process.cwd(),'../api-server/package.json'))('@electric-sql/pglite');
 const dir=await mkdtemp(path.join(tmpdir(),'go-booking-refresh-'));let db=new PGlite(dir);
 const server={transport:{read:async id=>(await db.query('select revision,payload from docs where id=$1',[id])).rows[0]??{revision:0,payload:null},
  write:async(id,payload,expected)=>{const r=await db.query('insert into docs(id,revision,payload) values($1,1,$2) on conflict(id) do update set revision=docs.revision+1,payload=excluded.payload where docs.revision=$3 returning revision,payload',[id,payload,expected]);if(!r.rows.length)throw Object.assign(Error('Changed'),{status:409});return r.rows[0];}}};
 const math=load('data/bookingServices.ts'),core=load('data/businessDemoStore.ts'),repoAPI=load('data/demoBookingRepository.ts',{'./businessDemoStore':core,'./bookingServices':math});
 const open=async()=>{const store=instance(server).make();await store.load();return{store,repo:repoAPI.createDemoBookingRepository(store,{now:()=>Date.parse('2030-01-07T08:00:00')})};};
 try{
  await db.exec('create table docs(id text primary key,revision integer,payload jsonb)');
  const a=await open();await a.store.updateConfig({businessName:'Synthetic salon',sectorId:'belleza',subId:'peluqueria',address:'Synthetic address',activeDays:[0,1,2,3,4],openFrom:'09:00',openTo:'18:00',services:[{name:'Synthetic service',duration:30,price:0}],plantillaItems:[{id:'posts',label:'Posts',count:1,staffNames:['Synthetic professional'],staffServices:[['Synthetic service']]}],completedSteps:[0,1,2,3,4,5,6,7]});
  await a.store.saveFloorPlan({id:a.store.planId,businessId:a.store.businessId,elements:[{id:'post',label:'Synthetic professional',type:'silla',status:'disponible',reservable:true,x:10,y:20,width:30,height:40,capacity:1}]});
  const item=(await a.repo.getBookableItems(a.store.businessId))[0],staff=(await a.repo.getStaff(a.store.businessId))[0],ids=[];
  for(const hour of ['10','11','12']){
   const input={businessId:a.store.businessId,bookableItemId:item.id,customerId:owner,staffId:staff.id,startDatetime:`2030-01-07T${hour}:00:00`,endDatetime:`2030-01-07T${hour}:30:00`,unitsReserved:1,peopleCount:1};
   const held=await a.repo.createHold(input);assert.equal(held.ok,true);const confirmed=await a.repo.claimSlot({...held.booking,status:'CONFIRMED',holdExpiresAt:undefined});assert.equal(confirmed.ok,true);ids.push(confirmed.booking.id);
   const persisted=(await db.query('select payload from docs where id=$1',[company])).rows[0].payload;
   assert.equal(persisted.bookings.length,ids.length);assert.equal(persisted.entries.length,ids.length);assert.equal(persisted.reservations.length,ids.length);
  }
  assert.equal(new Set(ids).size,3);await db.close();db=new PGlite(dir);
  const b=await open(),rows=await b.repo.getMyBookings(owner),cards=b.repo.getCustomerEntries();
  assert.deepEqual(clone(rows.map(b=>b.id)),ids);assert.deepEqual(clone(cards.map(e=>e.bookingId)),ids);assert.deepEqual(clone(b.store.getSnapshot().reservations.map(r=>r.bookingId)),ids);
  assert.ok(cards.every(e=>e.bookingStatus==='confirmada'));
  await b.repo.getMyBookings(owner);await b.repo.getMyBookings(owner);assert.equal((await b.repo.getMyBookings(owner)).length,3);
  await b.repo.cancelBooking(ids[0]);await db.close();db=new PGlite(dir);
  const c=await open();assert.equal((await c.repo.getMyBookings(owner)).find(b=>b.id===ids[0]).status,'CANCELLED');assert.equal(c.repo.getCustomerEntries().find(e=>e.bookingId===ids[0]).bookingStatus,'cancelada');
  const reservation=c.store.getSnapshot().reservations.find(r=>r.bookingId===ids[1]).id;
  await c.store.transactBookings(data=>{data.bookings=data.bookings.filter(b=>b.id!==ids[1]);data.reservations=data.reservations.filter(r=>r.id!==reservation);data.entries=data.entries.filter(e=>e.reservationId!==reservation);});
  const d=await open();assert.equal((await d.repo.getMyBookings(owner)).some(b=>b.id===ids[1]),false);assert.equal((await d.repo.getMyBookings(owner)).filter(b=>b.status==='CONFIRMED').length,1);
 }finally{await db.close();const target=path.resolve(dir);assert.equal(path.dirname(target),path.resolve(tmpdir()));assert.ok(path.basename(target).startsWith('go-booking-refresh-'));await rm(target,{recursive:true,force:true});}
});
