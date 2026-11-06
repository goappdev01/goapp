import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url), ts = require('typescript');
const fixture = require('./helpers/listados-fixture.cjs');
const projection = fixture.load('data/customerBookingProjection.ts');
const businessSource = readFileSync('hooks/useBusinessBookings.ts', 'utf8');
const ast = ts.createSourceFile('business.ts', businessSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const businessMerge = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'mergeBusinessBookingEntries');
assert.ok(businessMerge, 'reuse the real existing business-calendar merge');
const context = { exports: {} };
vm.runInNewContext(fixture.compile(businessMerge.getText(ast)), context);
const { collectListEntries, currentListEntry } = fixture.load('lib/listadosEntries.ts', {
  '@/data/goEntryPresentation': fixture.load('data/goEntryPresentation.ts'),
  '@/data/customerBookingProjection': projection,
  '@/hooks/useBusinessBookings': context.exports,
  './goActionCompletion': fixture.completion,
});
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const scope = { userId: owner, context: 'demo:BUSINESS:company-a' };
const booking = (extra = {}) => ({
  id: 'company-card', reservationId: 'reservation', businessId: 'company-a', ownerUserId: owner,
  demoLocal: true, type: 'GO_RESERVA', bookingPerspective: 'business',
  estado: 'aceptado', bookingStatus: 'confirmada', dateISO: '2030-11-06', time: '09:00', duration: '30min', ...extra,
});
const plain = value => JSON.parse(JSON.stringify(value));

test('BUSINESS reads the exact existing selected-company projection, not an empty personal cache', () => {
  const original = booking(), foreign = booking({ id: 'foreign-company', businessId: 'company-b' });
  const rows = collectListEntries({ personal: [], demo: [original, foreign], scope, view: 'BUSINESS', businessId: 'company-a' });
  assert.equal(rows.length, 1); assert.equal(rows[0], original);
  assert.equal(currentListEntry(rows, original), original);
});

test('live BUSINESS reuses its server-scoped calendar source and rejects other companies or participants', () => {
  const liveScope = { userId: owner, context: 'live:BUSINESS' };
  const current = booking({ demoLocal: false, businessBooking: true, actionContext: liveScope.context });
  const rows = collectListEntries({ personal: [], business: [current, booking({ ownerUserId: other }), booking({ businessId: 'company-b' })], scope: liveScope, view: 'BUSINESS', businessId: 'company-a' });
  assert.deepEqual(plain(rows), [plain(current)]);
  assert.deepEqual(plain(collectListEntries({ personal: [], business: [current], scope: liveScope, view: 'BUSINESS', businessId: 'company-b' })), []);
});

test('USER keeps its canonical customer bookings and does not adopt provider, foreign-user, or task rows', () => {
  const customerScope = { userId: owner, context: 'live:USER' };
  const client = booking({ id: 'go_booking_real', bookingId: 'reservation', demoLocal: false, customerBooking: true, businessBooking: false, bookingPerspective: 'customer', actionContext: customerScope.context });
  const cache = { ...client, id: 'go_booking_cli_reservation', notes: 'stale', ownerUserId: undefined };
  const task = { id: 'task', type: 'TAREA_INTERNA', notes: 'Keep personal legacy without participant fields' };
  const before = JSON.stringify([client, cache, task]);
  const rows = collectListEntries({ personal: [cache, task], customer: [client, { ...client, id: 'foreign', ownerUserId: other }, { ...task, ownerUserId: owner }], business: [booking()], demo: [booking()], scope: customerScope, view: 'USER' });
  assert.equal(rows.filter(row => row.reservationId === 'reservation').length, 1);
  assert.equal(rows.find(row => row.reservationId === 'reservation'), client);
  assert.ok(rows.includes(task)); assert.equal(JSON.stringify([client, cache, task]), before);
});

test('selected business canonical row wins without copying a legacy identity or duplicating the booking', () => {
  const canonical = booking(), legacy = { ...canonical, id: 'legacy', ownerUserId: undefined };
  const personal = { id: 'shared-personal', ownerUserId: other, type: 'TAREA', notes: 'Already-authorized incoming task' };
  const rows = collectListEntries({ personal: [legacy, personal], demo: [canonical, canonical], scope, view: 'BUSINESS', businessId: 'company-a' });
  assert.equal(rows.length, 2); assert.equal(rows[1], canonical); assert.equal(rows[0], personal);
  assert.equal(fixture.completion.ownedCompletionEntry(personal, scope), false, 'read collection never grants a write');
});

test('hydration, scope changes and ADMIN never acquire another context through a filter', () => {
  const personal = { id: 'legacy', type: 'TAREA_INTERNA', notes: 'Keep authorized legacy' };
  for (const input of [
    { scope: null, view: 'USER' },
    { scope, view: 'USER' },
    { scope, view: 'BUSINESS', businessId: 'company-b' },
  ]) assert.deepEqual(plain(collectListEntries({ personal: [personal], customer: [booking()], business: [booking()], demo: [booking()], ...input })), []);
  assert.deepEqual(plain(collectListEntries({ personal: [personal], customer: [booking()], business: [booking()], demo: [booking()], scope: { userId: owner, context: 'live:ADMIN' }, view: 'ADMIN', businessId: 'company-a' })), [personal]);
});

test('current reader uses latest identity and schedule, not filtered UI or captured stale objects', () => {
  const rendered = booking(), ref = { current: [rendered] };
  const read = () => currentListEntry(ref.current, rendered);
  assert.equal(read(), rendered);
  ref.current = [{ ...rendered, notes: 'Latest committed content' }]; assert.equal(read().notes, 'Latest committed content');
  for (const changed of [{ ...rendered, time: '10:00' }, { ...rendered, ownerUserId: other }, { ...rendered, actionContext: 'live:BUSINESS' }, { ...rendered, bookingPerspective: 'customer' }]) {
    ref.current = [changed]; assert.equal(read(), undefined);
  }
  ref.current = [rendered, rendered]; assert.equal(read(), undefined, 'ambiguous source cannot receive a decision');
});

test('real completion store reproduces the empty-goLog failure; latest canonical source saves done, pending and discard once on disk', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'go-list-source-'));
  const storage = {
    getItem: async key => { try { return readFileSync(path.join(directory, encodeURIComponent(key)), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } },
    setItem: async (key, value) => writeFileSync(path.join(directory, encodeURIComponent(key)), value),
  };
  const loadStore = () => fixture.load('lib/goActionCompletionStore.ts', {
    './goActionCompletion': fixture.completion, './goTaskAccess': { getTaskUser: async () => owner },
    '@react-native-async-storage/async-storage': storage,
  });
  try {
    const entry = booking(), before = JSON.stringify(entry), ref = { current: collectListEntries({ personal: [], demo: [entry], scope, view: 'BUSINESS', businessId: 'company-a' }) };
    const store = loadStore(); store.setCompletionSource(scope, ref.current);
    await assert.rejects(store.decideCompletion(scope, entry, 'done', () => true, 123, true, () => [].find(row => row.id === entry.id)), /La acción ha cambiado/);
    await assert.rejects(store.discardCompletionEntry(scope, entry, () => true, () => undefined), /La ficha ha cambiado/);
    const read = () => currentListEntry(ref.current, entry);
    await store.decideCompletion(scope, entry, 'done', () => true, 124, true, read);
    await store.decideCompletion(scope, entry, 'done', () => true, 125, true, read);
    let disk = await loadStore().readCompletionDocument(scope);
    assert.equal(disk.records[fixture.completion.completionKey(entry)].history.length, 1);
    assert.equal(fixture.completion.completionDecision(entry, disk).status, 'done');
    await store.decideCompletion(scope, entry, 'pending', () => true, 126, true, read);
    await store.discardCompletionEntry(scope, entry, () => true, read);
    disk = await loadStore().readCompletionDocument(scope);
    assert.equal(disk.records[fixture.completion.completionKey(entry)].history.length, 2);
    assert.equal(fixture.completion.completionDecision(entry, disk).status, 'pending');
    assert.equal(fixture.completion.completionDiscarded(entry, disk), true);
    assert.equal(JSON.stringify(entry), before, 'personal tracking never changes shared acceptance or booking data');
    assert.equal(entry.bookingStatus, 'confirmada');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
