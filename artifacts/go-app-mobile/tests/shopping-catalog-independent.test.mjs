import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';

const require=createRequire(import.meta.url),h=require('./helpers/unified-note-fixture.cjs');
const recovery=h.load('lib/shoppingRecovery.ts'),copy=h.plain;
const categoryIds=['produce','protein','drinks','bakery','dairy','pantry','care','home'];
const pan='shopping-catalog-bakery-Pan común';
const shoppingKey=scope=>'shopping_note:'+encodeURIComponent(scope.userId)+':'+encodeURIComponent(scope.context);

/** Use the actual HTTP adapter, with an in-memory server enforcing owner/context and revision guards. */
function remoteFixture(scope,initial){
  let current=copy(initial),reads=0,puts=0;
  const response=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>copy(body)});
  const transport={
    getAuthApiBase:()=> 'https://shopping.fixture',
    fetchWithAuth:async(url,options={},verified,owner)=>{
      assert.equal(owner,scope.userId);assert.equal(verified,true);
      const endpoint=new URL(url),method=options.method??'GET';
      assert.equal(endpoint.pathname,'/supabase/shopping');
      if(method==='GET'){
        assert.equal(endpoint.searchParams.get('context'),scope.context);reads++;return response(200,current);
      }
      assert.equal(method,'PUT');puts++;
      const input=JSON.parse(options.body);assert.equal(input.context,scope.context);
      if(input.expectedRevision!==current.revision)return response(409,{error:'Conflicto de revisión'});
      assert.ok(Array.isArray(input.lists));assert.equal(new Set(input.lists.map(row=>row.id)).size,input.lists.length);
      assert.ok(input.lists.every(row=>row.ownerUserId===scope.userId&&(row.taskContext??row.actionContext??'live:USER')===scope.context));
      current=copy({revision:current.revision+1,lists:input.lists,activeListId:input.activeListId});
      return response(200,{revision:current.revision});
    }
  };
  return {api:h.load('lib/shoppingRemoteStore.ts',{'./authSession':transport}),
    get current(){return copy(current);},get reads(){return reads;},get puts(){return puts;}};
}
function observe(disk){
  const events=[],set=disk.storage.setItem,remove=disk.storage.removeItem;
  disk.storage.setItem=async(key,value)=>{events.push('set:'+key);return set(key,value);};
  disk.storage.removeItem=async key=>{events.push('remove:'+key);return remove(key);};
  const store={...disk.store,updateGoLog:(...args)=>{events.push('updateGoLog');return disk.store.updateGoLog(...args);}};
  return {events,store};
}
function loadApi(disk,model,remote,observer){
  const sync=h.load('lib/shoppingSync.ts',{
    '@react-native-async-storage/async-storage':disk.storage,'./goLogStore':observer.store,
    './unifiedNotes':disk.model,'./shoppingNote':model,'./shoppingRemoteStore':remote.api,'./shoppingRecovery':recovery});
  const api=h.load('lib/shoppingNoteStore.ts',{
    '@react-native-async-storage/async-storage':disk.storage,'./goTaskAccess':disk.access,'./goLogStore':observer.store,
    './unifiedNotes':disk.model,'./shoppingNote':model,'./shoppingSync':sync});
  const run=api.runShoppingOperation;
  api.runShoppingOperation=(...args)=>{observer.events.push('runShoppingOperation');return run(...args);};
  return {api,sync};
}
function originalList(f){
  const scope=f.disk.scope,id=shoppingKey(scope);
  const row=f.disk.model.buildNoteEntry({...f.disk.model.noteDraft(),id,title:'COMPRAS',content:'Lista original de prueba',destination:'pending'},scope);
  row.note.shopping=f.model.applyShoppingOperation(f.model.emptyShopping(),{type:'saveItem',operationId:'fixture-product',
    draft:{...f.model.shoppingEditor(),id:'fixture-milk',name:'Leche original',category:'dairy',quantity:'4',notes:'No perder',brand:'Marca de prueba',favorite:true,customCatalog:true,
      store:'Tienda de prueba',price:'2.40',observedOn:'2026-01-02'}});
  // Synthetic history/draft values verify preservation; they do not date any real deletion.
  row.note.shopping.purchases=[{id:'fixture-purchase',date:'2026-01-02',store:'Tienda de prueba',items:copy(row.note.shopping.items)}];
  row.note.shopping.pendingEditor={...f.model.shoppingEditor(),id:'fixture-draft',name:'Borrador original',quantity:'2,'};
  row.fixtureMetadata={source:'original-copy',untouched:true};
  return row;
}
const scenarios=[
  {name:'deleted destination with another live list',kind:'deleted',empty:false,firstEntry:false,secondEntry:false},
  {name:'rejected destination even with deleted false',kind:'rejected',empty:false,firstEntry:false,secondEntry:false},
  {name:'valid empty list remains the exact writable destination',kind:'empty',empty:true,firstEntry:true,secondEntry:true},
  {name:'no lists does not manufacture COMPRAS',kind:'none',empty:false,firstEntry:false,secondEntry:false},
  {name:'no lists with orphaned active pointer keeps the pointer',kind:'orphan-empty',empty:false,firstEntry:false,secondEntry:false},
  {name:'orphaned pointer never falls back to another live list',kind:'orphan-live',empty:false,firstEntry:false,secondEntry:false},
  {name:'local deleted and remote alive without baseline remain unresolved',kind:'deleted-conflict',empty:false,firstEntry:false,secondEntry:true},
  {name:'local alive and remote rejected without baseline do not authorize a projected destination',kind:'status-conflict',empty:false,firstEntry:false,secondEntry:false},
];
async function setup(scenario){
  const first=await shoppingFixture(),second=await h.diskFixture();
  const original=originalList(first),id=original.id;
  let local=[copy(original)],server=[copy(original)],secondRows,active=id,baseline=true;
  if(scenario.kind==='deleted'){
    local[0].deleted=true;server[0].deleted=true;
    const other=copy(original);other.id='fixture-other-list';other.note.title='Otra lista viva';other.notes=other.note.title;
    local.push(copy(other));server.push(copy(other));
  }else if(scenario.kind==='rejected'){
    local[0].deleted=false;local[0].estado='rechazado';server=copy(local);
  }else if(scenario.kind==='empty'){
    local[0].note.shopping=first.model.emptyShopping();server=copy(local);
  }else if(['none','orphan-empty'].includes(scenario.kind)){
    local=[];server=[];active=scenario.kind==='none'?null:'fixture-missing-list';baseline=false;
  }else if(scenario.kind==='orphan-live'){
    active='fixture-missing-list';
  }else if(scenario.kind==='deleted-conflict'){
    local[0].deleted=true;server[0].deleted=false;baseline=false;
  }else if(scenario.kind==='status-conflict'){
    local[0].deleted=false;server[0].deleted=false;server[0].estado='rechazado';baseline=false;
  }
  secondRows=copy(server);
  const remoteSnapshot={revision:server.length?17:0,lists:server,activeListId:server.length?id:null};
  const remote=remoteFixture(first.disk.scope,remoteSnapshot);
  const marker=baseline?copy(remoteSnapshot):null,key=shoppingKey(first.disk.scope);
  for(const [disk,rows] of [[first.disk,local],[second,secondRows]]){
    if(rows.length)await disk.storage.setItem('go_log_v1',JSON.stringify(rows));
    if(active)await disk.storage.setItem(key+':active_list',active);
    if(marker)await disk.storage.setItem(key+':supabase_sync',JSON.stringify(marker));
    if(rows.length){
      const prior=recovery.buildShoppingRecovery(copy(rows),copy(remoteSnapshot),copy(marker),active);
      await disk.storage.setItem(key+':recovery',JSON.stringify([{at:1,value:{review:prior}}]));
    }
    await disk.reopen();
  }
  const watched=[observe(first.disk),observe(second)],a=loadApi(first.disk,first.model,remote,watched[0]),b=loadApi(second,first.model,remote,watched[1]);
  first.api=()=>a.api;
  const snapshotDisk=async disk=>{
    const values={};
    for(const name of ['go_log_v1',key+':active_list',key+':supabase_sync',key+':recovery'])values[name]=await disk.storage.getItem(name);
    return {values,rows:copy(disk.store.getGoLogSnapshot()),writes:disk.writes};
  };
  const snapshot=async()=>({first:await snapshotDisk(first.disk),second:await snapshotDisk(second),remote:remote.current});
  return {first,second,original,id,active,remote,a,b,watched,snapshot,
    async assertUnchanged(before){
      assert.deepEqual(await snapshot(),before,'every stored local, baseline, active pointer, historical copy and remote version stays byte-for-byte unchanged');
      assert.deepEqual(watched.map(item=>item.events),[[],[]],'inspection/navigation must not invoke a mutation or write any key');
      assert.equal(remote.puts,0,'no PUT or automatic restoration/creation');
    },close(){first.disk.close();second.close();}};
}
async function browse(ui,p,walkEveryCategory=false){
  assert.ok(ui.hosts.has('shopping-seven-orbits'));
  for(const id of categoryIds)assert.ok(ui.hosts.has('shopping-orbit-'+id),'catalog entrance remains available: '+id);
  if(walkEveryCategory)for(const id of categoryIds){
    await ui.tap('shopping-orbit-'+id);assert.ok(ui.hosts.has('shopping-catalog-heading'));
    assert.ok(ui.hosts.has('shopping-subgroup-0'));await ui.tap('shopping-back');
  }
  await ui.tap('shopping-search-open');assert.ok(ui.hosts.has('shopping-product-search'));
  await ui.run(()=>ui.hosts.get('shopping-product-search').onChangeText('Pan'));await ui.idle();
  assert.ok(ui.hosts.has(pan),'static products remain searchable independently of destination');
  await ui.tap('shopping-back');await ui.tap('shopping-manage-lists');
  assert.ok(ui.hosts.has('shopping-lists-content'));assert.ok(ui.hosts.has('shopping-list-create'));
  for(const row of p.remote.current.lists)assert.ok(ui.hosts.has('shopping-list-select-'+row.id),'original list remains represented without being restored');
  await ui.tap('shopping-back');assert.ok(ui.hosts.has('shopping-seven-orbits'));
  await ui.tap('shopping-list');assert.ok(ui.hosts.has('shopping-lists-content')||ui.hosts.has('shopping-item-fixture-milk')||ui.hosts.has('shopping-add'));await ui.tap('shopping-back');
  if(ui.hosts.has('shopping-add'))await ui.tap('shopping-add');
  if(ui.hosts.has('shopping-seven-orbits')){await ui.tap('shopping-go-orbit');if(ui.hosts.has('shopping-command')){await ui.tap('shopping-list');assert.ok(ui.hosts.has('shopping-lists-content')||ui.hosts.has('shopping-add'));await ui.tap('shopping-back');if(ui.hosts.has('shopping-add'))await ui.tap('shopping-add');}}
}
async function refuseSaveAndRetainSelection(ui){
  await ui.tap('shopping-orbit-bakery');await ui.tap('shopping-subgroup-0');await ui.tap(pan);
  await ui.tap(pan+'-plus');await ui.tap(pan+'-plus');await ui.tap('shopping-catalog-save');await ui.idle();
  assert.ok(ui.hosts.has('shopping-create-to-save'));assert.match(ui.container.textContent,/nueva lista/i);
  await ui.tap('shopping-create-to-save-cancel');
  assert.equal(ui.hosts.get(pan).accessibilityState.checked,true);
  assert.equal(ui.hosts.get(pan+'-quantity-value').children,3);
  assert.doesNotMatch(ui.container.textContent,/Selección guardada/);
  await ui.tap('shopping-back');await ui.tap('shopping-back');await ui.tap('shopping-manage-lists');
  assert.ok(ui.hosts.has('shopping-lists-content'));await ui.tap('shopping-back');
  await ui.tap('shopping-orbit-bakery');await ui.tap('shopping-subgroup-0');
  assert.equal(ui.hosts.get(pan).accessibilityState.checked,true,'opening Mis listas must not discard an unsaved destination-less selection');
  assert.equal(ui.hosts.get(pan+'-quantity-value').children,3);
}
for(const scenario of scenarios)test('independent catalog: '+scenario.name,async()=>{
  const p=await setup(scenario);let ui;try{
    const before=await p.snapshot();
    const [first,second]=await Promise.all([
      p.a.api.openShoppingView(p.first.disk.scope,p.first.disk.active),
      p.b.api.openShoppingView(p.second.scope,p.second.active)
    ]);
    assert.equal(first.entry?.id??null,scenario.firstEntry?p.id:null);
    assert.equal(second.entry?.id??null,scenario.secondEntry?p.id:null);
    if(scenario.empty)assert.equal(first.entry.note.shopping.items.length,0);
    if(scenario.kind.includes('conflict')){
      assert.ok(first.recovery);assert.equal(first.recovery.baseline,null);
      assert.deepEqual(copy(first.recovery.local),copy(p.first.disk.rows));
      assert.deepEqual(copy(first.recovery.remote),before.remote);
      assert.ok(first.recovery.conflicts.some(field=>['deleted','estado'].includes(field.path[0])));
    }
    ui=await shoppingUI(p.first,{startList:false});
    assert.equal(ui.hosts.has('shopping-restore'),false,'opening the catalogue does not request automatic restoration');
    assert.equal(ui.hosts.has('shopping-create-after-delete'),false);
    if(!scenario.firstEntry)assert.match(ui.container.textContent,/Sin lista activa/);
    await browse(ui,p,scenario.kind==='deleted');
    if(!scenario.firstEntry)await refuseSaveAndRetainSelection(ui);
    await p.assertUnchanged(before);assert.ok(p.remote.reads>=2);
  }finally{await ui?.close();p.close();}
});

test('catalogue remains accessible after a failed list read without invoking legacy sync or any write',async()=>{
  const p=await setup(scenarios[0]);let ui;try{
    const before=await p.snapshot();p.remote.api.readShoppingRemote=async()=>{throw Error('Sin conexión');};
    ui=await shoppingUI(p.first,{startList:false});assert.ok(ui.hosts.has('shopping-seven-orbits'));
    await ui.tap('shopping-orbit-bakery');await ui.tap('shopping-subgroup-0');assert.ok(ui.hosts.has(pan));
    await p.assertUnchanged(before);
  }finally{await ui?.close();p.close();}
});
