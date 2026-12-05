import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { shoppingFixture } from './helpers/shopping-fixture.mjs';

const require=createRequire(import.meta.url),h=require('./helpers/unified-note-fixture.cjs');
const {build}=require('../../api-server/node_modules/esbuild');
const result=await build({entryPoints:['../../lib/api-zod/src/index.ts'],bundle:true,format:'esm',platform:'node',write:false});
const zod=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));

async function fixture(t){
 const f=await shoppingFixture(),scope={...f.disk.scope,context:'live:ADMIN'};
 t.after(f.disk.close);
 f.disk.changeContext(scope.context);
 await f.disk.scheduler.setScope(scope,'sound');
 const deps={'@workspace/api-zod':zod,'./bookingAssistant':{localToday:()=>'2035-02-01'},
  './goLogStore':f.disk.store,'./goTaskAccess':f.disk.access,'./unifiedNotes':f.disk.model,'./unifiedNoteStore':f.disk.api()};
 const bridge=h.load('lib/goLogBridge.ts',{...deps,'@/data/customerBookingProjection':{},'@/data/booking':{}});
 const reminders=h.load('lib/goTaskReminders.ts',{...deps,'./goLogBridge':bridge});
 const alarm=h.load('lib/goAlarmEntry.ts',{...deps,'./goTaskReminders':reminders});
 const completion=h.load('lib/goActionCompletion.ts');
 const completionStore=h.load('lib/goActionCompletionStore.ts',{...deps,'@react-native-async-storage/async-storage':f.disk.storage,
  './goBoardTaskActions':{},'./goActionCompletion':completion});
 const reminder=h.load('lib/centralReminderActions.ts',{...deps,'./goAlarmEntry':alarm,'./goActionCompletionStore':completionStore,
  './goActionCompletion':completion,'./goNativeReminderScheduler':f.disk.nativeModel,'./goTaskReminders':reminders,
  './goTaskReminderRuntime':{refreshNativeTaskReminders:(owner,requestPermission)=>f.disk.scheduler.refresh(owner,{requestPermission})}});
 const taxonomy=h.load('lib/shoppingTaxonomy.ts',{'./shoppingNote':f.model});
 const imports={'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy};
 const shopping=h.load('lib/centralShoppingActions.ts',{...imports,'./shoppingCatalog':h.load('lib/shoppingCatalog.ts',imports),
  './shoppingExperience':h.load('lib/shoppingExperience.ts',imports)});
 const note=h.load('lib/centralNoteActions.ts',{...deps,'./goNotePreparation':{}});
 let allowed=true, user=scope.userId;
 const wrapper=h.load('lib/centralOrganizerActions.ts',{...deps,'@/data/adminAccess':{getAdminAccess:async()=>({allowed,userId:user})},
  './centralReminderActions':reminder,'./centralNoteActions':note,'./centralShoppingActions':shopping,
  './shoppingNoteStore':f.api(),'./shoppingNote':f.model});
 const session=wrapper.createCentralOrganizerActions(scope,()=>true);
 return {...f,scope,session,run:session.run,alarm,completion,completionStore,
  revoke:()=>{allowed=false;},changeAdmin:()=>{user='other-admin';},
  other:wrapper.createCentralOrganizerActions({...scope,context:'demo:USER'},()=>true),
  doc:()=>f.disk.rows.find(row=>row.taskContext===scope.context&&row.note?.shopping)?.note.shopping};
}

test('reminder clarification, anticipation, moving and cancellation use the existing simulated native queue',async t=>{
 const f=await fixture(t);
 assert.match(await f.run('Recuérdame mañana a las cinco llamar a Gregorio y avísame media hora antes'),/05:00 o a las 17:00/);
 assert.equal(f.disk.writes,0);
 assert.match(await f.run('17:00'),/llamar a Gregorio.*2035-02-02.*17:00.*30 min antes/);
 assert.equal(f.disk.writes,0);
 assert.match(await f.run('Confirmo este cambio'),/programó.*aviso/i);
 const [entry]=f.disk.rows;
 assert.deepEqual(entry.reminders,[30]);
 assert.equal(f.disk.osRequests.size,1);
 assert.match(await f.run('Consulta mis recordatorios'),/llamar a Gregorio/);
 assert.match(await f.run('Cambia el recordatorio llamar a Gregorio a dos horas antes'),/120 min antes/);
 await f.run('Confirmo este cambio');
 assert.equal(f.disk.rows[0].reminders[0],120);
 assert.match(await f.run('Mueve el recordatorio llamar a Gregorio al sábado'),/2035-02-03.*17:00/);
 await f.run('Confirmo este cambio');
 assert.equal(f.disk.rows[0].id,entry.id);
 assert.equal(f.disk.rows[0].dateISO,'2035-02-03');
 assert.equal(f.disk.osRequests.size,1);
 assert.match(await f.run('Cancela el recordatorio llamar a Gregorio'),/Confirmo este cambio/);
 assert.equal(f.disk.rows[0].deleted,undefined);
 assert.match(await f.run('Confirmo este cambio'),/Recordatorio cancelado/);
 assert.equal(f.disk.rows[0].deleted,true);
 assert.equal(f.disk.osRequests.size,0);
});

test('app reset, recurrence and denied permissions or ADMIN cannot produce a false scheduled alert',async t=>{
 const f=await fixture(t);
 const request='Recuérdame mañana a las 18:00 enviar documento';
 assert.match(await f.run('Recuérdame cada lunes a las 17:00 llamar'),/avisos individuales/);
 await f.run(request);
 f.session.reset();
 assert.equal(await f.run('Confirmo este cambio'),null);
 assert.equal(f.disk.writes,0);
 f.disk.permission('denied');
 await f.run(request);
 assert.match(await f.run('Confirmo este cambio'),/permisos/);
 assert.equal(f.disk.rows.length,1);
 assert.equal(f.disk.osRequests.size,0);
 await assert.rejects(f.other.run(request),/ADMIN/);
 await f.run('Recuérdame mañana a las 19:00 llamar');
 f.revoke();
 await assert.rejects(f.run('Confirmo este cambio'),/ADMIN/);
 assert.equal(f.disk.rows.length,1);
});

test('shopping confirms favorite lists, updates multiple products, and keeps ideas outside the purchase',async t=>{
 const f=await fixture(t);
 assert.match(await f.run('Crea una lista de compra llamada Casa y guárdala en favoritos'),/Casa.*Favoritos/);
 assert.equal(f.disk.writes,0);
 assert.match(await f.run('Confirmo este cambio'),/creada.*Favoritos/);
 assert.equal(f.doc().favorite,true);
 assert.match(await f.run('Consulta mis favoritos'),/Casa/);
 for(const name of ['Leche','Pan','Tomates'])await f.api().runShoppingOperation(f.scope,()=>true,{
  type:'considerItem',value:'wish',operationId:f.model.shoppingId(),
  draft:{...f.model.shoppingEditor(),name,category:f.model.suggestShoppingCategory(name,f.doc())}});
 assert.match(await f.run('Añade leche y pan a mi lista de la compra'),/Leche.*Pan/);
 assert.equal(f.doc().items.filter(item=>item.selected).length,0);
 await f.run('Confirmo este cambio');
 assert.equal(f.doc().items.filter(item=>item.selected).length,2);
 assert.match(await f.run('Quita la leche y guarda la lista en favoritos'),/Confirmo este cambio/);
 await f.run('Confirmo este cambio');
 assert.equal(f.doc().items.find(item=>item.name==='Leche').selected,false);
 assert.match(await f.run('Apunta que estoy pensando en comprar una bicicleta, pero no la añadas a la compra de hoy'),/idea.*fuera de la compra/s);
 await f.run('Confirmo este cambio');
 const bike=f.doc().items.find(item=>item.name.includes('bicicleta'));
 assert.equal(bike.intent,'consider');
 assert.equal(bike.selected,false);
 assert.match(await f.run('Consulta mis ideas'),/bicicleta.*consideración/);
 assert.doesNotMatch(await f.run('Consulta la lista de compra'),/bicicleta/);
 assert.match(await f.run('Fija un presupuesto de 50 euros'),/50 EUR/);
 await f.run('Confirmo este cambio');
 assert.deepEqual(f.doc().budget,{amount:50,currency:'EUR'});
});

test('a concurrent list edit or changed ADMIN identity invalidates the action',async t=>{
 const f=await fixture(t);
 const saved=await f.api().createShoppingList(f.scope,()=>true,'Hogar');
 await f.run('Guarda la lista en favoritos');
 await f.api().renameShoppingList(f.scope,()=>true,saved.id,'Hogar nuevo');
 await assert.rejects(f.run('Confirmo este cambio'),/lista cambió/);
 assert.equal(f.doc().favorite,undefined);
 f.changeAdmin();
 await assert.rejects(f.run('Consulta mis favoritos'),/ADMIN/);
});

test('overdue completion uses Agenda decisions and a missing list name stays in the review flow',async t=>{
 const f=await fixture(t);
 const entry=f.alarm.buildAlarmEntry({id:'due-synthetic',title:'Enviar resumen',content:'',label:'Recordatorio',
  dateISO:'2020-12-01',dateLabel:'1/12',time:'16:00',sound:false,offsets:[0]},f.scope);
 await f.disk.store.updateGoLog(rows=>({entries:[...rows,entry],result:null}));
 assert.match(await f.run('Completa el recordatorio Enviar resumen'),/Marcar realizado/);
 assert.equal(f.completion.completionDecision(entry,await f.completionStore.readCompletionDocument(f.scope)),undefined);
 assert.match(await f.run('Confirmo este cambio'),/marcado como realizado/);
 assert.equal(f.completion.completionDecision(entry,await f.completionStore.readCompletionDocument(f.scope)).status,'done');
 assert.match(await f.run('Consulta mis recordatorios'),/No encontré/);
 assert.match(await f.run('Crea una lista de compra'),/Cómo quieres llamar/);
 assert.match(await f.run('Fin de semana'),/Crear lista.*Fin de semana/);
 assert.equal(f.doc(),undefined);
 assert.match(await f.run('Confirmo este cambio'),/creada/);
});
