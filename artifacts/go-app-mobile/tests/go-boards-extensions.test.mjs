import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),zod=require('zod');
function load(file,imports={}){const c={exports:{},Date,Intl,Error,console,setTimeout,clearTimeout,AbortController,require:n=>{if(n in imports)return imports[n];throw Error(n);}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,c);return c.exports;}
const contract={...load('../../lib/api-zod/src/go-boards.ts',{zod}),...load('../../lib/api-zod/src/go-board-actions.ts',{zod}),...load('../../lib/api-zod/src/central-assistant.ts',{zod})};
const model=load('lib/goBoards.ts',{'@workspace/api-zod':contract});const {createBoardsStore}=load('lib/goBoardsStore.ts',{'@workspace/api-zod':contract,'./goBoards':model});
const exchange=load('lib/goBoardsExchange.ts',{'@workspace/api-zod':contract,'./goBoards':model}),{createBoardPreferences}=load('lib/goBoardPreferences.ts');
const uid='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',id=n=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const board=(n=1)=>model.newBoard(id(n),uid,'Proyecto '+n,id(n+100),'2026-11-29');const clone=v=>JSON.parse(JSON.stringify(v));
test('version inventory downloads only changed pages, including removals; pending conflict bases never become silently overwritten',async()=>{
 const disk=new Map(),remote=Array.from({length:50},(_,n)=>({...board(n+1),version:1})),calls=[];
 const store=createBoardsStore(uid,{getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v)},async(path,method,body)=>{
  assert.equal(path,'/sync');assert.equal(method,'POST');calls.push(clone(body));return remote.filter(d=>d.version>(body.known[d.id]||0)).slice(0,30).map(clone);
 },()=>true);
 await store.load();await store.loadCalendar();assert.equal(store.allCached().length,50);assert.equal(calls.length,2);
 await store.loadCalendar();assert.equal(calls.length,3);assert.equal(Object.keys(calls[2].known).length,50);
 remote[4]={...remote[4],version:2,name:'Cambio remoto',removed:true};await store.loadCalendar();assert.equal(store.cached(id(5)).name,'Cambio remoto');assert.equal(store.cached(id(5)).removed,true);
});
test('account preferences survive offline/restart and require a new voluntary choice after a concurrent remote change',async()=>{
 const disk=new Map();let remote=null,online=true;const storage={getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v)};
 const request=async(path,method='GET',body)=>{if(!online)throw Error('Offline');if(method==='GET')return remote?[clone(remote)]:[];
  assert.equal(body.revision,remote?.revision||0);remote={revision:body.revision+1,preferences:clone(body.preferences)};return clone(remote);};
 let prefs=createBoardPreferences(uid,storage,request,()=>true);await prefs.load();await prefs.choose({grid:true,archive:'all'});online=false;await assert.rejects(prefs.sync());
 prefs=createBoardPreferences(uid,storage,request,()=>true);assert.deepEqual(clone(await prefs.load()),{grid:true,archive:'all'});online=true;await prefs.sync();assert.equal(remote.revision,1);
 await prefs.choose({grid:false,archive:'false'});remote={revision:2,preferences:{grid:true,archive:'true'}};
 await assert.rejects(prefs.sync(),/otro dispositivo/);await assert.rejects(prefs.sync(),/otro dispositivo/);assert.equal(remote.preferences.archive,'true');
 await prefs.choose({grid:false,archive:'false'});await prefs.sync();assert.equal(remote.revision,3);assert.equal(remote.preferences.archive,'false');
 const second=createBoardPreferences(other,storage,async()=>[],()=>true);assert.deepEqual(clone(await second.load()),{grid:false,archive:'false'});
});
test('portable GO snapshots restore stable own IDs, exclude foreign private images and do not duplicate repeat imports',()=>{
 const b=board();b.cover=`go-board-media:${uid}/${b.id}/${id(800)}.jpeg`;
 let n=1000;const preview=exchange.previewBoardImport(exchange.exportBoards([b]),uid,[{...b,version:5}],()=>id(n++),'2026-11-29');assert.equal(preview.documents[0].version,5);assert.equal(preview.documents[0].id,b.id);assert.equal(preview.documents[0].cover,b.cover);
 const copied=exchange.previewBoardImport(exchange.exportBoards([b]),other,[],()=>id(n++),'2026-11-29');assert.equal(copied.documents[0].ownerUserId,other);assert.equal(copied.documents[0].cover,null);assert.notEqual(copied.documents[0].id,b.id);
 const again=exchange.previewBoardImport(exchange.exportBoards([b]),other,copied.documents,()=>id(n++),'2026-11-29');assert.equal(again.documents.length,0);assert.equal(again.reused.length,1);
 assert.throws(()=>contract.boardDocumentSchema.parse({...b,cover:`go-board-media:${other}/${b.id}/${id(800)}.jpeg`}),/imagen privada/);
});
test('selective local Trello import preserves columns, full descriptions/comments, source IDs, dates and omitted attachment report without network',()=>{
 const source={id:'source',name:'Plan',desc:'Descripción',lists:[{id:'col',name:'Pendientes',pos:1}],cards:[{id:'card',idList:'col',name:'Una idea',desc:'Instrucciones completas',due:'2026-12-02',attachments:[{url:'https://private.invalid/never-fetch'}],pos:1}],actions:[{id:'comment',type:'commentCard',data:{card:{id:'card'},text:'Comentario íntegro'},date:'2026-11-28T14:00:00Z'}]};
 let n=2000;const p=exchange.previewBoardImport(JSON.stringify(source),uid,[],()=>id(n++),'2026-11-29');const b=p.documents[0];
 assert.equal(b.cards[0].entry.time,'');assert.equal(b.cards[0].entry.dateISO,'2026-12-02');assert.equal(b.cards[0].entry.messages[0].text,'Comentario íntegro');assert.equal(b.cards[0].entry.detail,'Instrucciones completas');assert.equal(b.cards[0].calendarLinked,false);assert.ok(p.omitted.some(x=>/adjuntos/.test(x)));
 assert.equal(exchange.previewBoardImport(JSON.stringify(source),uid,[b],()=>id(n++),'2026-11-29').documents.length,0);
});
test('explicit task timezone is stable across devices; impossible and ambiguous DST hours fail without inventing midnight',()=>{
 assert.equal(new Date(contract.boardTaskInstant('2026-12-02','10:00','Europe/Madrid')).toISOString(),'2026-12-02T09:00:00.000Z');
 assert.equal(new Date(contract.boardTaskInstant('2026-12-02','10:00','America/New_York')).toISOString(),'2026-12-02T15:00:00.000Z');
 assert.throws(()=>contract.boardTaskInstant('2026-03-29','02:30','Europe/Madrid'),/no existe/);
 assert.throws(()=>contract.boardTaskInstant('2026-10-25','02:30','Europe/Madrid'),/se repite/);
 assert.throws(()=>contract.boardTaskInstant('2026-12-02','','Europe/Madrid'),/necesita fecha y hora/);
});
test('private reminder projection shares the native queue by ID, suppresses completed tasks, and never writes calendar records',()=>{
 const source=load('lib/goBoardReminderSource.ts');let active=true;
 const entry={...model.newBoardTask('one',uid,'Tarea privada'),boardId:id(1),reminders:[15],notificationsEnabled:true};
 const release=source.registerBoardReminderSource({owner:uid,active:()=>active,tasks:()=>[entry,{...entry,id:'foreign',ownerUserId:other}]});
 assert.equal(source.withBoardReminderTasks([entry]).length,1);assert.equal(source.withBoardReminderTasks([])[0].taskContext,'live:ADMIN');assert.equal(entry.taskContext,'ADMIN');
 entry.localResolutionStatus='done';assert.equal(source.withBoardReminderTasks([entry])[0].notificationsEnabled,false);
 active=false;assert.equal(source.withBoardReminderTasks([]).length,0);release();
});
test('central board writes require explicit review and consent; correction and cancellation cannot confirm a stale change',async()=>{
 const voice=load('lib/centralVoicePreferences.ts'),{CentralConversation}=load('lib/centralConversation.ts',{'@workspace/api-zod':contract,'./centralVoicePreferences':voice});
 const prepared={id:id(90),contextId:id(1),state:'prepared',summary:'Mover ficha a columna 2 posición 1',expiresAt:'2026-12-02T14:00:00Z',boardIds:[id(1)]};let confirmations=0,cancellations=0;
 const model=new CentralConversation(uid,{read:async()=>null,write:async()=>{},remove:async()=>{},respond:async()=>({answer:'Preparado',boardProposal:prepared}),confirmBoard:async()=>{confirmations++;return[{id:id(1),version:2}];},cancelBoard:async()=>{cancellations++;},speak(){},stop(){}});
 await model.restore();await assert.rejects(model.confirmBoardProposal());model.setConsent(true);await model.respond('Mover ficha');assert.equal(confirmations,0);await model.cancelBoardProposal();assert.equal(cancellations,1);assert.equal(model.boardProposal,null);
 await model.respond('Mover ficha');await model.confirmBoardProposal();assert.equal(confirmations,1);assert.equal(model.boardProposal,null);assert.match(model.notice,/guardado y verificado/);
 assert.equal(contract.centralConversationSchema.safeParse({consent:true,boardId:id(1),messages:[{role:'user',text:'Hola'}]}).success,false);
 assert.equal(contract.centralConversationSchema.safeParse({consent:true,boardId:id(1),boardContextConsent:true,messages:[{role:'user',text:'Hola'}]}).success,true);
});
test('an editor opened before a remote update cannot overwrite it; a version-only acknowledgement remains editable',async()=>{
 const disk=new Map(),remote=new Map();
 const api=async(path,method,body)=>{if(path==='/sync')return [...remote.values()].filter(d=>d.version>(body.known[d.id]||0)).map(clone);
  const saved={...clone(body),version:body.version+1};remote.set(saved.id,saved);return saved;};
 const store=createBoardsStore(uid,{getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v)},api,()=>true);
 await store.load();const initial=board();await store.save(initial);await store.sync();
 await store.save({...initial,name:'Mi edición'},true,initial);await store.sync();assert.equal(store.cached(initial.id).name,'Mi edición');
 const reviewed=clone(store.cached(initial.id)),draft={...reviewed,name:'Campo sin guardar'};
 remote.set(initial.id,{...reviewed,name:'Otro dispositivo',version:reviewed.version+1});await store.loadCalendar();
 await assert.rejects(store.save(draft,true,reviewed),/cambió mientras editabas/);assert.equal(store.cached(initial.id).name,'Otro dispositivo');assert.equal(draft.name,'Campo sin guardar');assert.equal(store.snapshot().pending,0);
});
test('photos are durably queued offline and a persisted upload receipt survives an API outage and restart',async()=>{
 const disk=new Map(),storage={getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v)};let online=false,saveFails=true,uploads=0;
 const api=async(path,method,body)=>{if(!online)throw Error('Offline');if(path==='/media'){uploads++;return {reference:`go-board-media:${uid}/${body.boardId}/${id(900)}.jpeg`};}
  if(saveFails)throw Error('Save unavailable');return {...clone(body),version:body.version+1};};
 let store=createBoardsStore(uid,storage,api,()=>true);await store.load();const b={...board(),cover:'data:image/jpeg;base64,YQ=='};await store.save(b);await store.sync();assert.equal(store.snapshot().pending,1);
 store=createBoardsStore(uid,storage,api,()=>true);await store.load();assert.equal(store.cached(b.id).cover,b.cover);online=true;await store.sync();assert.equal(uploads,1);assert.match(store.cached(b.id).cover,/^go-board-media:/);
 store=createBoardsStore(uid,storage,api,()=>true);await store.load();saveFails=false;await store.sync();assert.equal(uploads,1);assert.equal(store.snapshot().pending,0);assert.equal(store.cached(b.id).version,1);
 assert.equal([...disk.values()].some(v=>v.includes('file:///')),false);
});
test('soft-deleted boards can only be recovered through an explicitly reviewed snapshot, with a new revision',async()=>{
 const disk=new Map();let remote=null;
 const api=async(path,method,body)=>{if(method==='DELETE'){remote={...remote,removed:true,version:remote.version+1};return{deleted:true,document:clone(remote)};}
  remote={...clone(body),version:body.version+1};return clone(remote);};
 const store=createBoardsStore(uid,{getItem:async k=>disk.get(k)||null,setItem:async(k,v)=>disk.set(k,v)},api,()=>true);await store.load();await store.save(board());await store.sync();const snapshot=clone(store.snapshot().selected);
 await store.remove(snapshot);await store.sync();const removed=clone(store.cached(snapshot.id));await assert.rejects(store.save(snapshot),/eliminado/);
 await store.restore({...snapshot,version:removed.version},removed);await store.sync();assert.equal(store.cached(snapshot.id).removed,undefined);assert.equal(store.cached(snapshot.id).version,removed.version+1);
});
test('Calendar hides board tasks outside verified ADMIN and preserves the canonical completion state',()=>{
 let allowed=true;const entry={...model.newBoardTask('linked',uid,'Vinculada'),boardId:id(1),localResolutionStatus:'done'};
 const completion=load('lib/goActionCompletion.ts'),doc=completion.emptyCompletionDocument({userId:uid,context:'live:ADMIN'});
 const hook=load('hooks/useGoCalendarEntries.ts',{'./useActionCompletion':{useCompletionDocument:()=>({doc})},'@/lib/goActionCompletion':completion,
  react:{useState:()=>[uid,()=>{}],useEffect(){}},'@/lib/goTaskAccess':{getTaskUser:async()=>uid,isPersonalTask:()=>true,canReadBoardTask:()=>allowed},'@/lib/sessionEvents':{onSessionChanged:()=>()=>{}}});
 assert.equal(hook.useGoCalendarEntries([entry])[0].localResolutionStatus,'done');assert.equal(completion.ownedCompletionEntry(entry,doc.scope),true);
 assert.equal(completion.ownedCompletionEntry(entry,{userId:uid,context:'live:USER'}),false);assert.equal(completion.nextCompletionReminder(entry,doc,Date.now()),null);
 allowed=false;assert.equal(hook.useGoCalendarEntries([entry]).length,0);
});
test('Calendar completion uses the canonical board writer, rejects unreviewed or unauthorised contexts and never creates another task',async()=>{
 const actions=load('lib/goBoardTaskActions.ts');let count=0,active=true;const entry={...model.newBoardTask('linked',uid,'Misma identidad'),boardId:id(1)};
 const release=actions.registerBoardTaskWriter({owner:uid,active:()=>active,complete:async(e,status)=>{assert.equal(e.id,entry.id);assert.equal(status,'done');count++;}});
 await assert.rejects(actions.writeBoardCompletion({userId:uid,context:'live:USER'},entry,'done'),/ADMIN/);await actions.writeBoardCompletion({userId:uid,context:'live:ADMIN'},entry,'done');assert.equal(count,1);
 active=false;await assert.rejects(actions.writeBoardCompletion({userId:uid,context:'live:ADMIN'},entry,'done'),/ADMIN/);release();
});
