import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const ts = createRequire(import.meta.url)('typescript'), owner = '11111111-1111-4111-8111-111111111111', business = '22222222-2222-4222-8222-222222222222', service = '33333333-3333-4333-8333-333333333333', professional = '44444444-4444-4444-8444-444444444444';
const plain = x => JSON.parse(JSON.stringify(x));
function modules(api) { const cache = new Map(); function load(file) { file = path.resolve(file); if (cache.has(file))
    return cache.get(file); const exports = {}; cache.set(file, exports); vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports, console, Date, Intl, Set, Map, URLSearchParams, require(name) { if (name === 'react')
        return {}; if (name === '@react-native-async-storage/async-storage')
        return { getItem() { throw Error('Real storage forbidden'); } }; if (name === './booking')
        return api; if (name === './catalogAssociations')
        return {}; if (name.startsWith('.') || name.startsWith('@/'))
        return load((name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(file), name)) + '.ts'); throw Error('External dependency forbidden ' + name); } }, { filename: file }); return exports; } return load; }
const seed = { businessName: '', address: '', cartaUrl: '', sectorId: null, subId: null, plantillaItems: [], activeDays: [0, 1, 2, 3, 4], openFrom: '09:00', openTo: '11:00', daySchedules: {}, services: [], paymentPolicy: 0, approvalPolicy: 0, cancelPolicy: 0, bookingEnabled: false, completedSteps: [], paymentMethod: null, isBusinessActive: false, staffSchedules: {} };
async function fixture() {
    const calls = [], memory = new Map();
    let offline = false, source;
    const api = { getAuthenticatedUserId: async () => owner, supabaseApiRequest: async () => { if (offline)
            throw Error('Explicit offline fixture'); return source; }, getOwnedBookableItems: async () => [{ id: service, businessId: business, title: 'Servicio servidor', active: true, visible: true }], getOwnedStaff: async () => [{ id: professional, businessId: business, active: true, name: 'Profesional servidor', serviceIds: [service] }], getTimelineAvailability: async (...a) => { calls.push(a); return { availableDates: ['2030-01-08'], slots: [] }; }, BookingApiError: class extends Error {
        } };
    const load = modules(api), stores = load('data/businessDemoStore.ts'), repos = load('data/demoBookingRepository.ts'), storage = { getItem: async (k) => memory.get(k) ?? null, setItem: async (k, v) => memory.set(k, v) };
    const make = companyId => stores.createBusinessDemoStore({ ownerUserId: owner, companyId, storage, canUse: () => true, initialConfig: seed });
    const local = make('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), baseServer = make('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    for (const store of [local, baseServer]) {
        await store.updateConfig({ businessName: 'Negocio ficticio', address: 'Dirección ficticia', sectorId: 'belleza', subId: 'peluqueria', services: [{ name: 'Corte', duration: 30, price: 0 }], plantillaItems: [{ id: 'p', label: 'Profesional', count: 1, staffNames: ['Profesional ficticio'], staffServices: [['Corte']] }], completedSteps: [0, 1, 2, 3, 4, 5, 6, 7] });
        await store.saveFloorPlan({ id: store.planId, businessId: store.businessId, updatedAt: 1, elements: [{ id: 'chair', type: 'silla', label: 'Profesional ficticio', x: 10, y: 20, width: 30, height: 40, capacity: 1, status: 'disponible', reservable: true }] });
    }
    const server = new Proxy(baseServer, { get: (t, k) => k === 'serverBookings' ? true : Reflect.get(t, k) }), base = repos.createDemoBookingRepository(baseServer), item = (await base.getBookableItems(baseServer.businessId))[0], staff = (await base.getStaff(baseServer.businessId))[0];
    source = { sourceId: server.businessId, businessId: business, timezone: 'Europe/Madrid', serviceLinks: [{ id: service, sourceId: item.id }], staffLinks: [{ id: professional, sourceId: staff.id }], bookingLinks: [] };
    let selected = server;
    const catalog = { ownerUserId: owner, getStores: () => [local, server], getSelectedStore: () => selected, subscribe: () => () => { } };
    return { local, server, repo: () => repos.createDemoCatalogBookingRepository(catalog, { now: () => Date.parse('2030-01-07T08:00:00') }), calls, make, select: s => { selected = s; }, failRemote: () => { offline = true; } };
}
test('regression: server-selected catalog can query local dates after saving a service without undefined function', async () => { const f = await fixture(), repo = f.repo(), id = f.local.businessId, item = (await repo.getBookableItems(id))[0], staff = (await repo.getStaff(id))[0]; assert.deepEqual(plain(await repo.getAvailableDates(id, [item.id], '2030-01-07', staff.id, 7)), ['2030-01-07', '2030-01-08', '2030-01-09', '2030-01-10', '2030-01-11']); assert.equal(f.calls.length, 0); });
test('inverse mixed catalog routes server dates by target business regardless of selection, never falling back on failure', async () => { const f = await fixture(); f.select(f.local); const repo = f.repo(), id = f.server.businessId, item = (await repo.getBookableItems(id))[0], staff = (await repo.getStaff(id))[0]; assert.deepEqual(plain(await repo.getAvailableDates(id, [item.id], '2030-01-07', staff.id, 7)), ['2030-01-08']); assert.equal(f.calls.length, 1); assert.equal(f.calls[0][0], business); assert.deepEqual(plain(f.calls[0][1]), [service]); assert.equal(f.calls[0][3], professional); f.failRemote(); await assert.rejects(repo.getAvailableDates(id, [item.id], '2030-01-07', staff.id, 7), /offline/); assert.equal(f.local.getSnapshot().bookings.length, 0); });
test('actual local availability, hold, confirmation, calendar projection and reload do not duplicate a booking', async () => { const f = await fixture(), repo = f.repo(), id = f.local.businessId, item = (await repo.getBookableItems(id))[0], staff = (await repo.getStaff(id))[0], dates = await repo.getAvailableDates(id, [item.id], '2030-01-07', staff.id, 7); const slot = (await repo.getAllSlots(id, item.id, dates[0], staff.id, [item.id])).find(s => s.isAvailable); assert.ok(slot); const hold = await repo.createHold({ businessId: id, bookableItemId: item.id, staffId: staff.id, customerId: owner, startDatetime: slot.startDatetime, endDatetime: slot.endDatetime, unitsReserved: 1, peopleCount: 1 }); assert.equal(hold.ok, true); assert.equal(repo.getCustomerEntries().length, 0); const confirmed = await repo.claimSlot({ ...hold.booking, status: 'CONFIRMED' }); assert.equal(confirmed.ok, true); assert.equal((await repo.claimSlot({ ...hold.booking, status: 'CONFIRMED' })).ok, true); assert.equal(f.local.getSnapshot().bookings.length, 1); assert.equal(f.local.getSnapshot().reservations.length, 1); assert.equal(repo.getCustomerEntries().length, 1); assert.equal(repo.getCustomerEntries()[0].bookingId, confirmed.booking.id); const reopened = f.make('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); await reopened.load(); assert.equal(reopened.getSnapshot().bookings.length, 1); assert.equal(reopened.getSnapshot().entries.length, 1); assert.equal((await repo.getAllSlots(id, item.id, dates[0], staff.id, [item.id])).find(s => s.startDatetime === slot.startDatetime).isAvailable, false); assert.equal(f.calls.length, 0); });
test('business authority remains target-specific through a catalog selection change', async () => { const f = await fixture(), repo = f.repo(); assert.equal(repo.usesServerBookings(f.local.businessId), false); assert.equal(repo.usesServerBookings(f.server.businessId), true); f.select(f.local); assert.equal(repo.usesServerBookings(f.server.businessId), true); await assert.rejects(repo.getAvailableDates('foreign', [], '2030-01-07', undefined, 7), /ajena/); });
test('local dates enforce schedule, services, professional, occupied capacity and valid date range', async () => { const f = await fixture(), repo = f.repo(), id = f.local.businessId, item = (await repo.getBookableItems(id))[0], staff = (await repo.getStaff(id))[0]; for (const args of [[['missing'], '2030-01-07', staff.id, 7], [[item.id], '2030-01-07', 'missing', 7], [[item.id], '2030-01-12', staff.id, 2], [[item.id], '2030-01-07', staff.id, 7, 0]])
    assert.deepEqual(plain(await repo.getAvailableDates(id, ...args)), []); for (const [date, days] of [['2030-02-30', 1], ['2030-01-07', 0], ['2030-01-07', 1.5]])
    await assert.rejects(repo.getAvailableDates(id, [item.id], date, staff.id, days), /intervalo/); assert.equal(f.calls.length, 0); });
test('the actual BookingSearch date effect contains synchronous repository errors and ignores late replies', async () => { const ast = ts.createSourceFile('BookingSearchOverlay.tsx', fs.readFileSync('components/booking/BookingSearchOverlay.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); let effect; function visit(n) { if (ts.isCallExpression(n) && n.expression.getText(ast) === 'useEffect' && n.arguments[0]?.getText(ast).includes('setAvailableDates(null)'))
    effect = n.arguments[0]; ts.forEachChild(n, visit); } visit(ast); assert.ok(effect); for (const late of [false, true]) {
    const updates = [], errors = [];
    let resolve;
    const scope = { exports: {}, visible: true, step: 'slots', demoRepository: { getAvailableDates() { if (!late)
                throw Error('Explicit sync fixture'); return new Promise(done => { resolve = done; }); } }, selectedBusiness: { id: 'local' }, selectedItem: { id: 'service' }, selectedServices: [{ id: 'service' }], selectedStaff: null, restaurantBooking: false, validPartySize: true, availabilityDays: ['2030-01-07'], setAvailableDates: x => updates.push(x), setSlotError: x => errors.push(x), Error, Promise };
    vm.runInNewContext(ts.transpileModule('exports.run=' + effect.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, scope);
    const cleanup = scope.exports.run();
    await new Promise(setImmediate);
    if (late) {
        cleanup();
        resolve(['2030-01-07']);
        await new Promise(setImmediate);
        assert.deepEqual(updates, [null]);
        assert.deepEqual(errors, []);
    }
    else {
        assert.deepEqual(plain(updates), [null, []]);
        assert.deepEqual(errors, ['Explicit sync fixture']);
    }
} });
