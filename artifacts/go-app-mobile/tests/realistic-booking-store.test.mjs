import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
const modules = new Map();
async function moduleUrl(url) {
  if (modules.has(url.href)) return modules.get(url.href);
  let source = stripTypeScriptTypes(await readFile(url,'utf8'),{mode:'strip'});
  const imports = [...source.matchAll(/from\s+["'](\.[^"']+)["']/g)];
  for (const match of imports) {
    const dependency = await moduleUrl(new URL(match[1]+'.ts',url));
    source=source.replace(match[0],`from ${JSON.stringify(dependency)}`);
  }
  const result=`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  modules.set(url.href,result);return result;
}
const api = await import(await moduleUrl(new URL('../data/realisticBookingStore.ts',import.meta.url)));
const contract = await import(await moduleUrl(new URL('../data/realisticBookingContract.ts',import.meta.url)));
let sequence = 0;
function fixture(options = {}) {
  const scope = options.scope ?? { ownerUserId: `owner-${++sequence}`, businessId: 'company-a' };
  const disk = options.disk ?? new Map(); let allowed = true, admin = true, writes = 0;
  const storage = options.storage ?? { getItem: async key => disk.get(key) ?? null, setItem: async (key, value) => { writes++; disk.set(key, value); } };
  const create = () => api.createRealisticBookingStore({ scope, storage, canUse: () => allowed, isAdmin: () => admin, now: () => '2026-12-05T10:00:00.000Z' });
  return { scope, disk, storage, create, store: create(), allow: value => allowed = value, admin: value => admin = value, writes: () => writes };
}
const plan = (patch = {}) => ({ id: 'plan-a', label: 'Tarifa sintética DEV', minM2: 1, maxM2: 100, setupCents: 0, monthlyCents: 0, annualCents: null, conditions: 'Solo prueba. Sin cobros.', published: true, components: contract.emptyRealisticPriceComponents(), ...patch });
const model = (versionId = 'version-a', patch = {}) => ({ id: `model-${versionId}`, spaceId: 'private-test-space', versionId, label: 'Modelo sintético de prueba', assetRef: 'test-room-v1', state: 'revision', authorized: false, createdAt: '2026-12-05T10:00:00.000Z', ...patch });
const binding = (resourceId = 'original-resource-a', versionId = 'version-a') => ({ resourceId, modelVersionId: versionId, reviewed: true, anchor: { spaceId: 'private-test-space', versionId, roomId: null, location: { mode: 'mesh3d', frameId: versionId, surfaceId: 'surface', point: { x: 1, y: 1, z: 1 }, normal: { x: 0, y: 1, z: 0 }, camera: { position: { x: 1, y: 1, z: 3 }, yaw: 0, pitch: 0 }, calibratedMeters: false } } });
async function prepared(f) {
  await f.store.load();
  await f.store.savePlan(plan(), 0);
  await f.store.confirmContract({ planId: 'plan-a', areaM2: 35, cadence: 'mensual' }, 1);
  await f.store.saveVersion(model(), 2);
  return f.store.saveBindings('version-a', [binding()], 3);
}

test('isolated scope starts with no invented tariffs or contract and never reads another company', async () => {
  const f = fixture(); const initial = await f.store.load();
  assert.deepEqual(initial.plans, []); assert.equal(initial.contract, null); assert.equal(initial.environment, 'development');
  await f.store.savePlan(plan(), 0);
  const other = fixture({ disk: f.disk, scope: { ...f.scope, businessId: 'company-b' } });
  assert.deepEqual((await other.store.load()).plans, []);
  assert.notEqual(api.realisticBookingStorageKey(f.scope), api.realisticBookingStorageKey(other.scope));
  assert.notEqual(api.realisticBookingStorageKey({ownerUserId:'a:b',businessId:'c'}),api.realisticBookingStorageKey({ownerUserId:'a',businessId:'b:c'}));
});
test('ADMIN is required to change tariff and a permission revoked during a read prevents writing', async () => {
  const f = fixture(); f.admin(false);
  await assert.rejects(f.store.savePlan(plan(), 0), /ADMIN/); assert.equal(f.writes(), 0);
  f.admin(true);
  let release; const wait = new Promise(resolve => release = resolve);
  const g = fixture({ storage: { getItem: async () => { await wait; return null; }, setItem: async () => { throw Error('Must not write'); } } });
  const pending = g.store.savePlan(plan(), 0); await Promise.resolve(); g.admin(false); release();
  await assert.rejects(pending, /ADMIN/);
});
test('tariffs reuse area validation and preserve unknown components without creating a paid entitlement', async () => {
  const f = fixture(); await f.store.savePlan(plan(), 0);
  await assert.rejects(f.store.savePlan(plan({ id: 'overlap' }), 1), /solapa/);
  await assert.rejects(f.store.savePlan(plan({ components: { ...contract.emptyRealisticPriceComponents(), updatesCents: -1 } }), 1), /desglose/);
  await assert.rejects(f.store.confirmContract({ planId: 'plan-a', areaM2: 101, cadence: 'mensual' }, 1), /superficie/);
  await assert.rejects(f.store.confirmContract({ planId: 'plan-a', areaM2: 35, cadence: 'anual' }, 1), /superficie/);
  const next = await f.store.confirmContract({ planId: 'plan-a', areaM2: 35, cadence: 'mensual' }, 1);
  assert.equal(next.contract.simulation, true); assert.equal(next.contract.realEntitlement, false);
  assert.equal(next.contract.components.storageCents, null);
  await f.store.savePlan(plan({ monthlyCents: 100 }), 2);
  assert.equal(f.store.getSnapshot().contract.terms.recurringCents, 0, 'agreed snapshot cannot be repriced');
});
test('two instances serialize by owner/company and stale optimistic writes cannot overwrite another screen', async () => {
  const f = fixture(), second = f.create(); await f.store.load(); await second.load();
  const results = await Promise.allSettled([f.store.savePlan(plan(), 0), second.updateZones([{id:'zone-a',floorName:'Planta baja',roomName:'Sala'}], 0)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
  assert.equal((await second.load()).revision, 1);
});
test('malformed or foreign local documents are preserved and never silently replaced', async () => {
  const f = fixture(), key = api.realisticBookingStorageKey(f.scope);
  f.disk.set(key, '{broken');
  await assert.rejects(f.store.load(), /conserva/);
  await assert.rejects(f.store.savePlan(plan(), 0), /conserva/);
  assert.equal(f.disk.get(key), '{broken'); assert.equal(f.writes(), 0);
  const foreign = contract.emptyRealisticBookingDocument({ownerUserId:'another',businessId:f.scope.businessId});
  f.disk.set(key, JSON.stringify(foreign)); await assert.rejects(f.store.load(), /conserva/);
});
test('publication requires explicit authorization and reviewed correspondence for every original reservable resource', async () => {
  const f = fixture(); await prepared(f);
  await assert.rejects(f.store.publishVersion('version-a', {authorized:false,resourceIds:['original-resource-a']},4), /expresamente/);
  await assert.rejects(f.store.publishVersion('version-a', {authorized:true,resourceIds:['original-resource-a','original-resource-b']},4), /todos/);
  await assert.rejects(f.store.publishVersion('version-a', {authorized:true,resourceIds:[]},4), /originales/);
  const result = await f.store.publishVersion('version-a', {authorized:true,resourceIds:['original-resource-a']},4);
  assert.equal(result.activeVersionId,'version-a'); assert.equal(result.versions[0].state,'publicado_dev');
  assert.equal(result.bindings[0].resourceId,'original-resource-a');
});
test('a model cannot be published without a simulated contract and prepared versions stay private', async () => {
  const f = fixture(); await f.store.saveVersion(model('version-a',{authorized:true,state:'publicado_dev'}),0);
  await f.store.saveBindings('version-a',[binding()],1);
  assert.equal(f.store.getSnapshot().versions[0].authorized,false);
  await assert.rejects(f.store.publishVersion('version-a',{authorized:true,resourceIds:['original-resource-a']},2), /contratación simulada/);
});
test('cross-model anchors, unreviewed correspondences, signed URLs and overwriting a conserved version are rejected', async () => {
  const f = fixture(); await prepared(f);
  await assert.rejects(f.store.saveVersion(model(),4), /conservada/);
  await assert.rejects(f.store.saveVersion(model('other',{modelUrl:'https://private.invalid/?token=temporary'}),4), /temporales/);
  await assert.rejects(f.store.saveBindings('version-a',[binding('original-resource-b','other')],4), /corresponde/);
  await f.store.saveBindings('version-a',[{...binding(),reviewed:false}],4);
  await assert.rejects(f.store.publishVersion('version-a',{authorized:true,resourceIds:['original-resource-a']},5), /Revisa/);
});
test('new versions retain previous models and points; edits revoke only the edited DEV publication', async () => {
  const f = fixture(); await prepared(f);
  await f.store.publishVersion('version-a',{authorized:true,resourceIds:['original-resource-a']},4);
  await f.store.saveVersion(model('version-b'),5);
  await f.store.saveBindings('version-b',[binding('original-resource-a','version-b')],6);
  await f.store.publishVersion('version-b',{authorized:true,resourceIds:['original-resource-a']},7);
  assert.equal(f.store.getSnapshot().versions[0].authorized,true);
  const edited = await f.store.saveBindings('version-b',[binding('original-resource-a','version-b')],8);
  assert.equal(edited.activeVersionId,null); assert.equal(edited.versions[0].state,'publicado_dev');
  assert.equal(edited.bindings.filter(b=>b.resourceId==='original-resource-a').length,2);
  const retired = await f.store.retireVersion('version-b',9);
  assert.equal(retired.versions.length,2); assert.equal(retired.bindings.length,2);
});
test('failed persistence verification produces no success notification and a scope revoked after write is not exposed', async () => {
  let notifications=0, reads=0;
  const f = fixture({storage:{getItem:async()=>{reads++;return null;},setItem:async()=>{}}});
  f.store.subscribe(()=>notifications++);
  await assert.rejects(f.store.savePlan(plan(),0),/verificar/); assert.equal(notifications,0); assert.equal(reads,2);
  let g; g=fixture({storage:{getItem:async()=>null,setItem:async()=>g.allow(false)}});
  await assert.rejects(g.store.savePlan(plan(),0),/cuenta o empresa/);
  assert.throws(()=>g.store.getSnapshot(),/cuenta o empresa/);
});
test('remount retrieves confirmed local contract, preserved version references and resource points', async () => {
  const f=fixture();await prepared(f);
  const expected=f.store.getSnapshot(), reloaded=await f.create().load();
  assert.deepEqual(reloaded,expected);
  const exposed=f.store.getSnapshot();exposed.versions[0].label='changed copy';
  assert.notEqual(f.store.getSnapshot().versions[0].label,'changed copy');
});

test('floors and rooms are preserved, and a model can refer only to a configured zone',async()=>{
  const f=fixture();
  await assert.rejects(f.store.saveVersion(model('version-a',{zoneId:'unknown'}),0),/validar/);
  await f.store.updateZones([{id:'ground',floorName:'Planta baja',roomName:'Comedor'}],0);
  await f.store.saveVersion(model('version-a',{zoneId:'ground'}),1);
  await f.store.updateZones([{id:'upper',floorName:'Primera planta',roomName:'Sala'}],2);
  const doc=await f.create().load();assert.equal(doc.zones.length,2);assert.equal(doc.versions[0].zoneId,'ground');
});

test('current company resource authority rejects foreign bindings and incomplete caller publication lists',async()=>{
 const f=fixture();await prepared(f);
 const guarded=api.createRealisticBookingStore({scope:f.scope,storage:f.storage,canUse:()=>true,isAdmin:()=>true,resourceIds:()=>['original-resource-a','another-current-resource']});
 const current=await guarded.load();
 await assert.rejects(guarded.saveBindings('version-a',[binding('foreign-company-resource')],current.revision),/no pertenece/);
 await assert.rejects(guarded.publishVersion('version-a',{authorized:true,resourceIds:['original-resource-a']},current.revision),/todos los recursos/);
 assert.equal((await guarded.load()).revision,current.revision);
});
