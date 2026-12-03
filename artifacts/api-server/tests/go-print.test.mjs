import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as f from './helpers/go-print-fixture.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dir = await mkdtemp(path.join(tmpdir(), 'go-print-rules-'));
after(() => rm(dir, { recursive: true, force: true }));
await build({ entryPoints: [path.join(root, 'lib/api-zod/src/go-print/index.ts')], outfile: path.join(dir, 'rules.mjs'), bundle: true, platform: 'node', format: 'esm' });
const p = await import(pathToFileURL(path.join(dir, 'rules.mjs')));
const fails = (fn, code) => assert.throws(fn, error => error.code === code);
const context = (extra = {}) => ({ actor: f.staff, now: f.now, documents: [f.document], slot: f.slot, ...extra });

test('a customer can decline an expired current quote without accepting it or bypassing permissions and versions',()=>{
  const order={...f.order,quote_status:'quoted',customer_approved_at:null,requested_deadline_at:'2035-01-01T09:45:00Z'};
  const command={business_id:order.business_id,order_id:order.id,expected_version:order.version};
  fails(()=>p.approvePrintQuote(order,command,f.customer,f.now),'QUOTE_EXPIRED');
  const result=p.declinePrintQuote(order,command,f.customer,f.now);
  assert.equal(result.status,'cancelado');assert.equal(result.quote_status,'quoted');assert.equal(result.customer_approved_at,null);assert.equal(result.version,order.version+1);
  fails(()=>p.declinePrintQuote(order,command,{...f.customer,user_id:f.ids.otherCustomer},f.now),'PRINT_ACCESS_DENIED');
  fails(()=>p.declinePrintQuote(order,{...command,expected_version:2},f.customer,f.now),'PRINT_VERSION_CONFLICT');
  fails(()=>p.declinePrintQuote({...order,status:'cancelado'},command,f.customer,f.now),'QUOTE_NOT_AVAILABLE');
});

test('GO Print accepts supported uploads and only in-store payment without trusting server fields', () => {
  assert.deepEqual(p.validatePrintOrderRequest(f.request, f.shop, f.option, f.now), f.request);
  for (const extra of [{ customer_id: f.ids.customer }, { status: 'aceptado' }, { price_minor: 0 }, { payment_method: 'online' }])
    assert.equal(p.createPrintOrderSchema.safeParse({ ...f.request, ...extra }).success, false);
  for (const mime of ['application/msword', 'application/zip', 'image/svg+xml', 'application/x-msdownload'])
    assert.equal(p.printUploadMetadataSchema.safeParse({ ...f.request.documents[0], mime_type: mime }).success, false);
});
test('copies must be bounded integers and respect each shop limit', () => {
  for (const copies of [0, -1, 1.2, 1001, Infinity, '2'])
    assert.equal(p.createPrintOrderSchema.safeParse({ ...f.request, copies }).success, false);
  fails(() => p.validatePrintOrderRequest({ ...f.request, copies: 101 }, f.shop, f.option, f.now), 'COPY_LIMIT_EXCEEDED');
});
test('deadlines require explicit offsets, valid calendar dates, future lead time and a bounded horizon', () => {
  for (const deadline of ['2035-01-01T12:00:00', '2035-02-30T12:00:00Z', 'nonsense'])
    assert.equal(p.printInstantSchema.safeParse(deadline).success, false);
  fails(() => p.validatePrintDeadline(f.now.toISOString(), f.shop, f.now), 'DEADLINE_NOT_FUTURE');
  fails(() => p.validatePrintDeadline('2035-01-01T10:29:59Z', f.shop, f.now), 'INSUFFICIENT_LEAD_TIME');
  p.validatePrintDeadline('2035-01-01T11:30:00+01:00', f.shop, f.now);
  fails(() => p.validatePrintDeadline('2035-01-08T10:00:01Z', f.shop, f.now), 'DEADLINE_TOO_FAR');
  fails(() => p.validatePrintDeadline(f.request.requested_deadline_at, f.shop, new Date(NaN)), 'INVALID_CLOCK');
});
test('upload metadata applies per-file, total, count and filename limits', () => {
  const file = f.request.documents[0];
  for (const original_name of ['../test.pdf', 'a\\b.pdf', '\u0000.pdf', '..'])
    assert.equal(p.printUploadMetadataSchema.safeParse({ ...file, original_name }).success, false);
  assert.equal(p.createPrintOrderSchema.safeParse({ ...f.request, documents: Array(6).fill(file) }).success, false);
  assert.equal(p.createPrintOrderSchema.safeParse({ ...f.request, documents: Array(3).fill({ ...file, size_bytes: 20971520 }) }).success, false);
  assert.equal(p.printUploadMetadataSchema.safeParse({ ...file, size_bytes: 20971521 }).success, false);
  fails(() => p.validatePrintOrderRequest(f.request, { ...f.shop, max_file_bytes: 99 }, f.option, f.now), 'FILE_SIZE_EXCEEDED');
});
test('catalogue options and enabled shops are scoped to the requested business', () => {
  fails(() => p.validatePrintOrderRequest(f.request, { ...f.shop, enabled: false }, f.option, f.now), 'PRINT_SHOP_CLOSED');
  fails(() => p.validatePrintOrderRequest(f.request, f.shop, { ...f.option, active: false }, f.now), 'PRINT_OPTION_UNAVAILABLE');
  fails(() => p.validatePrintOrderRequest(f.request, f.shop, { ...f.option, business_id: f.ids.otherBusiness }, f.now), 'PRINT_ACCESS_DENIED');
  assert.equal(p.printShopSchema.safeParse({ ...f.shop, timezone: 'Fake/Zone' }).success, false);
});
test('acceptance validates every document, reserves exact workload and never silently changes the deadline', () => {
  const next = p.transitionPrintOrder(f.order, f.accept, context());
  assert.equal(next.order.reserved_units, 6); assert.equal(next.order.version, 2);
  assert.equal(next.slot.reserved_orders, 1); assert.equal(next.slot.reserved_units, 6);
  assert.equal(f.slot.reserved_orders, 0);
  fails(() => p.transitionPrintOrder(f.order, { ...f.accept, confirmed_deadline_at: '2035-01-01T13:00:00Z' }, context()), 'UNAGREED_DEADLINE');
  fails(() => p.transitionPrintOrder(f.order,f.accept,context({documents:[{...f.document,expires_at:'2035-01-01T11:00:00Z'}]})), 'DOCUMENT_EXPIRES_BEFORE_PRODUCTION');
});
test('unvalidated, expired, foreign and duplicate documents cannot enter production', () => {
  for (const doc of [{ ...f.document, status: 'quarantined' }, { ...f.document, expires_at: '2035-01-01T09:59:00Z' }])
    fails(() => p.transitionPrintOrder(f.order, f.accept, context({ documents: [doc] })), 'DOCUMENT_NOT_VALIDATED');
  fails(() => p.transitionPrintOrder(f.order, f.accept, context({ documents: [] })), 'DOCUMENTS_REQUIRED');
  fails(() => p.transitionPrintOrder(f.order, f.accept, context({ documents: [f.document, f.document] })), 'DUPLICATE_DOCUMENT');
  const foreign = { ...f.document, business_id: f.ids.otherBusiness, storage_key: `${f.ids.otherBusiness}/${f.ids.order}/${f.ids.document}/test.pdf` };
  fails(() => p.transitionPrintOrder(f.order, f.accept, context({ documents: [foreign] })), 'PRINT_ACCESS_DENIED');
  assert.equal(p.printDocumentSchema.safeParse({ ...f.document, sha256: null }).success, false);
  assert.equal(p.printDocumentSchema.safeParse({ ...f.document, storage_key: '../other/file' }).success, false);
});
test('capacity rejects exhausted slots, oversized workloads, foreign slots and unavailable times', () => {
  fails(() => p.reservePrintCapacity({ ...f.slot, reserved_orders: 1 }, f.ids.business, 6, f.request.requested_deadline_at, f.now), 'PRINT_CAPACITY_EXCEEDED');
  fails(() => p.reservePrintCapacity(f.slot, f.ids.business, 7, f.request.requested_deadline_at, f.now), 'PRINT_CAPACITY_EXCEEDED');
  fails(() => p.reservePrintCapacity({ ...f.slot, business_id: f.ids.otherBusiness }, f.ids.business, 1, f.request.requested_deadline_at, f.now), 'PRINT_ACCESS_DENIED');
  fails(() => p.reservePrintCapacity({ ...f.slot, enabled: false }, f.ids.business, 1, f.request.requested_deadline_at, f.now), 'CAPACITY_SLOT_UNAVAILABLE');
  fails(() => p.releasePrintCapacity(f.slot, f.ids.business, 1), 'INVALID_CAPACITY_RELEASE');
});
test('capacity schedules allow adjacent windows but reject overlapping enabled slots', () => {
  const adjacent = { ...f.slot, id: f.ids.document, starts_at: f.slot.ends_at, ends_at: '2035-01-01T12:00:00Z' };
  assert.equal(p.validatePrintCapacitySchedule([f.slot, adjacent]).length, 2);
  fails(() => p.validatePrintCapacitySchedule([f.slot, { ...adjacent, starts_at: '2035-01-01T11:00:00Z' }]), 'OVERLAPPING_CAPACITY_SLOTS');
});
test('customers and staff from other businesses cannot change order state', () => {
  fails(() => p.transitionPrintOrder(f.order, f.accept, context({ actor: f.customer })), 'PRINT_ACCESS_DENIED');
  fails(() => p.transitionPrintOrder(f.order, f.accept, context({ actor: { ...f.staff, business_id: f.ids.otherBusiness } })), 'PRINT_ACCESS_DENIED');
  fails(() => p.transitionPrintOrder(f.order, { ...f.accept, business_id: f.ids.otherBusiness }, context()), 'PRINT_ACCESS_DENIED');
});
test('state machine rejects skips, terminal reopening, stale versions and misplaced fields', () => {
  fails(() => p.transitionPrintOrder({ ...f.order, status: 'recibido' }, f.accept, context()), 'INVALID_PRINT_TRANSITION');
  fails(() => p.transitionPrintOrder(f.order, { ...f.accept, expected_version: 2 }, context()), 'PRINT_VERSION_CONFLICT');
  fails(() => p.transitionPrintOrder(f.order, { ...f.accept, drawer_id: f.ids.drawer }, context()), 'UNEXPECTED_TRANSITION_FIELDS');
  for (const status of ['cancelado', 'rechazado'])
    fails(() => p.transitionPrintOrder({ ...f.order, status, status_reason: 'Test reason' }, f.accept, context()), 'INVALID_PRINT_TRANSITION');
  fails(() => p.transitionPrintOrder(f.order, { business_id: f.ids.business, order_id: f.ids.order, expected_version: 1, status: 'rechazado' }, context()), 'PRINT_REASON_REQUIRED');
});
test('proposed prices and deadlines require approval from the same customer; changed terms clear approval', () => {
  const quote = { business_id: f.ids.business, order_id: f.ids.order, expected_version: 1, price_minor: 200, currency: 'EUR', proposed_deadline_at: '2035-01-01T13:00:00Z' };
  const offered = p.proposePrintQuote(f.order, quote, f.shop, f.staff, f.now);
  assert.equal(offered.quote_status, 'quoted'); assert.equal(offered.customer_approved_at, null);
  fails(() => p.transitionPrintOrder(offered, { ...f.accept, expected_version: offered.version }, context()), 'CUSTOMER_APPROVAL_REQUIRED');
  const approval = { business_id: f.ids.business, order_id: f.ids.order, expected_version: offered.version };
  fails(() => p.approvePrintQuote(offered, approval, f.staff, f.now), 'PRINT_ACCESS_DENIED');
  fails(() => p.approvePrintQuote(offered, approval, { ...f.customer, user_id: f.ids.otherCustomer }, f.now), 'PRINT_ACCESS_DENIED');
  const approved = p.approvePrintQuote(offered, approval, f.customer, f.now);
  assert.equal(approved.quote_status, 'agreed');
  const accepted = p.transitionPrintOrder(approved, { ...f.accept, expected_version: approved.version, confirmed_deadline_at: quote.proposed_deadline_at }, context());
  assert.equal(accepted.order.confirmed_deadline_at, quote.proposed_deadline_at);
  assert.equal(p.proposePrintQuote(approved, { ...quote, expected_version: approved.version }, f.shop, f.staff, f.now).customer_approved_at, null);
});
test('alternative rejection requires a reason and a customer-approved proposal cannot silently change', () => {
  const offered = p.proposePrintQuote(f.order, { business_id: f.ids.business, order_id: f.ids.order, expected_version: 1,
    price_minor: 150, currency: 'EUR', proposed_deadline_at: '2035-01-01T13:00:00Z' }, f.shop, f.staff, f.now);
  const proposed = p.transitionPrintOrder(offered, { business_id: f.ids.business, order_id: f.ids.order,
    expected_version: offered.version, status: 'propuesta_alternativa', reason: 'Synthetic test deadline' }, context()).order;
  const approved = p.approvePrintQuote(proposed, { business_id: f.ids.business, order_id: f.ids.order, expected_version: proposed.version }, f.customer, f.now);
  assert.equal(approved.quote_status, 'agreed');
  fails(() => p.transitionPrintOrder(approved, { ...f.accept, expected_version: approved.version }, context()), 'UNAGREED_DEADLINE');
});
test('production and preparation keep file validation; preparation assigns a free business drawer and releases capacity', () => {
  const accepted = p.transitionPrintOrder(f.order, f.accept, context());
  const productionCommand = { business_id: f.ids.business, order_id: f.ids.order, expected_version: 2, status: 'en_produccion' };
  const production = p.transitionPrintOrder(accepted.order, productionCommand, context({ slot: accepted.slot }));
  const readyCommand = { ...productionCommand, expected_version: 3, status: 'preparado', drawer_id: f.ids.drawer };
  fails(() => p.transitionPrintOrder(production.order, readyCommand, context({ slot: accepted.slot, drawer: f.drawer, drawer_occupied: true })), 'DRAWER_UNAVAILABLE');
  const ready = p.transitionPrintOrder(production.order, readyCommand, context({ slot: accepted.slot, drawer: f.drawer, drawer_occupied: false }));
  assert.equal(ready.order.drawer_id, f.ids.drawer); assert.equal(ready.slot.reserved_orders, 0);
  const delivered = p.transitionPrintOrder(ready.order, { ...productionCommand, expected_version: 4, status: 'entregado' }, context());
  assert.equal(delivered.order.status, 'entregado');
  fails(() => p.transitionPrintOrder(delivered.order, { ...productionCommand, expected_version: 5 }, context()), 'INVALID_PRINT_TRANSITION');
});
test('cancelling an accepted order releases exactly its reservation', () => {
  const accepted = p.transitionPrintOrder(f.order, f.accept, context());
  const cancelled = p.transitionPrintOrder(accepted.order, { business_id: f.ids.business, order_id: f.ids.order, expected_version: 2, status: 'cancelado' }, context({ slot: accepted.slot }));
  assert.equal(cancelled.slot.reserved_orders, 0); assert.equal(cancelled.slot.reserved_units, 0);
});
test('download access excludes another customer, quarantine and expired files', () => {
  assert.equal(p.canDownloadPrintDocument(f.customer, f.document, f.ids.customer, f.now).id, f.ids.document);
  fails(() => p.canDownloadPrintDocument({ ...f.customer, user_id: f.ids.otherCustomer }, f.document, f.ids.customer, f.now), 'PRINT_ACCESS_DENIED');
  fails(() => p.canDownloadPrintDocument(f.staff, { ...f.document, status: 'quarantined' }, f.ids.customer, f.now), 'DOCUMENT_NOT_VALIDATED');
});
test('public tracking exposes neither document paths, customer identity nor drawer', () => {
  const publicOrder = p.toPrintTracking(f.order);
  for (const field of ['customer_id', 'drawer_id', 'storage_key', 'business_id', 'options_snapshot']) assert.equal(field in publicOrder, false);
  assert.equal(publicOrder.price_minor, 100);
});
