import test from 'node:test';
import assert from 'node:assert/strict';
import { GO_SOLUTION_COMMERCIAL_MODES, prepareGoSolutionCommercialIntent, goSolutionCommercialDecision,
  prepareSolutionShoppingCommand } from '../lib/solutions/goSolutionCommercial.ts';
import { applyShoppingOperation, emptyShopping } from '../lib/shoppingNote.ts';
const date = '2026-12-04T12:00:00Z';
const intent = (mode = 'incluido_profesional') => prepareGoSolutionCommercialIntent({ mode, userId: 'owner', organizationId: null, configuredAt: date, verifiedAdmin: true });
const central = () => ({ authority: 'central_go_contracts', verified: true, userId: 'owner', organizationId: null,
  mode: 'incluido_profesional', contractId: 'central-contract-fixture', contractStatus: 'active', canExecuteGo: true,
  checkedAt: '2026-12-04T11:00:00Z', validUntil: '2026-12-04T13:00:00Z' });
const source = { userId: 'owner', organizationId: null, spaceId: 'space', incidentId: 'incident', versionId: 'model-v1' };
const material = { id: 'm1', kind: 'material', name: 'Material de prueba', requirements: 'Acabado aportado por el usuario', quantity: 2, unit: 'unidades' };
const input = () => ({ source: { ...source }, solutionId: 'solution-v1', resources: [{ ...material }],
  destination: { scope: { userId: 'owner', context: 'live:ADMIN' }, organizationId: null, listId: 'list-1', revision: 3 },
  operationId: 'operation-fixture-1', preparedOn: '2026-12-04' });

test('all three ADMIN modes are intents only, with no activation, tariff or billing', () => {
  for (const mode of GO_SOLUTION_COMMERCIAL_MODES) {
    const value = intent(mode); assert.equal(value.mode, mode); assert.equal(value.enabled, false); assert.equal(value.billingEnabled, false);
    assert.equal(value.activation, 'pending_central_authorization'); assert.equal('price' in value, false);
    assert.equal(goSolutionCommercialDecision(value, 'owner', null, date).mayRequestExecution, false);
  }
  assert.throws(() => prepareGoSolutionCommercialIntent({ mode: 'independiente', userId: 'owner', organizationId: null, configuredAt: date, verifiedAdmin: false }));
});
test('local plans/publication flags cannot substitute verified central contract evidence', () => {
  for (const evidence of [undefined, { available: true }, { ...central(), verified: false }, { ...central(), authority: 'local' }])
    assert.equal(goSolutionCommercialDecision(intent(), 'owner', evidence, date).mayRequestExecution, false);
});
test('central evidence must match the current account, organization and configured modality', () => {
  for (const change of [{ userId: 'another' }, { organizationId: 'another' }, { mode: 'independiente' }])
    assert.equal(goSolutionCommercialDecision(intent(), 'owner', { ...central(), ...change }, date).mayRequestExecution, false);
  assert.equal(goSolutionCommercialDecision(intent(), 'different-current-user', central(), date).mayRequestExecution, false);
  assert.equal(goSolutionCommercialDecision(intent(), 'another', { ...central(), userId: 'another' }, date).mayRequestExecution, false);
  assert.equal(goSolutionCommercialDecision(intent(), '', { ...central(), userId: '' }, date).mayRequestExecution, false);
});
test('suspended contract, denied permission or stale evidence cannot request real execution', () => {
  for (const change of [{ contractStatus: 'suspended' }, { canExecuteGo: false }, { contractId: '' },
    { checkedAt: '2026-12-05T00:00:00Z' }, { validUntil: date }, { validUntil: 'invalid' }])
    assert.equal(goSolutionCommercialDecision(intent(), 'owner', { ...central(), ...change }, date).mayRequestExecution, false);
});
test('only matching current central evidence permits requesting the real engine; billing remains off', () => {
  const value = goSolutionCommercialDecision(intent(), 'owner', central(), date);
  assert.equal(value.mayRequestExecution, true); assert.equal(value.authority, 'central_go_contracts'); assert.equal(value.billingEnabled, false);
});
test('pure material handoff preserves scope, revision, operation and private source attribution without buying', () => {
  const before = input(), snapshot = structuredClone(before), result = prepareSolutionShoppingCommand(before);
  assert.deepEqual(before, snapshot); assert.deepEqual(result.scope, before.destination.scope);
  assert.equal(result.listId, 'list-1'); assert.equal(result.command.revision, 3); assert.equal(result.command.operationId, before.operationId);
  assert.equal(result.attribution.incidentId, source.incidentId); assert.equal(result.attribution.modelVersionId, source.versionId);
  assert.equal(result.attribution.solutionId, before.solutionId); assert.deepEqual(result.attribution.resourceIds, ['m1']);
  assert.equal(result.execution, 'not_executed'); assert.equal(result.requiresCentralAuthorization, true); assert.equal(result.purchaseConfirmed, false);
  const draft = result.command.changes[0].draft; assert.equal(draft.price, ''); assert.equal(draft.store, ''); assert.equal(draft.notes, material.requirements);
  assert.equal(draft.notes.includes(source.incidentId), false); assert.equal(draft.notes.includes(source.versionId), false);
});
test('repreparing a retry is deterministic and canonical GO Compras applies the operation only once', () => {
  const a = prepareSolutionShoppingCommand(input()), b = prepareSolutionShoppingCommand(input()); assert.deepEqual(a, b);
  const first = applyShoppingOperation(emptyShopping(), a.command), retry = applyShoppingOperation(first, b.command);
  assert.equal(first.items.length, 1); assert.equal(retry.items.length, 1); assert.deepEqual(retry, first);
  assert.equal(retry.items[0].quantity, 2); assert.equal(retry.items[0].bought, false); assert.equal(retry.items[0].prices.length, 0);
});
test('tools and professionals are not silently converted into purchases', () => {
  const request = input(); request.resources.push({ ...material, id: 'tool', kind: 'tool' }, { ...material, id: 'pro', kind: 'professional' });
  const result = prepareSolutionShoppingCommand(request); assert.equal(result.command.changes.length, 1); assert.deepEqual(result.attribution.resourceIds, ['m1']);
});
test('mismatched destination account/company and unknown contexts fail before any dispatch', () => {
  for (const change of [{ scope: { userId: 'other', context: 'live:ADMIN' } }, { organizationId: 'other' },
    { scope: { userId: 'owner', context: 'demo:USER' } }, { scope: { userId: 'owner', context: 'live:BUSINESS' } }]) {
    const request = input(); request.destination = { ...request.destination, ...change };
    assert.throws(() => prepareSolutionShoppingCommand(request));
  }
});
test('fractional quantities, unknown package units and duplicate materials are never guessed or rounded', () => {
  for (const change of [{ quantity: .5 }, { unit: 'cartucho por determinar' }, { quantity: -1 }, { quantity: Infinity }]) {
    const request = input(); request.resources = [{ ...material, ...change }]; assert.throws(() => prepareSolutionShoppingCommand(request));
  }
  const repeated = input(); repeated.resources.push({ ...material }); assert.throws(() => prepareSolutionShoppingCommand(repeated));
  const named = input(); named.resources.push({ ...material, id: 'm2' }); assert.throws(() => prepareSolutionShoppingCommand(named));
});
test('missing operation/list/source, invalid revisions and impossible dates cannot prepare writes', () => {
  for (const change of [{ operationId: '' }, { preparedOn: '2026-02-29' }, { resources: [] }])
    assert.throws(() => prepareSolutionShoppingCommand({ ...input(), ...change }));
  for (const revision of [-1, 1.5, NaN]) { const request = input(); request.destination.revision = revision; assert.throws(() => prepareSolutionShoppingCommand(request)); }
});

