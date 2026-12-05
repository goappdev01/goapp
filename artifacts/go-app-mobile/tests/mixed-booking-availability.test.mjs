import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const {fixture,plain,owner,business,service,professional}=createRequire(import.meta.url)('./helpers/mixed-booking-fixture.cjs');
const ts=createRequire(import.meta.url)('typescript');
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
