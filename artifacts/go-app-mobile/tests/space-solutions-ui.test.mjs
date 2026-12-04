import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as contract from '../lib/solutions/solutionContract.ts';
import { createSolutionRepository } from '../lib/solutions/solutionRepository.ts';
import { incidentPresentation } from '../components/espacios/incidentPresentation.ts';
const require = createRequire(import.meta.url);
const { React, createRoot, document: dom, evaluate, rn } = require('./helpers/react-lifecycle.cjs');

async function fixture({ statusOperation, state = 'pendiente' } = {}) {
  const records = new Map(), data = new Map(), calls = { status: [], closed: 0, exited: 0, ai: 0, copied: [], alerts: [] };
  const scope = { userId: 'owner', organizationId: null, spaceId: 'salon', incidentId: 'incident', versionId: 'hybrid-original' };
  const storage = { getItem: async k => data.get(k) ?? null, setItem: async (k, v) => { data.set(k, v); } };
  const repository = createSolutionRepository(storage); let sessionListener, identity = 'owner';
  const native = name => props => { const key = React.useId(); records.set(key, props); return React.createElement('div', { 'data-record': key }, typeof props.children === 'function' ? props.children({ pressed: false }) : props.children); };
  const natives = Object.fromEntries(['View', 'Text', 'TextInput', 'Modal', 'ScrollView', 'KeyboardAvoidingView', 'Pressable', 'ActivityIndicator'].map(n => [n, native(n)]));
  const nativeApi = { ...rn, ...natives, Alert: { alert: (title, message, buttons) => calls.alerts.push({ title, message, buttons }) }, Linking: { openURL: async url => { calls.url = url; } } };
  const { runGoPressAction } = evaluate('components/ui/goPressAction.ts');
  const { GoPressable } = evaluate('components/ui/GoPressable.tsx', { 'react-native': nativeApi, './goPressAction': { runGoPressAction } });
  const { IncidentSolutionsPanel } = evaluate('components/solutions/IncidentSolutionsPanel.tsx', {
    'react-native': nativeApi, '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    'expo-clipboard': { setStringAsync: async s => calls.copied.push(s) }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../ui/GoPressable': { GoPressable }, '../ui/GoNavigationHand': { GoNavigationHand: React.createContext('right') },
    '../espacios/SpaceFloatingNavigation': { SpaceFloatingNavigation: props => React.createElement(natives.View, { ...props, testID: 'navigation' }) },
    '../espacios/SpaceChoicePicker': { SpaceChoicePicker: native('Picker') }, '../espacios/SpaceDateControl': { SpaceDateControl: native('Date') },
    '../espacios/incidentPresentation': { incidentPresentation }, '@/lib/authSession': { captureAuthIdentity: async () => ({ userId: identity }) },
    '@/data/adminAccess': { getAdminAccess: async () => ({ allowed: true, userId: identity }) },
    '@/lib/sessionEvents': { onSessionChanged: listener => { sessionListener = listener; return () => {}; } },
    '@/lib/solutions/solutionRepository': { createSolutionRepository: () => repository }, '@/lib/solutions/solutionContract': contract,
  });
  const container = dom.createElement('div'), root = createRoot(container);
  let incident = { id: 'incident', title: 'Grieta de prueba', description: 'Fixture de pruebas', status: state };
  const render = () => root.render(React.createElement(IncidentSolutionsPanel, { scope, incident,
    onStatus: async status => { calls.status.push(status); if (statusOperation) await statusOperation(status); incident = { ...incident, status }; render(); return true; },
    onClose: () => { calls.closed++; }, onExit: () => { calls.exited++; }, onGoAi: () => { calls.ai++; } }));
  const settle = fn => React.act(async () => { await fn?.(); for (let i = 0; i < 30; i++) await Promise.resolve(); });
  const nodes = n => [n, ...n.childNodes.flatMap(nodes)];
  const props = () => nodes(container).map(n => records.get(n.attributes?.['data-record'])).filter(Boolean);
  const get = id => { const p = props().find(p => p.testID === id); assert.ok(p, 'Missing ' + id); return p; };
  const text = label => { const p = props().find(p => p.accessibilityLabel === label); assert.ok(p, 'Missing input ' + label); return p; };
  const button = label => { const node = nodes(container).find(n => n.textContent === label && records.get(n.attributes?.['data-record'])?.accessibilityRole === 'button'); assert.ok(node, 'Missing button '+label); return records.get(node.attributes['data-record']); };
  await settle(render);
  return { calls, get, text, button, props, settle, container, repository, scope,
    revoke: () => { identity = 'other'; sessionListener(); }, close: () => settle(() => root.unmount()) };
}
test('real UI can create an alternative, keep it, choose yellow, then explicitly confirm green', async () => {
  const f = await fixture();
  await f.settle(() => f.get('solution-new').onPress());
  await f.settle(() => f.text('Nombre de la solución').onChangeText('Reparar junta'));
  await f.settle(() => f.text('Propuesta').onChangeText('Inspección previa y reparación'));
  await f.settle(() => f.get('solution-save').onPress());
  assert.match(f.container.textContent, /Reparar junta/);
  await f.settle(() => f.get('solution-select').onPress()); assert.deepEqual(f.calls.status, ['en_proceso']);
  await f.settle(() => f.get('solution-resolve').onPress());
  assert.equal(f.calls.status.length, 1, 'dialog has not confirmed resolution');
  await f.settle(() => f.calls.alerts.at(-1).buttons[0].onPress());
  assert.equal(f.calls.status.length, 1, 'cancel leaves yellow intact');
  await f.settle(() => f.get('solution-resolve').onPress());
  await f.settle(() => f.calls.alerts.at(-1).buttons[1].onPress());
  assert.deepEqual(f.calls.status, ['en_proceso', 'resuelta']);
  const file = await f.repository.load(f.scope); assert.equal(file.confirmed.solutionId, file.selectedId);
  assert.match(f.container.textContent, /Solucionada/); await f.close();
});
test('delayed incident gateway blocks duplicate presses immediately and preserves proposal on failure', async () => {
  let reject; const wait = new Promise((_, no) => { reject = no; });
  const f = await fixture({ statusOperation: () => wait });
  await f.settle(() => f.get('solution-example').onPress());
  const button = f.get('solution-select');
  await f.settle(() => { button.onPress(); button.onPress(); });
  assert.equal(f.calls.status.length, 1); assert.equal(f.get('solution-select').disabled, true);
  await f.settle(() => reject(Error('Sin conexión')));
  assert.equal(f.get('solution-select').disabled, false); assert.match(f.container.textContent, /El borrador se conserva/);
  assert.equal((await f.repository.load(f.scope)).proposals.length, 1); assert.doesNotMatch(f.container.textContent, /Solución elegida · gestión iniciada/);
  await f.close();
});
test('example is explicit, comparison keeps unknown prices and clicking twice does not duplicate it', async () => {
  const f = await fixture(); await f.settle(() => f.get('solution-example').onPress()); await f.settle(() => f.get('solution-example').onPress());
  assert.equal((await f.repository.load(f.scope)).proposals.length, 1);
  assert.match(f.container.textContent, /no es una propuesta de GO IA ni una oferta real/);
  assert.match(f.container.textContent, /Proveedor de ejemplo A/); assert.match(f.container.textContent, /Sin comprobar/);
  assert.equal(f.calls.ai, 0); await f.close();
});
test('GO IA opens only after explicit user action with copied consultation, never an automatic paid call', async () => {
  const f = await fixture(); assert.equal(f.calls.ai, 0);
  await f.settle(() => f.get('solution-ai').onPress()); assert.equal(f.calls.ai, 0);
  await f.settle(() => f.get('solution-ai-open').onPress());
  assert.equal(f.calls.ai, 1); assert.match(f.calls.copied[0], /Grieta de prueba/); await f.close();
});
test('changing session clears sensitive records and closes the panel', async () => {
  const f = await fixture(); await f.settle(() => f.get('solution-example').onPress());
  await f.settle(f.revoke); assert.equal(f.calls.closed, 1);
  assert.doesNotMatch(f.container.textContent, /Proveedor de ejemplo A/); await f.close();
});
test('comparison editor saves supplied evidence, computes totals and attaches a product to the solution', async () => {
  const f = await fixture(); await f.settle(() => f.get('solution-example').onPress());
  await f.settle(() => f.button('Comparar proveedores').onPress());
  for (const [label, value] of [['Proveedor', 'Fixture privado'], ['Producto', 'Producto aportado'], ['Precio unitario (vacío si desconocido)', '12,30'],
    ['Envío (vacío si desconocido)', '2,50'], ['Cantidad de presentaciones', '2'], ['Fuente de la información', 'Factura de prueba, sin oferta real']])
    await f.settle(() => f.text(label).onChangeText(value));
  await f.settle(() => f.get('solution-offer-save').onPress());
  const doc = await f.repository.load(f.scope), proposal = doc.proposals[0], offer = proposal.offers.find(o => o.supplier === 'Fixture privado');
  assert.equal(offer.unitPrice, 12.30); assert.equal(offer.shipping, 2.50); assert.equal(offer.url, null);
  assert.deepEqual(contract.offerTotal(offer), { subtotal: 24.60, total: 27.10 });
  const choices = f.props().filter(p => p.accessibilityRole === 'button' && p.onPress);
  assert.ok(choices.length > 0);
  // The UI's product choice persists independently of the incident status.
  await f.settle(() => f.button('Incorporar a solución').onPress());
  assert.equal((await f.repository.load(f.scope)).proposals[0].selectedOfferIds.length, 1);
  assert.equal(f.calls.status.length, 0); await f.close();
});
test('standard Close exits directly after saving, but lets the user keep an unsaved proposal', async () => {
  const f = await fixture();
  await f.settle(() => f.get('navigation').onExit()); assert.equal(f.calls.exited, 1); assert.equal(f.calls.alerts.length, 0);
  await f.settle(() => f.get('solution-new').onPress());
  await f.settle(() => f.text('Nombre de la solución').onChangeText('Borrador por conservar'));
  await f.settle(() => f.get('navigation').onBack()); assert.equal(f.calls.alerts.length, 1);
  await f.settle(() => f.calls.alerts.at(-1).buttons[0].onPress());
  assert.equal(f.text('Nombre de la solución').value, 'Borrador por conservar'); await f.close();
});
