import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const ts = createRequire(path.join(process.cwd(), 'package.json'))('typescript');
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const plain = value => JSON.parse(JSON.stringify(value));
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: false,
  } }).outputText;
  vm.runInNewContext(code, { exports, Date, Intl, Set, Map, console, require(key) {
    if (key in imports) return imports[key];
    if(key==="@workspace/api-zod")return load("../../lib/api-zod/src/pickup.ts");
    throw Error('Network/native dependency forbidden: ' + key);
  } });
  return exports;
}
const sectorData = load('data/goSectorData.ts', { react: {}, '@react-native-async-storage/async-storage': {},
  '@/data/goSectorTranslations': load('data/goSectorTranslations.ts'),
  '@/data/hairSalonBaseCatalog': load('data/hairSalonBaseCatalog.ts') });
const storeModule = load('data/businessDemoStore.ts', { './goSectorData': sectorData });
const math = load('data/bookingServices.ts');
let registeredCalls = 0;
const repoModule = load('data/demoBookingRepository.ts', {
  './businessDemoStore': storeModule, './bookingServices': math,
  './registeredBookingRepository': { withRegisteredBookingAuthority(base) {
    return { ...base, getAllSlots: async () => { registeredCalls++; return []; },
      createHold: async () => { registeredCalls++; throw Error('No network'); },
      claimSlot: async () => { registeredCalls++; throw Error('No network'); } };
  } },
});
const { createRealisticBookingAdapter,exactRealisticBookingRepository } = load('data/realisticBookingAdapter.ts', {
  './demoBookingRepository': repoModule,
});
const initial = { businessName: '', address: '', cartaUrl: '', sectorId: null, subId: null,
  plantillaItems: [], activeDays: [], openFrom: '09:00', openTo: '18:00', daySchedules: {}, services: [],
  paymentPolicy: 0, approvalPolicy: 0, cancelPolicy: 0, bookingEnabled: false, completedSteps: [],
  paymentMethod: null, isBusinessActive: false, staffSchedules: {} };
async function fixture({ restaurant = false } = {}) {
  const memory = new Map();
  let now = Date.parse('2030-01-07T08:00:00');
  const storage = { async getItem(key) { return memory.get(key) ?? null; },
    async setItem(key, value) { memory.set(key, value); } };
  const makeStore = () => storeModule.createBusinessDemoStore({ ownerUserId: owner, storage,
    initialConfig: initial, canUse: () => true });
  const store = makeStore();
  const repo = repoModule.createDemoBookingRepository(store, { now: () => now });
  await store.updateConfig({ businessName: 'Establecimiento de pruebas', address: 'Dirección ficticia',
    sectorId: restaurant ? 'restauracion' : 'belleza', subId: restaurant ? 'restaurante' : 'peluqueria',
    activeDays: [0, 1, 2, 3, 4], openFrom: '09:00', openTo: '18:00',
    services: [{ name: 'Servicio de prueba', duration: 30, price: 12 }],
    plantillaItems: restaurant ? [{ id: 'mesas', label: 'Mesas', emoji: 'mesa', count: 2, capacity: 4 }]
      : [{ id: 'puestos', label: 'Puestos', emoji: 'puesto', count: 2,
        staffNames: ['Profesional A', 'Profesional B'], staffServices: [['Servicio de prueba'], ['Servicio de prueba']] }],
    completedSteps: [0, 1, 2, 3, 4, 5, 6, 7] });
  await store.saveFloorPlan({ id: store.planId, businessId: store.businessId, updatedAt: 1,
    elements: [0, 1].map(i => ({ id: 'element_' + i, label: restaurant ? 'Mesa ' + (i + 1) : 'Profesional ' + ['A', 'B'][i],
      type: restaurant ? 'mesa' : 'silla', status: 'disponible', reservable: true,
      x: 10 + i * 50, y: 25, width: 40, height: 40, capacity: restaurant ? 4 : 1,
      ...(restaurant ? { demoKind: 'physical' } : {}) })) });
  const [service] = await repo.getBookableItems(store.businessId);
  const input = { businessId: store.businessId, bookableItemId: service.id, customerId: owner,
    startDatetime: '2030-01-07T10:00:00', endDatetime: '2030-01-07T10:30:00',
    peopleCount: 1, unitsReserved: 1 };
  const query = elementId => ({ elementId, businessId: store.businessId,
    bookableItemId: service.id, dateISO: '2030-01-07' });
  return { store, repo, input, query, makeStore, adapter: createRealisticBookingAdapter(repo),
    setNow(value) { now = Date.parse(value); } };
}
const atTen = result => result.slots.find(slot => slot.startDatetime.endsWith('T10:00:00'));

test('existing callers without exact resource selection retain aggregate availability and the same confirmation path', async () => {
  const f = await fixture();
  const slots = await f.repo.getAllSlots(f.store.businessId, f.input.bookableItemId, '2030-01-07');
  assert.equal(atTen({ slots }).availableUnits, 2);
  const hold = await f.repo.createHold(f.input); assert.equal(hold.ok, true);
  assert.equal((await f.repo.claimSlot({ ...hold.booking, status: 'CONFIRMED' })).ok, true);
  assert.equal(f.store.getSnapshot().reservations.length, 1);
  assert.equal(atTen({ slots: await f.repo.getAllSlots(f.store.businessId, f.input.bookableItemId, '2030-01-07') }).availableUnits, 1);
});

test('realistic selection reserves the original resource and projects one confirmed booking into existing calendars', async () => {
  const f = await fixture();
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_1'))).availableUnits, 1);
  const hold = await f.adapter.createHold('element_1', f.input);
  assert.equal(hold.ok, true); assert.equal(hold.booking.elementId, 'element_1');
  assert.equal(f.store.getSnapshot().reservations.length, 0);
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_1'))).isAvailable, false);
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_0'))).isAvailable, true);
  const confirmed = await f.adapter.confirmHold('element_1', hold.booking);
  assert.equal(confirmed.ok, true); assert.equal(confirmed.booking.id, hold.booking.id);
  const data = f.store.getSnapshot();
  assert.equal(data.bookings.length, 1); assert.equal(data.reservations.length, 1); assert.equal(data.entries.length, 1);
  assert.equal(data.reservations[0].elementId, 'element_1');
  assert.equal(f.repo.getCustomerEntries()[0].bookingId, hold.booking.id);
  await f.adapter.confirmHold('element_1', confirmed.booking);
  const reopened = f.makeStore(); await reopened.load();
  assert.equal(reopened.getSnapshot().bookings.length, 1);
  assert.equal(reopened.getSnapshot().reservations[0].elementId, 'element_1');
});

test('two concurrent consumers of the same isolated identity cannot hold the same resource twice', async () => {
  const f = await fixture(), secondStore = f.makeStore(); await secondStore.load();
  const second = createRealisticBookingAdapter(repoModule.createDemoBookingRepository(secondStore,
    { now: () => Date.parse('2030-01-07T08:00:00') }));
  const results = await Promise.all([f.adapter.createHold('element_1', f.input), second.createHold('element_1', f.input)]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.filter(result => !result.ok).length, 1);
  await f.store.load(); assert.equal(f.store.getSnapshot().bookings.length, 1);
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_1'))).isAvailable, false);
  assert.equal(atTen(await second.getSlots(f.query('element_0'))).isAvailable, true);
});

test('changing the selected resource during confirmation is rejected without modifying the held resource', async () => {
  const f = await fixture(), hold = await f.adapter.createHold('element_1', f.input);
  const before = plain(f.store.getSnapshot());
  await assert.rejects(f.adapter.confirmHold('element_0', hold.booking), /mismo elemento/);
  await assert.rejects(f.repo.claimSlot({ ...hold.booking, status: 'CONFIRMED' }, 'element_0'), /no coincide/);
  await assert.rejects(f.repo.claimSlot({ ...hold.booking, elementId: 'element_0', status: 'CONFIRMED' }, 'element_0'), /cambiar el elemento/);
  assert.deepEqual(plain(f.store.getSnapshot()), before);
});

test('the mutation rechecks capacity and occupancy after stale visual availability', async () => {
  const f = await fixture();
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_0'))).isAvailable, true);
  const existing = await f.repo.createHold(f.input, 'element_0'); assert.equal(existing.ok, true);
  const rejected = await f.adapter.createHold('element_0', f.input);
  assert.equal(rejected.ok, false); assert.equal(rejected.conflict.id, existing.booking.id);
  assert.equal(f.store.getSnapshot().bookings.length, 1);
});

test('expired holds release the resource and cannot later confirm over another hold', async () => {
  const f = await fixture(), old = await f.adapter.createHold('element_0', f.input);
  f.setNow('2030-01-07T08:06:00');
  assert.equal(atTen(await f.adapter.getSlots(f.query('element_0'))).isAvailable, true);
  const fresh = await f.adapter.createHold('element_0', f.input); assert.equal(fresh.ok, true);
  await assert.rejects(f.adapter.confirmHold('element_0', old.booking), /caducado/);
  assert.equal(f.store.getSnapshot().bookings.filter(row => row.status === 'CONFIRMED').length, 0);
});

test('an exact resource cannot borrow another professional, closed shift, or unreservable element', async () => {
  const f = await fixture(), staff = await f.repo.getStaff(f.store.businessId);
  assert.equal(atTen(await f.adapter.getSlots({ ...f.query('element_1'), staffId: staff[0].id })).isAvailable, false);
  await assert.rejects(f.adapter.createHold('element_1', { ...f.input, staffId: staff[0].id }), /no está disponible/);
  await assert.rejects(f.adapter.createHold('element_1', { ...f.input,
    startDatetime: '2030-01-07T18:00:00', endDatetime: '2030-01-07T18:30:00' }), /no está disponible/);
  for (const patch of [{ reservable: false }, { status: 'bloqueado' }, { status: 'mantenimiento' }]) {
    const plan = f.store.getSnapshot().plan;
    await f.store.saveFloorPlan({ ...plan, elements: plan.elements.map(row => row.id === 'element_1' ? { ...row, reservable: true, status: 'disponible', ...patch } : row) });
    assert.ok((await f.adapter.getSlots(f.query('element_1'))).slots.every(row => !row.isAvailable));
    await assert.rejects(f.adapter.createHold('element_1', f.input), /no está disponible/);
  }
});

test('restaurant resource selection uses existing table capacity rather than another larger table', async () => {
  const f = await fixture({ restaurant: true }), plan = f.store.getSnapshot().plan;
  await f.store.saveFloorPlan({ ...plan, elements: plan.elements.map(row => row.id === 'element_0' ? { ...row, capacity: 2 } : row) });
  const ids = f.store.getSnapshot().plan.elements.map(row => row.id); assert.ok(ids.includes('element_0'));
  assert.equal(atTen(await f.adapter.getSlots({ ...f.query('element_0'), peopleCount: 3 })).isAvailable, false);
  await assert.rejects(f.adapter.createHold('element_0', { ...f.input, peopleCount: 3 }), /no está disponible/);
  assert.equal((await f.adapter.createHold('element_1', { ...f.input, peopleCount: 3 })).ok, true);
});

test('unknown, archived, foreign, blank resources and another customer identity never create a booking', async () => {
  const f = await fixture();
  for (const element of ['', ' ', 'missing']) await assert.rejects(f.adapter.createHold(element, f.input));
  await assert.rejects(f.adapter.createHold('element_0', { ...f.input, businessId: 'other' }));
  await assert.rejects(f.adapter.createHold('element_0', { ...f.input, customerId: other }), /propietario/);
  const plan = f.store.getSnapshot().plan;
  await f.store.saveFloorPlan({ ...plan, elements: plan.elements.map(row => row.id === 'element_0' ? { ...row, demoArchived: true } : row) });
  await assert.rejects(f.adapter.createHold('element_0', f.input), /no está vinculado/);
  assert.equal(f.store.getSnapshot().bookings.length, 0);
});

test('registered resources report unknown and reject exact booking before any server request', async () => {
  const f = await fixture(); registeredCalls = 0;
  const repo = repoModule.createDemoBookingRepository({ ...f.store, serverBookings: true });
  const adapter = createRealisticBookingAdapter(repo);
  const result = await adapter.getSlots(f.query('element_0'));
  assert.equal(result.status, 'unknown'); assert.equal(result.reason, 'registered_resource_mapping_required');
  for (const operation of [() => adapter.createHold('element_0', f.input),
    () => adapter.confirmHold('element_0', { ...f.input, id: 'held', status: 'HOLD', elementId: 'element_0' }),
    () => repo.getAllSlots(f.store.businessId, f.input.bookableItemId, '2030-01-07', undefined, undefined, 1, 'element_0'),
    () => repo.createHold(f.input, 'element_0'),
    () => repo.claimSlot({ ...f.input, id: 'held', status: 'CONFIRMED' }, 'element_0')]) {
    await assert.rejects(async () => operation(), error => error.code === 'EXACT_RESOURCE_UNSUPPORTED');
  }
  assert.equal(registeredCalls, 0); assert.equal(f.store.getSnapshot().bookings.length, 0);
});

test('shared reservation UI dates remain bound to the exact resource while another resource is available',async()=>{const f=await fixture({restaurant:true});const current=f.store.getSnapshot().plan;await f.store.saveFloorPlan({...current,elements:current.elements.map(e=>e.id==='element_0'?{...e,status:'bloqueado'}:e)});const bound=exactRealisticBookingRepository(f.repo,'element_0');assert.deepEqual(plain(await bound.getAvailableDates(f.store.businessId,[f.input.bookableItemId],'2030-01-07',undefined,1,1)),[]);assert.deepEqual(plain(await f.repo.getAvailableDates(f.store.businessId,[f.input.bookableItemId],'2030-01-07',undefined,1,1)),['2030-01-07']);});
