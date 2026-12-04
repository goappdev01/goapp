import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { visual } from '../../../lib/api-zod/tests/helpers/go-visual-loader.mjs';
const require = createRequire(import.meta.url);
const { React, createRoot, document: dom, evaluate, rn } = require('./helpers/react-lifecycle.cjs');
const structure = evaluate('../../lib/api-zod/src/catalog-structure.ts', { zod: require('zod') });
const api = { ...structure, ...visual };
const examples = evaluate('data/goVisualExamples.ts', { '@workspace/api-zod': api });
const drafts = evaluate('data/goVisualExampleDrafts.ts', { '@workspace/api-zod': api });
const plain = value => JSON.parse(JSON.stringify(value));
const accountA = '11111111-1111-4111-8111-111111111111', accountB = '22222222-2222-4222-8222-222222222222';
function memory() {
  const values = new Map(), reads = [], writes = [];
  return { values, reads, writes,
    async getItem(key) { reads.push(key); return values.get(key) ?? null; },
    async setItem(key, value) { writes.push({ key, value }); values.set(key, value); },
  };
}
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

// Real React, Canvas, common press control, example data, SVG template and draft repository.
// Only native platform surfaces, storage, identity/navigation and the manually opened chat are injected.
async function fixture({ storage = memory(), access: initialAccess = {}, adminView = true } = {}) {
  const records = new Map(), calls = { remote: [], chat: [], navigation: [] };
  let access = { userId: accountA, allowed: true, checking: false, unavailable: false, ...initialAccess };
  let view = { isAdminView: adminView };
  const native = name => props => {
    const key = React.useId(); records.set(key, props);
    return React.createElement('div', { 'data-native': name, 'data-record': key },
      typeof props.children === 'function' ? props.children({ pressed: false }) : props.children);
  };
  const natives = Object.fromEntries(['View', 'Text', 'TextInput', 'Image', 'ScrollView', 'Pressable', 'ActivityIndicator', 'KeyboardAvoidingView'].map(name => [name, native(name)]));
  const FlatList = props => React.createElement(natives.View, props, props.data.map((item, index) =>
    React.createElement(React.Fragment, { key: props.keyExtractor(item) }, props.renderItem({ item, index }))));
  const nativeApi = { ...rn, ...natives, FlatList, PanResponder: { create: pan => ({ panHandlers: pan }) },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} },
    Alert: { alert() { throw Error('Unexpected generic alert'); } },
  };
  const { runGoPressAction } = evaluate('components/ui/goPressAction.ts');
  const { GoPressable } = evaluate('components/ui/GoPressable.tsx', { 'react-native': nativeApi, './goPressAction': { runGoPressAction } });
  const svg = { __esModule: true, default: native('Svg'), ...Object.fromEntries(['Ellipse', 'Polygon', 'Rect', 'Line', 'Path', 'Text'].map(name => [name, native('Svg' + name)])) };
  const shared = { 'react-native': nativeApi, '@/components/ui/GoPressable': { GoPressable },
    '@/contexts/LanguageContext': { useLanguage: () => ({ lang: 'es' }) }, '@workspace/api-zod': api, 'react-native-svg': svg };
  const { GoVisualCanvas } = evaluate('components/catalog/GoVisualCanvas.tsx', shared);
  const { GoVisualExampleSurface } = evaluate('components/catalog/GoVisualExampleSurface.tsx', shared);
  const hand = React.createContext('right');
  const forbidden = name => async (...args) => { calls.remote.push({ name, args }); throw Error('Unexpected remote operation: ' + name); };
  const { GoVisualPlayground } = evaluate('components/catalog/GoVisualPlayground.tsx', { ...shared,
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    'expo-router': { router: { replace: path => calls.navigation.push(['replace', path]), canGoBack: () => false, back: () => calls.navigation.push(['back']) } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '@/contexts/GoAdminAccessContext': { useAdminAccess: () => access },
    '@/contexts/GoViewContext': { useGoView: () => view },
    '@/components/ui/GoNavigationHand': { GoNavigationHand: hand },
    '@/components/ui/GoCloseButton': { GoCloseButton: props => React.createElement(GoPressable, props) },
    '@/components/ui/GoNavigationFloating': { GoNavigationFloating: natives.View },
    '@/components/ai/GoAiIdentity': { GoAiIdentity: natives.View },
    '@/components/GOChatScreen': { GOChatScreen: props => { calls.chat.push(props); return React.createElement(natives.View, { testID: 'manual-chat', ...props }); } },
    '@/components/KeyboardAwareScrollViewCompat': { KeyboardAwareScrollViewCompat: natives.ScrollView },
    '@/data/booking': { getAuthenticatedUserId: async () => access.userId,
      supabaseApiRequest: forbidden('supabaseApiRequest'), createHold: forbidden('createHold'), claimSlot: forbidden('claimSlot') },
    '@/data/goVisualExamples': examples, '@/data/goVisualExampleDrafts': drafts,
    './GoVisualCanvas': { GoVisualCanvas }, './GoVisualExampleSurface': { GoVisualExampleSurface },
  });
  const route = evaluate('app/go-visual.tsx', { '@/components/catalog/GoVisualPlayground': { GoVisualPlayground } });
  assert.equal(route.default, GoVisualPlayground);
  const container = dom.createElement('div'), root = createRoot(container);
  const render = () => root.render(React.createElement(GoVisualPlayground));
  const settle = fn => React.act(async () => { await fn?.(); for (let i = 0; i < 50; i++) await Promise.resolve(); });
  const nodes = node => [node, ...node.childNodes.flatMap(nodes)];
  const entries = () => nodes(container).map(node => ({ node, props: records.get(node.attributes?.['data-record']) })).filter(entry => entry.props);
  const props = () => entries().map(entry => entry.props);
  const get = id => { const result = props().find(p => p.testID === id); assert.ok(result, 'Missing ' + id + ': ' + container.textContent); return result; };
  const has = id => props().some(p => p.testID === id);
  const measure = async () => { if (has('go-visual-surface')) await settle(() => get('go-visual-surface').onLayout({ nativeEvent: { layout: { width: 358 } } })); };
  const stored = (id, account = accountA) => [...storage.values.values()].map(raw => JSON.parse(raw)).find(value => value.exampleId === id && value.accountId === account);
  await settle(render); await measure();
  return { calls, storage, get, has, props, stored, settle,
    text: id => id ? entries().find(entry => entry.props.testID === id)?.node.textContent : container.textContent,
    async press(id) { await settle(() => get(id).onPress({ nativeEvent: {} })); await measure(); },
    async access(patch, viewPatch) { access = { ...access, ...patch }; view = { ...view, ...viewPatch }; await settle(render); await measure(); },
    async close() { await settle(() => root.unmount()); assert.deepEqual(calls.remote, []); },
  };
}
const offers = (stored, zoneId) => stored.selection.zones.find(zone => zone.zoneId === zoneId)?.offerMembershipIds ?? [];
const multi = async (f, first, second) => { await f.press('visual-multiple'); await f.press('visual-target-' + first); await f.press('visual-target-' + second); };

test('real example fixtures validate twenty nails and three verified courts with per-target preview charges', () => {
  const nails = examples.createGoVisualExample('nails'), courts = examples.createGoVisualExample('courts');
  for (const [example, count] of [[nails, 20], [courts, 3]]) {
    const doc = api.validateGoVisualDocument(example.document, example.document.scope, example.catalog, example.items, example.resources);
    assert.equal(doc.zones.length, count); assert.equal(example.demo, true);
    assert.equal(new Set(doc.zones.map(zone => zone.id)).size, count);
  }
  assert.equal(nails.document.zones.filter(zone => zone.name.startsWith('Mano')).length, 10);
  assert.equal(nails.document.zones.filter(zone => zone.name.startsWith('Pie')).length, 10);
  assert.equal(courts.resources.size, 3);
  const selection = { documentId: nails.document.id, revision: nails.document.revision,
    zones: nails.document.zones.map(zone => ({ zoneId: zone.id, offerMembershipIds: ['offer-color-red'] })) };
  const preview = examples.goVisualExamplePreview(nails, selection);
  assert.equal(preview.totalCents, 1000); assert.equal(preview.selectedTargets, 20);
  assert.equal(preview.intent.targets.length, 20); assert.equal(preview.source, 'EXPLICIT_FIXTURE');
  assert.equal('totalPrice' in preview.intent, false);
});

test('real host and Canvas partially/full clone nail choices and restore them after reopening', async () => {
  const storage = memory(), f = await fixture({ storage });
  try {
    assert.equal(f.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 20);
    assert.ok(f.has('visual-custom-surface')); assert.match(f.text(), /precios ficticios.*sin reserva/);
    await f.press('visual-target-nail-0'); await f.press('visual-offer-offer-color-red'); await f.press('visual-offer-offer-length-short');
    assert.equal(f.props().filter(p => p.fill === '#B31F44').length, 1);
    await f.press('visual-target-nail-1'); await f.press('visual-offer-offer-color-blue'); await f.press('visual-offer-offer-length-long');
    await multi(f, 'nail-0', 'nail-1'); await f.press('visual-clone-partial-open'); await f.press('visual-clone-group-color'); await f.press('visual-clone-apply');
    assert.deepEqual(offers(f.stored('nails'), 'nail-1'), ['offer-length-long', 'offer-color-red']);
    await f.press('visual-clone'); assert.deepEqual(offers(f.stored('nails'), 'nail-1'), ['offer-color-red', 'offer-length-short']);
    await f.press('visual-undo'); assert.deepEqual(offers(f.stored('nails'), 'nail-1'), ['offer-length-long', 'offer-color-red']);
    await f.press('visual-review'); assert.ok(f.has('visual-example-review')); assert.match(f.text(), /No se ha creado ninguna reserva/);
    assert.equal(f.calls.chat.length, 0);
  } finally { await f.close(); }
  const reopened = await fixture({ storage });
  try {
    await reopened.press('visual-target-nail-1');
    assert.equal(reopened.get('visual-offer-offer-color-red').accessibilityState.checked, true);
    assert.equal(reopened.get('visual-offer-offer-length-long').accessibilityState.checked, true);
    assert.equal(reopened.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 20);
  } finally { await reopened.close(); }
});

test('template switching preserves separate selections and edited court geometry through the real repository', async () => {
  const f = await fixture();
  try {
    await f.press('visual-target-nail-0'); await f.press('visual-offer-offer-color-red');
    await f.press('visual-example-courts'); assert.equal(f.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 3);
    await f.press('visual-target-court-0'); await f.press('visual-offer-offer-court-60'); await f.press('visual-offer-offer-racket');
    assert.match(f.text('visual-example-total'), /15/);
    await f.press('visual-example-mode'); await f.settle(() => f.get('visual-zone-name').onChangeText('Pista de prueba'));
    await f.press('visual-rename-zone'); assert.equal(f.stored('courts').document.zones[0].name, 'Pista de prueba');
    await f.press('visual-size-width-plus'); assert.ok(Math.abs(f.stored('courts').document.zones[0].box.width - .264) < 1e-10);
    await f.press('visual-example-nails'); assert.equal(f.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 20);
    await f.press('visual-target-nail-0'); assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.checked, true);
    await f.press('visual-example-courts'); await f.press('visual-target-court-0');
    assert.match(f.text(), /Pista de prueba/); assert.ok(Math.abs(f.stored('courts').document.zones[0].box.width - .264) < 1e-10);
    assert.equal(f.get('visual-offer-offer-court-60').accessibilityState.checked, true);
    assert.equal(f.stored('courts').document.zones[0].name, 'Pista de prueba');
    assert.deepEqual(offers(f.stored('nails'), 'nail-0'), ['offer-color-red']);
    assert.equal(f.storage.values.size, 2); assert.equal(f.calls.chat.length, 0);
  } finally { await f.close(); }
});

test('ADMIN guard blocks all draft IO, revocation hides content and another account cannot inherit choices', async () => {
  const f = await fixture({ access: { allowed: false } });
  try {
    assert.equal(f.has('go-visual-example-workspace'), false); assert.equal(f.storage.reads.length, 0);
    await f.access({ allowed: true }, { isAdminView: false }); assert.equal(f.storage.reads.length, 0);
    await f.access({}, { isAdminView: true }); await f.press('visual-target-nail-0'); await f.press('visual-offer-offer-color-red');
    const writes = f.storage.writes.length;
    await f.access({ allowed: false }); assert.equal(f.has('go-visual-canvas'), false); assert.equal(f.has('visual-example-total'), false);
    assert.equal(f.storage.writes.length, writes);
    await f.access({ userId: accountB, allowed: true }); await f.press('visual-target-nail-0');
    assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.checked, false);
    await f.press('visual-offer-offer-color-blue'); assert.deepEqual(offers(f.stored('nails', accountB), 'nail-0'), ['offer-color-blue']);
    await f.access({ userId: accountA }); await f.press('visual-target-nail-0');
    assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.checked, true);
    assert.equal(f.get('visual-offer-offer-color-blue').accessibilityState.checked, false);
    await f.access({ unavailable: true }); assert.equal(f.has('go-visual-canvas'), false);
    assert.equal(f.calls.chat.length, 0);
  } finally { await f.close(); }
});

test('switching during a pending save never moves the old draft into the new template', async () => {
  const storage = memory(), originalSet = storage.setItem, gate = deferred(); let waiting = true;
  storage.setItem = async (key, value) => { if (waiting) { waiting = false; await gate.promise; } await originalSet(key, value); };
  const f = await fixture({ storage });
  try {
    await f.press('visual-target-nail-0'); await f.press('visual-offer-offer-color-red');
    assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.busy, true);
    await f.press('visual-example-courts'); assert.equal(f.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 3);
    await f.settle(() => gate.resolve()); assert.equal(f.props().filter(p => p.testID?.startsWith('visual-zone-')).length, 3);
    await f.press('visual-target-court-0'); assert.equal(f.get('visual-offer-offer-court-60').accessibilityState.checked, false);
    await f.press('visual-example-nails'); await f.press('visual-target-nail-0');
    assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.checked, true);
    assert.equal(f.stored('nails').exampleId, 'nails'); assert.equal(f.stored('courts'), undefined);
  } finally { gate.resolve(); await f.close(); }
});

test('a storage failure keeps the last choices, permits retry and never opens AI automatically', async () => {
  const storage = memory(), originalSet = storage.setItem; let fail = true;
  storage.setItem = async (key, value) => { if (fail) throw Error('Fixture disk unavailable'); await originalSet(key, value); };
  const f = await fixture({ storage });
  try {
    await f.press('visual-target-nail-0'); await f.press('visual-offer-offer-color-red'); assert.ok(f.has('visual-action-error'));
    assert.equal(f.get('visual-offer-offer-color-red').accessibilityState.checked, false); assert.equal(storage.values.size, 0);
    fail = false; await f.press('visual-offer-offer-color-red'); assert.deepEqual(offers(f.stored('nails'), 'nail-0'), ['offer-color-red']);
    assert.equal(f.calls.chat.length, 0); await f.press('visual-example-ai'); assert.ok(f.has('manual-chat'));
    assert.equal(f.calls.chat.at(-1).visible, true); assert.equal(f.calls.chat.at(-1).handedness, 'right');
  } finally { await f.close(); }
});

test('SVG selection changes color and length while preserving twenty individual nail targets', () => {
  const svg = { __esModule: true, default: 'svg', Ellipse: 'ellipse', Rect: 'rect', Line: 'line', Path: 'path', Text: 'text' };
  const { GoVisualExampleSurface } = evaluate('components/catalog/GoVisualExampleSurface.tsx', { 'react-native-svg': svg });
  const example = examples.createGoVisualExample('nails'), before = JSON.stringify(example.document);
  const selection = { documentId: example.document.id, revision: example.document.revision,
    zones: example.document.zones.map(zone => ({ zoneId: zone.id, offerMembershipIds: ['offer-color-red', 'offer-length-short'] })) };
  const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
  const render = input => nodes(GoVisualExampleSurface({ example, selection: input }));
  const initial = render(selection).filter(node => node.props.fill === '#B31F44');
  assert.equal(initial.length, 20);
  const changed = plain(selection); changed.zones[0].offerMembershipIds = ['offer-color-blue', 'offer-length-xl'];
  const updated = render(changed), blue = updated.find(node => node.props.fill === '#2E62A8');
  assert.equal(updated.filter(node => node.props.fill === '#B31F44').length, 19);
  assert.equal(blue.type, 'ellipse'); assert.ok(blue.props.ry > initial[0].props.ry);
  assert.equal(blue.props.cx, initial[0].props.cx); assert.equal(blue.props.cy, initial[0].props.cy);
  changed.zones[0].offerMembershipIds.push('offer-shape-square', 'offer-design-french', 'offer-extra-gem');
  const decorated = render(changed), square = decorated.find(node => node.props.fill === '#2E62A8');
  assert.equal(square.type, 'rect'); assert.ok(square.props.height > initial[0].props.ry * 2);
  assert.equal(decorated.filter(node => node.type === 'line' && node.props.stroke === '#FFFFFF').length, 1);
  assert.equal(decorated.filter(node => node.props.fill === '#E7C15F').length, 1);
  assert.equal(api.goVisualQuoteIntent(example.document, changed, example.catalog).targets.length, 20);
  assert.equal(JSON.stringify(example.document), before); assert.equal(selection.zones[0].offerMembershipIds[0], 'offer-color-red');
});
