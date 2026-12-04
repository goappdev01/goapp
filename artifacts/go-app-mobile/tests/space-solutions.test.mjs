import test from 'node:test';
import assert from 'node:assert/strict';
import { createSolutionRepository } from '../lib/solutions/solutionRepository.ts';
import { demonstrationSolution, newSolutionFile, offerTotal, safeCommercialUrl, validateOffer, validateSolutionFile, solutionAiPrompt } from '../lib/solutions/solutionContract.ts';
import { incidentPresentation } from '../components/espacios/incidentPresentation.ts';
import { incidentPinColor } from '../components/espacios/modelIncidentHelpers.ts';
import { spaceOrbitLabelLines, spaceOrbitPositions } from '../components/espacios/spaceOrbit.ts';

const scope = { userId: 'owner-a', organizationId: null, spaceId: 'salon', incidentId: 'incident-a', versionId: 'hybrid-original' };
const memory = () => { const data = new Map(); return { data, getItem: async k => data.get(k) ?? null, setItem: async (k, v) => { data.set(k, v); } }; };
const file = () => ({ ...newSolutionFile(scope), proposals: [demonstrationSolution()] });
const quote = () => ({ ...demonstrationSolution().offers[0], evidence: 'manual', product: 'Producto de prueba', supplier: 'Fixture de pruebas', source: 'Fixture, sin oferta real', quantity: 3, unitPrice: 1.15, shipping: 2.5 });

test('alternatives and chosen products survive repository recreation without changing incident or anchor data', async () => {
  const storage = memory(), repo = createSolutionRepository(storage), input = file();
  input.proposals.push(demonstrationSolution()); input.selectedId = input.proposals[1].id;
  input.proposals[1].selectedOfferIds = [input.proposals[1].offers[0].id];
  const saved = await repo.save(input, 0, async () => true);
  const read = await createSolutionRepository(storage).load(scope);
  assert.deepEqual(read, saved); assert.equal(read.proposals.length, 2);
  assert.equal(read.scope.versionId, 'hybrid-original'); assert.equal(storage.data.size, 1);
  assert.equal('anchor' in read, false, 'companion record never replaces the existing spatial anchor');
});
test('account, company, space, incident and spatial version isolate companion records', async () => {
  const repo = createSolutionRepository(memory()); await repo.save(file(), 0, async () => true);
  for (const other of [{ userId: 'other' }, { organizationId: 'other' }, { spaceId: 'other' }, { incidentId: 'other' }, { versionId: 'other' }])
    assert.equal((await repo.load({ ...scope, ...other })).proposals.length, 0);
});
test('session revocation prevents writes and existing records are retained', async () => {
  const repo = createSolutionRepository(memory()), input = file();
  await assert.rejects(repo.save(input, 0, async () => false), /sesión/);
  assert.equal((await repo.load(scope)).revision, 0);
  let checks = 0;
  await assert.rejects(repo.save(input, 0, async () => ++checks === 1), /sesión/);
  assert.equal((await repo.load(scope)).revision, 0);
});
test('parallel changes cannot overwrite the winning proposal; retry needs current revision', async () => {
  const repo = createSolutionRepository(memory()), a = file(), b = file();
  const results = await Promise.allSettled([repo.save(a, 0, async () => true), repo.save(b, 0, async () => true)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await repo.load(scope)).proposals[0].id, a.proposals[0].id);
});
test('corrupt records fail closed and remain intact for recovery', async () => {
  const storage = memory(), repo = createSolutionRepository(storage);
  await repo.save(file(), 0, async () => true);
  const key = [...storage.data.keys()][0]; storage.data.set(key, '{bad-data');
  await assert.rejects(repo.load(scope)); await assert.rejects(repo.save(file(), 0, async () => true));
  assert.equal(storage.data.get(key), '{bad-data');
});
test('saving failure reports failure, never increments the confirmed revision', async () => {
  const storage = memory(); storage.setItem = async () => { throw Error('disk full'); };
  const repo = createSolutionRepository(storage); await assert.rejects(repo.save(file(), 0, async () => true), /disk full/);
  assert.equal((await repo.load(scope)).revision, 0);
});
test('unknown prices, shipping, stock and links remain unknown; no cheapest ranking', () => {
  const demo = demonstrationSolution(); assert.equal(demo.origin, 'demonstration');
  for (const offer of demo.offers) {
    validateOffer(offer); assert.deepEqual(offerTotal(offer), { subtotal: null, total: null });
    for (const field of ['url', 'availability', 'delivery', 'shipping', 'unitPrice']) assert.equal(offer[field], null);
  }
  const offer = quote(); assert.deepEqual(offerTotal({ ...offer, shipping: null }), { subtotal: 3.45, total: null });
});
test('totals reuse GO Compras canonical presentation arithmetic including shipping', () => {
  assert.deepEqual(offerTotal(quote()), { subtotal: 3.45, total: 5.95 });
  assert.deepEqual(offerTotal({ ...quote(), unitPrice: 0, shipping: 0 }), { subtotal: 0, total: 0 });
});
test('invalid quote dates, amounts, quantity or missing evidence cannot be saved', () => {
  for (const change of [{ quantity: 1.5 }, { unitPrice: -1 }, { shipping: Infinity }, { observedAt: '2026-02-30T12:00:00Z' }, { source: '' }, { currency: 'free' }])
    assert.throws(() => validateOffer({ ...quote(), ...change }));
});
test('commercial links reject executable protocols and embedded credentials; affiliate requires a link', () => {
  for (const url of ['javascript:alert(1)', 'file:///private', 'https://user:password@example.org']) assert.throws(() => safeCommercialUrl(url));
  assert.throws(() => validateOffer({ ...quote(), affiliate: true, url: null }));
  assert.equal(safeCommercialUrl('https://example.org/item'), 'https://example.org/item');
});
test('final confirmation is tied to chosen solution and authenticated user', () => {
  const input = file(); input.selectedId = input.proposals[0].id;
  input.confirmed = { at: new Date().toISOString(), userId: scope.userId, solutionId: input.selectedId };
  validateSolutionFile(input, scope);
  assert.throws(() => validateSolutionFile({ ...input, confirmed: { ...input.confirmed, userId: 'other' } }, scope));
  assert.throws(() => validateSolutionFile({ ...input, selectedId: null }, scope));
});
test('proposal deadlines and offer resources must be valid; orphaned products cannot be selected', () => {
  const input = file(); input.proposals[0].deadline = '2028-02-29'; validateSolutionFile(input, scope);
  input.proposals[0].deadline = '2026-02-29'; assert.throws(() => validateSolutionFile(input, scope));
  input.proposals[0].deadline = null; input.proposals[0].selectedOfferIds = ['missing']; assert.throws(() => validateSolutionFile(input, scope));
});
test('usual providers persist separately per account and organization; no remote catalog', async () => {
  const storage = memory(), repo = createSolutionRepository(storage);
  await repo.saveProvider(scope.userId, null, { id: 'a', name: 'Mi proveedor', website: 'https://example.org', preferences: 'Recogida' }, async () => true);
  assert.equal((await createSolutionRepository(storage).providers(scope.userId, null))[0].preferences, 'Recogida');
  assert.equal((await repo.providers('other', null)).length, 0); assert.equal((await repo.providers(scope.userId, 'org')).length, 0);
});
test('red yellow green are identical in 3D numeric and card/plan CSS; reopening is red', () => {
  for (const status of ['pendiente', 'asignada', 'en_proceso', 'resuelta', 'reabierta'])
    assert.equal(incidentPinColor(status), Number.parseInt(incidentPresentation(status).color.slice(1), 16));
  assert.equal(incidentPresentation('pendiente').color, '#d52f40'); assert.equal(incidentPresentation('reabierta').color, '#d52f40');
  assert.equal(incidentPresentation('en_proceso').color, '#e4a300'); assert.equal(incidentPresentation('resuelta').color, '#15945b');
});
test('new orbit label is whole-word text and geometry remains circular with eight destinations', () => {
  const nodes = spaceOrbitPositions(390), orbit = nodes.find(n => n.id === 'incidents');
  assert.equal(nodes.length, 8); assert.equal(orbit.label, 'Incidencias / Soluciones');
  assert.deepEqual(spaceOrbitLabelLines(orbit.label), ['Incidencias', '/ Soluciones']);
  assert.match(solutionAiPrompt('Grieta', 'Superficie marcada'), /No inventes precios/);
});
