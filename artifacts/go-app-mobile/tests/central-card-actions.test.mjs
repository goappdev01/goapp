import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const h=require('./helpers/unified-note-fixture.cjs');
const {build}=require('../../api-server/node_modules/esbuild');
const bundle=await build({entryPoints:['../../lib/api-zod/src/index.ts'],bundle:true,format:'esm',platform:'node',write:false});
const contract=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

async function fixture(t){
 const disk=await h.diskFixture();t.after(disk.close);
 const scope={...disk.scope,context:'live:ADMIN'};
 const booking={localToday:()=>'2035-02-01',assistantApi:()=>assert.fail('provider called')};
 const time={formatDayLetterSlash:date=>date.toISOString().slice(0,10)};
 const bridge=h.load('lib/goLogBridge.ts',{'./goLogStore':disk.store,'@/data/customerBookingProjection':{},'@/data/booking':{}});
 const common={'@workspace/api-zod':contract,'./bookingAssistant':booking,'./goLogBridge':bridge,'./goTaskAccess':disk.access,'./time':time};
 const personal=h.load('lib/goPersonalActions.ts',{...common,'@/data/booking':{getAuthenticatedUserId:disk.access.getTaskUser}});
 const management=h.load('lib/goTaskManagement.ts',common);
 const reminders=h.load('lib/goTaskReminders.ts',common);
 const preparation=h.load('lib/goNotePreparation.ts',{...common,'./goPersonalActions':personal,
  './goTaskReminders':reminders,'./unifiedNotes':disk.model});
 const notes=h.load('lib/centralNoteActions.ts',{...common,'./goLogStore':disk.store,'./goNotePreparation':preparation,
  './unifiedNoteStore':disk.api(),'./unifiedNotes':disk.model});
 const completion=h.load('lib/goActionCompletion.ts');
 const completionStore=h.load('lib/goActionCompletionStore.ts',{'@react-native-async-storage/async-storage':disk.storage,
  './goTaskAccess':disk.access,'./goActionCompletion':completion,'./goBoardTaskActions':{writeBoardCompletion:()=>assert.fail('board altered')}});
 let admin=true, checks=0;
 const cards=h.load('lib/centralCardActions.ts',{...common,'@/data/adminAccess':{getAdminAccess:async()=>{checks++;return {allowed:admin,userId:scope.userId};}},
  './centralDeviceActions':{createCentralDeviceActions:()=>async()=>null},'./centralNoteActions':notes,
  './goActionCompletion':completion,'./goActionCompletionStore':completionStore,'./goLogStore':disk.store,'./goPersonalActions':personal,
  './goTaskManagement':management,'./unifiedNotes':disk.model},{Date:class extends Date {static now(){return new Date('2035-02-01T22:00:00Z').valueOf();}}});
 const session=cards.createCentralCardActions(scope,()=>true);
 const demo=cards.createCentralCardActions({...scope,context:'demo:USER'},()=>true);
 const seed=(id,patch={})=>{
  const row={id,kind:'sent',type:'GO_INTERNO',intentKey:'generico',intentLabel:'GO',date:'31/01',
   dateISO:'2035-01-31',time:'12:00',duration:'30min',notes:id,estado:'pendiente',contactName:'',phone:'',
   taskContext:scope.context,ownerUserId:scope.userId,...patch};
  return disk.store.updateGoLog(rows=>({entries:[...rows,row],result:row}));
 };
 const decision=async entry=>completion.completionDecision(entry,await completionStore.readCompletionDocument(scope));
 return {disk,scope,session,demo,run:session.run,seed,decision,checks:()=>checks,revoke:()=>{admin=false;}};
}

test('creation requires confirmation and correction or cancellation never writes the previous proposal',async t=>{
 const f=await fixture(t);
 assert.match(await f.run('Crea un GO para mí mañana para recoger el coche'),/recoger el coche.*2035-02-02/s);
 assert.equal(f.disk.writes,0);
 assert.match(await f.run('Crea un GO para mí el viernes para recoger la bici'),/recoger la bici/);
 assert.equal(f.disk.writes,0);
 assert.match(await f.run('Confirmo este cambio'),/Añadido al Calendario.*recoger la bici/s);
 assert.equal(f.disk.rows[0].taskContext,'live:ADMIN');
 assert.match(await f.run('Confirmo este cambio'),/No hay/);
 assert.match(await f.run('Crea una tarea personal revisar recibo'),/Crear tarea personal/);
 assert.match(await f.run('Cancela'),/descartado/);
 assert.match(await f.run('Confirmo este cambio'),/No hay/);
 assert.equal(f.disk.rows.length,1);
 assert.match(await f.run('Crea una tarea personal revisar recibo'),/Crear tarea personal/);
 assert.match(await f.run('Confirmo este cambio'),/Tarea guardada/);
 assert.match(await f.run('Muestra mis tareas'),/revisar recibo/);
 assert.doesNotMatch(await f.run('Muestra mis notas'),/revisar recibo/);
 await assert.rejects(f.demo.run('Consulta mis notas'),/ADMIN/);
 assert.ok(f.checks()>=6);
});

test('overdue own entries are resolved individually in the existing completion store',async t=>{
 const f=await fixture(t);
 const first=await f.seed('Revisión uno'), second=await f.seed('Revisión dos',{time:'14:30'});
 await f.disk.setUser('different-owner');
 await f.seed('De otro usuario',{ownerUserId:'different-owner'});
 await f.disk.setUser(f.scope.userId);
 await f.seed('En otra vista',{taskContext:'demo:USER'});
 await f.seed('Compartida',{assignedTo:'different-owner'});
 await f.seed('En tablero',{boardId:'go-board'});
 const list=await f.run('Léeme las pendientes de ayer');
 assert.match(list,/1\. Revisión uno.*2\. Revisión dos.*sigue pendiente/s);
 assert.doesNotMatch(list,/En otra vista|De otro usuario|Compartida|En tablero/);
 assert.match(await f.run('Marca la primera como realizada y marca la segunda como pendiente'),/ficha por ficha/);
 assert.match(await f.run('Marca la primera como realizada'),/Marcar realizada/);
 assert.equal(await f.decision(first),undefined);
 assert.match(await f.run('Confirmo este cambio'),/marcada como realizada/);
 assert.equal((await f.decision(first)).status,'done');
 assert.match(await f.run('Deja la segunda pendiente'),/Mantener pendiente/);
 assert.match(await f.run('Confirmo este cambio'),/sigue en Pendientes/);
 assert.equal((await f.decision(second)).status,'pending');
 assert.doesNotMatch(await f.run('Consulta las tarjetas vencidas'),/Revisión uno/);
});

test('date and state reuse the original record and reject concurrent edits or revoked ADMIN',async t=>{
 const f=await fixture(t),entry=await f.seed('Ir al taller',{detail:'Portón verde',messages:[{id:'m1'}]});
 assert.match(await f.run('Mueve la tarjeta Ir al taller al viernes a las 16:00'),/16:00.*Ir al taller/s);
 assert.match(await f.run('Confirmo este cambio'),/Guardado/);
 const [moved]=f.disk.rows;
 assert.equal(moved.id,entry.id);
 assert.equal(moved.dateISO,'2035-02-02');
 assert.equal(moved.time,'16:00');
 assert.deepEqual(moved.messages,h.plain(entry.messages));
 assert.equal(moved.detail,entry.detail);
 assert.match(await f.run('Acepta la tarjeta Ir al taller'),/aceptado/);
 await f.disk.store.updateGoLog(rows=>({entries:rows.map(row=>({...row,detail:'Editada en Agenda'}))}));
 await assert.rejects(f.run('Confirmo este cambio'),/ha cambiado/);
 assert.equal(f.disk.rows[0].estado,'pendiente');
 assert.match(await f.run('Acepta la tarjeta Ir al taller'),/aceptado/);
 assert.match(await f.run('Confirmo este cambio'),/aceptado/);
 assert.equal(f.disk.rows[0].estado,'aceptado');
 assert.match(await f.run('Elimina la tarjeta Ir al taller'),/Eliminadas/);
 f.revoke();
 await assert.rejects(f.run('Confirmo este cambio'),/ADMIN/);
 assert.equal(f.disk.rows[0].deleted,undefined);
 await assert.rejects(f.run('Consulta las tarjetas de mañana'),/ADMIN/);
});

test('internal note writes the unified record only after confirmation and external requests stay in the shared flow',async t=>{
 const f=await fixture(t);
 assert.match(await f.run('Genera una nota externa para la visita de mañana'),/nota externa.*envío de GO/);
 assert.match(await f.run('Crea un GO para otra persona mañana'),/destinatario/);
 assert.equal(f.disk.writes,0);
 const command='Crea una nota interna Revisar repuestos mañana a las 16:00';
 assert.match(await f.run(command),/Crear nota interna.*2035-02-02/s);
 assert.equal(f.disk.writes,0);
 f.session.reset();
 assert.match(await f.run('Confirmo este cambio'),/No hay/);
 assert.match(await f.run(command),/Confirmo este cambio/);
 assert.match(await f.run('Confirmo este cambio'),/Nota guardada/);
 assert.equal(f.disk.rows[0].note.schedule.dateISO,'2035-02-02');
 const id=f.disk.rows[0].id;
 const name=f.disk.rows[0].note.title;
 assert.match(await f.run(`Pasa la nota ${name} al sábado`),/Editar nota.*2035-02-03/s);
 assert.equal(f.disk.rows[0].note.schedule.dateISO,'2035-02-02');
 assert.match(await f.run('Confirmo este cambio'),/Nota guardada/);
 assert.equal(f.disk.rows[0].id,id);
 assert.equal(f.disk.rows[0].note.schedule.dateISO,'2035-02-03');
 assert.match(await f.run('Consulta las notas del sábado'),/Revisar repuestos/);
 assert.match(await f.run('Elimina la primera'),/Eliminadas/);
 assert.equal(f.disk.rows[0].deleted,undefined);
 assert.match(await f.run('Confirmo este cambio'),/Nota movida/);
 assert.equal(f.disk.rows[0].deleted,true);
});
