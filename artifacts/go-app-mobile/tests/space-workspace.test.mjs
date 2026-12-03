import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpaceWorkspaceStore, accessibleActiveSpace, preferredSpaceModel, pushWorkspacePage, backWorkspacePage } from '../components/espacios/spaceWorkspace.ts';
import { registerSpaceNavigation, spaceNavigationRequest, executeSpaceNavigation } from '../components/espacios/spaceNavigationBridge.ts';
const salon = '5111d445-783c-44e4-be07-0360014ae4af', cocina = '0111d445-783c-44e4-be07-0360014ae4af';
const old = 'd9071763-dbb9-43e1-8800-bce0522e89ce', candidate = 'a9071763-dbb9-43e1-8800-bce0522e89ce';

test('active space and explicit model survive reopening, isolated by account and current grants', async () => {
  const data = new Map(), storage = { getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { data.set(key, value); } };
  const store = createSpaceWorkspaceStore(storage);
  await store.save('raul', { activeSpaceId: salon, models: { [salon]: old } });
  assert.equal((await createSpaceWorkspaceStore(storage).load('raul')).activeSpaceId, salon);
  assert.equal((await store.load('other')).activeSpaceId, null);
  assert.equal(accessibleActiveSpace([{ id: cocina }], (await store.load('raul')).activeSpaceId), null);
  assert.equal(preferredSpaceModel([{ versionId: old }, { versionId: candidate }], old)?.versionId, old);
  assert.equal(preferredSpaceModel([{ versionId: old }, { versionId: candidate }]), null, 'no experimental auto replacement');
  assert.equal(preferredSpaceModel([{ versionId: candidate }], old), null, 'a missing preferred version is not silently replaced');
  await assert.rejects(store.save('raul', { activeSpaceId: 'invalid', models: {} }));
});

test('back is one screen, not reset, for the four required routes', () => {
  for (const [source, target] of [['videos', 'player'], ['visit', 'viewer'], ['home', 'videos'], ['plans', 'photos']]) {
    const stack = pushWorkspacePage(pushWorkspacePage(['workspace'], source), target);
    assert.deepEqual(backWorkspacePage(stack), ['workspace', source]);
    assert.strictEqual(pushWorkspacePage(stack, target), stack, 'duplicate navigation does not add a layer');
  }
});

test('GO IA navigation uses a bounded authorized context, no provider and no false execution', async () => {
  const calls = [];
  const dispose = registerSpaceNavigation('raul', { spaceId: salon, name: 'SALÓN', open: async action => calls.push(action) });
  for (const [text, action] of [['Muéstrame los vídeos del salón', 'videos'], ['Abre la última reconstrucción', 'visit'],
    ['Enséñame las incidencias pendientes', 'incidents'], ['Quiero grabar otro vídeo', 'capture'], ['Abre el plano', 'plan']]) {
    const request = spaceNavigationRequest('raul', text); assert.equal(request?.action, action);
    assert.equal(calls.length, 0); // merely understanding a request performs no action
  }
  assert.equal(spaceNavigationRequest('other', 'Abre los vídeos'), null);
  const request = spaceNavigationRequest('raul', 'Abre los vídeos');
  await executeSpaceNavigation('raul', request); assert.deepEqual(calls, ['videos']);
  dispose(); await assert.rejects(executeSpaceNavigation('raul', request));
});
