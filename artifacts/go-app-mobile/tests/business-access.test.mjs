import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { loadAuthSession } from './helpers/auth-session-fixture.mjs';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const read = file => readFileSync(file, 'utf8');
const transpile = source => ts.transpileModule(source, { compilerOptions: { esModuleInterop: false, alwaysStrict: false,
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
} }).outputText;
const user = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const sessionKey = 'go_supabase_session_v1';
const plain = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { await new Promise(setImmediate); };

function dataFixture(rows = []) {
  const storage = new Map([[sessionKey, JSON.stringify({ access_token: 'test-only', user: { id: user } })]]);
  const calls = [];
  const auth = loadAuthSession({ process: { env: {} }, fetch: () => { throw Error("Unexpected auth transport"); } }, {
    getItem: async key => storage.get(key) ?? null,
    setItem: async (key, value) => storage.set(key, value),
    multiRemove: async keys => { for (const key of keys) storage.delete(key); },
  });
  const context = { exports: {}, require(name) {
    if (name === '@react-native-async-storage/async-storage') return { default: {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key,value) => storage.set(key,value),
    } };
    if (name === '@/lib/authSession') return auth;
    if (name === './booking') return {
      BookingApiError: class extends Error { constructor(message, status, code) { super(message); this.status = status; this.code = code; } },
      getAuthenticatedUserId: async () => (await auth.readAuthSession())?.user.id ?? null,
      isCloudId: value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value),
      supabaseApiRequest: async (...args) => { calls.push(args); return typeof rows === 'function' ? rows() : rows; },
    };
    throw new Error(`Unexpected import ${name}`);
  } };
  vm.createContext(context); vm.runInContext(transpile(read('data/businessAccess.ts')), context);
  return { api: context.exports, storage, calls, auth };
}

function fakeReact() {
  return { createContext: () => ({ Provider: 'provider' }), Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) };
}
function gate(access, businessMode = true) {
  const React = fakeReact();
  const context = { exports: {}, require(name) {
    if (name === 'react') return { default: React, ...React };
    if (name === '@/contexts/GoBusinessAccessContext') return { useBusinessAccess: () => access };
    if (name === '@/contexts/GoModeContext') return { useGoMode: () => ({ loaded: true, isBusinessMode: businessMode }) };
    if (name === 'react-native') return { View: 'view', Text: 'text', ActivityIndicator: 'spinner', StyleSheet: { create: value => value } };
    return {};
  } };
  vm.createContext(context); vm.runInContext(transpile(read('components/auth/BusinessAccessGate.tsx')), context);
  return context.exports.BusinessAccessGate({ children: 'private-child' });
}

test('only an actual server boolean true grants business access; local/demo/role state has no authority', async () => {
  const f = dataFixture();
  for (const verified of [false, undefined, 'true', 1]) {
    const snapshot = f.api.resolveBusinessAccess([{ id, verified, ui_metadata: { verified: true }, role: 'empresa' }], user);
    assert.equal(snapshot.status, 'pendiente_verificacion');
    const result = gate({ snapshot, allowed: false, loading: false, error: null });
    assert.equal(result.type.name, 'BusinessVerificationScreen');
    assert.equal(result.children.includes('private-child'), false);
  }
  const verified = f.api.resolveBusinessAccess([{ id, verified: true }], user);
  assert.equal(verified.status, 'verificada');
  assert.deepEqual(gate({ snapshot: verified, allowed: true, loading: false, error: null }).children, ['private-child']);
  assert.equal(f.api.resolveBusinessAccess([{ id, verified: false, verification_request: { status: 'rejected' } }], user).status, 'rechazada');
});

test('approved trial starts on approval and an expired trial never grants business mode', () => {
  const f = dataFixture();
  const trial = { status: 'approved', accepted_at: '2026-11-01T00:00:00.000Z',
    trial_starts_at: '2026-11-10T00:00:00.000Z', trial_ends_at: '2026-11-11T00:00:00.000Z' };
  const expired = f.api.resolveBusinessAccess([{ id, verified: true, trial }], user);
  assert.equal(expired.status, 'trial_expirada');
  assert.equal(gate({ snapshot: expired, allowed: false, loading: false, error: null }).type.name, 'BusinessVerificationScreen');
  const current = f.api.resolveBusinessAccess([{ id, verified: true, trial: {
    ...trial, trial_ends_at: '2099-01-01T00:00:00.000Z' } }], user);
  assert.equal(current.status, 'verificada');
});

test('personal mode remains accessible; pending business and loading/error states never mount private content', () => {
  const f = dataFixture();
  const snapshot = f.api.resolveBusinessAccess([], user);
  assert.equal(snapshot.status, 'sin_empresa');
  assert.equal(gate({ snapshot, allowed: false, loading: false, error: null }).type.name, 'BusinessVerificationScreen');
  assert.deepEqual(gate({ snapshot, allowed: false, loading: true, error: 'offline' }, false).children, ['private-child']);
  assert.equal(gate({ snapshot, allowed: true, loading: true, error: null }).type, 'view');
  assert.equal(gate({ snapshot: null, allowed: false, loading: false, error: 'offline' }).type.name, 'BusinessVerificationScreen');
});

test('all real owned companies remain available and an explicit choice survives a fresh lookup',async()=>{
 const other='33333333-3333-4333-8333-333333333333',third='44444444-4444-4444-8444-444444444444';
 const rows=[{id,name:'Uñas',verified:true},{id:other,name:'Peluquería',verified:true},{id:third,name:'Restaurante',verified:true}];
 const f=dataFixture(rows);
 assert.deepEqual(plain((await f.api.getBusinessAccess()).businesses),rows);
 const selected=await f.api.selectBusinessAccess(other);assert.equal(selected.business.id,other);
 assert.equal(f.storage.get('go_selected_business_v1:'+user),other);
 assert.equal((await f.api.getBusinessAccess()).business.id,other);
 assert.equal(f.calls.every(call=>call[0]==='/supabase/manage/businesses'&&call[2]===true&&call[3]===user),true);
 assert.deepEqual(rows.map(row=>row.id),[id,other,third],'selection never recreates or mutates a business');
});

test('a saved preference cannot select a foreign, removed, unverified or expired business',async()=>{
 const foreign='33333333-3333-4333-8333-333333333333';
 const f=dataFixture([{id,verified:true}]);f.storage.set('go_selected_business_v1:'+user,foreign);
 assert.equal((await f.api.getBusinessAccess()).business.id,id,'stale preference is never authority');
 await assert.rejects(f.api.selectBusinessAccess(foreign),/no está disponible/);
 for(const row of [{id:foreign,verified:false},{id:foreign,verified:true,trial:{trial_ends_at:'2000-01-01'}}]){
  const g=dataFixture([{id,verified:true},row]);await assert.rejects(g.api.selectBusinessAccess(foreign),/no está disponible/);
  assert.equal(g.storage.has('go_selected_business_v1:'+user),false);
 }
});

test('changing session during selection does not retain access to the prior owner company',async()=>{
 const pending=deferred(),f=dataFixture(()=>pending.promise);
 const request=f.api.selectBusinessAccess(id);await flush();await f.auth.clearAuthSession();
 pending.resolve([{id,verified:true}]);await assert.rejects(request,/sesión ha cambiado/);
 assert.equal(f.storage.has('go_selected_business_v1:'+user),false);
});

test('server lookup uses the existing authenticated API; logout/new session invalidates its result', async () => {
  const pending = deferred(); const f = dataFixture(() => pending.promise);
  const request = f.api.getBusinessAccess(); await flush();
  assert.deepEqual(plain(f.calls[0]), ['/supabase/manage/businesses', {}, true, user]);
  await f.auth.clearAuthSession(); pending.resolve([{ id, verified: true }]);
  await assert.rejects(request, /sesión ha cambiado/);
  assert.equal((await f.api.getBusinessAccess()).userId, null);
  assert.equal(f.calls.length, 1);
  const malformed = dataFixture([{ id: 'nemesi_molina', verified: true }]);
  await assert.rejects(malformed.api.getBusinessAccess(), /comprobar la verificación/);
});

test('enrollment submits fiscal fields under the existing identity and stores no passwords or approval', async () => {
  const f = dataFixture([{ id, verified: false }]); const data = { legal_name: 'Real company', tax_id: 'B12345678', trading_name: '', address: 'Real address' };
  await f.api.submitBusinessEnrollment(data, id);
  const [route, init, authenticated, owner] = f.calls[0];
  assert.equal(route, '/supabase/manage/enrollment'); assert.equal(init.method, 'POST');
  assert.equal(authenticated, true); assert.equal(owner, user);
  assert.deepEqual(JSON.parse(init.body), { ...data, business_id: id });
  assert.equal(f.storage.size, 0, 'The legacy plaintext auth copy is removed after migration');
  assert.equal(f.auth.__credentials.secure.size, 1);
  await f.auth.clearAuthSession(); await assert.rejects(f.api.submitBusinessEnrollment(data), /Inicia sesión/);
  assert.equal(f.calls.length, 1);
});

function providerFixture() {
  let cursor = 0, tree, queue = [];
  const slots = [], requests = [], selections = [], sessionListeners = new Set();
  let appListener;
  const mode = { activeMode: 'USER' };
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const React = { ...fakeReact(),
    useState(initial) { const i = cursor++; if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }]; },
    useRef(initial) { const i = cursor++; return (slots[i] ??= { current: initial }); },
    useCallback(callback, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, callback }; return slots[i].callback; },
    useEffect(callback, deps) { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) {
      const previous = slots[i]; slots[i] = { deps, cleanup: previous?.cleanup };
      queue.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); });
    } },
  };
  const context = { exports: {}, require(name) {
    if (name === 'react') return { default: React, ...React };
    if (name === 'react-native') return { AppState: { currentState: 'active', addEventListener: (_event, listener) => { appListener = listener; return { remove() {} }; } } };
    if (name === './GoModeContext') return { useGoMode: () => mode };
    if (name === '@/data/businessAccess') return {
      getBusinessAccess: () => { const next = deferred(); requests.push(next); return next.promise; },
      selectBusinessAccess: businessId => { const next = deferred();selections.push({...next,businessId});return next.promise; },
    };
    if (name === '@/lib/sessionEvents') return { onSessionChanged: listener => { sessionListeners.add(listener); return () => sessionListeners.delete(listener); } };
    throw new Error(`Unexpected import ${name}`);
  } };
  vm.createContext(context); vm.runInContext(transpile(read('contexts/GoBusinessAccessContext.tsx')), context);
  const render = (effects = true) => { cursor = 0; queue = []; tree = context.exports.GoBusinessAccessProvider({ children: 'child' });
    if (effects) for (const run of queue) run(); return tree.props.value; };
  render();
  return { requests, selections, mode, render, commitEffects: () => { for (const run of queue) run(); }, event: () => { for (const listener of sessionListeners) listener(); },
    backgroundReturn: () => { appListener('background'); appListener('active'); },
    unmount: () => { for (const slot of slots) slot?.cleanup?.(); } };
}

test('provider checks context before rendering business content and shares simultaneous checks', async () => {
  const f = providerFixture(); assert.equal(f.requests.length, 1);
  const snapshot = { userId: user, business: { id, verified: true }, status: 'verificada' };
  f.requests[0].resolve(snapshot); await flush(); assert.equal(f.render().allowed, true);
  f.mode.activeMode = 'BUSINESS';
  const beforeEffects = f.render(false); assert.equal(beforeEffects.allowed, false); assert.equal(beforeEffects.loading, true);
  f.commitEffects();
  const a = f.render().refresh(), b = f.render().refresh();
  assert.equal(a, b); assert.equal(f.requests.length, 2);
  f.requests[1].resolve(snapshot); await a; assert.equal(f.render().allowed, true);
  f.backgroundReturn(); assert.equal(f.render().allowed, false); assert.equal(f.requests.length, 3);
  f.requests[2].resolve({ ...snapshot, business: { id, verified: false }, status: 'pendiente_verificacion' });
  await flush(); assert.equal(f.render().allowed, false);
  f.unmount();
});

test('explicit company selection is duplicate-safe and cannot be overwritten by an older refresh',async()=>{
 const f=providerFixture(),other='33333333-3333-4333-8333-333333333333';
 const a=f.render().selectBusiness(other),b=f.render().selectBusiness(other);
 assert.equal(a,b);assert.equal(f.selections.length,1);assert.equal(f.render().allowed,false);
 const refreshed=f.render().refresh();assert.equal(f.requests.length,1,'foreground refresh never races the in-flight selection');
 f.selections[0].resolve({userId:user,business:{id:other,verified:true},status:'verificada'});await a;await refreshed;
 f.requests[0].resolve({userId:user,business:{id,verified:true},status:'verificada'});await flush();
 assert.equal(f.render().snapshot.business.id,other);assert.equal(f.render().allowed,true);f.unmount();
});

test('logout invalidates a pending selection and a failed revalidation fails closed',async()=>{
 const f=providerFixture();const a=f.render().selectBusiness(id);f.event();
 f.requests[1].resolve({userId:null,business:null,status:'sin_empresa'});await flush();
 f.selections[0].resolve({userId:user,business:{id,verified:true},status:'verificada'});
 await assert.rejects(a,/sesión ha cambiado/);assert.equal(f.render().allowed,false);assert.equal(f.render().snapshot.userId,null);
 const b=f.render().selectBusiness(id);f.selections[1].reject(Error('permission denied'));await assert.rejects(b);
 assert.equal(f.render().allowed,false);assert.equal(f.render().snapshot,null);f.unmount();
});

test('switching a valid company keeps the current panel mounted until its replacement is authorized',async()=>{
 const f=providerFixture();f.requests[0].resolve({userId:user,business:{id,verified:true},status:'verificada'});await flush();
 const request=f.render().selectBusiness('33333333-3333-4333-8333-333333333333');
 assert.equal(f.render().allowed,true);assert.equal(f.render().loading,false);
 assert.equal(gate(f.render()).children.includes('private-child'),true,'switching must not unmount Landing and lose panel navigation');
 f.selections[0].reject(Error('revoked'));await assert.rejects(request);
 assert.equal(f.render().allowed,false);assert.equal(gate(f.render()).type.name,'BusinessVerificationScreen');f.unmount();
});

test('the existing business dropdown exposes server-owned records and flushes before changing scope',()=>{
 const source=read('components/empresa/EmpresaPanel.tsx');
 assert.match(source,/businessAccess\.snapshot\?\.businesses\?\.map/);
 assert.match(source,/await waitForConfigSave\?\.\(businessConfig\.businessId\);\s*await businessAccess\.selectBusiness\(company\.id\)/);
 assert.match(source,/testID=\{`empresa-owned-business-\$\{company\.id\}`\}/);
 assert.match(source,/<GoPressable[^>]*key=\{company\.id\}/);
 assert.match(source,/pointerEvents=\{changingBusiness \? "none" : "auto"\}/,'prevent edits while the former company is being flushed and target revalidated');
});

test('the actual dropdown action waits for save and selection acknowledgements and preserves the panel on failure',async()=>{
 const source=read('components/empresa/EmpresaPanel.tsx'),ast=ts.createSourceFile('panel.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let action;
 function visit(node){if(ts.isJsxOpeningElement(node)&&node.attributes.properties.some(p=>p.name?.getText(ast)==='testID'&&p.initializer?.getText(ast).includes('empresa-owned-business-')))
  action=node.attributes.properties.find(p=>p.name?.getText(ast)==='onPress').initializer.expression;ts.forEachChild(node,visit);}visit(ast);assert.ok(action);
 const saved=deferred(),selected=deferred(),events=[];
 const context={result:null,company:{id:'next'},businessConfig:{businessId:'old'},changingBusinessRef:{current:false},
  setChangingBusiness:value=>events.push(['busy',value]),setDemoManagerOpen:value=>events.push(['open',value]),setConfigInitialStep:value=>events.push(['step',value]),
  waitForConfigSave:async id=>{events.push(['save',id]);await saved.promise;},
  businessAccess:{snapshot:{business:{id:'old'}},selectBusiness:async id=>{events.push(['select',id]);await selected.promise;}},
 };
 vm.runInNewContext(transpile('result='+action.getText(ast)),context);
 const first=context.result();await context.result();assert.deepEqual(events,[['busy',true],['save','old']]);
 saved.resolve();await flush();assert.deepEqual(events.at(-1),['select','next']);
 selected.resolve();await first;assert.deepEqual(events.slice(-3),[['open',false],['step',0],['busy',false]]);
 events.length=0;context.waitForConfigSave=async()=>{throw Error('save failed');};
 await assert.rejects(context.result(),/save failed/);assert.deepEqual(events,[['busy',true],['busy',false]]);assert.equal(context.changingBusinessRef.current,false);
});

test('logout cancels old permission responses and network errors fail closed without deleting sessions', async () => {
  const f = providerFixture(); f.event(); assert.equal(f.requests.length, 2);
  f.requests[0].resolve({ userId: user, business: { id, verified: true }, status: 'verificada' });
  await flush(); assert.equal(f.render().allowed, false);
  f.requests[1].resolve({ userId: null, business: null, status: 'sin_empresa' });
  await flush(); assert.equal(f.render().snapshot.userId, null);
  const pending = f.render().refresh(); f.requests[2].reject(new Error('offline')); await pending;
  const failed = f.render(); assert.equal(failed.allowed, false); assert.match(failed.error, /conexión/);
  f.unmount();
});

test('all direct business entries and configuration effects use the same permission boundary', () => {
  const home = read('app/index.tsx'), config = read('contexts/GoBusinessConfigContext.tsx');
  assert.match(home, /return <BusinessAccessGate ownerPresentation=\{ownerPresentation\}><HomeScreenContent \/><\/BusinessAccessGate>/);
  assert.match(home, /const isBusinessMode = requestedBusinessMode && businessAccess.allowed/);
  for (const component of ['EmpresaPanel', 'VerificacionEmpresaPanel', 'ActivacionCobrosScreen']) {
    assert.match(home, new RegExp(`businessAccess\\.allowed && ${component === 'VerificacionEmpresaPanel' ? '' : '!goView.isOwner && goView.view === "BUSINESS" && !adminAccess.checking && '}<${component}`));
  }
  assert.match(home, /if \(open && !goView.isBusinessPreview\) setActiveMode\("BUSINESS"\)/);
  assert.match(home, /commitAccountType\(role === "admin" \? "usuario" : role as AccountRole, false\)/);
  assert.match(home, /adminAccess.allowed && goView.isAdminView && <GoAdminDashboard/);
  assert.match(home, /onSwitchContext=\{\(\) => \{ if \(goView.isOwner \|\| adminAccess.checking\) return; setGoAuthOpen\(false\); setActiveMode\(isBusinessMode \? "USER" : "BUSINESS"\)/);
  assert.match(config, /if \(!enterprise.allowed\)[\s\S]*?return;[\s\S]*?getCloudConfiguration/);
  assert.match(config, /if \(!permission.current\) return;/);
  assert.doesNotMatch(read('hooks/useVerification.ts'), /loadVerification/);
  assert.match(home, /color: "#ffffff",/);
  assert.match(read('components/auth/LoginRegisterPanel.tsx'), /<GoCloseButton level="container" onPress=\{onClose\}/);
});

test('pending-company logout waits for local deletion and returns to existing authentication', async () => {
  const source = read('components/auth/BusinessAccessGate.tsx');
  const root = ts.createSourceFile('gate.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let logout;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(root) === 'logout') logout = node.initializer;
    ts.forEachChild(node, find);
  }
  find(root); assert.ok(logout);
  const barrier = deferred(), events = [];
  const context = {
    AsyncStorage: { setItem: async () => {}, multiRemove: async keys => { events.push(['remove', plain(keys)]); await barrier.promise; } },
    syncModeFromRole: value => events.push(['role', value]), notifySessionChanged: () => events.push(['changed']),
    Alert: { alert: () => events.push(['error']) },
  };
  context.clearAuthSession = loadAuthSession({ process: { env: {} }, fetch: () => { throw Error('Unexpected auth transport'); } },
    context.AsyncStorage, { notifySessionChanged: context.notifySessionChanged }).clearAuthSession;
  vm.createContext(context); vm.runInContext(transpile(`globalThis.logout = ${logout.getText(root)}`), context);
  const run = context.logout(); await flush(); assert.deepEqual(events, [['remove', [sessionKey, 'go_account_type_v1']]]);
  barrier.resolve(); await run;
  assert.deepEqual(events.slice(1), [['changed'], ['role', null]]);
});

test('enrollment requires a valid unverified acknowledgement and rejects a changed identity', async () => {
  const data = { legal_name: 'Empresa real', tax_id: 'B12345678', trading_name: '', address: 'Dirección' };
  for (const rows of [[], null, '<html>not an API</html>', [{ id, verified: true }], [{ id, verified: 'false' }], [{ id: 'bad', verified: false }]]) {
    const f = dataFixture(rows);
    await assert.rejects(f.api.submitBusinessEnrollment(data), error => error.code === 'ENROLLMENT_NOT_CONFIRMED');
  }
  const pending = deferred(), f = dataFixture(() => pending.promise);
  const submitted = f.api.submitBusinessEnrollment(data);
  await flush(); await f.auth.clearAuthSession(); pending.resolve([{ id, verified: false }]);
  await assert.rejects(submitted, error => error.code === 'ENROLLMENT_SESSION_CHANGED');
});

test('business permission lookup accepts token rotation but invalidates a new login of the same UUID', async () => {
  const pending = deferred(), f = dataFixture(() => pending.promise);
  const lookup = f.api.getBusinessAccess(); await flush();
  const original = await f.auth.readAuthSession();
  f.auth.__credentials.secure.set('go_auth_session_v2', JSON.stringify({ ...original, access_token: 'test-only-rotated' }));
  pending.resolve([{ id, verified: true }]);
  assert.equal((await lookup).status, 'verificada');

  const later = deferred(), g = dataFixture(() => later.promise);
  const stale = g.api.getBusinessAccess(); await flush();
  await g.auth.saveAuthSession({ access_token: 'new-login', user: { id: user } });
  later.resolve([{ id, verified: true }]);
  await assert.rejects(stale, /sesión ha cambiado/);
});
