import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { shoppingFixture } from './helpers/shopping-fixture.mjs';
const require=createRequire(import.meta.url),h=require('./helpers/unified-note-fixture.cjs');
const {build}=require('../../api-server/node_modules/esbuild');
const bundle=await build({entryPoints:['../../lib/api-zod/src/index.ts'],bundle:true,format:'esm',platform:'node',write:false});
const contract=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
async function fixture(t,{onRead=()=>{}}={}){
 const f=await shoppingFixture();t.after(()=>f.disk.close());
 const booking={localToday:()=>'2035-02-01',assistantApi:()=>assert.fail('provider called')};
 const reminders=h.load('lib/goTaskReminders.ts',{'@workspace/api-zod':contract,'./goLogBridge':{},'./goTaskAccess':f.disk.access});
 const preparation=h.load('lib/goNotePreparation.ts',{'@workspace/api-zod':contract,'./bookingAssistant':booking,
  './goPersonalActions':{interpretGoActions:(text,context,ai)=>{assert.equal(ai,false);return contract.parseGoPlan(text,context,booking.localToday());}},'./goTaskReminders':reminders,'./unifiedNotes':f.disk.model});
 const notes=h.load('lib/centralNoteActions.ts',{'@workspace/api-zod':contract,'./bookingAssistant':booking,'./goTaskAccess':f.disk.access,
  './goLogStore':{readGoLog:async()=>{const rows=await f.disk.store.readGoLog();onRead();return rows;}},'./goNotePreparation':preparation,
  './unifiedNoteStore':{saveUnifiedNote:(...args)=>f.disk.api().saveUnifiedNote(...args)},'./unifiedNotes':f.disk.model});
 const taxonomy=h.load('lib/shoppingTaxonomy.ts',{'./shoppingNote':f.model});
 const catalog=h.load('lib/shoppingCatalog.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
 const experience=h.load('lib/shoppingExperience.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
 const shopping=h.load('lib/centralShoppingActions.ts',{'./shoppingNote':f.model,'./shoppingCatalog':catalog,'./shoppingTaxonomy':taxonomy,'./shoppingExperience':experience});
 const router=h.load('lib/centralDeviceActions.ts',{'@workspace/api-zod':contract,'./centralNoteActions':notes,'./centralShoppingActions':shopping,'./shoppingNoteStore':f.api()});
 let active=true;
 const run=router.createCentralDeviceActions(f.disk.scope,()=>active&&f.disk.active());
 const save=async patch=>{const result=await f.disk.api().saveUnifiedNote({...f.disk.draft(),title:'Llamar a Nelson',destination:'calendar',dateISO:'2035-02-20',time:'16:45',reminderMinutes:15,...patch},f.disk.scope,f.disk.active);await result.reminderSync;return result.entry;};
 return{...f,notes,run,save,disable:()=>{active=false;}};
}

test('contextual relative instruction advances the actual note date, preserving time, ID and one native reminder',async t=>{
 const f=await fixture(t),entry=await f.save();
 const run=f.notes.centralNoteSession(f.disk.scope,f.disk.active,entry.id);
 assert.match(await run('¿Puedes cambiar esta nota a un día después manteniendo la misma hora?'),/Nota guardada/);
 const rows=await f.disk.reopen(),next=rows.find(x=>x.id===entry.id);
 assert.equal(rows.length,1);assert.equal(next.note.schedule.dateISO,'2035-02-21');assert.equal(next.note.schedule.time,'16:45');
 assert.equal(next.note.content,entry.note.content);assert.equal(next.note.reminderMinutes,15);
 assert.equal([...f.disk.osRequests.values()].filter(x=>x.data.taskId===entry.id).length,1);
 assert.deepEqual(h.plain(next.note.history),h.plain(entry.note.history));
});

test('Landing GO executes the same owned note engine, asks which note and keeps reminder identity on reopen',async t=>{
 const f=await fixture(t),entry=await f.save();
 assert.match(await f.run('Cambia una nota a un día después manteniendo la misma hora'),/Qué nota/);
 assert.match(await f.run('Llamar a Nelson'),/Nota guardada/);
 let row=(await f.disk.reopen()).find(x=>x.id===entry.id);assert.equal(row.note.schedule.dateISO,'2035-02-21');assert.equal(row.note.schedule.time,'16:45');
 assert.match(await f.run('Por favor cambia la nota Llamar a Nelson a un día antes conservando la misma hora'),/Nota guardada/);
 row=(await f.disk.reopen()).find(x=>x.id===entry.id);assert.equal(row.note.schedule.dateISO,'2035-02-20');assert.equal(row.note.schedule.time,'16:45');
 assert.equal([...f.disk.osRequests.values()].filter(x=>x.data.taskId===entry.id).length,1);
});

test('relative dates cross month/leap boundaries and undated notes never acquire an invented date or midnight',async t=>{
 const f=await fixture(t),entry=await f.save({dateISO:'2036-02-28',time:'',reminderMinutes:null});
 const run=f.notes.centralNoteSession(f.disk.scope,f.disk.active,entry.id);
 await run('Pasa la nota al día siguiente');
 let row=(await f.disk.reopen()).find(x=>x.id===entry.id);assert.equal(row.note.schedule.dateISO,'2036-02-29');assert.equal(row.note.schedule.time,'');
 await run('Mueve la nota un día después');row=(await f.disk.reopen()).find(x=>x.id===entry.id);assert.equal(row.note.schedule.dateISO,'2036-03-01');
 const undated=await f.save({title:'Sin fecha',dateISO:'',time:'',destination:'pending',reminderMinutes:null});
 const writes=f.disk.writes;assert.match(await f.notes.centralNoteSession(f.disk.scope,f.disk.active,undated.id)('Cambia esta nota a un día después'),/fecha concreta/);assert.equal(f.disk.writes,writes);
});

test('missing/ambiguous targets, cancellation and another account cannot silently mutate a note',async t=>{
 const f=await fixture(t),entry=await f.save();let writes=f.disk.writes;
 assert.match(await f.run('Cambia una nota a un día después'),/Qué nota/);assert.equal(f.disk.writes,writes);
 assert.match(await f.run('Cancela el cambio'),/descartad[oa]/);assert.equal(f.disk.writes,writes);
 assert.match(await f.run('Reprograma la nota Llamar a Nelson a las once'),/11:00.*23:00/);assert.equal(f.disk.writes,writes);
 assert.match(await f.run('Cancelar'),/descartad[oa]/);assert.equal(f.disk.writes,writes);
 await f.disk.setUser('someone-else');await assert.rejects(f.run('Cambia la nota Llamar a Nelson a un día después'),/cuenta/i);
 assert.equal((await f.disk.reopen()).find(x=>x.id===entry.id).note.schedule.dateISO,'2035-02-20');
});

test('interruption after reading but before commit prevents a write and account context revocation fails closed',async t=>{
 const controller=new AbortController();let interrupt=false;
 const f=await fixture(t,{onRead:()=>{if(interrupt)controller.abort();}});await f.save();const writes=f.disk.writes;
 interrupt=true;await assert.rejects(f.run('Cambia la nota Llamar a Nelson a un día después',controller.signal),/contexto|cuenta|interrumpida/);
 assert.equal(f.disk.writes,writes);f.disable();await assert.rejects(f.run('Cambia la nota Llamar a Nelson a mañana'),/cuenta|contexto/);
 assert.equal(f.disk.writes,writes);
});

test('Landing shopping commands use the existing active list and leave reservations/ordinary conversation to their real flow',async t=>{
 const f=await fixture(t);const entry=await f.open();
 assert.match(await f.run('Añade dos barras de pan a mi lista de compras'),/Lista actualizada/);
 const row=(await f.disk.reopen()).find(x=>x.id===entry.id),bread=row.note.shopping.items.find(x=>x.selected);assert.equal(bread.name,'Barra de pan');assert.equal(bread.quantity,2);
 const writes=f.disk.writes;
 for(const query of ['Hola, cuéntame un chiste','Reserva una mesa mañana a las diez','Cancela mi reserva de peluquería','Qué significa cambiar una nota'])assert.equal(await f.run(query),null);
 assert.equal(f.disk.writes,writes);
});


test('contextual GO requests direct listening once on presentation, without opening a second voice engine',async()=>{
 let received;
 const module=h.load('components/booking-assistant/CentralPersonalActions.tsx',{
  'react-native':{AppState:{currentState:'active'}},'./CentralAssistant':{CentralAssistant:p=>{received=p;return null;}},
  '@/lib/centralNoteActions':{centralNoteSession:()=>async()=> 'guardada'},'@/lib/centralShoppingActions':{centralShoppingSession:()=>async()=> 'guardada'},
 });
 const root=h.createRoot(h.document.createElement('div')),scope={userId:'own-account',context:'live:USER'},props={scope,target:{kind:'notes',id:'own-note',onSaved(){}},authorized:()=>true,handedness:'right',onClose(){}};
 try{await h.settle(()=>root.render(h.React.createElement(module.CentralPersonalActions,props)));const first=received.listenRequest;assert.equal(typeof first,'number');assert.ok(first>0);await h.settle(()=>root.render(h.React.createElement(module.CentralPersonalActions,{...props})));assert.equal(received.listenRequest,first);assert.equal(received.personal.title,'GO Notas');}finally{await h.settle(()=>root.unmount());}
});

test('note notices scroll with the form and can expand or close instead of covering inputs',async()=>{
 const ui=await h.editorFixture();
 try{
  await ui.run(()=>ui.hosts.get('note-title').onChangeText('Borrador conservado'));
  await ui.tap('note-security-info');
  const notice=ui.hosts.get('note-floating-notice');assert.ok(notice);assert.notEqual(notice.style.position,'absolute');
  assert.equal(ui.hosts.get('note-notice-details').accessibilityState.expanded,false);
  await ui.tap('note-notice-details');assert.equal(ui.hosts.get('note-notice-details').accessibilityState.expanded,true);
  await ui.tap('note-notice-close');assert.equal(ui.hosts.has('note-floating-notice'),false);
  assert.equal(ui.hosts.get('note-title').value,'Borrador conservado');
 }finally{await ui.close();}
});


test('a uniquely found note remains focused for a spoken pronoun and undo keeps the same record',async t=>{
 const f=await fixture(t),entry=await f.save();
 assert.match(await f.run('Muestra la nota Llamar a Nelson'),/Nelson/);
 assert.match(await f.run('Cámbiala a un día después manteniendo la misma hora'),/guardada/);
 assert.equal((await f.disk.reopen()).find(x=>x.id===entry.id).note.schedule.dateISO,'2035-02-21');
 assert.match(await f.run('Deshaz el último cambio'),/guardada/);
 const rows=await f.disk.reopen();assert.equal(rows.length,1);assert.equal(rows[0].id,entry.id);assert.equal(rows[0].note.schedule.dateISO,'2035-02-20');assert.equal(rows[0].note.schedule.time,'16:45');
 assert.equal([...f.disk.osRequests.values()].filter(x=>x.data.taskId===entry.id).length,1);
 assert.equal(await f.run('Cambia mi reserva de peluquería'),null);
});
