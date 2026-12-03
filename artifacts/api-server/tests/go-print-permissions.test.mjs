import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as f from './helpers/go-print-fixture.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dir = await mkdtemp(path.join(tmpdir(), 'go-print-permissions-'));
after(() => rm(dir, { recursive: true, force: true }));
await build({ entryPoints: [path.join(root, 'artifacts/api-server/src/go-print/repository.ts')], outfile: path.join(dir, 'repository.mjs'),
  bundle: true, platform: 'node', format: 'esm', external: ['@replit/connectors-sdk'],
  alias: { '@workspace/api-zod/go-print': path.join(root, 'lib/api-zod/src/go-print/index.ts') } });
const { PrintReadRepository } = await import(pathToFileURL(path.join(dir, 'repository.mjs')));
const rejects = (promise, code) => assert.rejects(promise, error => error.code === code);
function fixture({ owner = false, verified = true, userId = f.ids.customer, anonymous = false, order = f.order, doc = f.document, failed = false } = {}) {
  const calls = [];
  const repository = new PrintReadRepository(async (path, init) => {
    calls.push(path); assert.equal(init.headers.Authorization, 'Bearer real-session');
    if (failed) return new Response('', { status: 503 });
    if (path === '/auth/v1/user') return Response.json({ id: userId, is_anonymous: anonymous, user_metadata: { role: 'admin' } });
    const url = new URL(path, 'https://test.invalid');
    if (url.pathname.endsWith('/businesses')) return Response.json(owner ? [{ id: f.ids.business, owner_id: userId, verified }] : []);
    assert.equal(url.searchParams.get('business_id'), `eq.${f.ids.business}`);
    if (url.pathname.endsWith('/print_orders')) {
      assert.equal(url.searchParams.get('customer_id'), owner && verified && !anonymous ? null : `eq.${userId}`);
      return Response.json(order ? [order] : []);
    }
    if (url.pathname.endsWith('/print_documents')) { assert.equal(url.searchParams.get('order_id'), `eq.${f.ids.order}`); return Response.json(doc ? [doc] : []); }
    throw new Error(`Unexpected path ${path}`);
  });
  return { repository, calls };
}
test('print repository denies missing authentication before any data request', async () => {
  const { repository, calls } = fixture();
  await rejects(repository.getOrder('', f.ids.business, f.ids.order), 'PRINT_AUTH_REQUIRED');
  assert.equal(calls.length, 0);
});
test('print repository scopes an authenticated customer to their business and own order', async () => {
  const { repository } = fixture();
  assert.equal((await repository.getOrder('Bearer real-session', f.ids.business, f.ids.order)).id, f.ids.order);
  await rejects(repository.listOrders('Bearer real-session', f.ids.business), 'PRINT_ACCESS_DENIED');
});
test('only a live verified owner can list private shop orders; user metadata gives no access', async () => {
  assert.equal((await fixture({ owner: true, userId: f.ids.owner }).repository.listOrders('Bearer real-session', f.ids.business)).length, 1);
  await rejects(fixture({ owner: true, verified: false }).repository.listOrders('Bearer real-session', f.ids.business), 'PRINT_ACCESS_DENIED');
  await rejects(fixture({ owner: true, anonymous: true }).repository.listOrders('Bearer real-session', f.ids.business), 'PRINT_ACCESS_DENIED');
});
test('repository rechecks ownership on every operation and denies revocation', async () => {
  let verified = true;
  const repository = new PrintReadRepository(async path => path === '/auth/v1/user'
    ? Response.json({ id: f.ids.owner }) : path.startsWith('/rest/v1/businesses')
      ? Response.json([{ id: f.ids.business, owner_id: f.ids.owner, verified }]) : Response.json([f.order]));
  await repository.listOrders('Bearer real-session', f.ids.business);
  verified = false;
  await rejects(repository.listOrders('Bearer real-session', f.ids.business), 'PRINT_ACCESS_DENIED');
});
test('unexpected cross-business or other-customer rows are rejected even if the provider returns them', async () => {
  await rejects(fixture({ order: { ...f.order, business_id: f.ids.otherBusiness } }).repository.getOrder('Bearer real-session', f.ids.business, f.ids.order), 'PRINT_ACCESS_DENIED');
  await rejects(fixture({ userId: f.ids.otherCustomer }).repository.getOrder('Bearer real-session', f.ids.business, f.ids.order), 'PRINT_ACCESS_DENIED');
  await rejects(fixture({ order: null }).repository.getOrder('Bearer real-session', f.ids.business, f.ids.order), 'PRINT_ORDER_NOT_FOUND');
});
test('private document lookup checks the authorized parent order, document identity and validation', async () => {
  assert.equal((await fixture().repository.getValidatedDocument('Bearer real-session', f.ids.business, f.ids.order, f.ids.document, f.now)).id, f.ids.document);
  await rejects(fixture({ doc: { ...f.document, status: 'quarantined' } }).repository.getValidatedDocument('Bearer real-session', f.ids.business, f.ids.order, f.ids.document, f.now), 'DOCUMENT_NOT_VALIDATED');
  await rejects(fixture({ doc: { ...f.document, id: f.ids.otherCustomer, storage_key: `${f.ids.business}/${f.ids.order}/${f.ids.otherCustomer}/test.pdf` } }).repository.getValidatedDocument('Bearer real-session', f.ids.business, f.ids.order, f.ids.document, f.now), 'PRINT_ACCESS_DENIED');
});
test('unavailable authentication fails closed without clearing or changing the global session', async () => {
  await rejects(fixture({ failed: true }).repository.getOrder('Bearer real-session', f.ids.business, f.ids.order), 'PRINT_PERSISTENCE_UNAVAILABLE');
  await rejects(new PrintReadRepository(async () => { throw new Error('network'); }).getOrder('Bearer real-session', f.ids.business, f.ids.order), 'PRINT_PERSISTENCE_UNAVAILABLE');
});
