import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoModuleHandoff, goModuleComposerDraft, goModuleEntrySource, goModuleSourceId, findRecordedGoModuleEntry } from '../lib/goModuleHandoff.ts';
const origin={module:'spaces',spaceId:'space-test',incidentId:'incident-test',versionId:'hybrid-original',solutionId:'solution-test'};
const input=(extra={})=>({userId:'owner-test',origin,kind:'quote',problem:{title:'Problema de prueba',description:'Descripción de prueba'},solution:{title:'Revisión previa',description:'Alternativa de prueba'},observations:'Consultar antes de actuar',materials:[{name:'Material de prueba',quantity:2,unit:'unidades'}],deadline:'2026-12-10',consent:{location:false,attachments:false},...extra});
function fixture(options={}){let n=0,time=100;const bridge=createGoModuleHandoff({now:()=>time,token:()=> 'handoff_fixture_'+String(++n).padStart(4,'0'),...options});bridge.setSession('owner-test');return{bridge,advance:ms=>{time+=ms;}};}
function request(extra={}){const {bridge}=fixture();const route=bridge.prepare(input(extra));return bridge.consume('owner-test',route.goModuleRequest);}
test('requires the current account and no route token can select another owner',()=>{
 const bridge=createGoModuleHandoff();assert.throws(()=>bridge.prepare(input()),/sesión/);
 const f=fixture(),route=f.bridge.prepare(input());assert.throws(()=>f.bridge.consume('other',route.goModuleRequest),/sesión/);
 assert.equal(f.bridge.consume('owner-test',route.goModuleRequest).userId,'owner-test');
});
test('route contains only opaque token, exact token is consumed once',()=>{
 const {bridge}=fixture(),route=bridge.prepare(input());assert.deepEqual(Object.keys(route),['goModuleRequest']);
 assert.throws(()=>bridge.consume('owner-test','wrong-token'),/disponible/);
 assert.equal(bridge.consume('owner-test',route.goModuleRequest).origin.incidentId,origin.incidentId);
 assert.throws(()=>bridge.consume('owner-test',route.goModuleRequest),/disponible/);
});
test('peek is non-consuming and returns copies; wrong spatial scope leaves the draft intact',()=>{
 const {bridge}=fixture(),route=bridge.prepare(input()),peek=bridge.peek('owner-test',route.goModuleRequest);peek.problem.title='Changed';
 assert.throws(()=>bridge.consume('owner-test',route.goModuleRequest,{...origin,versionId:'different-version'}),/versión/);
 assert.equal(bridge.consume('owner-test',route.goModuleRequest).problem.title,'Problema de prueba');
});
test('equal preparation is idempotent and a different action cannot overwrite pending work',()=>{
 const {bridge}=fixture(),a=bridge.prepare(input()),b=bridge.prepare(input());assert.equal(a.goModuleRequest,b.goModuleRequest);
 assert.throws(()=>bridge.prepare(input({kind:'service'})),/preparado/);
 assert.equal(bridge.consume('owner-test',a.goModuleRequest).kind,'quote');
});
test('session switch and same-account relogin invalidate pending tokens',()=>{
 const {bridge}=fixture();const a=bridge.prepare(input());bridge.setSession('other');bridge.setSession('owner-test');
 assert.throws(()=>bridge.consume('owner-test',a.goModuleRequest),/disponible/);
 const b=bridge.prepare(input());bridge.invalidateSession();bridge.setSession('owner-test');
 assert.throws(()=>bridge.consume('owner-test',b.goModuleRequest),/disponible/);
});
test('expired access is refused and cancelling never executes or writes anything',()=>{
 const f=fixture({ttlMs:1000}),route=f.bridge.prepare(input());f.advance(1001);assert.throws(()=>f.bridge.consume('owner-test',route.goModuleRequest),/caducado/);
 const b=f.bridge.prepare(input());assert.equal(f.bridge.cancel('owner-test','other-token'),false);assert.equal(f.bridge.cancel('owner-test',b.goModuleRequest),true);
 assert.throws(()=>f.bridge.consume('owner-test',b.goModuleRequest),/disponible/);
});
test('a reused nonce cannot turn a retired route into a different draft',()=>{
 const {bridge}=fixture({token:()=> 'same_nonce_fixture_1'}),route=bridge.prepare(input());bridge.consume('owner-test',route.goModuleRequest);
 assert.throws(()=>bridge.prepare(input({kind:'service'})),/preparar/);
});
test('location and photographs are removed entirely unless specifically authorized',()=>{
 const req=request({location:{label:'PRIVATE ADDRESS',calibratedMeters:false,point:{x:1,y:2,z:3}},selectedAttachments:[{id:'photo-test',name:'PRIVATE PHOTO',mimeType:'image/jpeg',uri:'file:///private/never-share.jpg'}]});
 const text=JSON.stringify(req);assert.equal(text.includes('PRIVATE'),false);assert.equal(text.includes('file:///'),false);
 assert.equal(req.location,undefined);assert.deepEqual(req.selectedAttachments,[]);
});
test('authorized pictures remain separate from share text and private fields never enter metadata',()=>{
 const req=request({consent:{location:true,attachments:true},origin:{...origin,secretField:'PRIVATE EXTRA'},location:{label:'Punto marcado',calibratedMeters:false},selectedAttachments:[{id:'photo-test',name:'Foto seleccionada',mimeType:'image/jpeg',uri:'file:///private/photo.jpg'}]});
 const draft=goModuleComposerDraft(req);assert.equal(draft.attachments.length,1);assert.equal(draft.requiresAttachmentSupport,true);
 assert.equal(draft.shareText.includes('file:///'),false);assert.equal(JSON.stringify(draft.moduleOrigin).includes('PRIVATE'),false);
 assert.equal(JSON.stringify(draft.moduleOrigin).includes('Foto seleccionada'),false);assert.equal(draft.place,'Punto marcado');
 assert.equal('evidence' in draft.moduleOrigin,false,'a draft has no execution evidence');
});
test('material, recipient, responsible and date enter the existing compositor without a fabricated price',()=>{
 const draft=goModuleComposerDraft(request({plannedFor:'2026-12-09',reminderMinutes:[15,60],recipient:{kind:'professional',name:'Contacto elegido',phone:'+34123456789'},responsibleName:'Mi cuenta'}));
 assert.equal(draft.intentKey,'generico');assert.equal(draft.type,'GO');assert.equal(draft.dateISO,'2026-12-09');assert.equal(draft.date,'09/12/2026');
 assert.equal(draft.contactName,'Contacto elegido');assert.equal(draft.phone,'+34123456789');assert.equal(draft.assignedTo,'Mi cuenta');
 assert.ok(draft.notes.includes('Material de prueba'));assert.ok(draft.notes.includes(String.fromCharCode(10)));assert.equal(draft.notes.includes('EUR'),false);
 assert.equal(goModuleComposerDraft(request({kind:'schedule'})).type,'TAREA');assert.equal(goModuleComposerDraft(request({kind:'call'})).type,'LLAMADA');
});
test('invalid dates, unsupported files and nonfinite points fail before creating a request',()=>{
 for(const extra of [{deadline:'2026-02-29'},{consent:{location:true,attachments:false},location:{label:'Punto',calibratedMeters:false,point:{x:Infinity,y:0,z:0}}},{consent:{location:false,attachments:true},selectedAttachments:[{id:'photo',name:'Bad',mimeType:'image/jpeg',uri:'javascript:alert(1)'}]}]){
  const {bridge}=fixture();assert.throws(()=>bridge.prepare(input(extra)));
 }
});
test('correlation requires real owned store entry, exact source and request ID, not text similarity',()=>{
 const req=request(),binding=goModuleEntrySource(req,'channel_opened');assert.equal(binding.evidence,'channel_opened');
 assert.equal(findRecordedGoModuleEntry([],'owner-test',binding),null);
 const entry={id:'go-entry',ownerUserId:'owner-test',moduleOrigin:binding,estado:'pendiente'};
 assert.equal(findRecordedGoModuleEntry([entry],'owner-test',binding),entry);
 for(const modified of [{...entry,ownerUserId:'other'},{...entry,moduleOrigin:{...binding,requestId:'another-token'}},{...entry,moduleOrigin:{...binding,source:{...origin,versionId:'other'}}}])
  assert.equal(findRecordedGoModuleEntry([modified],'owner-test',binding),null);
 assert.equal(binding.sourceId,goModuleSourceId(origin));assert.equal('status' in binding,false,'channel opening is not delivery');
});
test('ambiguous receipts fail closed; source links omit all business and private content',()=>{
 const req=request(),binding=goModuleEntrySource(req,'recorded_internal'),entry={id:'one',ownerUserId:'owner-test',moduleOrigin:binding};
 assert.throws(()=>findRecordedGoModuleEntry([entry,{...entry,id:'two'}],'owner-test',binding),/más de un registro/);
 assert.throws(()=>goModuleEntrySource(req,'delivered'),/confirmación/);
 assert.equal(JSON.stringify(binding).includes('Descripción'),false);assert.equal(JSON.stringify(binding).includes('Material'),false);
});

test('a deadline without confirmed actuation does not invent a calendar date',()=>{
 const h=createGoModuleHandoff({token:()=> 'date_only_handoff_token'});h.setSession('owner-test');
 const route=h.prepare(input());const draft=goModuleComposerDraft(h.consume('owner-test',route.goModuleRequest));
 assert.equal(draft.dateISO,'');assert.match(draft.shareText,/10\/12\/2026/);assert.deepEqual(draft.reminders,[]);
});
test('actuation, deadline and reminder validation preserve distinct real fields',()=>{
 for(const extra of [{plannedFor:'2026-02-29'},{plannedFor:'2026-12-11'},{reminderMinutes:[15,15]},{reminderMinutes:[-1]}]){
  const h=createGoModuleHandoff();h.setSession('owner-test');assert.throws(()=>h.prepare(input(extra)));
 }
});
