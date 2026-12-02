import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { shoppingFixture, shoppingUI } from './helpers/shopping-fixture.mjs';

const require = createRequire(import.meta.url);
const { build } = require('../../api-server/node_modules/esbuild');
const h = require('./helpers/unified-note-fixture.cjs');
const bundle = await build({ entryPoints:['../../lib/api-zod/src/index.ts'], bundle:true, format:'esm', platform:'node', write:false });
const contract = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

test('GO Notas preserves the note and calendar identity and reconciles the native reminder', async t => {
  const f = await h.diskFixture();
  t.after(() => f.close());
  const booking = {localToday:()=>'2035-02-01',assistantApi:()=>assert.fail('provider called')};
  const reminders = h.load('lib/goTaskReminders.ts', {'@workspace/api-zod':contract,'./goLogBridge':{},'./goTaskAccess':f.access});
  const preparation = h.load('lib/goNotePreparation.ts', {'@workspace/api-zod':contract,'./bookingAssistant':booking,
    './goPersonalActions':{interpretGoActions:(text,context,ai)=>{
      assert.equal(ai,false);
      return contract.parseGoPlan(text,context,booking.localToday());
    }},'./goTaskReminders':reminders,'./unifiedNotes':f.model});
  const {centralNoteSession} = h.load('lib/centralNoteActions.ts', {'@workspace/api-zod':contract,
    './bookingAssistant':booking,'./goTaskAccess':f.access,'./goLogStore':{readGoLog:()=>f.store.readGoLog()},
    './goNotePreparation':preparation,'./unifiedNoteStore':{saveUnifiedNote:(...args)=>f.api().saveUnifiedNote(...args)},'./unifiedNotes':f.model});
  const run = centralNoteSession(f.scope,f.active);
  assert.match(await run('Apunta llamar a Miguel mañana a las diez y avísame media hora antes'), /10:00.*22:00/);
  assert.equal(f.rows.length,0);
  await run('10:00');
  const [created] = await f.reopen();
  assert.match(created.note.content,/llamar a Miguel mañana a las diez/);
  assert.equal(created.note.schedule.dateISO,'2035-02-02');
  assert.equal(created.note.schedule.time,'10:00');
  assert.equal([...f.osRequests.values()].find(record=>record.data.taskId===created.id)?.data.minutes,30);

  const edit = centralNoteSession(f.scope,f.active,created.id);
  await edit('Reprograma para pasado mañana a las once de la mañana');
  assert.equal(f.rows[0].id,created.id);
  assert.equal(f.rows[0].note.schedule.dateISO,'2035-02-03');
  assert.equal([...f.osRequests.values()].filter(record=>record.data.taskId===created.id).length,1);
  await edit('Archiva la nota');
  assert.equal(f.model.noteEntryDestination(f.rows[0]),'archive');
  await edit('Mueve la nota a pendientes');
  assert.equal(f.model.noteEntryDestination(f.rows[0]),'pending');
  await edit('Edita el contenido a Confirmar con Miguel');
  assert.equal(f.rows[0].note.content,'Confirmar con Miguel');
  await edit('Deshacer');
  assert.equal(f.rows[0].note.content,created.note.content);
  assert.match(await run('Busca Miguel'),/Miguel/i);
  assert.equal((await f.reopen()).length,1);

  f.failWrite(true);
  await assert.rejects(run('Apunta una nota de prueba'));
  f.failWrite(false);
  await run('Apunta una nota de prueba');
  assert.equal((await f.reopen()).length,2);
  await f.setUser('other-user');
  await assert.rejects(run('Busca Miguel'));
});

test('GO Compras uses catalogue, list-scoped quantities and a repeat-safe canonical write', async t => {
  const f = await shoppingFixture();
  t.after(()=>f.disk.close());
  let entry = await f.open();
  const taxonomy = h.load('lib/shoppingTaxonomy.ts',{'./shoppingNote':f.model});
  const catalog = h.load('lib/shoppingCatalog.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
  const experience = h.load('lib/shoppingExperience.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
  const {centralShoppingSession} = h.load('lib/centralShoppingActions.ts',{'./shoppingNote':f.model,
    './shoppingCatalog':catalog,'./shoppingTaxonomy':taxonomy,'./shoppingExperience':experience});
  let loseReply = false;
  const run = centralShoppingSession(()=>entry,async command=>{
    entry = await f.api().runShoppingOperation(f.disk.scope,f.disk.active,command,entry.id);
    if(loseReply){loseReply=false;throw Error('Respuesta local interrumpida');}
    return entry;
  });
  const selected = name=>f.doc().items.find(item=>item.selected&&item.name===name);
  assert.match(await run('Apunta una barra de pan, dos botes de tomate y un litro de leche'),/Tomate triturado/);
  assert.match(await run('tomate triturado'),/Leche entera/);
  assert.equal(f.doc().items.length,0);
  assert.match(await run('leche entera'),/Lista actualizada/);
  assert.equal(selected('Barra de pan').quantity,1);
  assert.equal(selected('Tomate triturado').quantity,2);
  assert.equal(selected('Leche entera').unit,'litros');
  assert.equal(selected('Leche entera').quantity,1);
  assert.equal(entry.note.shopping.operations.length,1);
  await run('Pon leche entera a 4 litros');
  loseReply=true;
  await assert.rejects(run('Añade 2 litros de leche entera'),/interrumpida/);
  await run('Añade 2 litros de leche entera');
  assert.equal(selected('Leche entera').quantity,6);
  await run('Marca como comprado leche entera');
  assert.equal(selected('Leche entera').bought,true);
  assert.match(await run('Apunta yogur probiótico de coco azul'),/Otros/);
  const custom = selected('yogur probiótico de coco azul');
  assert.equal(custom.category,'dairy');
  assert.equal(custom.customCatalog,true);
  assert.equal((await f.disk.reopen()).find(row=>row.id===entry.id).note.shopping.items.length,4);

  const other = {userId:'other-user',context:f.disk.scope.context};
  await f.disk.setUser(other.userId);
  const otherEntry = await f.open(other,()=>true);
  assert.notEqual(otherEntry.id,entry.id);
  await assert.rejects(run('Añade una barra de pan'));
  assert.equal(otherEntry.note.shopping.items.length,0);
  assert.equal(selected('Barra de pan').quantity,1);
});

test('contextual GO buttons pass the open note and list to the shared assistant', async t => {
  const f = await shoppingFixture();
  t.after(()=>f.disk.close());
  const note = f.disk.model.buildNoteEntry(f.disk.draft(),f.disk.scope);
  const editor = await h.editorFixture({scope:f.disk.scope,initial:note});
  t.after(()=>editor.close());
  let noteTarget;
  await editor.render({presentCentralActions:id=>{noteTarget=id;return null;}});
  await editor.tap('note-microphone');
  assert.equal(noteTarget,note.id);

  const ui = await shoppingUI(f);
  t.after(()=>ui.close());
  const entry = await f.open();
  let selectedList;
  await ui.render({presentCentralActions:(id,read)=>{selectedList=[id,read()?.id];return null;}});
  await ui.tap('shopping-go');
  assert.deepEqual(selectedList,[entry.id,entry.id]);
});
