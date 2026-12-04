import test from 'node:test';
import assert from 'node:assert/strict';
import { createCentralConsultationDraftStore, stageCentralConsultationDraft, takeCentralConsultationDraft, CENTRAL_CONSULTATION_DRAFT_TTL } from '../lib/centralConsultationDraft.ts';
import { notifySessionChanged } from '../lib/sessionEvents.ts';

test('spaces prefill is scoped to account and explicit workspace and consumed only once', () => {
  const store = createCentralConsultationDraftStore(() => 1000);
  const key = store.stage('owner', '  Consulta privada  ');
  assert.equal(store.take('other', { spaceWorkspace: true }), undefined);
  assert.equal(store.take('owner', {}), undefined);
  assert.equal(store.take('owner', { spaceIncidentId: 'incident' }), undefined);
  assert.deepEqual(store.take('owner', { spaceWorkspace: true }), { key, text: 'Consulta privada' });
  assert.equal(store.take('owner', { spaceWorkspace: true }), undefined);
});
test('incident prefill requires the exact incident even inside the same workspace', () => {
  const store = createCentralConsultationDraftStore();
  store.stage('owner', 'Incidencia concreta', 'incident-1');
  assert.equal(store.take('owner', { spaceWorkspace: true }), undefined);
  assert.equal(store.take('owner', { spaceIncidentId: 'incident-2' }), undefined);
  assert.equal(store.take('owner', { spaceIncidentId: 'incident-1' }).text, 'Incidencia concreta');
});
test('draft expires after five minutes and a new stage replaces the pending request for that account', () => {
  let now = 1000; const store = createCentralConsultationDraftStore(() => now);
  const first = store.stage('owner', 'Primera');
  const second = store.stage('owner', 'Segunda'); assert.ok(second > first);
  assert.equal(store.take('owner', { spaceWorkspace: true }).text, 'Segunda');
  store.stage('owner', 'Caducada'); now += CENTRAL_CONSULTATION_DRAFT_TTL;
  assert.equal(store.take('owner', { spaceWorkspace: true }), undefined);
});
test('session identity change discards pending text without exposing or persisting it', () => {
  stageCentralConsultationDraft('owner', 'Texto privado temporal');
  notifySessionChanged();
  assert.equal(takeCentralConsultationDraft('owner', { spaceWorkspace: true }), undefined);
});
test('invalid or oversized requests are rejected and prefill has no executable payload', () => {
  const store = createCentralConsultationDraftStore();
  for (const args of [['', 'Hello'], ['owner', ''], ['owner', 'x'.repeat(4001)], ['owner', 'Hello', '../other']])
    assert.throws(() => store.stage(...args));
  store.stage('owner', 'El usuario revisará y enviará la consulta');
  assert.deepEqual(Object.keys(store.take('owner', { spaceWorkspace: true })).sort(), ['key', 'text']);
});
