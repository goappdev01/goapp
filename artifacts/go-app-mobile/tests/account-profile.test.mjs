import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import life from './helpers/react-lifecycle.cjs';

const { React, createRoot, document, ts } = life;
const settle = fn => React.act(async () => { await fn?.(); for (let n = 0; n < 20; n++) await Promise.resolve(); });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const plain = value => JSON.parse(JSON.stringify(value));
function load(file, modules = {}, globals = {}) {
  const context = { exports: {}, __DEV__: true, console, AbortController, Date, setTimeout, clearTimeout, setInterval, clearInterval,
    ...globals, require(name) { if (name === 'react') return React; if (name in modules) return modules[name]; throw Error('Unexpected import: ' + name); } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } }).outputText, context, { filename: file });
  return context.exports;
}
const copy = load('i18n/account.ts');
const translations = load('i18n/translations.ts');
const identity = { userId: 'account-a', revision: 1 };
const payload = id => ({ user: { id, email: 'account@example.invalid', user_metadata: { full_name: 'Account A', phone: 'unverified metadata' } },
  profile: { id, full_name: 'Account profile A', phone: 'unverified profile' } });
function serviceFixture() {
  let current = identity, body = payload(identity.userId), ok = true, pending;
  const calls = [];
  const api = load('data/accountProfile.ts', { '@/lib/authSession': {
    captureAuthIdentity: async () => current,
    isAuthIdentityCurrent: async expected => expected === current,
    getAuthApiBase: () => '/api',
    fetchWithAuth: async (...args) => { calls.push(args); if (pending) await pending; return { ok, json: async () => body }; },
  } });
  return { ...api, calls, account(value) { current = value; }, response(value) { body = value; }, fail() { ok = false; }, wait(p) { pending = p; } };
}

test('identity comes from the authenticated account endpoint; phone metadata is never treated as verified', async () => {
  const f = serviceFixture(), value = await f.getAccountProfile();
  assert.deepEqual(plain(value), { userId: identity.userId, name: 'Account profile A', email: 'account@example.invalid', emailVerified: false, phone: null, phoneVerified: false });
  assert.equal(f.calls[0][0], '/api/supabase/auth/me'); assert.equal(f.calls[0][2], true); assert.equal(f.calls[0][3], identity.userId);
  const body = payload(identity.userId);
  body.user.phone = 'test-contact'; body.user.phone_confirmed_at = '2026-11-01T12:00:00Z'; body.user.email_confirmed_at = '2026-11-01T12:00:00Z';
  f.response(body); const confirmed = await f.getAccountProfile();
  assert.equal(confirmed.phone, 'test-contact'); assert.equal(confirmed.phoneVerified, true); assert.equal(confirmed.emailVerified, true);
});

test('missing accounts, wrong profile owners, malformed identities and failed backends cannot display another account', async () => {
  const f = serviceFixture(); f.account(null); assert.equal(await f.getAccountProfile(), null); assert.equal(f.calls.length, 0);
  f.account(identity);
  for (const body of [null, {}, payload('account-b'), { ...payload(identity.userId), profile: { id: 'account-b', full_name: 'Other account' } }]) {
    f.response(body); await assert.rejects(f.getAccountProfile());
  }
  f.response(payload(identity.userId)); f.fail(); await assert.rejects(f.getAccountProfile(), /ACCOUNT_UNAVAILABLE/);
});

test('logout or a new session during identity loading discards the late response', async () => {
  const f = serviceFixture(), waiting = deferred(); f.wait(waiting.promise);
  const pending = f.getAccountProfile(); await Promise.resolve(); await Promise.resolve();
  f.account({ userId: 'account-b', revision: 2 }); waiting.resolve();
  await assert.rejects(pending, /ACCOUNT_CHANGED/);
});

function nativeHost(name) {
  return function Host(props) {
    return React.createElement('div', { ref: node => { if (node) node.native = { name, props }; } }, props.children);
  };
}
function nativePorts() {
  const events = new Set();
  class Value { constructor(v) { this.value = v; } stopAnimation() {} setValue(v) { this.value = v; } }
  const animation = () => ({ start() {}, stop() {} });
  const rn = Object.fromEntries(['View', 'Text', 'ScrollView', 'TouchableOpacity', 'Switch'].map(name => [name, nativeHost(name)]));
  Object.assign(rn, { Modal: props => props.visible ? React.createElement(nativeHost('Modal'), props) : null,
    StyleSheet: { create: v => v }, Platform: { OS: 'ios' }, Dimensions: { get: () => ({ width: 390, height: 844 }) },
    Animated: { Value, View: nativeHost('Animated.View'), timing: animation, spring: animation, sequence: animation, loop: animation },
    PanResponder: { create: handlers => ({ panHandlers: handlers }) },
    AppState: { addEventListener: (_name, fn) => { events.add(fn); return { remove: () => events.delete(fn) }; } },
  });
  return { rn, events };
}
function nodes(container) { return [container, ...container.childNodes.flatMap(nodes)].filter(node => node.native); }
function mounted(Component, props = {}) {
  const container = document.createElement('div'), root = createRoot(container);
  return { container, nodes: () => nodes(container), text: () => container.textContent,
    render: async (next = props) => { props = next; await settle(() => root.render(React.createElement(Component, props))); },
    close: () => settle(() => root.unmount()),
    async press(text) { const button = nodes(container).find(node => ['TouchableOpacity', 'GoCloseButton'].includes(node.native.name) && (node.textContent.includes(text) || node.native.props.accessibilityLabel === text));
      assert.ok(button, 'Missing button ' + text); assert.equal(typeof button.native.props.onPress, 'function'); await settle(button.native.props.onPress); },
  };
}

test('the identity hook clears on account change, ignores late reads and recovers after a connection error', async () => {
  const port = nativePorts(), sessionEvents = new Set(); let value, result = Promise.resolve({ userId: 'account-a', name: 'Account A' });
  const { useAccountProfile } = load('hooks/useAccountProfile.ts', {
    'react-native': port.rn, '@/data/accountProfile': { getAccountProfile: () => result },
    '@/lib/sessionEvents': { onSessionChanged: fn => { sessionEvents.add(fn); return () => sessionEvents.delete(fn); } },
  });
  function Probe({ visible }) { value = useAccountProfile(visible); return null; }
  const f = mounted(Probe, { visible: true });
  try {
    await f.render(); assert.equal(value.profile.userId, 'account-a');
    const old = deferred(); result = old.promise; await settle(() => { for (const fn of sessionEvents) fn(); });
    assert.equal(value.profile, null); assert.equal(value.status, 'checking');
    result = Promise.resolve({ userId: 'account-b', name: 'Account B' }); await settle(() => { for (const fn of sessionEvents) fn(); });
    await settle(() => old.resolve({ userId: 'account-a', name: 'Account A' })); assert.equal(value.profile.userId, 'account-b');
    result = Promise.reject(new Error('offline')); await settle(() => { for (const fn of port.events) fn('active'); });
    assert.equal(value.profile, null); assert.equal(value.status, 'unavailable');
    result = Promise.resolve({ userId: 'account-b', name: 'Account B' }); await settle(value.retry);
    assert.equal(value.status, 'verified'); assert.equal(value.profile.userId, 'account-b');
    await f.render({ visible: false }); assert.equal(value.profile, null);
  } finally { await f.close(); }
  assert.equal(sessionEvents.size, 0); assert.equal(port.events.size, 0);
});

function componentModules(port, lang = () => 'es') {
  const language = { useLanguage: () => ({ lang: lang(), t: key => translations.translations[lang()][key] }) };
  const rows = load('components/perfil/AccountRows.tsx', { 'react-native': port.rn, '@expo/vector-icons': { Feather: () => null } });
  return { 'react-native': port.rn, '@expo/vector-icons': { Feather: () => null }, '@/contexts/LanguageContext': language,
    '@/i18n/account': copy, './AccountRows': rows };
}

test('privacy reads system permission without prompting or coordinates, refreshes after settings and reports errors', async () => {
  const port = nativePorts(); let status = 'undetermined', reads = 0, opened = 0, fail = false;
  port.rn.Linking = { openSettings: async () => { opened++; if (fail) throw Error('os unavailable'); } };
  const modules = componentModules(port);
  const { AccountPrivacy } = load('components/perfil/AccountPrivacy.tsx', { ...modules, 'expo-location': {
    getForegroundPermissionsAsync: async () => { reads++; return { status }; },
    requestForegroundPermissionsAsync() { assert.fail('No consent prompt from account privacy'); },
    getCurrentPositionAsync() { assert.fail('No GPS access from account privacy'); },
  } });
  const f = mounted(AccountPrivacy, { userId: 'account-a' });
  try {
    await f.render(); assert.match(f.text(), /Sin solicitar/); assert.match(f.text(), /no equivale a consentir/);
    assert.equal(f.nodes().filter(node => node.native.name === 'TouchableOpacity').length, 1);
    await f.press('Abrir ajustes del sistema'); assert.equal(opened, 1);
    status = 'denied'; await settle(() => { for (const fn of port.events) fn('active'); }); assert.match(f.text(), /Denegado/);
    status = 'granted'; await f.render({ userId: 'account-b' }); assert.match(f.text(), /Concedido/);
    fail = true; await f.press('Abrir ajustes del sistema'); assert.match(f.text(), /No se pudieron abrir/);
    assert.equal(reads, 3); assert.doesNotMatch(f.text(), /Activada|Exportación completada|Cuenta eliminada/);
  } finally { await f.close(); }
});

test('privacy rejects a late permission response from the prior account', async () => {
  const port = nativePorts(), late = deferred(); port.rn.Linking = { openSettings: async () => {} };
  let result = late.promise;
  const { AccountPrivacy } = load('components/perfil/AccountPrivacy.tsx', { ...componentModules(port),
    'expo-location': { getForegroundPermissionsAsync: () => result } });
  const f = mounted(AccountPrivacy, { userId: 'account-a' });
  try {
    await f.render(); result = Promise.resolve({ status: 'denied' }); await f.render({ userId: 'account-b' });
    await settle(() => late.resolve({ status: 'granted' })); assert.match(f.text(), /Denegado/); assert.doesNotMatch(f.text(), /Concedido/);
  } finally { await f.close(); }
});

async function profileFixture() {
  const port = nativePorts(), events = new Set(), timers = [];
  let current = identity, profile = { userId: identity.userId, name: 'Account A' }, visible = true;
  let access = { allowed: false, loading: false, error: null, snapshot: null };
  const actions = { close: 0, company: 0, orders: 0, context: 0, logout: 0 };
  const modules = componentModules(port);
  const { PerfilPanel } = load('components/perfil/PerfilPanel.tsx', { ...modules,
    '@/components/ui/GoCloseButton': { GoCloseButton: nativeHost('GoCloseButton') },
    '../DraggableFAB': { DraggableFAB: nativeHost('DraggableFAB') }, 'expo-linear-gradient': { LinearGradient: port.rn.View },
    'expo-haptics': { impactAsync: async () => {}, ImpactFeedbackStyle: { Medium: 1 } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34 }) },
    '@/hooks/useAccountProfile': { useAccountProfile: () => ({ profile: visible ? profile : null, status: profile ? 'verified' : 'unavailable', retry() {} }) },
    '@/contexts/GoBusinessAccessContext': { useBusinessAccess: () => access },
    '@/lib/authSession': { captureAuthIdentity: async () => current, isAuthIdentityCurrent: async expected => expected === current },
    '@/lib/sessionEvents': { onSessionChanged: fn => { events.add(fn); return () => events.delete(fn); } },
    './AccountPrivacy': { AccountPrivacy: () => null }, './AccountSettings': { AccountSettings: () => null },
  }, { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {} });
  const props = () => ({ visible, onClose: () => { visible = false; actions.close++; }, onLogout: async () => { actions.logout++; },
    onOpenEmpresa: () => actions.company++, onOpenHistorial: () => actions.orders++, onSwitchMode: () => actions.context++ });
  const f = mounted(PerfilPanel, props()); await f.render();
  return { ...f, actions, access(next) { access = next; }, profile(next) { profile = next; },
    async render() { await f.render(props()); },
    async account(next) { current = next; profile = next ? { userId: next.userId, name: 'Account B' } : null; await settle(() => { for (const fn of events) fn(); }); },
    async timers() { await settle(() => timers.splice(0).forEach(timer => { if (timer.ms === 180) timer.fn(); })); },
  };
}

test('account UI has no demo identity, subscription, invoices, metrics or development restore, including development mode', async () => {
  const f = await profileFixture();
  try {
    assert.match(f.text(), /Account A/); assert.match(f.text(), /Plan: No disponible/); assert.match(f.text(), /Sesión verificada/);
    assert.match(f.text(), /Historial no disponible/);
    assert.ok(!f.nodes().some(n => n.native.name === 'TouchableOpacity' && n.textContent.includes('Mis Pedidos')));
    await f.press('Mi perfil');
    for (const [entry, expected] of [['Plan y suscripción', /No disponible/], ['Consumo GO', /Sin datos disponibles/], ['Facturación y pagos', /No disponible/]]) {
      await f.press(entry); assert.match(f.text(), expected); await f.press('Volver');
    }
    assert.doesNotMatch(f.text(), /Nelson|GO Free|847|Visa|2025|Nemesi|ACTIVO|12 GOs/);
    assert.ok(f.nodes().filter(n => n.native.name === 'TouchableOpacity').every(n => typeof n.native.props.onPress === 'function'));
  } finally { await f.close(); }
});

test('business visibility requires verified ownership matching the profile; navigation survives modal dismissal', async () => {
  const f = await profileFixture();
  try {
    f.access({ allowed: true, loading: false, snapshot: { userId: 'account-b', status: 'verificada', business: { name: 'Other company' } } }); await f.render();
    assert.doesNotMatch(f.text(), /Other company/); assert.match(f.text(), /Acceso a empresa no disponible/);
    f.access({ allowed: true, loading: false, snapshot: { userId: identity.userId, status: 'verificada', business: { name: 'Authorised company' } } }); await f.render();
    assert.match(f.text(), /Authorised company/); await f.press('Mi empresa'); await f.render(); await f.timers();
    assert.equal(f.actions.close, 1); assert.equal(f.actions.company, 1); assert.equal(f.actions.orders, 0);
  } finally { await f.close(); }
});

test('a delayed context action cannot run after the session changes', async () => {
  const f = await profileFixture();
  try {
    await f.press('Cambiar contexto'); await f.account({ userId: 'account-b', revision: 2 }); await f.timers();
    assert.equal(f.actions.context, 0);
  } finally { await f.close(); }
});

test('revoked business access cancels a pending navigation without opening company data', async () => {
  const f = await profileFixture();
  try {
    f.access({ allowed: true, loading: false, snapshot: { userId: identity.userId, status: 'verificada', business: { name: 'Authorised company' } } });
    await f.render(); await f.press('Mi empresa');
    f.access({ allowed: false, loading: false, snapshot: null }); await f.render(); await f.timers();
    assert.equal(f.actions.company, 0);
  } finally { await f.close(); }
});

test('long account names can wrap, the home scroll clears the default floating control and back remains at least 44 points', async () => {
  const f = await profileFixture();
  try {
    const name = 'Account with a long name '.repeat(8); f.profile({ userId: identity.userId, name }); await f.render();
    const label = f.nodes().find(n => n.native.name === 'Text' && n.textContent === name);
    assert.ok(label); assert.equal(label.native.props.numberOfLines, undefined);
    const scroll = f.nodes().find(n => n.native.name === 'ScrollView').native.props;
    const floating = f.nodes().find(n => n.native.name === 'DraggableFAB').native.props;
    assert.ok(scroll.contentContainerStyle.paddingBottom >= floating.initialBottom + floating.maxH);
    assert.equal(floating.navigation, true); assert.equal(floating.screenKey, 'perfil');
    await f.press('Mi perfil');
    const back = f.nodes().find(n => n.native.name === 'TouchableOpacity' && n.native.props.accessibilityLabel === 'Volver').native.props;
    assert.ok(back.style.width >= 44 && back.style.height >= 44);
  } finally { await f.close(); }
});

test('settings displays real contacts without editing, supported languages work and tutorial failures remain retryable', async () => {
  const port = nativePorts(), modules = componentModules(port); let raw = 'es', value, resetFails = true, resets = 0;
  const language = load('contexts/LanguageContext.tsx', { '@/i18n/translations': translations,
    '@react-native-async-storage/async-storage': { getItem: async () => raw, setItem: async (_key, next) => { raw = next; } } });
  const { AccountSettings } = load('components/perfil/AccountSettings.tsx', { ...modules,
    '@/contexts/LanguageContext': language, '@/i18n/translations': translations,
    '@/contexts/GoNotificationContext': { GoAlertModePicker: () => null },
    '@/components/ui/GoNavigationAppearanceControl': { GoNavigationAppearanceControl: () => null },
  });
  const profile = { userId: 'account-a', name: 'Account A', email: 'account@example.invalid', emailVerified: true, phone: null, phoneVerified: false };
  function Probe() { value = language.useLanguage(); return React.createElement(AccountSettings, { profile,
    onResetTutorial: async () => { resets++; if (resetFails) throw Error('disk'); } }); }
  const f = mounted(() => React.createElement(language.LanguageProvider, null, React.createElement(Probe)));
  try {
    await f.render(); assert.match(f.text(), /Account A/); assert.match(f.text(), /account@example.invalid · Verificado/);
    assert.ok(!f.nodes().some(n => n.native.name === 'TouchableOpacity' && n.textContent.includes('Nombre y foto')));
    await f.press('English'); assert.equal(value.lang, 'en'); assert.equal(raw, 'en'); assert.match(f.text(), /Language saved/);
    await f.press('Español'); await f.press('Mostrar ayudas otra vez'); assert.match(f.text(), /No se pudieron reiniciar/);
    resetFails = false; await f.press('Mostrar ayudas otra vez'); assert.match(f.text(), /Ayudas reiniciadas/); assert.equal(resets, 2);
  } finally { await f.close(); }
});

test('the actual home tutorial callback waits for confirmed storage before resetting help or dismissing the profile', async () => {
  const home = ts.createSourceFile('home.tsx', fs.readFileSync('app/index.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  function visit(node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(home) === 'PerfilPanel') {
      callback = node.attributes.properties.find(p => p.name?.getText(home) === 'onResetTutorial').initializer.expression.getText(home);
    }
    ts.forEachChild(node, visit);
  }
  visit(home); assert.ok(callback);
  const pending = deferred(), changes = [], scope = { exports: {},
    AsyncStorage: { multiRemove: async keys => { assert.deepEqual(Array.from(keys), ['tutorial.goRealizado', 'tutorial.reservaRealizada', 'tutorial.marketplaceRealizado']); await pending.promise; } },
    setTutGoRealizado: value => changes.push(['go', value]), setTutReservaRealizada: value => changes.push(['booking', value]),
    setTutMarketplaceRealizado: value => changes.push(['marketplace', value]), setCuentaOpen: value => changes.push(['profile', value]) };
  vm.runInNewContext(ts.transpileModule('exports.reset = ' + callback, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope);
  const result = scope.exports.reset(); await Promise.resolve(); assert.deepEqual(changes, []);
  pending.resolve(); await result; assert.deepEqual(changes, [['go', false], ['booking', false], ['marketplace', false], ['profile', false]]);
  changes.length = 0; scope.AsyncStorage.multiRemove = async () => { throw Error('disk'); };
  await assert.rejects(scope.exports.reset()); assert.deepEqual(changes, []);
});

test('device language is visibly applied, persisted across providers, and rolled back on storage errors', async () => {
  let raw = 'es', fail = false, value;
  const { LanguageProvider, useLanguage } = load('contexts/LanguageContext.tsx', { '@/i18n/translations': translations,
    '@react-native-async-storage/async-storage': { getItem: async () => raw, setItem: async (_key, next) => { if (fail) throw Error('disk'); raw = next; } } });
  function Probe() { value = useLanguage(); return null; }
  const tree = () => React.createElement(LanguageProvider, null, React.createElement(Probe));
  const f = mounted(() => tree());
  try {
    await f.render(); await settle(() => value.setLang('en')); assert.equal(value.lang, 'en'); assert.equal(raw, 'en'); assert.equal(value.languageSaveState, 'saved');
    fail = true; await settle(() => value.setLang('es')); assert.equal(value.lang, 'en'); assert.equal(raw, 'en'); assert.equal(value.languageSaveState, 'error');
    fail = false; await settle(() => value.setLang('es')); assert.equal(value.languageSaveState, 'saved');
    await settle(() => value.setLang('en'));
  } finally { await f.close(); }
  const reopened = mounted(() => tree());
  try { await reopened.render(); assert.equal(value.lang, 'en'); assert.equal(value.t('account_profile'), 'My Profile'); } finally { await reopened.close(); }
});

test('alert picker and real provider preserve silence, visual and web sound behaviour and show failed persistence', async () => {
  const port = nativePorts(); let raw = 'silent', fail = false, value, vibrations = 0, sounds = 0;
  port.rn.Platform.OS = 'web';
  class AudioContext {
    currentTime = 0; destination = {};
    createOscillator() { return { connect() {}, frequency: { setValueAtTime() {} }, start() { sounds++; }, stop() {} }; }
    createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
    close() {}
  }
  const timers = new Map(); let timer = 0;
  const notification = load('contexts/GoNotificationContext.tsx', { ...componentModules(port),
    '@react-native-async-storage/async-storage': { getItem: async () => raw, setItem: async (_key, next) => { if (fail) throw Error('disk'); raw = next; } },
    'expo-haptics': { notificationAsync: async () => { vibrations++; }, NotificationFeedbackType: { Warning: 1 } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34 }) },
  }, { window: { AudioContext }, setTimeout: (fn, ms) => { timers.set(++timer, { fn, ms }); return timer; }, clearTimeout: id => timers.delete(id),
    setInterval: (fn, ms) => { timers.set(++timer, { fn, ms }); return timer; }, clearInterval: id => timers.delete(id),
  });
  function Probe() { value = notification.useGoNotification(); return React.createElement(React.Fragment, null,
    React.createElement(notification.GoAlertModePicker), React.createElement(notification.GoAlertBubble)); }
  const tree = () => React.createElement(notification.GoNotificationProvider, null, React.createElement(Probe));
  const f = mounted(() => tree());
  const toggle = async label => { const node = f.nodes().find(n => n.native.name === 'Switch' && n.native.props.accessibilityLabel === label);
    assert.ok(node); assert.ok(!node.native.props.disabled); await settle(node.native.props.onValueChange); };
  try {
    await f.render(); assert.equal(value.alertMode, 'silent'); assert.equal(value.soundEnabled, false);
    await settle(() => value.fireEvent({ kind: 'go', title: 'Test event' })); assert.equal(vibrations, 0); assert.equal(sounds, 0);
    assert.ok(!f.nodes().some(n => n.native.name === 'Animated.View'));
    for (const stored of [...timers.values()]) if (stored.ms === 15 * 60000 || stored.ms === 60 * 60000) await settle(stored.fn);
    assert.equal(vibrations, 0);
    await toggle('Silenciar todo'); assert.equal(value.alertMode, 'visual'); assert.equal(raw, 'visual');
    await settle(() => value.notify({ kind: 'booking', title: 'Test booking' })); assert.equal(vibrations, 0); assert.equal(sounds, 0);
    assert.ok(f.nodes().some(n => n.native.name === 'Animated.View'));
    await toggle('Sonidos'); assert.equal(value.alertMode, 'sound'); assert.equal(raw, 'sound');
    await settle(() => value.notify({ kind: 'visita', title: 'Test visit' })); assert.equal(vibrations, 1); assert.equal(sounds, 1);
    fail = true; await toggle('Silenciar todo'); assert.equal(value.alertMode, 'sound'); assert.equal(raw, 'sound');
    assert.match(f.text(), /No se pudo leer o guardar/); assert.equal(value.alertModeError, true);
    fail = false; await toggle('Silenciar todo'); assert.equal(value.alertMode, 'silent'); assert.equal(raw, 'silent');
    assert.equal(value.alertModeError, false);
  } finally { await f.close(); }
  const reopened = mounted(() => tree());
  try { await reopened.render(); assert.equal(value.alertMode, 'silent'); assert.equal(value.soundEnabled, false); } finally { await reopened.close(); }
});

test('unreadable notification storage stays silent and reports the failure until an explicit successful choice', async () => {
  const port = nativePorts(); let value, warnings = 0;
  const api = load('contexts/GoNotificationContext.tsx', { ...componentModules(port),
    '@react-native-async-storage/async-storage': { getItem: async () => { throw Error('disk'); }, setItem: async () => {} },
    'expo-haptics': { notificationAsync: async () => { warnings++; }, NotificationFeedbackType: { Warning: 1 } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 47, bottom: 34 }) },
  }, { setInterval: () => 1, clearInterval() {} });
  function Probe() { value = api.useGoNotification(); return null; }
  const f = mounted(() => React.createElement(api.GoNotificationProvider, null, React.createElement(Probe)));
  try {
    await f.render(); assert.equal(value.alertMode, 'silent'); assert.equal(value.alertModeError, true);
    await settle(() => value.notify({ kind: 'go', title: 'Test event' })); assert.equal(warnings, 0);
    await settle(() => value.setAlertMode('visual')); assert.equal(value.alertModeError, false); assert.equal(value.alertMode, 'visual');
  } finally { await f.close(); }
});
