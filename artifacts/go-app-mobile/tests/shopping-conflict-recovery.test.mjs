import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';
const require=createRequire(import.meta.url),h=require('./helpers/unified-note-fixture.cjs');
const recovery=h.load('lib/shoppingRecovery.ts');
const copy=h.plain;
function remoteFixture(){
  let current={revision:0,lists:[],activeListId:null},writes=0,fail=false,writeGate=null;
  return {get current(){return copy(current);},set current(value){current=copy(value);},get writes(){return writes;},fail:value=>fail=value,gate:value=>writeGate=value,
    readShoppingRemote:async()=>copy(current),
    writeShoppingRemote:async(_scope,expected,lists,activeListId)=>{
      if(writeGate)await writeGate;if(fail)throw Error('Sin conexión');
      if(expected!==current.revision)throw Error('Conflicto de revisión');
      writes++;current=copy({revision:expected+1,lists,activeListId});return current.revision;
    }};
}
function loadSync(disk,model,remote){return h.load('lib/shoppingSync.ts',{
  '@react-native-async-storage/async-storage':disk.storage,'./goLogStore':disk.store,'./unifiedNotes':disk.model,
  './shoppingNote':model,'./shoppingRemoteStore':remote,'./shoppingRecovery':recovery});}
function loadApi(disk,model,sync){return h.load('lib/shoppingNoteStore.ts',{
  '@react-native-async-storage/async-storage':disk.storage,'./goTaskAccess':disk.access,'./goLogStore':disk.store,
  './unifiedNotes':disk.model,'./shoppingNote':model,'./shoppingSync':sync});}
async function pair(){
  const first=await shoppingFixture(),second=await h.diskFixture(),remote=remoteFixture();
  const row=await first.open(),milk=await first.add('Leche',{quantity:'1',notes:'Mantener presentación',brand:'Marca propia'}),bread=await first.add('Pan',{quantity:'1'});
  const a=loadSync(first.disk,first.model,remote),b=loadSync(second,first.model,remote);
  await a.syncShopping(first.disk.scope,first.disk.active);await b.syncShopping(second.scope,second.active);
  return {first,second,remote,a,b,row,milk,bread,api:loadApi(first.disk,first.model,a),other:loadApi(second,first.model,b),
    close(){first.disk.close();second.close();}};
}
async function localQuantity(pair,id,quantity){
  await pair.first.disk.store.updateGoLog(rows=>({entries:rows.map(row=>row.id===pair.row.id?{...row,note:{...row.note,revision:row.note.revision+1,operationId:'local-'+quantity,
    shopping:{...row.note.shopping,operations:[...row.note.shopping.operations,'local-'+quantity],items:row.note.shopping.items.map(item=>item.id===id?{...item,quantity,revision:item.revision+1}:item)}}}:row),result:null}));
}
async function conflict(pair){
  await localQuantity(pair,pair.milk.id,2);
  await pair.other.runShoppingOperation(pair.second.scope,pair.second.active,{type:'quantity',id:pair.milk.id,value:5,operationId:'remote-five'},pair.row.id);
  try{await pair.a.syncShopping(pair.first.disk.scope,pair.first.disk.active);}catch(error){assert.equal(error.code,'SHOPPING_SYNC_CONFLICT');return error.review;}
  throw Error('Expected review');
}
test('isolated devices combine independent product edits without changing identities or losing metadata',async()=>{
  const p=await pair();try{
    await localQuantity(p,p.milk.id,3);
    await p.other.runShoppingOperation(p.second.scope,p.second.active,{type:'quantity',id:p.bread.id,value:7,operationId:'remote-bread'},p.row.id);
    const localRevision=p.first.disk.rows[0].note.revision,remoteRevision=p.remote.current.lists[0].note.revision;
    await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);
    const saved=p.remote.current.lists.find(row=>row.id===p.row.id);
    assert.deepEqual(saved.note.shopping.items.map(item=>[item.id,item.quantity]),[[p.milk.id,3],[p.bread.id,7]]);
    assert.ok(saved.note.revision>localRevision&&saved.note.revision>remoteRevision);
    assert.equal(saved.note.shopping.items[0].brand,'Marca propia');assert.equal(saved.note.shopping.items[0].notes,'Mantener presentación');
    assert.ok(saved.note.shopping.operations.includes('local-3'));assert.ok(saved.note.shopping.operations.includes('remote-bread'));
    const archive=JSON.parse(await p.first.disk.storage.getItem(p.a.shoppingRecoveryKey(p.first.disk.scope)));
    assert.equal(archive.length,1);assert.equal(archive[0].value.review.local[0].note.shopping.items[0].quantity,3);
    assert.equal(archive[0].value.review.remote.lists[0].note.shopping.items[1].quantity,7);
    await p.b.syncShopping(p.second.scope,p.second.active);assert.deepEqual(copy(p.second.rows),copy(p.first.disk.rows));
  }finally{p.close();}
});
test('same product quantity requires an explicit value and archives both copies across restart',async()=>{
  const p=await pair();try{
    const review=await conflict(p),field=review.conflicts.find(field=>field.path.at(-1)==='quantity'),before=copy(p.first.disk.rows),writes=p.remote.writes;
    assert.ok(field);assert.equal(field.local,2);assert.equal(field.remote,5);assert.equal(field.base,1);
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,{}),/Elige una versión/);
    assert.equal(p.remote.writes,writes);assert.deepEqual(copy(p.first.disk.rows),before);
    await p.first.disk.reopen();const restarted=loadSync(p.first.disk,p.first.model,p.remote);
    await restarted.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,{[field.id]:'remote'});
    assert.equal(p.first.doc().items.find(item=>item.id===p.milk.id).quantity,5);
    assert.equal(p.first.doc().items.length,2);
    const archive=JSON.parse(await p.first.disk.storage.getItem(restarted.shoppingRecoveryKey(p.first.disk.scope)));
    assert.equal(archive.length,2);assert.equal(archive[0].value.review.local[0].note.shopping.items[0].quantity,2);
    assert.equal(archive[1].value.result[0].note.shopping.items[0].quantity,5);
    await p.b.syncShopping(p.second.scope,p.second.active);assert.equal(p.second.rows[0].note.shopping.items[0].quantity,5);
  }finally{p.close();}
});
test('review refuses newer server data, newer local data, failed backup and failed server acknowledgement',async()=>{
  const p=await pair();try{
    const review=await conflict(p),choices=Object.fromEntries(review.conflicts.map(field=>[field.id,'local']));
    const server=p.remote.current;server.revision++;server.lists[0].note.shopping.items[1].quantity=8;p.remote.current=server;
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,choices),/copias cambió/);
    assert.equal(p.first.doc().items[0].quantity,2);assert.equal(p.remote.current.lists[0].note.shopping.items[0].quantity,5);
    let next;try{await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);}catch(error){next=error.review;}
    const nextChoices=Object.fromEntries(next.conflicts.map(field=>[field.id,'local']));
    const raw=p.first.disk.storage.setItem;p.first.disk.storage.setItem=async(key,value)=>{if(key.endsWith(':recovery'))throw Error('Copia de seguridad bloqueada');return raw(key,value);};
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,next,nextChoices),/seguridad bloqueada/);
    p.first.disk.storage.setItem=raw;
    const read=p.first.disk.storage.getItem;p.first.disk.storage.getItem=async key=>{const value=await read(key);if(key.endsWith(':recovery')&&value){const records=JSON.parse(value);if(records.length>1)return JSON.stringify(records.slice(-1));}return value;};
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,next,nextChoices),/copia completa/);
    assert.equal(p.remote.current.lists[0].note.shopping.items[0].quantity,5);p.first.disk.storage.getItem=read;p.remote.fail(true);
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,next,nextChoices),/Sin conexión/);
    assert.equal(p.first.doc().items[0].quantity,2);assert.equal(p.remote.current.lists[0].note.shopping.items[0].quantity,5);
    p.remote.fail(false);await localQuantity(p,p.milk.id,4);
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,next,nextChoices),/copias cambió/);
    assert.equal(p.first.doc().items[0].quantity,4);
  }finally{p.close();}
});
test('without a common baseline, complete copies remain intact and incompatible fields require review',async()=>{
  const p=await pair();try{
    await p.first.disk.storage.removeItem(p.api.shoppingNoteId(p.first.disk.scope)+':supabase_sync');
    await localQuantity(p,p.milk.id,9);
    let review;try{await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);}catch(error){review=error.review;}
    assert.equal(review.baseline,null);assert.equal(review.conflicts.length,1);assert.deepEqual(Array.from(review.conflicts[0].path),['note','shopping','items',p.milk.id,'quantity']);
    assert.equal(review.conflicts[0].base,undefined);assert.equal(review.conflicts[0].local,9);assert.equal(review.conflicts[0].remote,1);
    assert.equal(review.local[0].note.shopping.items[0].quantity,9);assert.equal(review.remote.lists[0].note.shopping.items[0].quantity,1);
    assert.equal(p.remote.current.lists[0].id,p.row.id);assert.equal(p.first.doc().items.length,2);
  }finally{p.close();}
});
test('Compras keeps the approved orbits and navigation; reviewing quantities is optional and returns to the same screen',async()=>{
  const p=await pair();let ui;try{
    const review=await conflict(p),field=review.conflicts.find(field=>field.path.at(-1)==='quantity');
    p.first.api=()=>p.api;ui=await shoppingUI(p.first,{startList:false});
    assert.ok(ui.hosts.has('shopping-seven-orbits'));assert.ok(ui.hosts.has('shopping-search-open'));assert.ok(ui.hosts.has('shopping-manage-lists'));assert.ok(ui.hosts.has('shopping-list'));
    assert.equal(ui.hosts.has('shopping-conflict-review'),false);assert.equal(p.first.doc().items[0].quantity,2);assert.equal(p.remote.current.lists[0].note.shopping.items[0].quantity,5);
    await ui.tap('shopping-conflict-open-orbit');assert.ok(ui.hosts.has('shopping-conflict-review'));assert.match(ui.container.textContent,/Leche · Cantidad/);assert.match(ui.container.textContent,/Este dispositivo: 2/);assert.match(ui.container.textContent,/Otro dispositivo: 5/);
    assert.equal(ui.hosts.get('shopping-conflict-apply').disabled,true);
    await ui.tap('shopping-conflict-back');assert.equal(ui.hosts.has('shopping-conflict-review'),false);assert.ok(ui.hosts.has('shopping-seven-orbits'));
    await ui.tap('shopping-conflict-open-orbit');const index=review.conflicts.findIndex(value=>value.id===field.id);await ui.tap('shopping-conflict-'+index+'-remote');
    const before=p.remote.writes;await ui.run(()=>{const apply=ui.hosts.get('shopping-conflict-apply');apply.onPress();apply.onPress();});await ui.idle();
    assert.equal(p.first.doc().items[0].quantity,5);assert.equal(p.remote.writes,before+1);
    assert.equal(ui.hosts.has('shopping-conflict-review'),false);assert.ok(ui.hosts.has('shopping-seven-orbits'),'confirmation does not redirect away from the original Landing');
    await ui.tap('shopping-list');assert.ok(ui.hosts.has('shopping-item-'+p.milk.id));
    await ui.tap('shopping-more');await ui.tap('shopping-recovery-copies');
    const copies=JSON.parse(ui.calls.find(call=>call[0]==='share')[1].message);
    assert.equal(copies[0].value.review.local[0].note.shopping.items[0].quantity,2);assert.equal(copies[0].value.review.remote.lists[0].note.shopping.items[0].quantity,5);
  }finally{await ui?.close();p.close();}
});

test('same-instance mutations are serialized through acknowledgement and keep independent quantities',async()=>{
  const p=await pair();try{
    await Promise.all([[p.milk.id,4],[p.bread.id,6]].map(([id,value],index)=>p.api.runShoppingOperation(p.first.disk.scope,p.first.disk.active,{type:'quantity',id,value,operationId:'parallel-'+index},p.row.id)));
    assert.deepEqual(p.remote.current.lists[0].note.shopping.items.map(item=>item.quantity),[4,6]);
    assert.deepEqual(p.first.doc().items.map(item=>item.quantity),[4,6]);
  }finally{p.close();}
});

test('a remote missing list cannot erase its local identity or products',async()=>{
  const p=await pair();try{
    const remote=p.remote.current;remote.revision++;remote.lists=[];remote.activeListId=null;p.remote.current=remote;
    let review;try{await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);}catch(error){review=error.review;}
    const field=review.conflicts[0];
    await assert.rejects(()=>p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,{[field.id]:'remote'}),/no se eliminará/);
    await p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,{[field.id]:'local'});
    assert.equal(p.remote.current.lists[0].id,p.row.id);assert.equal(p.first.doc().items.length,2);
  }finally{p.close();}
});
test('a local edit made while the sync marker is read is merged from the latest queued log',async()=>{
  const p=await pair();try{
    await p.other.runShoppingOperation(p.second.scope,p.second.active,{type:'quantity',id:p.bread.id,value:8,operationId:'later-bread'},p.row.id);
    let release,started;const held=new Promise(resolve=>release=resolve),seen=new Promise(resolve=>started=resolve),read=p.first.disk.storage.getItem;
    p.first.disk.storage.getItem=async key=>{
      const value=await read(key);if(key.endsWith(':supabase_sync')){started();await held;}return value;
    };
    const pending=p.a.syncShopping(p.first.disk.scope,p.first.disk.active);
    await seen;await localQuantity(p,p.milk.id,6);release();await pending;p.first.disk.storage.getItem=read;
    assert.deepEqual(p.first.doc().items.map(item=>item.quantity),[6,8]);
    assert.deepEqual(p.remote.current.lists[0].note.shopping.items.map(item=>item.quantity),[6,8]);
  }finally{p.close();}
});

test('list refresh keeps Mis listas usable and exposes a separate voluntary review',async()=>{
  const p=await pair();let ui;try{
    p.first.api=()=>p.api;ui=await shoppingUI(p.first,{startList:false});
    await ui.run(()=>conflict(p));await ui.tap('shopping-manage-lists');await ui.idle();
    assert.ok(ui.hosts.has('shopping-lists-content'));assert.equal(ui.hosts.has('shopping-conflict-review'),false);
    await ui.tap('shopping-conflict-open-lists');assert.ok(ui.hosts.has('shopping-conflict-review'));assert.match(ui.container.textContent,/Este dispositivo: 2/);assert.match(ui.container.textContent,/Otro dispositivo: 5/);
    await ui.tap('shopping-conflict-back');assert.ok(ui.hosts.has('shopping-lists-content'));
    await p.first.disk.setUser('another-user');await assert.rejects(()=>p.api.shoppingRecoveryCopies(p.first.disk.scope,p.first.disk.active),/cuenta|usuario|sesión/i);
  }finally{await ui?.close();p.close();}
});

test('no baseline preserves both devices disjoint products and metadata after an explicit quantity choice',async()=>{
  const p=await pair();try{
    const localProduct=await p.first.add('Producto local A',{quantity:'3',notes:'Detalle local A',brand:'Marca A'});
    await localQuantity(p,p.milk.id,2);
    const draft={...p.first.model.shoppingEditor(),name:'Producto remoto B',category:p.bread.category,quantity:'7',notes:'Detalle remoto B',brand:'Marca B'};
    await p.other.runShoppingOperation(p.second.scope,p.second.active,{type:'saveItem',draft,operationId:'remote-product-b'},p.row.id);
    await p.other.runShoppingOperation(p.second.scope,p.second.active,{type:'quantity',id:p.milk.id,value:5,operationId:'remote-milk-five'},p.row.id);
    await p.first.disk.store.updateGoLog(rows=>({entries:rows.map(row=>row.id===p.row.id?{...row,localMetadata:{source:'local',keep:'A'}}:row),result:null}));
    const remote=p.remote.current;remote.revision++;remote.lists.find(row=>row.id===p.row.id).remoteMetadata={source:'remote',keep:'B'};p.remote.current=remote;
    await p.first.disk.storage.removeItem(p.api.shoppingNoteId(p.first.disk.scope)+':supabase_sync');
    const originalLocal=copy(p.first.disk.rows),originalRemote=p.remote.current,writes=p.remote.writes;
    let review;try{await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);}catch(error){assert.equal(error.code,'SHOPPING_SYNC_CONFLICT');review=error.review;}
    assert.equal(review.baseline,null);assert.equal(review.conflicts.length,1);
    const field=review.conflicts[0];assert.deepEqual(Array.from(field.path),['note','shopping','items',p.milk.id,'quantity']);assert.equal(field.local,2);assert.equal(field.remote,5);assert.equal(field.base,undefined);
    assert.deepEqual(copy(p.first.disk.rows),originalLocal);assert.deepEqual(p.remote.current,originalRemote);assert.equal(p.remote.writes,writes);
    await p.a.applyShoppingRecovery(p.first.disk.scope,p.first.disk.active,review,{[field.id]:'remote'});
    const saved=p.remote.current.lists.find(row=>row.id===p.row.id),items=saved.note.shopping.items;
    assert.equal(saved.id,p.row.id);assert.equal(p.remote.current.activeListId,p.row.id);assert.equal(items.length,4);
    assert.equal(items.find(item=>item.id===p.milk.id).quantity,5,'choose exactly five, never add two and five');
    for(const [id,quantity,brand,notes] of [[localProduct.id,3,'Marca A','Detalle local A'],[draft.id,7,'Marca B','Detalle remoto B']]){
      const item=items.find(item=>item.id===id);assert.ok(item,'independent product remains in the active result');assert.equal(item.quantity,quantity);assert.equal(item.brand,brand);assert.equal(item.notes,notes);assert.equal(item.selected,true);
    }
    assert.equal(items.find(item=>item.id===p.bread.id).quantity,1);assert.equal(items.find(item=>item.id===p.milk.id).brand,'Marca propia');
    assert.deepEqual(saved.localMetadata,{source:'local',keep:'A'});assert.deepEqual(saved.remoteMetadata,{source:'remote',keep:'B'});
    assert.deepEqual(copy(p.first.doc().items),copy(items));
    const archive=JSON.parse(await p.first.disk.storage.getItem(p.a.shoppingRecoveryKey(p.first.disk.scope)));
    assert.equal(archive.length,2);
    for(const checkpoint of archive){assert.deepEqual(checkpoint.value.review.local,originalLocal);assert.deepEqual(checkpoint.value.review.remote,originalRemote);assert.equal(checkpoint.value.review.baseline,null);}
    assert.equal(archive[1].value.result[0].note.shopping.items.length,4);assert.equal(archive[1].value.result[0].id,p.row.id);
  }finally{p.close();}
});

test('no-baseline arrays without safe IDs remain explicit conflicts while one-sided fields survive',()=>{
  const local=[{id:'canonical-list',localOnly:{unknown:'preserved'},note:{title:'Compra',shopping:{items:[{id:'same',name:'Leche',quantity:2},{id:'a',name:'Local A',quantity:3}],operations:['op-a'],categoryOrder:['food','home']}}}];
  const remote={revision:4,activeListId:'canonical-list',lists:[{id:'canonical-list',remoteOnly:{unknown:'also preserved'},note:{title:'Compra',shopping:{items:[{id:'same',name:'Leche',quantity:5},{id:'b',name:'Remoto B',quantity:7}],operations:['op-b'],categoryOrder:['home','food']}}}]};
  const originalLocal=copy(local),originalRemote=copy(remote),review=recovery.buildShoppingRecovery(local,remote,null,'canonical-list');
  assert.equal(review.conflicts.length,2);assert.ok(review.conflicts.every(field=>field.path.length>0));
  const quantity=review.conflicts.find(field=>field.path.at(-1)==='quantity'),order=review.conflicts.find(field=>field.path.at(-1)==='categoryOrder');assert.ok(quantity);assert.ok(order);
  assert.throws(()=>recovery.resolveShoppingRecovery(review,{[quantity.id]:'remote'}),/Elige una versión/);
  const result=recovery.resolveShoppingRecovery(review,{[quantity.id]:'remote',[order.id]:'local'})[0];
  assert.equal(result.id,'canonical-list');assert.deepEqual(Array.from(result.note.shopping.items).map(item=>[item.id,item.quantity]),[['same',5],['b',7],['a',3]]);
  assert.deepEqual(copy(result.note.shopping.categoryOrder),['food','home']);assert.deepEqual(copy(result.note.shopping.operations),['op-b','op-a']);
  assert.deepEqual(copy(result.localOnly),{unknown:'preserved'});assert.deepEqual(copy(result.remoteOnly),{unknown:'also preserved'});
  assert.deepEqual(local,originalLocal);assert.deepEqual(remote,originalRemote);
});

test('technical creation/update/catalog stamps reconcile internally, retaining exact originals without a choice',async()=>{
  const p=await pair();let ui;try{
    const base=copy(p.first.disk.rows[0]),local=copy(base),remote=copy(base);
    local.createdAt=1700000000100;remote.createdAt=1700000000200;local.updatedAt=1700000000300;remote.updatedAt=1700000000400;
    local.note.shopping.items[0].catalogStamp=1700000000500;remote.note.shopping.items[0].catalogStamp=1700000000600;
    await p.first.disk.store.updateGoLog(rows=>({entries:rows.map(row=>row.id===base.id?local:row),result:null}));
    const snapshot=p.remote.current;snapshot.revision++;snapshot.lists=[remote];p.remote.current=snapshot;
    const merged=recovery.buildShoppingRecovery([local],snapshot,null,base.id);
    assert.equal(merged.conflicts.length,0);assert.equal(merged.merged[0].createdAt,local.createdAt);assert.equal(merged.merged[0].updatedAt,remote.updatedAt);
    assert.equal(merged.merged[0].note.shopping.items[0].catalogStamp,remote.note.shopping.items[0].catalogStamp);
    await p.a.syncShopping(p.first.disk.scope,p.first.disk.active);
    const copies=await p.api.shoppingRecoveryCopies(p.first.disk.scope,p.first.disk.active);
    assert.deepEqual(copy(copies[0].value.review.local),[local]);assert.deepEqual(copy(copies[0].value.review.remote),snapshot);
    p.first.api=()=>p.api;ui=await shoppingUI(p.first,{startList:false});assert.ok(ui.hosts.has('shopping-seven-orbits'));assert.equal(ui.hosts.has('shopping-conflict-review'),false);
    assert.doesNotMatch(ui.container.textContent,/createdAt|updatedAt|catalogStamp|170000000/);
    await p.b.syncShopping(p.second.scope,p.second.active);assert.deepEqual(copy(p.second.rows),copy(p.first.disk.rows));
  }finally{await ui?.close();p.close();}
});

test('a conflicted view is read-only and cannot bypass the guarded write path, even after reopening',async()=>{
  const p=await pair();let ui;try{
    await conflict(p);const local=copy(p.first.disk.rows),remote=p.remote.current,writes=p.remote.writes;
    const view=await p.api.openShoppingView(p.first.disk.scope,p.first.disk.active);assert.ok(view.recovery);assert.equal(view.entry.id,p.row.id);assert.equal(view.entry.note.shopping.items[0].quantity,2);
    assert.deepEqual(copy(p.first.disk.rows),local);assert.deepEqual(p.remote.current,remote);assert.equal(p.remote.writes,writes);
    await assert.rejects(()=>p.api.runShoppingOperation(p.first.disk.scope,p.first.disk.active,{type:'quantity',id:p.milk.id,value:99,operationId:'must-not-write'},p.row.id),error=>error.code==='SHOPPING_SYNC_CONFLICT');
    assert.deepEqual(copy(p.first.disk.rows),local);assert.deepEqual(p.remote.current,remote);
    await p.first.disk.reopen();const restarted=loadSync(p.first.disk,p.first.model,p.remote),api=loadApi(p.first.disk,p.first.model,restarted);p.first.api=()=>api;
    ui=await shoppingUI(p.first,{startList:false,width:375});assert.ok(ui.hosts.has('shopping-seven-orbits'));
    await ui.tap('shopping-list');assert.ok(ui.hosts.has('shopping-item-'+p.milk.id));assert.equal(ui.hosts.has('shopping-conflict-review'),false);
    await ui.tap('shopping-conflict-open-list');assert.ok(ui.hosts.has('shopping-conflict-review'));await ui.tap('shopping-conflict-back');assert.ok(ui.hosts.has('shopping-item-'+p.milk.id));
    const archive=await api.shoppingRecoveryCopies(p.first.disk.scope,p.first.disk.active);assert.ok(archive.length);assert.deepEqual(copy(archive[0].value.review.local),local);assert.deepEqual(copy(archive[0].value.review.remote),remote);
    assert.equal(p.remote.writes,writes);
  }finally{await ui?.close();p.close();}
});

test('only human-readable labels and values are presented, without technical field names or raw JSON',()=>{
  const review={local:[{id:'one',note:{title:'Compra',shopping:{items:[]}}}],remote:{lists:[]}};
  assert.equal(recovery.shoppingConflictLabel(review,{listId:'one',path:['note','unknownTechnicalProperty']}),'Compra · Detalle pendiente');
  assert.equal(recovery.shoppingRecoveryValue({createdAt:1700000000000,revision:99,operationId:'private-id'}),'Información conservada');
  assert.equal(recovery.shoppingRecoveryValue(1700000000000),'Información conservada');
});

test('catalog browsing, pending quantities and the original bottom navigation remain available during a real conflict',async()=>{
  const p=await pair();let ui;try{
    await conflict(p);p.first.api=()=>p.api;ui=await shoppingUI(p.first,{startList:false,width:375,handedness:'left'});
    await ui.tap('shopping-orbit-bakery-hit');const group=[...ui.hosts].find(([id,p])=>id.startsWith('shopping-subgroup-')&&p.accessibilityLabel==='Panadería y repostería');await ui.tap(group[0]);
    const row='shopping-catalog-bakery-Pan común';assert.ok(ui.hosts.has(row));await ui.tap(row);await ui.tap(row+'-plus');
    assert.equal(ui.hosts.get(row+'-quantity-value').children,2);const before=p.remote.current,writes=p.remote.writes;
    await ui.tap('shopping-catalog-save');assert.ok(ui.hosts.has(row));assert.equal(ui.hosts.get(row+'-quantity-value').children,2,'a rejected save preserves pending selection');
    assert.deepEqual(p.remote.current,before);assert.equal(p.remote.writes,writes);assert.doesNotMatch(ui.container.textContent,/createdAt|catalogStamp|operationId/);assert.equal(ui.hosts.has('shopping-conflict-review'),false);
  }finally{await ui?.close();p.close();}
});

test('the non-blocking read still rejects a changed identity or inactive scope',async()=>{
  const p=await pair();try{
    await conflict(p);await assert.rejects(()=>p.api.openShoppingView(p.first.disk.scope,()=>false),/cuenta|contexto|cambiado/i);
    await p.first.disk.setUser('different-owner');await assert.rejects(()=>p.api.openShoppingView(p.first.disk.scope,p.first.disk.active),/cuenta|usuario|sesión/i);
  }finally{p.close();}
});
