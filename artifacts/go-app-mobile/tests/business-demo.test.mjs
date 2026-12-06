import * as pickup from '../../../lib/api-zod/src/pickup.ts';
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { modulePublicationPolicy, loadModulePublicationHook } from "./helpers/module-publication-fixture.mjs";
const require = createRequire(path.join(process.cwd(), "package.json"));
const ts = require("typescript");
const source = name => readFileSync(name, "utf8");
const compile = (name, reactCompiler = false) => {
  let code = source(name);
  if (reactCompiler) {
    const babel = require("@babel/core");
    const expoRequire = createRequire(require.resolve("babel-preset-expo"));
    code = babel.transformSync(code, { filename: name, babelrc: false, configFile: false,
      parserOpts: { sourceType: "module", plugins: ["typescript", "jsx"] },
      plugins: [[expoRequire("babel-plugin-react-compiler"), { target: "19" }]],
    }).code;
  }
  return ts.transpileModule(code, { compilerOptions: { esModuleInterop: false, alwaysStrict: false,
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
  } }).outputText;
};
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const plain = value => JSON.parse(JSON.stringify(value));
const turn = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
// The reservation fixture is intentionally future relative to this fixed test clock.
// Production continues to reject past times; advancing wall-clock time must not invalidate the fixture.
class TestDate extends Date { static now() { return Date.parse("2026-10-12T08:00:00"); } }
function loadPure(name, imports = {}) {
  const exports = {};
  vm.runInNewContext(compile(name), { exports, require: key => {
    if (key in imports) return imports[key];
    if (key === "@workspace/api-zod" || key === "./pickup") return pickup;
    if (key === "./goSectorData") return loadPure("data/goSectorData.ts", { react: {}, "@react-native-async-storage/async-storage": {}, "@/data/goSectorTranslations": loadPure("data/goSectorTranslations.ts"), "@/data/hairSalonBaseCatalog": loadPure("data/hairSalonBaseCatalog.ts") });
    throw new Error("Unexpected runtime dependency: " + key);
  }, console, process:{env:{}}, Date: TestDate, Set, Map });
  return exports;
}
const storeModule = loadPure("data/businessDemoStore.ts");
const bookingRepositoryModule = loadPure("data/demoBookingRepository.ts", { "./businessDemoStore": storeModule,"./bookingServices":loadPure("data/bookingServices.ts") });
const localized = loadPure("i18n/translations.ts").translations;
const initial = {
  businessName: "", address: "", cartaUrl: "", sectorId: null, subId: null, plantillaItems: [],
  activeDays: [0, 1, 2, 3, 4], openFrom: "09:00", openTo: "20:00", daySchedules: {}, services: [],
  paymentPolicy: 0, approvalPolicy: 0, cancelPolicy: 0, bookingEnabled: false, completedSteps: [],
  paymentMethod: null, isBusinessActive: false, staffSchedules: {},
};
function dataFixture(userId = owner, shared = new Map()) {
  let allowed = true, failWrite = false, blockedRead;
  const reads = [], writes = [];
  const storage = {
    async getItem(key) { reads.push(key); if (blockedRead) await blockedRead; return shared.get(key) ?? null; },
    async setItem(key, value) { if (failWrite) throw new Error("storage failure"); writes.push(key); shared.set(key, value); },
  };
  const make = () => storeModule.createBusinessDemoStore({ ownerUserId: userId, storage, initialConfig: initial, canUse: () => allowed });
  return { make, store: make(), shared, storage, reads, writes,
    authorize(value) { allowed = value; }, failWrites(value) { failWrite = value; }, blockRead(value) { blockedRead = value; } };
}
const floor = store => ({ id: store.planId, businessId: store.businessId, elements: [{
  id: "demo-space", type: "silla", label: "Profesional DEMO", capacity: 1, x: 0, y: 0, width: 90, height: 52,
  status: "disponible", reservable: true,
}], updatedAt: 1 });
const futureReservationDay = new Date();
futureReservationDay.setDate(futureReservationDay.getDate() + 7 + (1 - futureReservationDay.getDay() + 7) % 7);
futureReservationDay.setHours(12, 0, 0, 0);
const futureReservationISO = [futureReservationDay.getFullYear(), String(futureReservationDay.getMonth() + 1).padStart(2, "0"), String(futureReservationDay.getDate()).padStart(2, "0")].join("-");
const futureReservationLabel = futureReservationISO.split("-").reverse().join("/");
const reservation = store => ({ id: "demo-reservation", planId: store.planId, elementId: "demo-space",
  customerName: "Cliente de prueba", date: futureReservationLabel, dateISO: futureReservationISO, time: "12:00",
  status: "pendiente", notes: "Prueba local", createdAt: 1 });

test("DEMO uses only its owner key and cannot import real config, agenda or floor data", async () => {
  const shared = new Map([["go_business_config_v1", "REAL"], ["go_log_v1", "REAL"], ["go_floor_plan_v1_my_business", "REAL"]]);
  const before = Array.from(shared);
  const f = dataFixture(owner, shared); await f.store.load();
  await f.store.updateConfig({ businessName: "Negocio de prueba", services: [{ name: "Servicio DEMO", duration: 30, price: 5 }] });
  assert.ok(f.reads.length>0 && f.reads.every(key=>key===storeModule.businessDemoStorageKey(owner)));
  assert.ok(f.writes.every(key => key === storeModule.businessDemoStorageKey(owner)));
  for (const [key, value] of before) assert.equal(shared.get(key), value);
  assert.equal(f.store.getSnapshot().config.isBusinessActive, false);
});
test("configuration, services, professionals and schedules survive a new store/Reload", async () => {
  const f = dataFixture(); await f.store.load();
  await Promise.all([
    f.store.updateConfig({ businessName: "Demo" }), f.store.updateConfig({ address: "Dirección ficticia" }),
    f.store.updateConfig({ services: [{ name: "Corte DEMO", duration: 30, price: 0 }], plantillaItems: [{ id: "pro", label: "Prueba", count: 1, staffNames: ["Profesional DEMO"] }],
      daySchedules: { "0": { shift1: { from: "10:00", to: "14:00", active: true }, shift2: { from: "16:00", to: "18:00", active: false } } }, completedSteps: [0,1,2,3,4,5,6,7] }),
  ]);
  const saved = plain(f.store.getSnapshot().config);
  const again = f.make(); await again.load();
  assert.deepEqual(plain(again.getSnapshot().config), saved);
  assert.equal(saved.businessName, "Demo"); assert.equal(saved.services.length, 1); assert.equal(saved.plantillaItems.length, 1);
});
test("two owners have independent DEMO documents and reset never erases another owner or real data", async () => {
  const shared = new Map([["go_empresa_setup_v2", "REAL"]]), a = dataFixture(owner, shared), b = dataFixture(other, shared);
  await a.store.updateConfig({ businessName: "A" }); await b.store.updateConfig({ businessName: "B" });
  await a.store.reset();
  assert.equal(a.store.getSnapshot().config.businessName, "");
  assert.equal(b.store.getSnapshot().config.businessName, "B"); assert.equal(shared.get("go_empresa_setup_v2"), "REAL");
});
test("malformed/foreign documents fail closed and remain unchanged", async () => {
  for (const raw of ["bad JSON", JSON.stringify({ version: 1, ownerUserId: other, config: initial })]) {
    const f = dataFixture(); f.shared.set(storeModule.businessDemoStorageKey(owner), raw);
    await assert.rejects(f.store.load()); await assert.rejects(f.store.updateConfig({ businessName: "Must not overwrite" }));
    assert.equal(f.shared.get(storeModule.businessDemoStorageKey(owner)), raw); assert.equal(f.writes.length, 0);
  }
});
test("failed persistence preserves the committed snapshot and a later attempt can succeed", async () => {
  const f = dataFixture(); await f.store.updateConfig({ businessName: "Before" }); f.failWrites(true);
  await assert.rejects(f.store.updateConfig({ businessName: "Lost" }), /storage failure/);
  assert.equal(f.store.getSnapshot().config.businessName, "Before");
  f.failWrites(false); await f.store.updateConfig({ businessName: "After" }); assert.equal(f.store.getSnapshot().config.businessName, "After");
});
test("revocation during a read cancels the operation before any write", async () => {
  const f = dataFixture(); let release; f.blockRead(new Promise(resolve => { release = resolve; }));
  const pending = f.store.updateConfig({ businessName: "Rejected" }); await turn(); f.authorize(false); release();
  await assert.rejects(pending, /no está autorizado/); assert.equal(f.writes.length, 0);
});
test("normal or technical identities cannot use the DEMO store and IDs cannot target live data", async () => {
  const f = dataFixture(); f.authorize(false);
  await assert.rejects(f.store.load(), /no está autorizado/); assert.equal(f.reads.length, 0);
  f.authorize(true);
  await assert.rejects(async()=>f.store.updateConfig({ businessId: other }), /empresa real/);
  await assert.rejects(f.store.loadFloorPlan("my_business"), /empresa real/);
  await assert.rejects(f.store.loadReservations("fp_real"), /plano ajeno/);
  await assert.rejects(f.store.saveFloorPlan({ ...floor(f.store), id: "fp_real" }), /plano ajeno/);
  await f.store.updateConfig({ verified: true, role: "empresa", isBusinessActive: true });
  assert.equal(f.store.getSnapshot().config.isBusinessActive, false);
  assert.equal(f.store.getSnapshot().config.verified, undefined); assert.equal(f.store.getSnapshot().config.role, undefined);
});
test("floor and pending reservation persist and feed only the DEMO calendar", async () => {
  const f = dataFixture(); await f.store.saveFloorPlan(floor(f.store)); await f.store.saveReservations(f.store.planId, [reservation(f.store)]);
  const again = f.make(); await again.load();
  const doc = again.getSnapshot();
  assert.equal(doc.reservations[0].status, "pendiente"); assert.equal(doc.plan.elements[0].status, "reservado");
  assert.equal(doc.entries.length, 1); assert.equal(doc.entries[0].dateISO, futureReservationISO);
  assert.equal(doc.entries[0].ownerUserId, owner); assert.equal(doc.entries[0].businessId, f.store.businessId);
  await assert.rejects(f.store.saveReservations(f.store.planId, [{ ...reservation(f.store), elementId: "real-space" }]), /espacio guardado/);
});
test("DEMO confirmation/cancellation update the same local reservation and release its space", async () => {
  const f = dataFixture(); await f.store.saveFloorPlan(floor(f.store)); await f.store.saveReservations(f.store.planId, [reservation(f.store)]);
  await f.store.updateEntries(entries => entries.map(entry => ({ ...entry, estado: "aceptado" })));
  assert.equal(f.store.getSnapshot().reservations[0].status, "confirmada");
  await f.store.updateEntries(entries => entries.map(entry => ({ ...entry, estado: "rechazado" })));
  assert.equal(f.store.getSnapshot().reservations[0].status, "cancelada"); assert.equal(f.store.getSnapshot().plan.elements[0].status, "disponible");
});
test("calendar preferences remain inside DEMO and unrelated keys are rejected", async () => {
  const f = dataFixture(); await f.store.preferences.setItem("cal_density", "15min");
  assert.equal(await f.make().preferences.getItem("cal_density"), "15min");
  for (const value of ["true", "false"]) {
    await f.store.preferences.setItem("reservas_config_visible_v1", value);
    assert.equal(await f.make().preferences.getItem("reservas_config_visible_v1"), value);
  }
  await assert.rejects(f.store.preferences.setItem("go_log_v1", "[]"), /Preferencia ajena/);
  assert.ok([...f.reads, ...f.writes].every(key => key === storeModule.businessDemoStorageKey(owner)));
});
test("reset clears only the local configuration, plan, reservations and preferences", async () => {
  const f = dataFixture(); await f.store.saveFloorPlan(floor(f.store)); await f.store.saveReservations(f.store.planId, [reservation(f.store)]);
  await f.store.preferences.setItem("cal_density", "1h"); await f.store.reset();
  assert.equal(f.store.getSnapshot().plan, null); assert.equal(f.store.getSnapshot().entries.length, 0);
  assert.equal(f.store.getSnapshot().reservations.length, 0); assert.deepEqual(plain(f.store.getSnapshot().preferences), {});
});
test("fictional clients persist only in the owner DEMO document and reset to their seeds", async () => {
  const shared=new Map(),f=dataFixture(owner,shared),another=dataFixture(other,shared);
  assert.equal(f.store.getSnapshot().demoClients.length,3);
  assert.ok(f.store.getSnapshot().demoClients.every(client=>client.name.includes("DEMO")));
  const id=f.store.getSnapshot().demoClients[0].id;
  await f.store.updateDemoClient(id,{favorite:false,observations:"Solo prueba DEMO",servicePreferences:"Peinado natural"});
  const reopened=f.make();await reopened.load();
  assert.equal(reopened.getSnapshot().demoClients[0].observations,"Solo prueba DEMO");
  assert.equal(reopened.getSnapshot().demoClients[0].favorite,false);
  await another.store.load();assert.notEqual(another.store.getSnapshot().demoClients[0].observations,"Solo prueba DEMO");
  await assert.rejects(f.store.updateDemoClient("real-customer",{favorite:true}),/Ficha DEMO/);
  await assert.rejects(f.store.updateDemoClient(id,{observations:"x".repeat(501)}),/Ficha DEMO/);
  f.failWrites(true);await assert.rejects(f.store.updateDemoClient(id,{favorite:true}),/storage failure/);
  assert.equal(f.store.getSnapshot().demoClients[0].favorite,false);
  f.failWrites(false);await f.store.reset();
  assert.equal(f.store.getSnapshot().demoClients[0].favorite,true);
  assert.equal(f.store.getSnapshot().demoClients[0].observations,"Cliente habitual.");
  assert.ok([...f.reads,...f.writes].every(key=>key===storeModule.businessDemoStorageKey(owner)));
});
test("older DEMO documents gain fictional clients without losing saved company data", async () => {
  const f=dataFixture();await f.store.updateConfig({businessName:"Empresa DEMO conservada"});
  const key=storeModule.businessDemoStorageKey(owner),old=JSON.parse(f.shared.get(key));
  delete old.demoClients;f.shared.set(key,JSON.stringify(old));
  const reopened=f.make();await reopened.load();
  assert.equal(reopened.getSnapshot().config.businessName,"Empresa DEMO conservada");
  assert.equal(reopened.getSnapshot().demoClients.length,3);
  assert.equal(f.shared.get(key),JSON.stringify(old),"Loading does not rewrite the older document");
});
test("DEMO catalogue photos survive reopen and reset without touching real storage", async () => {
  const shared=new Map([["go_bookable_items_v1","REAL"]]),f=dataFixture(owner,shared);
  const photo="data:image/jpeg;base64,/9j/FAKE_DEMO";
  const example="demo-catalog:paella-valenciana";
  await f.store.updateConfig({services:[{name:"Corte caballero",duration:30,price:15,photoUri:example}]});
  const repo=bookingRepositoryModule.createDemoBookingRepository(f.store),product={id:f.store.businessId+"_product_demo",businessId:f.store.businessId,title:"Paella valenciana",type:"product",catalogKind:"product",durationMinutes:0,price:12,currency:"EUR",customerCapacity:1,unitQuantity:1,paymentRequired:false,active:true,visible:true,photoUri:photo};
  await repo.saveCatalogProduct(product);
  const reopened=f.make();await reopened.load();
  const items=await bookingRepositoryModule.createDemoBookingRepository(reopened).getCatalogItems(reopened.businessId);
  assert.equal(items.find(item=>item.title==="Corte caballero").photoUri,example);
  assert.equal(items.find(item=>item.title==="Paella valenciana").photoUri,photo);
  assert.equal(shared.get("go_bookable_items_v1"),"REAL");
  await reopened.reset();assert.equal(reopened.getSnapshot().config.services.length,0);
  assert.equal(reopened.getSnapshot().config.catalogProducts?.length??0,0);
  assert.ok(f.writes.every(key=>key.startsWith(storeModule.businessDemoStorageKey(owner))));
});

// Execute the real providers and screen callbacks with deterministic native APIs.
function uiFixture(data, { authorized = true, businessPreview = authorized, adminView = false, adminAllowed = authorized, ownerIdentity = authorized, realCompanyManager = false, reactCompiler = false, bookingToday, realActivity = false, width = 390, height = 844, fontScale = 1, insets = { top: 44, bottom: 34, left: 0, right: 0 }, isPad = false, liveMode = false, unlinkedDraft = false, liveEntries = [], liveReservations = [], gpsAdapter, catalogAdapter, imagePickerAdapter, documentPickerAdapter, fileSystemAdapter, timezoneAdapter = async (_source,zone) => zone, timezoneResolver = async () => { throw Object.assign(Error("Unlinked"),{code:"BOOKING_CALENDAR_BUSINESS_NOT_LINKED"}); } } = {}) {
  const cache = new Map(), hooks = new Map(), alerts = [], calls = { liveAgenda: 0, liveFloor: 0, external: 0, liveReservationReads: [] };
  let current, cursor = 0, effects = [], lang = "es", keyboardVisible = false, focusedInput = null, keyboardDismisses = 0;
  const searchTimers = new Map(), floorTimers = new Map(); let timerSequence = 0;
  const keyboardListeners = new Map();
  const hook = () => { const i = cursor++; return [current, i]; };
  const same = (a,b) => a && b && a.length === b.length && a.every((v,i) => Object.is(v,b[i]));
  const React = {
    Fragment: "Fragment",
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    createContext(value) { const context = { value }; context.Provider = { context }; return context; },
    useContext: context => context.value,
    useState(initial) { const [slots,i] = hook(); slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, next => { slots[i].value = typeof next === "function" ? next(slots[i].value) : next; }]; },
    useRef(initial) { return React.useState(() => ({ current: initial }))[0]; },
    useMemo(fn,deps) { const [slots,i] = hook(); if (!slots[i] || !same(slots[i].deps,deps)) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useCallback(fn,deps) { return React.useMemo(() => fn,deps); },
    useSyncExternalStore(subscribe,getSnapshot) { const [value,setValue] = React.useState(getSnapshot); React.useEffect(() => { const refresh = () => setValue(getSnapshot()); const unsubscribe = subscribe(refresh); refresh(); return unsubscribe; }, [subscribe,getSnapshot]); return value; },
    useEffect(fn,deps) { const [slots,i] = hook(), old = slots[i]; if (!old || !same(old.deps,deps)) {
      slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); });
    } },
    useLayoutEffect(fn,deps) { React.useEffect(fn,deps); },
  };
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return 0; } }
  const animation = { start(fn) { fn?.({ finished: true }); }, stop() {} };
  const native = new Proxy({
    Alert: { alert: (...args) => alerts.push(args) },
    AppState: { currentState: "active" }, Keyboard: {
      isVisible: () => keyboardVisible,
      addListener: (event, fn) => { const listeners = keyboardListeners.get(event) ?? new Set(); listeners.add(fn); keyboardListeners.set(event, listeners); return { remove: () => listeners.delete(fn) }; },
      dismiss() { keyboardDismisses++; focusedInput?.blur(); focusedInput = null; keyboardVisible = false; for (const event of ["keyboardWillHide", "keyboardDidHide"]) for (const fn of keyboardListeners.get(event) ?? []) fn(); },
    },
    StyleSheet: { create: v => v, hairlineWidth: 0.5, absoluteFill: {}, absoluteFillObject: {} }, Dimensions: { get: () => ({ width, height, fontScale }) }, useWindowDimensions: () => ({ width, height, fontScale }),
    Platform: { OS: "ios", isPad, select: options => options.ios ?? options.default },
    Animated: { Value, View: "Animated.View", timing: () => animation, spring: () => animation, add: () => 0, sequence: () => animation, loop: () => animation },
    Easing: { in: () => 0, inOut: () => 0, quad: 0 },
    PanResponder: { create: config => ({ panHandlers: config }) },
  }, { get: (target,key) => target[key] ?? key });
  const chain = new Proxy({}, { get: () => () => chain });
  const external = () => { calls.external++; throw new Error("External service must not run"); };
  const storage = { getItem: async key => { if (["go_booking_assistant_dock_v1", "go_customer_catalog_photos_v1"].includes(key)) return data.storage.getItem(key); if (key === "go_empresa_open_count_v1") return null; calls.liveFloor++; throw new Error("Live key read"); },
    setItem: async (key, value) => { if (["go_booking_assistant_dock_v1", "go_customer_catalog_photos_v1"].includes(key)) return data.storage.setItem(key, value); if (key === "go_empresa_open_count_v1") return; calls.liveFloor++; throw new Error("Live key write"); } };
  const componentMocks = new Proxy({ __esModule: true }, { get(target,key) {
    if (key in target) return target[key];
    const component = { [key]: function() {} }[key]; target[key] = component; return component;
  } });
  const configApi = () => reactCompiler ? load("contexts/GoBusinessConfigContext.tsx").useBusinessConfig() : ({ config: liveMode || unlinkedDraft ? { ...data.store.getSnapshot().config, businessId: unlinkedDraft ? undefined : "live-business" } : data.store.getSnapshot().config, loaded: true, demo: liveMode || unlinkedDraft ? undefined : data.store,
    updateConfig: patch => data.store.updateConfig(patch), resetConfig: () => data.store.reset(),
    resetToSubActivity: (sectorId,subId) => data.store.transformConfig(config => ({ ...config, sectorId, subId })),
  });
  const imports = {
    "./RestaurantBookingEntry": { RestaurantBookingEntry: "RestaurantBookingEntry" },
    "@workspace/api-zod": {...pickup,...modulePublicationPolicy,...loadPure("../../lib/api-zod/src/catalog-classification.ts")},
    "@/lib/businessSpaceLayout": loadPure("lib/businessSpaceLayout.ts"),
    "@/hooks/useBookingModulePublication": loadModulePublicationHook(React, { context: "BUSINESS", owner: authorized }),
    react: { ...React, default: React }, "react-native": native,
    "react/compiler-runtime": { c: size => React.useMemo(() => new Array(size).fill(Symbol.for("react.memo_cache_sentinel")), []) },
    "@react-native-async-storage/async-storage": { default: storage },
    "@/contexts/GoViewContext": { useGoView: () => ({ isBusinessPreview: businessPreview, isOwner: ownerIdentity, isAdminView: adminView }) },
    "./GoViewContext": { useGoView: () => ({ isBusinessPreview: authorized }) },
    "./GoAdminAccessContext": { useAdminAccess: () => ({ userId: owner, isOwner: authorized, checking: false }) },
    "@/contexts/GoAdminAccessContext": { useAdminAccess: () => ({ userId: owner, isOwner: ownerIdentity, allowed: adminAllowed }) },
    "./OwnerBusinessDemoContext": { useOwnerBusinessDemo: () => ({ demo: authorized ? data.store : undefined, loaded: authorized, config: authorized ? data.store.getSnapshot().config : undefined }) },
    "./DemoCompanyManager": { DemoCompanyManager: "DemoCompanyManager" },
    "@/contexts/OwnerBusinessDemoContext": { useOwnerBusinessDemo: () => ({ catalog: data.catalog, demo: authorized ? data.store : undefined, loaded: authorized,
      syncProblem: data.syncProblem, retrySync: data.retrySync, locationReturn: undefined, beginLocationReturn: () => 1, consumeLocationReturn: () => true, finishLocationReturn() {}, clearLocationReturn() {}, saveDeviceCoordinates: async (coordinates, expectedUserId, countryCode) => { if (!authorized || expectedUserId !== owner) throw new Error("Denied owner"); await data.store.updateConfig({coordinates, ...(countryCode ? {countryCode} : {})}); } }) },
    "./GoBusinessAccessContext": { useBusinessAccess: () => ({ allowed: false }) },
    "@/contexts/GoBusinessAccessContext": { useBusinessAccess: () => ({ allowed: false, businesses: [], business: null }) },
    "@/contexts/GoBusinessConfigContext": { useBusinessConfig: configApi },
    "@/contexts/LanguageContext": { useLanguage: () => ({ lang, locale: lang === "en" ? "en-US" : "es-ES", t: key => key.startsWith("floor_") ? localized[lang][key] : key }) },
    "@/lib/authSession": { captureAuthIdentity:async()=>({userId:data.store.getSnapshot().ownerUserId}), isAuthIdentityCurrent:async who=>authorized&&who.userId===data.store.getSnapshot().ownerUserId },
    "@/data/calendarExceptions": { setCalendarBusinessTimezone:timezoneAdapter, resolveCalendarExceptionBusiness:timezoneResolver },
    "@/lib/sessionEvents": { onSessionChanged: () => () => {} },
    "@/data/booking": new Proxy({ BookingApiError: class BookingApiError extends Error {}, isCatalogStorageReference: () => false, getOwnedStaff: async () => [] }, { get: (target,key) => target[key] ?? external }),
    "@/data/goRecentBusinesses": { getRecentBusinessIds: external, recordBusinessVisit: external },
    "@/lib/goLogBridge": { syncBookingToGoLog: external },
    "@/data/businessDemoCatalog": loadPure("data/businessDemoCatalog.ts", { "./businessDemoStore": storeModule }),
    "@/data/businessDemoStore": { ...storeModule, createBusinessDemoStore: options => storeModule.createBusinessDemoStore({ ...options, storage: data.storage }) },
    "@/hooks/useGoLog": { useGoLog: () => { calls.liveAgenda++; return React.useState([]); } },
    "@/hooks/useBusinessBookings": { useBusinessBookings: () => ({ entries: liveEntries, error: null, mutate: external }), mergeBusinessBookingEntries: (personal, business) => [...personal, ...business] },
    "@/hooks/useVerification": { useVerification: () => ({ status: "unverified" }) },
    "@/utils/guidance": { getGuidanceConfig: () => ({ labelOpacity: () => 0 }), swipeGuideMaxOpacity: () => 0 },
    "react-native-safe-area-context": { useSafeAreaInsets: () => insets },
    "@expo/vector-icons": { Feather: "Feather", MaterialCommunityIcons: "MaterialCommunityIcons" },
    "expo-linear-gradient": { LinearGradient: "LinearGradient" },
    "expo-haptics": { selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {},
      NotificationFeedbackType: { Success: "success" }, ImpactFeedbackStyle: { Light: "light" } },
    "react-native-reanimated": { default: { View: "Reanimated.View" }, useSharedValue: value => React.useRef({ value }).current,
      useAnimatedStyle: fn => fn(), withTiming: value => value, withDecay: () => 0, runOnJS: fn => fn },
    "react-native-gesture-handler": { Gesture: new Proxy({}, { get: () => () => chain }), GestureDetector: "GestureDetector" },
    "expo-image": { Image: "Image" }, "expo-status-bar": { StatusBar: "StatusBar" },
    "expo-location": gpsAdapter ?? { Accuracy: { Balanced: 3 }, requestForegroundPermissionsAsync: async () => ({ status: "denied" }), getCurrentPositionAsync: external, reverseGeocodeAsync: external },
    "expo-web-browser": { openBrowserAsync: external },
    "expo-linking": { openURL: external },
    "expo-sharing": { shareAsync: external, isAvailableAsync: external },
    "expo-file-system/legacy": fileSystemAdapter ?? new Proxy({}, { get: () => external }),
    "@/data/catalogImport": catalogAdapter ?? { confirmCatalogImport: external, catalogImportCapabilities: external },
    "expo-image-picker": imagePickerAdapter ?? new Proxy({}, { get: () => external }),
    "expo-image-manipulator": { SaveFormat: { JPEG: "jpeg" }, manipulateAsync: async () => ({ base64: "/9j/normalized-fixture" }) },
    "expo-document-picker": documentPickerAdapter ?? new Proxy({}, { get: () => external }),
    "expo-clipboard": new Proxy({}, { get: () => external }),
    "react-native-qrcode-svg": { default: "QRCode" },
  };
  native.Share = { share: external };
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const exports = {}; cache.set(name,exports);
    vm.runInNewContext(compile(name, reactCompiler && ["contexts/GoBusinessConfigContext.tsx", "components/booking/GoReservasConfigScreen.tsx", "components/empresa/EmpresaConfigScreen.tsx"].includes(name)), { exports, __DEV__:false, console, process:{env:{}}, Date, Set, Map, setTimeout: (callback, delay) => { const id = ++timerSequence; if (delay === 300) searchTimers.set(id, callback); if ([80,120,150,350].includes(delay)) floorTimers.set(id,callback); return id; }, clearTimeout(id) { searchTimers.delete(id); floorTimers.delete(id); },
      setInterval: () => 1, clearInterval() {}, require(key) {
        if (realCompanyManager && key === "./DemoCompanyManager") return load("components/empresa/DemoCompanyManager.tsx");
        if (key === "@/hooks/useCatalogSources") return load("hooks/useCatalogSources.ts");
        if (key === "@/hooks/useGoDockPreference") return load("hooks/useGoDockPreference.ts");
        if (key === "@/hooks/useConfigPanelPreference") return load("hooks/useConfigPanelPreference.ts");
        if (key === "@/lib/deviceLocation") return require("./tests/helpers/device-location.cjs")(native);
        if (key in imports) return imports[key];
        if (key === "@/theme/businessActivityTheme") return load("theme/businessActivityTheme.ts");
        if (key === "@/theme/goAssistantColors") return load("theme/goAssistantColors.ts");
        if(key === "./BookingScreenBoundary") return {BookingScreenBoundary:p=>p.children};
        if (key === "./PickupBusinessPanel") return componentMocks; // Food has its own real component tests.
        if (key === "./CatalogAssociationManager") return { CatalogAssociationManager: () => null };
        if (key === "./CatalogPhotoButton") return { CatalogPhotoButton: () => null };
        if (key === "./PhysicalElementIcon" || key === "@/components/booking/PhysicalElementIcon") return load("components/booking/PhysicalElementIcon.tsx");
        if (key === "./BusinessSpaceGroup") return load("components/empresa/BusinessSpaceGroup.tsx");
        if (key === "./BookingDepositSplitRow") return load("components/empresa/BookingDepositSplitRow.tsx");
        if (key === "./ServiceComplementManager") return { CatalogProductsEditor:()=>null, ServiceAssociatedProducts: () => null,
          useServiceComplementCatalog: () => ({ items: [], relations: [], error: "", loading: false, busy: false }) };
        if (key === "./ProfessionalGapPolicy") return load("components/empresa/ProfessionalGapPolicy.tsx");
        // The remote-only date editor has its own real component and SQL integration tests.
        if (key === "./CalendarExceptionsSection") return componentMocks;
        if (key === "./BusinessTrialReviewPanel") return componentMocks;
        if (key === "./CatalogComplementSelector") return load("components/booking/CatalogComplementSelector.tsx");
        if (key === "./CatalogPhotoView") return load("components/booking/CatalogPhotoView.tsx");
        if (key === "./PartialPaymentSummary") return load("components/booking/PartialPaymentSummary.tsx");
        if (["./AdminBusinessModulesPanel", "./AdminModulesFrame", "./CommercialQrAdminPanel"].includes(key)) return componentMocks;
        if (key === "@/hooks/useGoNoteKeyboard") return { useGoNoteKeyboard: () => ({ visible:false,isActive:()=>false,dismiss:async()=>true }) };
        if (key === "./BookingDiscountSection" || key === "./BookingDesignPhotos") return componentMocks;
        if (key === "./booking") return imports["@/data/booking"];
        if (key === "./catalogAssociations") return load("data/catalogAssociations.ts");
        if (key === "./serviceTiming") return load("data/serviceTiming.ts");
        if (key === "@/data/floorPlan") {
          const module = load("data/floorPlan.ts");
          return { ...module, loadFloorPlan: liveMode ? async () => ({ id: "live-plan", businessId: "live-business", elements: [] }) : external, saveFloorPlan: external, loadReservations: liveMode ? async id => { calls.liveReservationReads.push(id); return liveReservations; } : external, saveReservations: external };
        }
        if (key.startsWith("@/data/")) return load(key.replace("@/","") + ".ts");
        if (key === "@/utils/countryConfig") return load("utils/countryConfig.ts");
        if (key === "@/utils/goHaptics") return { hapticNextStep: async () => {} };
        if (realActivity && key === "@/components/empresa/EmpresaSetupGuide") return load("components/empresa/EmpresaSetupGuide.tsx");
        if (key === "@/lib/time") return { ...load("lib/time.ts"), ...(bookingToday ? { getToday: () => new Date(bookingToday) } : {}) };
        if (key === "@/lib/businessIcons") return { getBusinessIcon: () => ({}) };
        if (key.includes("components/") || key.startsWith("./Plano") || key.startsWith("../Draggable") || (key.startsWith("./") && key.endsWith("Screen"))) return componentMocks;
        if(key === "@/data/catalogReview")return loadPure("data/catalogReview.ts");
        throw new Error("Unexpected UI import " + key);
      },
    }, { filename: name });
    return exports;
  }
  let catalogueScope = "";
  const render = (component, props = {}) => {
    current = hooks.get(component) ?? []; hooks.set(component,current); cursor = 0; effects = [];
    const tree = component(props); if (tree?.type?.context) tree.type.context.value = tree.props.value;
    const run = effects; effects = []; for (const fn of run) fn();
    const selector=nodes(tree).find(node=>node.props?.repository && node.props.rootIds);
    const next=selector?selector.props.businessId+'|'+selector.props.rootIds.join(','):'';
    if(selector && next!==catalogueScope){catalogueScope=next;if(selector.props.rootIds.length)void selector.props.repository.quoteCatalog(selector.props.businessId,selector.props.rootIds).then(quote=>{if(next===catalogueScope)selector.props.onChange(quote);});}
    return tree;
  };
  return { load, render, alerts, calls, configApi,
    async flushFloorTimers() { const queued=[...floorTimers.values()];floorTimers.clear();for(const callback of queued)await callback(); },
    async flushSearchTimers() { const queued = [...searchTimers.values()]; searchTimers.clear(); for (const callback of queued) await callback(); },
    isKeyboardVisible: () => keyboardVisible, keyboardDismissCount: () => keyboardDismisses,
    focusInput(input) {
      const node = { focused: true, blur() { this.focused = false; }, isFocused() { return this.focused; } };
      focusedInput = node;
      if (typeof input.props.ref === "function") input.props.ref(node); else if (input.props.ref) input.props.ref.current = node;
      keyboardVisible = true; for (const fn of keyboardListeners.get("keyboardWillShow") ?? []) fn();
      input.props.onFocus?.(); return node;
    },
    emitKeyboard(event) { if (event.endsWith("Show")) keyboardVisible = true; if (event.endsWith("Hide")) keyboardVisible = false; for (const fn of keyboardListeners.get(event) ?? []) fn(); },
    unmount(component) { for (const slot of hooks.get(component) ?? []) slot?.cleanup?.(); hooks.delete(component); },
    setLanguage(value) { lang = value; } };
}
const nodes = tree => !tree || typeof tree !== "object" ? [] : [tree, ...tree.children.flatMap(nodes)];
const text = node => typeof node === "string" ? node : node?.children?.map(text).join("") ?? "";
const button = (tree, label) => nodes(tree).find(node => (node.type === "TouchableOpacity" || node.type?.name === "GoPressable") && text(node).includes(label));
const component = (tree,name) => nodes(tree).find(node => node.type?.name === name);

test("authorized provider persists activity edits using its DEMO store, without calling live synchronization", async () => {
  const f = dataFixture(), ui = uiFixture(f), module = ui.load("contexts/GoBusinessConfigContext.tsx");
  ui.render(module.GoBusinessPreviewProvider,{ children: "child" }); await turn();
  let tree = ui.render(module.GoBusinessPreviewProvider,{ children: "child" });
  tree.props.value.resetToSubActivity("belleza","peluqueria"); await turn();
  tree = ui.render(module.GoBusinessPreviewProvider,{ children: "child" });
  assert.equal(tree.props.value.config.subId,"peluqueria"); assert.ok(tree.props.value.config.services.length > 0);
  tree.props.value.updateConfig({ businessName: "Demo persistida" }); await turn();
  assert.equal(ui.render(module.GoBusinessPreviewProvider).props.value.config.businessName,"Demo persistida");
  assert.equal(ui.calls.external,0); assert.equal(ui.calls.liveFloor,0);
});
test("unapproved provider never exposes the DEMO or reads live keys", async () => {
  const f = dataFixture(), ui = uiFixture(f,{ authorized:false }), module = ui.load("contexts/GoBusinessConfigContext.tsx");
  assert.equal(ui.render(module.GoBusinessPreviewProvider),null); await turn();
  assert.equal(ui.render(module.GoBusinessPreviewProvider),null); assert.equal(f.reads.length,0); assert.equal(ui.calls.external,0);
});
test("the existing setup screen advances through all eight steps and saves progress", async () => {
  const f = dataFixture(); await f.store.updateConfig({ businessName:"GO Prueba",address:"Dirección de prueba",phone:"912345678",
    services:[{name:"Corte",duration:30,price:0}],plantillaItems:[{id:"pro",label:"Puesto",count:1,staffNames:["Profesional"]}] });
  await f.store.saveFloorPlan(floor(f.store));
  const ui = uiFixture(f), Screen = ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
  let finished = 0, tree = ui.render(Screen,{ onBack() {}, onFinalizarConfig: () => finished++ });
  let activity = component(tree,"Step0Actividad");
  activity.props.setSector({ id:"belleza", emoji:"", label:"Belleza", color:"#000", subs:[] });
  tree = ui.render(Screen,{ onBack() {}, onFinalizarConfig: () => finished++ }); activity = component(tree,"Step0Actividad");
  activity.props.setSubId("peluqueria"); await turn();
  await f.store.updateConfig({ services:[{name:"Corte",duration:30,price:0,capacity:1}],plantillaItems:[{id:"pro",label:"Puesto",count:1,staffNames:["Profesional"]}] });
  activity.props.onSubConfirmed();
  for (let step = 0; step < 8; step++) {
    tree = ui.render(Screen,{ onBack() {}, onFinalizarConfig: () => finished++ });
    assert.ok(button(tree,step === 7 ? "biz_finish_config" : "biz_next"));
    button(tree,step === 7 ? "biz_finish_config" : "biz_next").props.onPress(); await turn();
  }
  assert.equal(finished,0);
  tree = ui.render(Screen,{ onBack() {}, onFinalizarConfig: () => finished++ });
  assert.ok(nodes(tree).some(node => node.props?.testID === "business-payment-preview-methods"));
  nodes(tree).find(node => node.props?.testID === "payment-preview-next").props.onPress();
  tree = ui.render(Screen,{ onBack() {}, onFinalizarConfig: () => finished++ });
  assert.ok(nodes(tree).some(node => node.props?.testID === "business-payment-preview-bank"));
  nodes(tree).find(node => node.props?.testID === "payment-preview-finish").props.onPress();
  assert.equal(finished,1); assert.deepEqual(plain(f.store.getSnapshot().config.completedSteps),[0,1,2,3,4,5,6,7]);
  assert.equal(ui.calls.external,0); assert.equal(ui.calls.liveFloor,0);
});
test('Restaurant, Hair and Nails complete the operational-first sequence, allow summary edits, and finish without activation',async()=>{
 for(const [sectorId,subId] of [['restauracion','restaurante'],['belleza','peluqueria'],['belleza','unas']]){
  const f=dataFixture();const restaurant=sectorId==='restauracion';
  const item={id:'resource-'+subId,label:restaurant?'Mesas':'Puestos',count:1,staffNames:['Profesional'],
   ...(restaurant?{capacity:4,zone:'Sala'}:{})};
  await f.store.updateConfig({businessName:'Negocio '+subId,address:'Dirección de prueba',phone:'912345678',sectorId,subId,
   activeDays:[1,2],services:[{name:'Servicio inicial',duration:30,price:0,capacity:1}],plantillaItems:[item],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0});
  await f.store.saveFloorPlan({id:f.store.planId,businessId:f.store.businessId,elements:[{id:'element-'+subId,type:restaurant?'mesa':'silla',label:item.label,
   capacity:restaurant?4:1,x:0,y:0,width:90,height:60,status:'disponible',reservable:true}],updatedAt:1});
  const ui=configurationUI(f,0,{reactCompiler:true}),Screen=ui.Screen;ui.props.startAtSteps=true;
  let finished=0;ui.props.onFinalizarConfig=()=>finished++;
  ui.render();await turn();
  for(let visibleStep=0;visibleStep<7;visibleStep++){
   const page=ui.render(),next=nodes(page).find(node=>node.props?.testID==='business-wizard-next');assert.ok(next,subId+' step '+(visibleStep+1)+': '+text(page));await next.props.onPress();await turn();
  }
  let page=ui.render();assert.ok(component(page,'StepPublicar'),subId+' operational review');
  const review=component(page,'StepPublicar'),reviewTree=ui.renderComponent(review.type,review.props);
  const editSummary=nodes(reviewTree).find(node=>node.props?.testID==='config-summary-servicios');assert.ok(editSummary,subId+' review row');await editSummary.props.onPress();await turn();
  page=ui.render();assert.ok(component(page,'StepServicios'),subId+' summary returns to Services');
  const reviewPill=nodes(page).find(node=>node.props?.testID==='config-step-publicar');assert.ok(reviewPill);await reviewPill.props.onPress();await turn();
  page=ui.render();assert.ok(component(page,'StepPublicar'));
  await nodes(page).find(node=>node.props?.testID==='business-wizard-next').props.onPress();await turn();
  page=ui.render();assert.ok(nodes(page).some(node=>node.props?.testID==='business-payment-preview-methods'));
  nodes(page).find(node=>node.props?.testID==='payment-preview-next').props.onPress();
  page=ui.render();nodes(page).find(node=>node.props?.testID==='payment-preview-finish').props.onPress();
  assert.equal(finished,1,subId+' explicit final action');const reopened=f.make();await reopened.load();const saved=reopened.getSnapshot().config;
  assert.equal(saved.services[0].name,'Servicio inicial');assert.deepEqual(plain(saved.completedSteps),[0,1,2,3,4,5,6,7]);
  assert.equal(saved.isBusinessActive,false);assert.equal(saved.bookingEnabled,false);assert.equal(saved.paymentMethod,null);
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.liveFloor,0);
 }
});
test("the panel opens existing configuration and DEMO bookings without activation or real verification callbacks", async () => {
  const f=dataFixture(), ui=uiFixture(f), Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel;
  for(const modulo of ["empresa_config","reservas_config"]) {
    const props={ visible:true,previewReadOnly:true,initialModulo:modulo,onClose() {},onOpenVerificacion() { throw new Error("real verification"); } };
    ui.render(Panel,props); const tree=ui.render(Panel,props);
    const screen=component(tree,modulo === "empresa_config" ? "EmpresaConfigScreen" : "GoReservasDemoScreen");
    assert.ok(screen); assert.equal(screen.props.onOpenVerificacion,undefined);
    assert.equal(component(tree,"ActivacionCobrosScreen"),undefined);
  }
  assert.equal(ui.calls.liveAgenda,0);
});

test("GO Empresa opens its existing two booking paths and keeps the split on iPad", async () => {
  const f=dataFixture();await configuredSalon(f);
  const ui=uiFixture(f,{width:1024,isPad:true}),Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel;
  let closed=0,contextOpened=0;
  const props={visible:true,previewReadOnly:true,onClose:()=>closed++,onOpenContext:()=>contextOpened++};
  const render=()=>ui.render(Panel,props);
  render();let tree=render();
  const assertHome=tree=>{
    const actions=nodes(tree).filter(n=>n.type==="TouchableOpacity" && /biz_panel_(configuration|daily)/.test(text(n)));
    assert.equal(actions.length,2);
    for(const label of ["GO Rutas","GO IA","GO Negocio","GO Empresa","GO Deportes","biz_panel_platform","empresa_info_text"])
      assert.equal(text(tree).includes(label),false,label);
    assert.equal(nodes(tree).filter(n=>n.type==="DemoCompanyManager").length,1);
    assert.equal(nodes(tree).find(n=>n.type==="DemoCompanyManager").props.compact,true);
    assert.equal(nodes(tree).some(n=>n.props.accessibilityLabel==="biz_panel_back"),false);
    assert.equal(component(tree,"ActivacionCobrosScreen"),undefined);
  };
  assertHome(tree);
  const ready=storeModule.getBusinessDemoSetupState(f.store.getSnapshot().config,f.store.getSnapshot().plan);
  assert.equal(ready.completed,8);
  assert.ok(nodes(tree).some(n=>n.props.style?.width==="100%" && n.props.style?.height===4));
  button(tree,"biz_panel_configuration").props.onPress();tree=render();
  const wizard=component(tree,"EmpresaConfigScreen");assert.ok(wizard);assert.equal(wizard.props.startAtSteps,true);
  assert.equal(wizard.props.initialStep,ready.nextStep);assert.equal(wizard.props.onOpenVerificacion,undefined);
  const Wizard=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
  for(let step=0;step<8;step++){
    const page=ui.render(Wizard,wizard.props);assert.ok(button(page,step===7?"biz_finish_config":"biz_next"));
    button(page,step===7?"biz_finish_config":"biz_next").props.onPress();await turn();
  }
  let paymentPage=ui.render(Wizard,wizard.props);nodes(paymentPage).find(node=>node.props?.testID==="payment-preview-next").props.onPress();
  paymentPage=ui.render(Wizard,wizard.props);nodes(paymentPage).find(node=>node.props?.testID==="payment-preview-finish").props.onPress();
  tree=render();assertHome(tree);
  button(tree,"biz_panel_daily").props.onPress();tree=render();
  const operations=component(tree,"GoReservasDemoScreen");assert.ok(operations);assert.equal(operations.props.hideFAB,true);
  const Operations=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  ui.render(Operations,operations.props);await turn();let daily=ui.render(Operations,operations.props);
  assert.ok(button(daily,"view_mode_dividido"));
  assert.ok(component(daily,"PlanoEmpresaScreen"));assert.ok(component(daily,"ReservasList"));
  button(daily,"view_mode_calendario").props.onPress();daily=ui.render(Operations,operations.props);
  assert.ok(component(daily,"AgendaBoard"));
  button(daily,"view_mode_dividido").props.onPress();daily=ui.render(Operations,operations.props);
  assert.ok(component(daily,"PlanoEmpresaScreen"));assert.ok(component(daily,"ReservasList"));
  operations.props.onClose();tree=render();assertHome(tree);
  nodes(tree).find(n=>n.props.accessibilityLabel==="context_change").props.onPress();assert.equal(contextOpened,1);
  nodes(tree).find(n=>n.props.accessibilityLabel==="biz_panel_close").props.onPress();assert.equal(closed,1);
  assert.equal(f.store.getSnapshot().config.isBusinessActive,false);
  assert.equal(ui.calls.liveFloor,0);assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.external,0);
});

test("iPhone DEMO opens one compact booking header, two views and today's reservations", async () => {
  const f=dataFixture();await f.store.updateConfig({businessName:"Salón de prueba"});
  await f.store.saveFloorPlan(floor(f.store));await f.store.saveReservations(f.store.planId,[reservation(f.store)]);
  const before=plain(f.store.getSnapshot()),writes=f.writes.length;
  const ui=uiFixture(f,{width:390,bookingToday:futureReservationISO+"T08:00:00"});
  const Screen=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  const props={onClose(){},hideFAB:true},byID=(tree,id)=>nodes(tree).find(node=>node.props.testID===id);
  ui.render(Screen,props);await turn();let tree=ui.render(Screen,props);
  const header=byID(tree,"go-reservas-compact-header");assert.ok(header);
  assert.ok(text(header).includes("Panel operativo"));assert.ok(text(header).includes("Salón de prueba"));
  assert.equal(header.props.style[0].flexDirection,"row");
  assert.equal(header.children[0].props.style.justifyContent,"space-between");
  assert.equal(nodes(header).some(node=>node.props.accessibilityLabel==="Configuración de reservas"),false);
  assert.ok(button(tree,"view_mode_plano"));assert.ok(button(tree,"view_mode_calendario"));
  assert.equal(button(tree,"view_mode_dividido"),undefined);
  assert.equal(component(tree,"AgendaBoard"),undefined);
  const plan=component(tree,"PlanoEmpresaScreen");assert.ok(plan);assert.equal(plan.props.embeddedInBookingPanel,true);
  const todayModal=tree=>nodes(tree).find(node=>node.props.visible!==undefined && byID(node,"go-reservas-today-sheet"));
  assert.equal(todayModal(tree).props.visible,false);
  const today=byID(tree,"go-reservas-today-open");assert.ok(today);
  const tabRow=nodes(tree).find(node=>node.children.includes(today) && node.children.includes(button(tree,"view_mode_plano")) && node.children.includes(button(tree,"view_mode_calendario")));
  assert.ok(tabRow);assert.equal(tabRow.props.style[0].flexDirection,"row");
  today.props.onPress();tree=ui.render(Screen,props);
  assert.equal(todayModal(tree).props.visible,true);
  const sheet=byID(tree,"go-reservas-today-sheet");assert.ok(sheet);
  const list=component(sheet,"ReservasList");assert.ok(list);
  const rows=ui.render(list.type,list.props),row=component(rows,"ReservaRow");assert.ok(row);
  const detail=ui.render(row.type,row.props);assert.ok(text(detail).includes("Cliente de prueba"));assert.ok(text(detail).includes("12:00"));
  row.props.onPress();tree=ui.render(Screen,props);
  assert.equal(todayModal(tree).props.visible,false);
  const calendar=component(tree,"AgendaBoard");assert.ok(calendar);assert.equal(component(tree,"PlanoEmpresaScreen"),undefined);
  assert.equal(calendar.props.viewMode,"dia");assert.equal(calendar.props.selectedDateISO,futureReservationISO);
  assert.equal(calendar.props.scrollToDateToken.timeHHMM,"12:00");
  assert.equal(button(tree,"view_mode_dividido"),undefined);
  assert.deepEqual(plain(f.store.getSnapshot()),before);assert.equal(f.writes.length,writes);
  assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.external,0);
});

test('workspace uses one safe-area header and keeps parent navigation outside its measured footer in live and DEMO',async()=>{
 for(const liveMode of [false,true]){
  const f=dataFixture(),ui=uiFixture(f,{liveMode,businessPreview:!liveMode,ownerIdentity:!liveMode,adminAllowed:!liveMode});
  const Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;
  const props={visible:true,previewReadOnly:!liveMode,initialModulo:'reservas_config',onClose(){}};
  ui.render(Panel,props);let tree=ui.render(Panel,props);
  const frame=nodes(tree).find(n=>n.props.testID==='empresa-keyboard-frame');
  assert.equal(frame.props.style[1].paddingTop,0);assert.equal(text(tree).includes('biz_panel_booking_desc'),false);
  const operations=component(tree,liveMode?'GoReservasConfigScreen':'GoReservasDemoScreen');assert.ok(operations);
  operations.props.onFooterHeightChange(142);tree=ui.render(Panel,props);
  const navigation=component(tree,'GoNavigationFloating');assert.equal(navigation.props.protectedBottom,142-34);
  assert.equal(navigation.props.vertical,true);assert.equal(navigation.props.width,64);assert.equal(navigation.props.height,136);
  operations.props.onFooterHeightChange(0);tree=ui.render(Panel,props);
  assert.equal(component(tree,'GoNavigationFloating').props.protectedBottom,0);
 }
});

test('workspace scrolling filters and floor tools retain gestures without triggering the panel exit',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=uiFixture(f),Screen=ui.load('components/booking/GoReservasConfigScreen.tsx').GoReservasDemoScreen;
 let closed=0;const heights=[],props={onClose:()=>closed++,onFooterHeightChange:h=>heights.push(h)};
 ui.render(Screen,props);await turn();let tree=ui.render(Screen,props);
 const plan=component(tree,'PlanoEmpresaScreen');plan.props.onFooterHeightChange(110);tree=ui.render(Screen,props);
 const floating=component(tree,'DraggableFAB');assert.equal(floating.props.avoidRects[0].y,844-110);
 const event=y=>({nativeEvent:{pageX:385,pageY:y}}),gesture=y=>({dx:140,dy:0,y0:y});
 assert.equal(tree.props.onMoveShouldSetPanResponder(event(800),gesture(800)),false);
 assert.equal(tree.props.onMoveShouldSetPanResponder(event(400),gesture(400)),true);
 button(tree,'view_mode_calendario').props.onPress();ui.render(Screen,props);tree=ui.render(Screen,props);
 assert.equal(heights.at(-1),0);assert.equal(component(tree,'DraggableFAB').props.avoidRects,undefined);
 const strip=nodes(tree).find(n=>n.props.testID==='go-reservas-calendar-filters');assert.equal(strip.props.horizontal,true);
 const bar=nodes(tree).find(n=>n.children.includes(strip));bar.props.onLayout({nativeEvent:{layout:{y:140,height:49}}});
 assert.equal(tree.props.onMoveShouldSetPanResponder(event(165),gesture(165)),false);
 const selector=component(strip,'GoCalendarViewSelector');assert.equal(selector.props.inlineOptions,true);
 for(const label of ['filter_todos','biz_unassigned_filter',...f.store.getSnapshot().config.plantillaItems[0].staffNames]){
  const filter=button(strip,label);assert.ok(filter,label);filter.props.onPress();tree=ui.render(Screen,props);
  assert.ok(component(tree,'AgendaBoard'));
 }
 assert.equal(closed,0);assert.equal(ui.calls.external,0);
});

test("registered iPhone bookings use the same compact plan and calendar navigation", async () => {
  const f=dataFixture();await f.store.updateConfig({businessName:"Negocio registrado"});
  const before=plain(f.store.getSnapshot()),writes=f.writes.length;
  const ui=uiFixture(f,{width:393,liveMode:true,bookingToday:futureReservationISO+"T08:00:00",liveReservations:[{...reservation(f.store),planId:"live-plan"}]}),Screen=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasConfigScreen;
  const props={onClose(){},hideFAB:true},byID=(tree,id)=>nodes(tree).find(node=>node.props.testID===id);
  ui.render(Screen,props);await turn();let tree=ui.render(Screen,props);
  const header=byID(tree,"go-reservas-compact-header");assert.ok(header);
  assert.ok(text(header).includes("Panel operativo"));assert.ok(text(header).includes("Negocio registrado"));
  assert.ok(component(tree,"PlanoEmpresaScreen"));
  const todayModal=tree=>nodes(tree).find(node=>node.props.visible!==undefined && byID(node,"go-reservas-today-sheet"));
  assert.equal(todayModal(tree).props.visible,false);
  assert.equal(button(tree,"view_mode_dividido"),undefined);
  byID(tree,"go-reservas-today-open").props.onPress();ui.render(Screen,props);await turn();tree=ui.render(Screen,props);
  assert.equal(todayModal(tree).props.visible,true);
  const list=component(byID(tree,"go-reservas-today-sheet"),"ReservasList");assert.ok(list);
  assert.equal(list.props.reservas[0].id,"demo-reservation");
  assert.ok(ui.calls.liveReservationReads.length>=2);assert.ok(ui.calls.liveReservationReads.every(id=>id==="live-plan"));
  nodes(tree).find(node=>node.props.accessibilityLabel==="Cerrar listado").props.onPress();tree=ui.render(Screen,props);
  assert.equal(todayModal(tree).props.visible,false);
  button(tree,"view_mode_calendario").props.onPress();tree=ui.render(Screen,props);
  assert.ok(component(tree,"AgendaBoard"));assert.equal(component(tree,"PlanoEmpresaScreen"),undefined);
  button(tree,"view_mode_plano").props.onPress();tree=ui.render(Screen,props);
  assert.ok(component(tree,"PlanoEmpresaScreen"));assert.equal(component(tree,"AgendaBoard"),undefined);
  assert.deepEqual(plain(f.store.getSnapshot()),before);assert.equal(f.writes.length,writes);
});

test("daily operations keep real clients read-only and expose only fictional clients in DEMO", async () => {
  const f=dataFixture();await f.store.updateConfig({businessName:"Negocio registrado"});
  const live=uiFixture(f,{width:393,liveMode:true}),Live=live.load("components/booking/GoReservasConfigScreen.tsx").GoReservasConfigScreen;
  let tree=live.render(Live,{onClose(){},hideFAB:true});
  const clientsTab=button(tree,"Clientes");assert.ok(clientsTab);
  clientsTab.props.onPress();tree=live.render(Live,{onClose(){},hideFAB:true});
  const clients=component(tree,"BusinessClientsScreen");assert.ok(clients);
  assert.equal(clients.props.mode,"real");assert.equal(clients.props.bookings.length,0);assert.equal(clients.props.authorized,false);
  const demo=uiFixture(f),Demo=demo.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  tree=demo.render(Demo,{onClose(){},hideFAB:true});
  assert.ok(button(tree,"Clientes"));button(tree,"Clientes").props.onPress();tree=demo.render(Demo,{onClose(){},hideFAB:true});
  const fictional=component(tree,"BusinessClientsScreen");assert.equal(fictional.props.mode,"demo");
  assert.equal(fictional.props.demoClients.length,3);assert.ok(fictional.props.demoClients.every(client=>client.name.includes("DEMO")));
});

test("the business entry shows the same two paths for live and sports businesses without activating backend services", async () => {
  const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId:"deportes",subId:"padel"});
  const before=plain(f.store.getSnapshot()),ui=uiFixture(f,{businessPreview:false,ownerIdentity:false,adminAllowed:false});
  const Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel,props={visible:true,onClose(){}};
  ui.render(Panel,props);let tree=ui.render(Panel,props);await turn();
  assert.equal(text(tree).split(before.config.businessName).length-1,1);
  assert.ok(button(tree,"biz_panel_configuration"));assert.ok(button(tree,"biz_panel_daily"));
  for(const label of ["GO Deportes","GO Rutas","GO IA","GO Negocio","biz_panel_new"])assert.equal(text(tree).includes(label),false);
  assert.equal(component(tree,"ActivacionCobrosScreen").props.visible,false);
  button(tree,"biz_panel_daily").props.onPress();tree=ui.render(Panel,props);
  assert.ok(component(tree,"GoReservasConfigScreen"));assert.equal(component(tree,"GoReservasDemoScreen"),undefined);
  component(tree,"GoReservasConfigScreen").props.onClose();tree=ui.render(Panel,props);
  assert.ok(button(tree,"biz_panel_configuration"));assert.ok(button(tree,"biz_panel_daily"));
  assert.deepEqual(plain(f.store.getSnapshot()),before);
});

test("direct booking paths survive a company-panel remount and retain their home return", async () => {
  const f=dataFixture();await configuredSalon(f);
  const ui=uiFixture(f),Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel;
  let route="home";
  const props=()=>({visible:true,previewReadOnly:true,initialModulo:route==="configuration"?"empresa_config":route==="reservations"?"reservas_config":"home",onDemoNavigate:value=>route=value,onClose(){}});
  const render=()=>ui.render(Panel,props());render();let tree=render();
  for(const [label,target,name] of [["biz_panel_configuration","configuration","EmpresaConfigScreen"],["biz_panel_daily","reservations","GoReservasDemoScreen"]]){
    button(tree,label).props.onPress();assert.equal(route,target);
    ui.unmount(Panel);render();tree=render();const screen=component(tree,name);assert.ok(screen);
    (screen.props.onBack??screen.props.onClose)();assert.equal(route,"home");tree=render();
    assert.ok(button(tree,"biz_panel_configuration"));assert.ok(button(tree,"biz_panel_daily"));
  }
  assert.equal(ui.calls.external,0);
});

test("the compact business control keeps selection, independent data and management tools through company remounts", async () => {
  const f=dataFixture(),catalogAPI=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule});
  f.catalog=catalogAPI.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,initialConfig:initial,canUse:()=>true});
  await f.catalog.create("GO PELUQUERIA");const first=f.catalog.getSelectedId();f.store=f.catalog.getSelectedStore();await configuredSalon(f);
  const beforeFirst=plain(f.store.getSnapshot());
  await f.catalog.create("GO RESTAURANTE");const second=f.catalog.getSelectedId(),beforeSecond=plain(f.catalog.getSelectedStore().getSnapshot());
  await f.catalog.select(first);f.store=f.catalog.getSelectedStore();
  const ui=uiFixture(f,{realCompanyManager:true}),Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel;
  let route="home";const props=()=>({visible:true,previewReadOnly:true,initialModulo:route==="configuration"?"empresa_config":"home",initialCompaniesOpen:route==="companies",onDemoNavigate:value=>route=value,onClose(){}});
  const render=()=>ui.render(Panel,props()),manager=tree=>{const node=component(tree,"DemoCompanyManager");return ui.render(node.type,node.props);};
  const byID=(tree,id)=>nodes(tree).find(n=>n.props.testID===id);
  render();let tree=render(),control=manager(tree);
  assert.equal(text(control).split(beforeFirst.config.businessName).length-1,1);
  assert.equal(text(tree).includes(beforeFirst.config.businessName),false);
  for(const id of ["demo-company-new","demo-company-tools-toggle","demo-company-list"])assert.equal(byID(control,id),undefined);
  assert.match(byID(control,"demo-company-toggle").props.accessibilityLabel,/Cambiar negocio/);
  byID(control,"demo-company-toggle").props.onPress();tree=render();control=manager(tree);
  assert.ok(byID(control,"demo-company-new"));assert.ok(byID(control,"demo-company-tools-toggle"));
  byID(control,"demo-company-tools-toggle").props.onPress();assert.ok(byID(manager(tree),"demo-company-backup"));
  byID(control,"demo-company-"+second).props.onPress();await turn();await turn();
  assert.equal(f.catalog.getSelectedId(),second);assert.equal(route,"configuration");
  ui.unmount(Panel);f.store=f.catalog.getSelectedStore();render();tree=render();
  let wizard=component(tree,"EmpresaConfigScreen");assert.ok(wizard);assert.ok(wizard.props.key.includes(f.store.businessId));
  wizard.props.onOpenCompanies();tree=render();control=manager(tree);
  byID(control,"demo-company-"+first).props.onPress();await turn();await turn();
  ui.unmount(Panel);f.store=f.catalog.getSelectedStore();render();tree=render();
  wizard=component(tree,"EmpresaConfigScreen");wizard.props.onBack();tree=render();control=manager(tree);
  assert.equal(byID(control,"demo-company-toggle").props.accessibilityState.expanded,false);
  assert.deepEqual(plain(f.store.getSnapshot()),beforeFirst);
  await f.catalog.select(second);assert.deepEqual(plain(f.catalog.getSelectedStore().getSnapshot()),beforeSecond);
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});

test("Admin retains business modules behind its existing role and context guards", async () => {
  const f=dataFixture(),props={visible:true,onClose(){}};
  const ui=uiFixture(f,{businessPreview:false,adminView:true}),Dashboard=ui.load("components/empresa/GoAdminDashboard.tsx").GoAdminDashboard;
  let tree=ui.render(Dashboard,props);button(tree,"Módulos empresariales").props.onPress();tree=ui.render(Dashboard,props);
  assert.ok(component(tree,"AdminBusinessModulesPanel"));
  assert.match(source("components/empresa/GoRoadmapScreen.tsx"),/GO_ROADMAP_TREE/);
  for(const options of [{adminView:false,adminAllowed:true},{adminView:true,adminAllowed:false}]){
    const denied=uiFixture(f,options),Screen=denied.load("components/empresa/GoAdminDashboard.tsx").GoAdminDashboard;
    assert.equal(denied.render(Screen,props),null);
    const Panel=denied.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel;
    const panelProps={...props,initialModulo:"admin"};denied.render(Panel,panelProps);tree=denied.render(Panel,panelProps);
    assert.equal(component(tree,"AdminScreen"),undefined);assert.ok(button(tree,"biz_panel_daily"));
  }
});
test("the real floor booking form commits a pending DEMO reservation before closing", async () => {
  const f=dataFixture(); await f.store.updateConfig({ activeDays:[0,1,2,3,4,5,6],openFrom:"09:00",openTo:"20:00",services:[{name:"Corte DEMO",duration:30,price:0}] }); await f.store.saveFloorPlan(floor(f.store));
  const ui=uiFixture(f), Plano=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen;
  let tree=ui.render(Plano,{ businessId:"my_business",onClose(){},hideFAB:true }); await turn();
  tree=ui.render(Plano,{ businessId:"my_business",onClose(){},hideFAB:true });
  const sheet=component(tree,"ClientBookingSheet"); let closed=0;
  const props={ ...sheet.props,el:floor(f.store).elements[0],visible:true,onClose:()=>closed++ };
  let form=ui.render(sheet.type,props);
  nodes(form).find(node=>node.type==="TextInput").props.onChangeText("Cliente DEMO");
  component(form,"GoTimeField").props.onConfirm("12:00");
  nodes(form).filter(node=>node.type==="TouchableOpacity" && /^\d{4}-\d{2}-\d{2}$/.test(node.props.key))[1].props.onPress();
  form=ui.render(sheet.type,props); await button(form,"CONFIRMAR RESERVA").props.onPress();
  assert.equal(closed,1); assert.equal(f.store.getSnapshot().reservations[0].status,"pendiente");
  assert.equal(f.store.getSnapshot().reservations[0].customerName,"Cliente DEMO"); assert.equal(ui.calls.external,0);
});
test("a failed floor booking write leaves the form open and reports failure", async () => {
  const f=dataFixture(); await f.store.updateConfig({ activeDays:[0,1,2,3,4,5,6],openFrom:"09:00",openTo:"20:00",services:[{name:"Corte DEMO",duration:30,price:0}] }); await f.store.saveFloorPlan(floor(f.store));
  const ui=uiFixture(f), Plano=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen;
  ui.render(Plano,{ businessId:"my_business",onClose(){},hideFAB:true }); await turn();
  const sheet=component(ui.render(Plano,{ businessId:"my_business",onClose(){},hideFAB:true }),"ClientBookingSheet"); let closed=0;
  const props={...sheet.props,el:floor(f.store).elements[0],visible:true,onClose:()=>closed++};
  let form=ui.render(sheet.type,props); nodes(form).find(node=>node.type==="TextInput").props.onChangeText("Cliente DEMO");
  component(form,"GoTimeField").props.onConfirm("12:00");
  nodes(form).filter(node=>node.type==="TouchableOpacity" && /^\d{4}-\d{2}-\d{2}$/.test(node.props.key))[1].props.onPress();
  form=ui.render(sheet.type,props); f.failWrites(true); await button(form,"CONFIRMAR RESERVA").props.onPress();
  assert.equal(closed,0); assert.equal(f.store.getSnapshot().reservations.length,0); assert.ok(ui.alerts.some(alert=>alert[0]==="No se pudo guardar la reserva"));
});
test("DEMO calendar receives its reservations and changing status never mounts the live agenda hook", async () => {
  const f=dataFixture(); await f.store.saveFloorPlan(floor(f.store)); await f.store.saveReservations(f.store.planId,[reservation(f.store)]);
  const ui=uiFixture(f), Screen=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  let tree=ui.render(Screen,{ onClose(){},hideFAB:true }); await turn();
  button(tree,"view_mode_calendario").props.onPress(); tree=ui.render(Screen,{ onClose(){},hideFAB:true });
  const calendar=component(tree,"AgendaBoard"); assert.ok(calendar); assert.equal(calendar.props.goLog.length,1);
  calendar.props.onChangeEstado(calendar.props.goLog[0].id,"aceptado"); await turn();
  tree=ui.render(Screen,{ onClose(){},hideFAB:true });
  assert.equal(component(tree,"AgendaBoard").props.goLog[0].estado,"aceptado");
  assert.equal(f.store.getSnapshot().reservations[0].status,"confirmada"); assert.equal(ui.calls.liveAgenda,0); assert.equal(ui.calls.liveFloor,0);
});
test("accidentally routing DEMO to the live bookings component is denied before reading the real agenda", () => {
  const f=dataFixture(),ui=uiFixture(f),Screen=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasConfigScreen;
  assert.throws(()=>ui.render(Screen,{onClose(){}}),/adaptador aislado/); assert.equal(ui.calls.liveAgenda,0);
});

test("denied device GPS and public sharing cannot call external services in DEMO", async () => {
  const f=dataFixture(); await f.store.updateConfig({ businessName:"GO Prueba",address:"Dirección de prueba",sectorId:"belleza",subId:"peluqueria",phone:"912345678",services:[{name:"Corte",duration:30,price:0}],plantillaItems:[{id:"pro",label:"Puesto",count:1,staffNames:["Profesional"]}] });
  await f.store.saveFloorPlan(floor(f.store));
  const ui=uiFixture(f),Screen=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
  const props={onBack(){},onFinalizarConfig(){}};
  component(ui.render(Screen,props),"Step0Actividad").props.onSubConfirmed();
  for(let step=0;step<8;step++){
    const tree=ui.render(Screen,props);
    if(step===1){
      const child=component(tree,"StepUbicacion"),page=ui.render(child.type,child.props);
      await button(page,"biz_use_current_location").props.onPress();
    }
    if(step===7){
      const child=component(tree,"StepPublicar"),page=ui.render(child.type,child.props);
      await button(page,"biz_share_whatsapp").props.onPress(); await button(page,"biz_copy_link").props.onPress();
      const qr=nodes(page).find(node=>node.type==="QRCode");
      assert.equal(qr,undefined,"DEMO must never advertise a public booking QR"); assert.equal(button(page,"biz_verify_business_btn"),undefined);
    }
    button(tree,step===7?"biz_finish_config":"biz_next").props.onPress(); await turn();
  }
  assert.equal(ui.calls.external,0); assert.ok(ui.alerts.length >= 3);
});
test("repeated confirmation taps produce only one persisted DEMO reservation", async () => {
  const f=dataFixture(); await f.store.updateConfig({ activeDays:[0,1,2,3,4,5,6],openFrom:"09:00",openTo:"20:00",services:[{name:"Corte DEMO",duration:30,price:0}] }); await f.store.saveFloorPlan(floor(f.store));
  const ui=uiFixture(f),Plano=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen;
  ui.render(Plano,{businessId:"my_business",onClose(){},hideFAB:true}); await turn();
  const sheet=component(ui.render(Plano,{businessId:"my_business",onClose(){},hideFAB:true}),"ClientBookingSheet");
  let closed=0; const props={...sheet.props,el:floor(f.store).elements[0],visible:true,onClose:()=>closed++};
  let page=ui.render(sheet.type,props); nodes(page).find(node=>node.type==="TextInput").props.onChangeText("Cliente DEMO");
  component(page,"GoTimeField").props.onConfirm("12:00");
  nodes(page).filter(node=>node.type==="TouchableOpacity" && /^\d{4}-\d{2}-\d{2}$/.test(node.props.key))[1].props.onPress();
  page=ui.render(sheet.type,props); const confirm=button(page,"CONFIRMAR RESERVA").props.onPress;
  await Promise.all([confirm(),confirm()]);
  assert.equal(f.store.getSnapshot().reservations.length,1); assert.equal(closed,1);
});
test("NEXT in the DEMO floor skips redundant writes but waits for a changed floor to persist", async () => {
  const f=dataFixture(); await f.store.saveFloorPlan(floor(f.store));
  const ui=uiFixture(f),Plano=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen;
  let advanced=0; const props={businessId:"my_business",onClose(){},onNext:()=>advanced++,hideFAB:true};
  ui.render(Plano,props); await turn(); let tree=ui.render(Plano,props);
  const writes=f.writes.length;f.failWrites(true);await button(tree,"biz_next").props.onPress();assert.equal(advanced,1);assert.equal(f.writes.length,writes);
  tree=ui.render(Plano,props);const card=component(tree,"FloorElementView");card.props.onDragEnd(card.props.el.id,160,120);tree=ui.render(Plano,props);await button(tree,"biz_next").props.onPress();assert.equal(advanced,1);
  f.failWrites(false);tree=ui.render(Plano,props);await button(tree,"biz_next").props.onPress();assert.equal(advanced,2);
});
test("DEMO calendar controls persist locally without altering public calendar preferences", async () => {
  const f=dataFixture(),ui=uiFixture(f),Screen=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  let tree=ui.render(Screen,{onClose(){},hideFAB:true});
  const settings=tree=>nodes(tree).find(node=>node.props.accessibilityLabel === "Configuración de reservas");
  assert.equal(settings(tree),undefined,"Plano has no calendar tools");
  button(tree,"view_mode_calendario").props.onPress();tree=ui.render(Screen,{onClose(){},hideFAB:true});
  settings(tree).props.onPress();
  tree=ui.render(Screen,{onClose(){},hideFAB:true}); const panel=component(tree,"GoCalConfigPanel");
  panel.props.onDensityChange("15min"); panel.props.onDayNightModeChange("oscuro"); await turn();
  panel.props.onViewModeChange("mes_lineal");
  tree=ui.render(Screen,{onClose(){},hideFAB:true});
  assert.equal(component(tree,"GoCalConfigPanel").props.viewMode,"mes_lineal");
  settings(tree).props.onPress();
  tree=ui.render(Screen,{onClose(){},hideFAB:true});
  settings(tree).props.onPress();
  tree=ui.render(Screen,{onClose(){},hideFAB:true});
  assert.equal(component(tree,"GoCalConfigPanel").props.viewMode,"mes_lineal");
  assert.equal(f.store.getSnapshot().preferences.cal_density,"15min");
  assert.equal(f.store.getSnapshot().preferences.cal_day_night_mode_v1,"oscuro");
  button(tree,"Clientes").props.onPress();tree=ui.render(Screen,{onClose(){},hideFAB:true});await turn();
  assert.equal(settings(tree),undefined);assert.equal(component(tree,"GoCalConfigPanel"),undefined);
  assert.equal(f.store.getSnapshot().preferences.reservas_config_visible_v1,"false");
  button(tree,"view_mode_calendario").props.onPress();tree=ui.render(Screen,{onClose(){},hideFAB:true});
  assert.ok(settings(tree));assert.equal(component(tree,"GoCalConfigPanel"),undefined);
  settings(tree).props.onPress();tree=ui.render(Screen,{onClose(){},hideFAB:true});
  assert.ok(component(tree,"GoCalConfigPanel"));
  const reopened = uiFixture(f), ReopenedScreen = reopened.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  reopened.render(ReopenedScreen,{onClose(){},hideFAB:true}); await turn();
  let restoredTree = reopened.render(ReopenedScreen,{onClose(){},hideFAB:true});
  assert.equal(settings(restoredTree),undefined,"Fresh Plano has no calendar tools");
  button(restoredTree,"view_mode_calendario").props.onPress();restoredTree=reopened.render(ReopenedScreen,{onClose(){},hideFAB:true});
  assert.ok(settings(restoredTree));assert.equal(component(restoredTree,"GoCalConfigPanel"),undefined);
  settings(restoredTree).props.onPress();restoredTree=reopened.render(ReopenedScreen,{onClose(){},hideFAB:true});
  assert.ok(component(restoredTree,"GoCalConfigPanel"));
  settings(restoredTree).props.onPress(); await turn();
  assert.equal(f.store.getSnapshot().preferences.reservas_config_visible_v1,"false");
  const closed = uiFixture(f), ClosedScreen = closed.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  closed.render(ClosedScreen,{onClose(){},hideFAB:true}); await turn();
  restoredTree = closed.render(ClosedScreen,{onClose(){},hideFAB:true});
  assert.equal(component(restoredTree,"GoCalConfigPanel"),undefined, "A fresh DEMO screen keeps calendar tools closed in Plano");
  assert.ok([...f.reads, ...f.writes].every(key => key === storeModule.businessDemoStorageKey(owner)));
  assert.equal(ui.calls.liveFloor,0); assert.equal(ui.calls.liveAgenda,0);
});


test("Expo-compiled DEMO provider keeps form edits visible and persists them across reload", async () => {
  const f = dataFixture();
  await f.store.updateConfig({ businessName: "GO PELUQUERÍA", sectorId: "belleza", subId: "peluqueria" });
  const ui = uiFixture(f, { reactCompiler: true });
  const Provider = ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider;
  const Screen = ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
  ui.render(Provider, { children: "form" });
  let tree = ui.render(Screen, { onBack() {} });
  component(tree, "Step0Actividad").props.onSubConfirmed();
  tree = ui.render(Screen, { onBack() {} });
  const step = component(tree, "StepNombre");
  let page = ui.render(step.type, step.props);
  nodes(page).find(node => node.type === "TextInput").props.onChangeText("GO PELUQUERÍA REMOTA");
  await turn();
  ui.render(Provider, { children: "form" });
  page = ui.render(step.type, step.props);
  assert.equal(nodes(page).find(node => node.type === "TextInput").props.value, "GO PELUQUERÍA REMOTA");
  const patch = { address: "Calle de prueba 10", phone: "912345678", mobile: "612345678",
    openFrom: "10:00", services: [{ name: "Corte de prueba", duration: 30, price: 15 }] };
  ui.render(Provider, { children: "form" }).props.value.updateConfig(patch);
  await turn();
  const saved = ui.render(Provider, { children: "form" }).props.value.config;
  const reopened = await f.make().load();
  for (const [key, value] of Object.entries(patch)) {
    assert.deepEqual(plain(saved[key]), value);
    assert.deepEqual(plain(reopened.config[key]), value);
  }
  assert.equal(reopened.config.businessName, "GO PELUQUERÍA REMOTA");
  assert.equal(reopened.config.businessId, f.store.businessId);
  assert.equal(reopened.ownerUserId, owner);
  assert.equal(ui.calls.external, 0); assert.equal(ui.calls.liveFloor, 0);
  assert.ok(f.writes.every(key => key === storeModule.businessDemoStorageKey(owner)));
});


// Valid end-to-end fixtures assign actual bookable services explicitly. Empty
// assignments deliberately remain covered by the negative scenarios below.
async function demoReservationScenario(multiple, assigned = true) {
  const f = dataFixture(), names = ["Corte de prueba", ...(multiple ? ["Tinte de prueba"] : [])];
  await f.store.updateConfig({ businessName: "GO PELUQUERÍA", sectorId: "belleza", subId: "peluqueria", address: "Calle de prueba", phone: "912345678",
    activeDays: [0,1,2,3,4], services: [{ name: names[0], duration: 30, price: 12 }, ...(multiple ? [{ name: names[1], duration: 60, price: 20 }] : [])],
    plantillaItems: [{ id: "puestos", count: 2, label: "Puestos", staffNames: ["Profesional DEMO", "Profesional DOS"],
      ...(assigned ? { staffServices: [names, [names[0]]] } : {}) }], completedSteps: [0,1,2,3,4,5,6,7] });
  const plan = floor(f.store); plan.elements.push({ ...plan.elements[0], id: "demo-space-two", label: "Profesional DOS" });
  await f.store.saveFloorPlan(plan);
  const dateISO = "2030-01-07", now = () => Date.parse(dateISO + "T08:00:00");
  const repo = bookingRepositoryModule.createDemoBookingRepository(f.store, { now });
  const services = await repo.getBookableItems(f.store.businessId), professionals = await repo.getStaff(f.store.businessId);
  return { f, repo, dateISO, now, services, professional: professionals[0], serviceIds: services.map(service => service.id), totalMinutes: multiple ? 90 : 30 };
}

// Observability for a failed expectation, never an alternate admission engine.
// The selected slot and its units/availability always come from the actual repo.
async function demoAvailabilityReport(scenario) {
  const {f,repo,dateISO,now,services,professional,serviceIds,totalMinutes} = scenario, data = f.store.getSnapshot();
  const raw = await repo.getAllSlots(f.store.businessId, services[0].id, dateISO, professional.id, serviceIds);
  const assigned = services.filter(service => professional.serviceIds?.includes(service.id) && service.active && service.visible !== false);
  const qualified = loadPure("data/bookingServices.ts").staffSupportsBookingServices(professional, serviceIds);
  const shifts = storeModule.getBusinessDemoShifts(data.config, dateISO, professional);
  const element = storeModule.businessDemoProfessionalElement(data, professional);
  const toMinute = value => Number(value.slice(11,13))*60+Number(value.slice(14,16));
  const slots = raw.map(slot => {
    const related = data.bookings.filter(booking => booking.startDatetime < slot.endDatetime && booking.endDatetime > slot.startDatetime
      && (booking.staffId === professional.id || booking.elementId === element?.id)
      && (["CONFIRMED","ACCEPTED","COMPLETED","BLOCKED"].includes(booking.status) || booking.status === "HOLD" && (!booking.holdExpiresAt || Date.parse(booking.holdExpiresAt) > now())));
    const reason = slot.isAvailable ? "AVAILABLE"
      : !qualified ? professional.serviceIds?.length ? "MISSING_REQUESTED_SERVICE_ASSIGNMENT" : "NO_ASSIGNED_BOOKABLE_SERVICES"
      : !shifts.some(shift => toMinute(slot.startDatetime) >= shift.from && toMinute(slot.endDatetime) <= shift.to) ? "OUTSIDE_PROFESSIONAL_SHIFT"
      : related.length ? "OCCUPIED_BY_EXISTING_RESERVATION"
      : !element?.reservable || ["bloqueado","ocupado","mantenimiento"].includes(element.status) ? "PHYSICAL_POST_NOT_RESERVABLE"
      : "NO_ELIGIBLE_AVAILABLE_RESOURCE";
    return { ...plain(slot), reason, relatedBookingIds: related.map(booking => booking.id) };
  });
  return { business: data.config.businessName, businessId: f.store.businessId, services: services.map(service => ({ id: service.id, title: service.title, durationMinutes: service.durationMinutes })),
    professional: { id: professional.id, name: professional.name, active: professional.active, serviceIds: professional.serviceIds, qualified,
      minimumAssignedMinutes: assigned.length ? Math.min(...assigned.map(service => service.durationMinutes)) : null,
      schedule: data.config.staffSchedules[professional.id] ?? "company", shifts, exception: data.config.staffSchedules[professional.id]?.gapPolicy ?? {allowLastMinuteGaps:false} },
    dateISO, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: new Date(now()).toString(), totalMinutes,
    companyShifts: storeModule.getBusinessDemoShifts(data.config,dateISO), existingBookings: data.bookings.map(plain), physicalPost: element && plain(element), slots };
}
function requireAvailableDemoTime(tree, report, hour) {
  const slot = report.slots.find(value => value.startDatetime.slice(11,16) === hour), control = button(tree,hour);
  assert.ok(slot?.isAvailable && control && !control.props.disabled,
    `DEMO booking availability: ${report.services.map(service=>service.title).join(" + ")} / ${report.professional.name} / ${report.dateISO} ${hour}. `
    + `Expected an available selectable time for the exact ${report.totalMinutes}-minute selection. `
    + `Reason: ${!slot ? "NO_SLOT_GENERATED" : !slot.isAvailable ? slot.reason : "AVAILABLE_SLOT_BUTTON_MISSING"}. Received:\n${JSON.stringify(report,null,2)}`);
  return control;
}


for (const multiple of [false, true]) test("complete DEMO booking reaches its final screen and updates both real calendar callbacks, reload and cancellation" + (multiple ? " with multiple services" : ""), async () => {
  const scenario = await demoReservationScenario(multiple);
  const {f,repo,services,professional,serviceIds,totalMinutes,dateISO} = scenario;
  const ui = uiFixture(f, { reactCompiler: true, bookingToday: "2030-01-07T00:00:00" });
  const Provider = ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider;
  const Customer = ui.load("components/booking/DemoCustomerCalendar.tsx").DemoCustomerCalendar;
  const Company = ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen;
  const Overlay = ui.load("components/booking/BookingSearchOverlay.tsx").BookingSearchOverlay;
  const companyProps = { onClose() {}, hideFAB: true }, customerProps = { repository: repo, onPersonal() {} };
  ui.render(Provider); ui.render(Customer, customerProps); let company = ui.render(Company, companyProps); await turn();
  company = ui.render(Company, companyProps); button(company, "view_mode_calendario").props.onPress();
  company = ui.render(Company, companyProps); button(company, "Profesional DEMO").props.onPress();
  assert.equal(component(ui.render(Company, companyProps), "AgendaBoard").props.goLog.length, 0);
  const navigation = [], props = { visible: true, demoRepository: repo, initialBusinessId: f.store.businessId, onClose() {}, onDemoGoToBooking: (...args) => navigation.push(args) };
  ui.render(Overlay, props); await turn(); ui.render(Overlay, props); await turn();
  let tree = ui.render(Overlay, props); button(tree, "Corte de prueba").props.onPress(); tree = ui.render(Overlay, props);
  if (multiple) { button(tree, "Tinte de prueba").props.onPress(); tree = ui.render(Overlay, props); }
  await turn(); tree = ui.render(Overlay, props);
  const complements=component(tree,"CatalogComplementSelector");ui.render(complements.type,complements.props);await turn();tree=ui.render(Overlay,props);
  button(tree, "save").props.onPress(); tree = ui.render(Overlay, props);
  button(tree, "Profesional DEMO").props.onPress(); ui.render(Overlay, props); await turn(); tree = ui.render(Overlay, props);
  const report = await demoAvailabilityReport(scenario);
  const hourControl = requireAvailableDemoTime(tree,report,"09:00");
  assert.equal(report.slots.length,multiple?7:22);
  assert.equal(report.professional.minimumAssignedMinutes,30);
  assert.ok(report.professional.qualified);
  assert.ok(report.slots.every(slot=>slot.isAvailable && slot.totalUnits===1),`Unexpected unavailable alternatives: ${JSON.stringify(report,null,2)}`);
  for(const slot of report.slots){const before=(Date.parse(slot.startDatetime)-Date.parse(dateISO+"T09:00:00"))/60000,after=(Date.parse(dateISO+"T20:00:00")-Date.parse(slot.endDatetime))/60000;assert.equal(before%30,0);assert.equal(after%30,0);}
  hourControl.props.onPress(); await turn(); tree = ui.render(Overlay, props);
  const confirmButton = button(tree, "BIZ_CONFIRM_BOOKING_BTN");
  assert.ok(confirmButton,`Missing confirmation screen for ${dateISO} 09:00: ${text(tree)}`);
  const confirm = confirmButton.props.onPress;
  await Promise.all([confirm(), confirm()]); tree = ui.render(Overlay, props);
  assert.ok(text(tree).includes("BIZ_BOOKING_CONFIRMED")); assert.ok(text(tree).includes("GO PELUQUERÍA")); assert.ok(text(tree).includes("Profesional DEMO"));
  const data = f.store.getSnapshot(), booking = data.bookings[0];
  assert.equal(data.bookings.length, 1); assert.equal(data.reservations.length, 1); assert.equal(data.entries.length,1);
  assert.equal(booking.startDatetime,dateISO+"T09:00:00");
  assert.equal(booking.endDatetime,dateISO+(multiple?"T10:30:00":"T09:30:00"));
  assert.equal((Date.parse(booking.endDatetime)-Date.parse(booking.startDatetime))/60000,totalMinutes);
  assert.deepEqual(plain(loadPure("data/bookingServices.ts").bookingServiceIds(booking)),plain(serviceIds));
  assert.equal(data.reservations[0].durationMinutes,totalMinutes);
  assert.equal(booking.status, "CONFIRMED"); assert.equal(booking.businessId, f.store.businessId);
  assert.equal(booking.bookableItemId, (await repo.getBookableItems(f.store.businessId))[0].id);
  assert.equal(booking.staffId, (await repo.getStaff(f.store.businessId))[0].id);
  ui.render(Provider); let clientBoard = component(ui.render(Customer, customerProps), "AgendaBoard");
  let companyBoard = component(ui.render(Company, companyProps), "AgendaBoard");
  assert.equal(clientBoard.props.goLog.length, 1); assert.equal(companyBoard.props.goLog.length, 1);
  assert.equal(clientBoard.props.goLog[0].reservationId, companyBoard.props.goLog[0].reservationId);
  assert.equal(clientBoard.props.goLog[0].staffId, booking.staffId);
  for(const board of [clientBoard,companyBoard]){assert.equal(board.props.goLog[0].duration,String(totalMinutes));assert.equal(board.props.goLog[0].endTime,multiple?"10:30":"09:30");}
  assert.equal(booking.staffId,professional.id);
  assert.ok((await demoAvailabilityReport(scenario)).slots.some(slot=>slot.startDatetime===booking.startDatetime && !slot.isAvailable && slot.reason==="OCCUPIED_BY_EXISTING_RESERVATION"));
  if (multiple) {
    assert.equal(booking.services.length, 2); assert.equal(booking.endDatetime, "2030-01-07T10:30:00");
    for (const board of [clientBoard, companyBoard]) { assert.equal(board.props.goLog[0].duration, "90"); assert.equal(board.props.goLog[0].intentLabel, "Corte de prueba + Tinte de prueba"); }
  }
  const reopened = f.make(); await reopened.load(); assert.equal(reopened.getSnapshot().bookings.length, 1); assert.equal(reopened.getSnapshot().bookings[0].id, booking.id);
  assert.deepEqual(plain(reopened.getSnapshot().bookings[0]),plain(booking));
  const reopenedRepo=bookingRepositoryModule.createDemoBookingRepository(reopened,{now:scenario.now});
  assert.equal(reopenedRepo.getCustomerEntries().length,1);
  assert.equal(reopenedRepo.getCustomerEntries()[0].reservationId,clientBoard.props.goLog[0].reservationId);
  button(ui.render(Company, companyProps), "Profesional DOS").props.onPress();
  assert.equal(component(ui.render(Company, companyProps), "AgendaBoard").props.goLog.length, 0);
  button(ui.render(Company, companyProps), "Profesional DEMO").props.onPress();
  button(tree, "biz_ok_view_calendar").props.onPress(); assert.equal(navigation.length, 1); assert.equal(navigation[0][0], "2030-01-07");
  clientBoard.props.onDeleteItem(clientBoard.props.goLog[0].id);
  assert.equal(f.store.getSnapshot().bookings[0].status,"CONFIRMED","opening cancellation must not cancel without consent");
  const cancellationPrompt=ui.alerts.at(-1);
  assert.match(cancellationPrompt?.[1]??"",/Cancelar esta reserva/);
  const cancelAction=cancellationPrompt[2].find(action=>action.text==="Cancelar reserva" && action.style==="destructive");
  assert.ok(cancelAction,"the existing cancellation prompt must offer its explicit confirmation");
  cancelAction.onPress(); await turn(); ui.render(Provider);
  clientBoard = component(ui.render(Customer, customerProps), "AgendaBoard"); companyBoard = component(ui.render(Company, companyProps), "AgendaBoard");
  assert.equal(clientBoard.props.goLog[0].estado, "rechazado");
  assert.ok(companyBoard.props.goLog.every(entry => entry.reservationId !== booking.id || entry.estado === "rechazado"));
  const restored = await reopened.load(); assert.equal(restored.bookings.length, 1); assert.equal(restored.bookings[0].status, "CANCELLED");
  assert.equal(restored.reservations.length,1);assert.equal(restored.reservations[0].status,"cancelada");assert.equal(restored.entries.length,1);
  const released=(await reopenedRepo.getAllSlots(f.store.businessId,booking.bookableItemId,dateISO,booking.staffId,serviceIds)).find(slot=>slot.startDatetime===booking.startDatetime);
  assert.ok(released?.isAvailable,`Cancellation did not free the exact ${totalMinutes}-minute selection`);
  assert.equal(released.endDatetime,booking.endDatetime);
  assert.equal(ui.calls.external, 0); assert.equal(ui.calls.liveFloor, 0);
});

for(const multiple of [false,true])test("unassigned professionals legitimately block every DEMO time and report the actual missing assignment"+(multiple?" for 90 minutes":" for 30 minutes"),async()=>{
 const scenario=await demoReservationScenario(multiple,false),{f,repo,professional,services,serviceIds,dateISO,totalMinutes}=scenario;
 const report=await demoAvailabilityReport(scenario);assert.equal(report.slots.length,multiple?7:22);assert.equal(report.existingBookings.length,0);assert.equal(report.professional.minimumAssignedMinutes,null);
 assert.ok(report.slots.every(slot=>!slot.isAvailable && slot.totalUnits===0 && slot.reason==="NO_ASSIGNED_BOOKABLE_SERVICES"));
 assert.throws(()=>requireAvailableDemoTime({type:"View",props:{},children:[]},report,"09:00"),error=>error.code==="ERR_ASSERTION"&&error.message.includes("NO_ASSIGNED_BOOKABLE_SERVICES")&&error.message.includes(professional.name)&&error.message.includes(dateISO)&&error.message.includes("09:00")&&error.message.includes("Corte de prueba"));
 const input={businessId:f.store.businessId,bookableItemId:services[0].id,services:services.map(service=>({id:service.id,title:service.title,durationMinutes:service.durationMinutes,price:service.price,priceKnown:true,currency:"EUR"})),staffId:professional.id,customerId:owner,startDatetime:dateISO+"T09:00:00",endDatetime:dateISO+(multiple?"T10:30:00":"T09:30:00"),unitsReserved:1,peopleCount:1};
 for(const operation of [()=>repo.createHold(input),()=>repo.claimSlot({...input,status:"CONFIRMED",paymentStatus:"none"})])await assert.rejects(operation,/no está disponible/);
 assert.equal(f.store.getSnapshot().bookings.length,0);assert.equal(f.store.getSnapshot().reservations.length,0);assert.equal(f.store.getSnapshot().entries.length,0);
});

// Exercise the actual eight-step callbacks, rather than direct store.updateConfig alone.
async function configuredSalon(f) {
  await f.store.updateConfig({businessName:"GO PELUQUERIA",sectorId:"belleza",subId:"peluqueria",
    address:"Direccion ficticia",phone:"912345678",activeDays:[0,1,2,3,4],
    services:[{name:"Corte DEMO",duration:30,price:15,capacity:1},{name:"Servicio adicional",duration:45,price:20,capacity:1}],
    plantillaItems:[{id:"original-posts",emoji:"chair",label:"Puestos",count:4,
      staffNames:["Raul 1 GO PRUEBA","Raul 2 GO PRUEBA","Raul 3 GO PRUEBA","Raul 4 GO PRUEBA"],
      staffServices:Array.from({length:4},()=>["Corte DEMO"]),staffEmojis:["a","b","c","d"]}],completedSteps:[0,1,2,3,4,5,6,7]});
  await f.store.saveFloorPlan({id:f.store.planId,businessId:f.store.businessId,updatedAt:1,
    elements:Array.from({length:4},(_,i)=>({id:"preserved-space-"+i,type:"silla",label:"Raul "+(i+1)+" GO PRUEBA",
      capacity:1,x:10+i*100,y:20+i*30,width:150,height:52,status:"disponible",reservable:true}))});
}
function configurationUI(f,initialStep=0,options={}) {
  const ui=uiFixture(f,{reactCompiler:true,realActivity:true,...options});
  const Provider=ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider;
  const Screen=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
  const props={initialStep,onBack(){},goPrevRef:{current:null}};
  const render=()=>{ui.render(Provider,{children:"configuration"});return ui.render(Screen,props)};
  const enterStep=name=>{component(render(),"Step0Actividad").props.onSubConfirmed();const step=component(render(),name);assert.ok(step,"Expected "+name);
    const page=()=>{render();return ui.render(step.type,step.props)};return {step,page};};
  return {...ui,Screen,Provider,props,render,renderComponent:ui.render,enterStep};
}

for (const [index, name, placeholder, field] of [[0,'StepNombre','biz_name_placeholder','businessName'],[1,'StepUbicacion','biz_address_placeholder','address']])
test(`${name}: direct entry hides an inherited keyboard; manual focus and ordinary edits do not dismiss it`, async () => {
  const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({countryCode:'ES'});const ui=configurationUI(f,index);ui.props.startAtSteps=true;
  ui.emitKeyboard('keyboardWillShow');
  const page=()=>{const child=component(ui.render(),name);assert.ok(child);return ui.renderComponent(child.type,child.props);};
  let tree=page();assert.equal(ui.isKeyboardVisible(),false);assert.ok(ui.keyboardDismissCount()>0);
  for(const input of nodes(tree).filter(n=>n.type==='TextInput'))assert.notEqual(input.props.autoFocus,true);
  const input=nodes(tree).find(n=>n.type==='TextInput'&&n.props.placeholder===placeholder),node=ui.focusInput(input),count=ui.keyboardDismissCount();
  assert.equal(node.isFocused(),true);assert.equal(ui.isKeyboardVisible(),true);
  await input.props.onChangeText(index===0?'Nombre escrito voluntariamente':'Dirección escrita voluntariamente');await turn();tree=page();
  ui.emitKeyboard('keyboardDidShow');page();assert.equal(ui.keyboardDismissCount(),count,'only route entry may dismiss; data and keyboard events cannot interrupt typing');
  assert.equal(node.isFocused(),true);assert.equal(ui.isKeyboardVisible(),true);
  const saved=await f.make().load();assert.equal(saved.config[field],index===0?'Nombre escrito voluntariamente':'Dirección escrita voluntariamente');
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});

test('Next from Name blurs the input before Location opens, preserves edits and permits manual typing and return navigation', async () => {
  const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({countryCode:'ES'});const before=plain(f.store.getSnapshot().config),ui=configurationUI(f);ui.props.startAtSteps=true;
  const page=name=>{const child=component(ui.render(),name);assert.ok(child);return ui.renderComponent(child.type,child.props);};
  let tree=page('StepNombre'),input=nodes(tree).find(n=>n.type==='TextInput'&&n.props.placeholder==='biz_name_placeholder');
  const nameNode=ui.focusInput(input);await input.props.onChangeText('Nombre conservado al avanzar');await turn();page('StepNombre');
  assert.equal(ui.isKeyboardVisible(),true);const count=ui.keyboardDismissCount();
  button(ui.render(),'biz_next').props.onPress();await turn();tree=page('StepUbicacion');
  assert.equal(ui.isKeyboardVisible(),false);assert.equal(nameNode.isFocused(),false);assert.ok(ui.keyboardDismissCount()>count);
  assert.ok(nodes(tree).filter(n=>n.type==='TextInput').every(n=>!n.props.autoFocus));
  input=nodes(tree).find(n=>n.type==='TextInput'&&n.props.placeholder==='biz_address_placeholder');const addressNode=ui.focusInput(input),after=ui.keyboardDismissCount();
  await input.props.onChangeText('Dirección conservada al volver');await turn();page('StepUbicacion');
  assert.equal(ui.isKeyboardVisible(),true);assert.equal(ui.keyboardDismissCount(),after);
  await button(ui.render(),'biz_cfg_step_name').props.onPress();tree=page('StepNombre');
  assert.equal(ui.isKeyboardVisible(),false);assert.equal(addressNode.isFocused(),false);
  assert.equal(nodes(tree).find(n=>n.props.placeholder==='biz_name_placeholder').props.value,'Nombre conservado al avanzar');
  const saved=await f.make().load();assert.equal(saved.config.address,'Dirección conservada al volver');
  assert.deepEqual(plain(saved.config.services),before.services);assert.deepEqual(plain(saved.config.plantillaItems),before.plantillaItems);
  assert.ok(saved.config.completedSteps.includes(0));assert.equal(ui.calls.external,0);
});
test('Back from Services saves the current draft before returning to Spaces',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,3),{step,page}=ui.enterStep('StepServicios');
 const name=nodes(page()).find(n=>n.type==='TextInput'&&n.props.placeholder?.startsWith('biz_service_placeholder'));assert.ok(name);
 name.props.onChangeText('Servicio conservado al volver');page();
 await ui.props.goPrevRef.current();await turn();assert.ok(component(ui.render(),'StepHorario'));
 const saved=(await f.make().load()).config.services;assert.equal(saved[0].name,'Servicio conservado al volver');
 assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);ui.unmount(step.type);
});
test('Review summary opens the selected operating step after saving current edits',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,7),{page}=ui.enterStep('StepPublicar');
 const services=nodes(page()).find(n=>n.props.testID==='config-summary-servicios');assert.ok(services);
 await services.props.onPress();await turn();assert.ok(component(ui.render(),'StepServicios'));
 assert.deepEqual(plain((await f.make().load()).config.services),plain(f.store.getSnapshot().config.services));
 assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});
test("reopening the salon and reselecting its actual sector/activity preserves staff, services and all floor positions",async()=>{
  const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot()),ui=configurationUI(f);
  let activity=component(ui.render(),"Step0Actividad"),page=ui.renderComponent(activity.type,activity.props);
  button(page,"Belleza").props.onPress();await turn();activity=component(ui.render(),"Step0Actividad");page=ui.renderComponent(activity.type,activity.props);
  button(page,"Peluquer").props.onPress();await turn();ui.render();const restored=await f.make().load();
  assert.deepEqual(plain(restored.config),before.config);assert.deepEqual(plain(restored.plan),before.plan);
  assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});
test("browsing a different sector then going back/cancelling never resets saved business configuration",async()=>{
  const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot()),ui=configurationUI(f);
  const activity=component(ui.render(),"Step0Actividad"),page=ui.renderComponent(activity.type,activity.props);
  button(page,"Restauraci").props.onPress();await turn();ui.render();ui.props.goPrevRef.current();await turn();ui.render();ui.props.goPrevRef.current();await turn();
  assert.deepEqual(plain(await f.make().load()),before);
});
test("a named service edited without a blur event persists when leaving the step and after Reload",async()=>{
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,3),{step,page}=ui.enterStep("StepServicios");
  button(page(),"biz_add_service_btn").props.onPress();
  const inputs=nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder?.startsWith("biz_service_placeholder"));
  inputs.at(-1).props.onChangeText("Servicio nuevo sin blur");page();
  const numeric=nodes(page()).filter(n=>n.type==="TextInput" && n.props.keyboardType==="numeric");numeric.at(-3).props.onChangeText("50");page();
  ui.unmount(step.type);await turn();const saved=plain((await f.make().load()).config.services);
  assert.equal(saved.length,3);assert.deepEqual(saved[2],{name:"Servicio nuevo sin blur",duration:50,price:0,capacity:1});
  const reopened=configurationUI(f,3).enterStep("StepServicios").page();assert.ok(nodes(reopened).some(n=>n.type==="TextInput" && n.props.value==="Servicio nuevo sin blur"));
});
test("an older asynchronous staff save cannot replace newer additions or specialties in the open step",async()=>{
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");
  const pending=[],write=f.storage.setItem;let blocking=true;
  f.storage.setItem=async(key,value)=>{if(blocking)await new Promise(resolve=>pending.push(resolve));await write(key,value)};
  button(page(),"biz_add_professional").props.onPress();page();await turn();
  const first=nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph").at(-1);
  first.props.onChangeText("Profesional nuevo uno");first.props.onSubmitEditing();page();
  button(page(),"biz_add_professional").props.onPress();page();
  assert.equal(nodes(page()).filter(n=>n.props.placeholder==="biz_professional_name_ph").length,5,"A tap during insertion must not create another professional");
  assert.equal(pending.length,1);pending.shift()();await turn();page();
  button(page(),"biz_add_professional").props.onPress();page();
  assert.equal(pending.length,1);pending.shift()();await turn();page();page();
  assert.equal(nodes(page()).filter(n=>n.props.placeholder==="biz_professional_name_ph").length,6,"An older name acknowledgement cannot discard a later completed insertion");
  const specialty=nodes(page()).find(n=>n.type==="TouchableOpacity" && text(n)==="Servicio adicional");assert.ok(specialty);specialty.props.onPress();page();
  blocking=false;while(pending.length){pending.shift()();await turn()}await turn();const saved=(await f.make().load()).config;
  assert.equal(saved.plantillaItems[0].count,6);
  assert.equal(saved.plantillaItems[0].staffNames[4],"Profesional nuevo uno");
  assert.deepEqual(plain(saved.plantillaItems[0].staffServices[0]),["Corte DEMO","Servicio adicional"]);assert.equal(saved.plantillaItems[0].staffNames[3],"Raul 4 GO PRUEBA");
});
test("Next commits a focused professional name before validating and advancing the saved step",async()=>{
  const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot().plan),ui=configurationUI(f,4),{step,page}=ui.enterStep("StepEspacios");
  button(page(),"biz_add_professional").props.onPress();
  const names=nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph");names.at(-1).props.onChangeText("Profesional adicional");page();
  button(ui.render(),"biz_next").props.onPress();await turn();
  assert.ok(component(ui.render(),"StepReservas"));ui.unmount(step.type);await turn();
  const restored=await f.make().load();assert.equal(restored.config.plantillaItems[0].count,5);assert.equal(restored.config.plantillaItems[0].staffNames[4],"Profesional adicional");
  assert.deepEqual(plain(restored.plan.elements.slice(0,before.elements.length)),before.elements);assert.equal(restored.plan.elements.length,5);assert.equal(restored.config.plantillaItems[0].id,"original-posts");
});
test("a hair business sets a partial booking percentage without altering free or full modes",async()=>{
  const f=dataFixture();await configuredSalon(f);
  const ui=configurationUI(f,5),{page}=ui.enterStep("StepReservas");
  component(page(),"PolicySection").props.onChange(2);await turn();page();
  const split=()=>{const row=component(page(),"BookingDepositSplitRow");assert.ok(row);return row.type(row.props);};
  const input=nodes(split()).find(node=>node.type==="TextInput"&&node.props.accessibilityLabel==="Porcentaje al reservar");
  assert.ok(input);assert.equal(input.props.maxLength,2);
  const columns=split().children;
  for(const column of columns){
    assert.equal(column.props.style.flex,1);
    assert.equal(column.children[0].props.style.textAlign,"center");
    assert.equal(column.children[1].props.style.justifyContent,"center");
  }
  assert.equal(nodes(split()).filter(node=>node.type==="TextInput").length,1,"the venue percentage is read-only");
  for(const [booking,venue] of [["10","90 %"],["30","70 %"],["50","50 %"],["99","1 %"]]){
    nodes(split()).find(node=>node.props?.testID==="booking-deposit-percent").props.onChangeText(booking);
    assert.equal(text(nodes(split()).find(node=>node.props?.testID==="booking-venue-percent")),venue);
  }
  nodes(split()).find(node=>node.props?.testID==="booking-deposit-percent").props.onChangeText("0");
  assert.equal(text(nodes(split()).find(node=>node.props?.testID==="booking-venue-percent")),"—");
  nodes(split()).find(node=>node.props?.testID==="booking-deposit-percent").props.onChangeText("20");page();
  button(ui.render(),"biz_next").props.onPress();await turn();
  const saved=(await f.make().load()).config;
  assert.equal(saved.paymentPolicy,2);assert.equal(saved.bookingDepositPercent,20);
  assert.equal(100-saved.bookingDepositPercent,80);
});
test("closing the professional page commits its focused name and specialties without requiring blur",async()=>{
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,4),{step,page}=ui.enterStep("StepEspacios");
  button(page(),"biz_add_professional").props.onPress();
  const specialties=nodes(page()).filter(n=>n.type==="TouchableOpacity" && text(n)==="Servicio adicional");specialties.at(-1).props.onPress();
  nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph").at(-1).props.onChangeText("Profesional con especialidad");
  ui.unmount(step.type);await turn();const stored=await f.make().load();
  assert.equal(stored.config.plantillaItems[0].staffNames[4],"Profesional con especialidad");assert.deepEqual(plain(stored.config.plantillaItems[0].staffServices[4]),["Servicio adicional"]);
  assert.equal(storeModule.getBusinessDemoProfessionals(stored.config,f.store.businessId).length,5);
});
test("service acknowledgements retain the next empty input and Save persists duration, price and capacity once",async()=>{
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,3),{step,page}=ui.enterStep("StepServicios");
  button(page(),"biz_add_service_btn").props.onPress();
  nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder?.startsWith("biz_service_placeholder")).at(-1).props.onChangeText("Servicio completo");
  button(page(),"biz_add_service_btn").props.onPress();await turn();
  const inputs=nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder?.startsWith("biz_service_placeholder"));assert.equal(inputs.length,4);assert.equal(inputs.at(-1).props.value,"");
  for(const [offset,value] of [[6,"60"],[7,"25"],[8,"2"]])nodes(page()).filter(n=>n.type==="TextInput" && n.props.keyboardType==="numeric")[offset].props.onChangeText(value);
  button(ui.render(),"biz_next").props.onPress();await turn();assert.ok(component(ui.render(),"StepEspacios"));ui.unmount(step.type);await turn();
  const services=plain((await f.make().load()).config.services);assert.equal(services.length,3);assert.deepEqual(services[2],{name:"Servicio completo",duration:60,price:25,capacity:2});
});
test("a failed field write keeps the configuration open and never announces successful completion",async()=>{
  const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot().config.services),ui=configurationUI(f,3),{page}=ui.enterStep("StepServicios");
  f.failWrites(true);nodes(page()).find(n=>n.type==="TextInput" && n.props.placeholder?.startsWith("biz_service_placeholder")).props.onChangeText("Cambio no guardado");await turn();
  button(ui.render(),"biz_next").props.onPress();await turn();assert.ok(component(ui.render(),"StepServicios"));assert.deepEqual(plain(f.store.getSnapshot().config.services),before);
  assert.ok(ui.alerts.some(alert=>String(alert[1]).includes("storage failure")));f.failWrites(false);
});
test("hydrating and leaving untouched configuration does not write or regenerate existing professionals, services or floor",async()=>{
  const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot()),writes=f.writes.length;
  for(const [index,name] of [[3,"StepServicios"],[4,"StepEspacios"]]){
    const ui=configurationUI(f,index),{step,page}=ui.enterStep(name);page();page();ui.unmount(step.type);await turn();
  }
  assert.equal(f.writes.length,writes);assert.deepEqual(plain(await f.make().load()),before);
});
test("editing one company and reopening the catalog keeps restaurant, salon and other owners isolated",async()=>{
  const f=dataFixture(),catalogAPI=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule});
  const catalog=catalogAPI.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,initialConfig:initial,canUse:()=>true});
  await catalog.create("GO PELUQUERIA");const salon=catalog.getSelectedStore(),salonId=catalog.getSelectedId();await configuredSalon({store:salon});
  await catalog.create("GO RESTAURANTE");const restaurant=catalog.getSelectedStore();await restaurant.updateConfig({address:"Restaurante ficticio",sectorId:"restauracion",subId:"restaurante",services:[{name:"Menu DEMO",duration:90,price:30}],plantillaItems:[{id:"table",label:"Mesa",count:1,staffNames:["Personal restaurante"]}]});const beforeRestaurant=plain(restaurant.getSnapshot());
  const otherOwner=dataFixture(other,f.shared);await otherOwner.store.updateConfig({businessName:"Otra identidad"});const beforeOther=plain(await otherOwner.make().load());
  await catalog.select(salonId);const ui=configurationUI({store:salon,storage:f.storage},3),{step,page}=ui.enterStep("StepServicios");button(page(),"biz_add_service_btn").props.onPress();
  nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder?.startsWith("biz_service_placeholder")).at(-1).props.onChangeText("Servicio solo peluqueria");ui.unmount(step.type);await turn();
  const newStoreAPI=loadPure("data/businessDemoStore.ts"),newCatalogAPI=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":newStoreAPI});
  const reopened=newCatalogAPI.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,initialConfig:initial,canUse:()=>true});await reopened.load();
  assert.equal(reopened.getSelectedStore().getSnapshot().config.services.length,3);assert.equal(reopened.getSelectedStore().getSnapshot().config.services[2].name,"Servicio solo peluqueria");
  await reopened.select(catalog.getCompanies().find(c=>c.name==="GO RESTAURANTE").id);assert.deepEqual(plain(reopened.getSelectedStore().getSnapshot()),beforeRestaurant);assert.deepEqual(plain(await otherOwner.make().load()),beforeOther);
});
test("configuration edits and re-entry keep booking staff/service IDs, both calendars and floor IDs/positions",async()=>{
  const f=dataFixture();await configuredSalon(f);const repo=bookingRepositoryModule.createDemoBookingRepository(f.store,{now:()=>Date.parse("2030-01-07T08:00:00")});
  const service=(await repo.getBookableItems(f.store.businessId))[0],staff=(await repo.getStaff(f.store.businessId))[0];
  const hold=await repo.createHold({businessId:f.store.businessId,bookableItemId:service.id,staffId:staff.id,customerId:owner,startDatetime:"2030-01-07T10:00:00",endDatetime:"2030-01-07T10:30:00",unitsReserved:1,peopleCount:1});assert.equal(hold.ok,true);
  const confirmed=await repo.claimSlot({...hold.booking,status:"CONFIRMED",holdExpiresAt:undefined});assert.equal(confirmed.ok,true);const before=plain(f.store.getSnapshot());
  const ui=configurationUI(f,4),{step,page}=ui.enterStep("StepEspacios");button(page(),"biz_add_professional").props.onPress();
  nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph").at(-1).props.onChangeText("Profesional nuevo");ui.unmount(step.type);await turn();
  const activityUI=configurationUI(f);let activity=component(activityUI.render(),"Step0Actividad");button(activityUI.renderComponent(activity.type,activity.props),"Belleza").props.onPress();activity=component(activityUI.render(),"Step0Actividad");button(activityUI.renderComponent(activity.type,activity.props),"Peluquer").props.onPress();await turn();
  const restored=f.make();await restored.load();const snapshot=plain(restored.getSnapshot());assert.deepEqual(snapshot.bookings,before.bookings);assert.deepEqual(snapshot.reservations,before.reservations);assert.deepEqual(snapshot.entries,before.entries);assert.deepEqual(snapshot.plan.elements.slice(0,before.plan.elements.length),before.plan.elements);assert.equal(snapshot.plan.elements.length,5);
  const restoredRepo=bookingRepositoryModule.createDemoBookingRepository(restored,{now:()=>Date.parse("2030-01-07T08:00:00")});assert.equal((await restoredRepo.getMyBookings())[0].staffId,staff.id);assert.equal((await restoredRepo.getMyBookings())[0].bookableItemId,service.id);assert.equal(restoredRepo.getCustomerEntries().length,1);
  const reopenedUI=uiFixture({...f,store:restored},{reactCompiler:true}),Provider=reopenedUI.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider,Company=reopenedUI.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen,Customer=reopenedUI.load("components/booking/DemoCustomerCalendar.tsx").DemoCustomerCalendar;
  reopenedUI.render(Provider);let company=reopenedUI.render(Company,{onClose(){},hideFAB:true});await turn();button(company,"view_mode_calendario").props.onPress();company=reopenedUI.render(Company,{onClose(){},hideFAB:true});button(company,staff.name).props.onPress();
  assert.equal(component(reopenedUI.render(Company,{onClose(){},hideFAB:true}),"AgendaBoard").props.goLog.length,1);assert.equal(component(reopenedUI.render(Customer,{repository:restoredRepo,onPersonal(){}}),"AgendaBoard").props.goLog.length,1);
  assert.equal(reopenedUI.calls.liveAgenda,0);assert.equal(reopenedUI.calls.liveFloor,0);assert.equal(reopenedUI.calls.external,0);
});
test("the actual floor merges added professionals once and preserves all original station IDs and positions across reopening",async()=>{
  const f=dataFixture();await configuredSalon(f);const original=plain(f.store.getSnapshot().plan.elements),form=configurationUI(f,4),{step,page}=form.enterStep("StepEspacios");
  for(const name of ["Profesional adicional uno","Profesional adicional dos"]){
    button(page(),"biz_add_professional").props.onPress();nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph").at(-1).props.onChangeText(name);
    // Commit the field through its existing native Return path; the next addition is independent.
    nodes(page()).filter(n=>n.type==="TextInput" && n.props.placeholder==="biz_professional_name_ph").at(-1).props.onSubmitEditing();page();await turn();
  }
  form.unmount(step.type);await turn();
  const openFloor=async store=>{
    const ui=uiFixture({...f,store},{reactCompiler:true}),Provider=ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider,Floor=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen;
    ui.render(Provider);const props={businessId:store.businessId,businessName:"GO PELUQUERIA",onClose(){},onNext(){},hideFAB:true};ui.render(Floor,props);await turn();
    const tree=ui.render(Floor,props),next=button(tree,"biz_next");assert.ok(next);await next.props.onPress();await turn();return ui;
  };
  const first=await openFloor(f.store);const saved=plain(f.store.getSnapshot().plan);assert.equal(saved.elements.length,6);assert.equal(new Set(saved.elements.map(e=>e.id)).size,6);
  for(const element of original){const current=saved.elements.find(e=>e.id===element.id);assert.ok(current);assert.equal(current.x,element.x);assert.equal(current.y,element.y);assert.equal(current.label,element.label);}
  assert.ok(saved.elements.some(e=>e.label==="Profesional adicional uno"));assert.ok(saved.elements.some(e=>e.label==="Profesional adicional dos"));
  const restored=f.make();await restored.load();await openFloor(restored);assert.deepEqual(plain(restored.getSnapshot().plan.elements),saved.elements);assert.equal(restored.getSnapshot().config.plantillaItems[0].count,6);
  assert.equal(first.calls.external,0);assert.equal(first.calls.liveFloor,0);
});
test("repeated draft values do not let an intermediate save acknowledge a later pending edit",async()=>{
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");
  const pending=[],write=f.storage.setItem;f.storage.setItem=async(key,value)=>{await new Promise(resolve=>pending.push(resolve));await write(key,value)};
  for(const label of ["Version antigua","Version nueva","Version antigua","Version nueva"]){
    nodes(page()).find(n=>n.type==="TextInput" && n.props.placeholder==="biz_space_name_placeholder").props.onChangeText(label);page();
  }
  await turn();for(let index=0;index<3;index++){assert.equal(pending.length,1);pending.shift()();await turn();page();page();}
  const specialty=nodes(page()).find(n=>n.type==="TouchableOpacity" && text(n)==="Servicio adicional");specialty.props.onPress();page();
  while(pending.length){pending.shift()();await turn()}await turn();const saved=(await f.make().load()).config.plantillaItems[0];
  assert.equal(saved.label,"Version nueva");assert.deepEqual(plain(saved.staffServices[0]),["Corte DEMO","Servicio adicional"]);assert.equal(saved.count,4);
});

function nativeBusinessGPS(f,{permission="granted",address=true,onPermission=()=>{},waitForAddress}={}){
 let status="undetermined";
 const calls=[];return {calls,adapter:{Accuracy:{Lowest:1,Balanced:3},
  async hasServicesEnabledAsync(){return true},
  async getForegroundPermissionsAsync(){return {status,canAskAgain:true}},
  async requestForegroundPermissionsAsync(){calls.push("permission");onPermission();status=permission;return {status,canAskAgain:true}},
  async getCurrentPositionAsync(){calls.push("position");return {coords:{latitude:40.4168,longitude:-3.7038}}},
  async reverseGeocodeAsync(){calls.push("address");assert.deepEqual(plain(f.store.getSnapshot().config.coordinates),{latitude:40.4168,longitude:-3.7038});if(waitForAddress)await waitForAddress;return address?[{street:"Calle de prueba",streetNumber:"12",city:"Madrid",country:"España"}]:[{city:"Madrid"}]},
 }};
}

test("DEMO GPS fills the editable street field and keeps both address and coordinates after Reload",async()=>{
 const f=dataFixture();await configuredSalon(f);const gps=nativeBusinessGPS(f),ui=configurationUI(f,1,{gpsAdapter:gps.adapter}),{step,page}=ui.enterStep("StepUbicacion");
 assert.deepEqual(gps.calls,[]);await nodes(page()).find(n=>n.type==="TextInput"&&n.props.placeholder==="biz_address_placeholder").props.onChangeText("");await turn();
 await button(page(),"biz_use_current_location").props.onPress();await turn();const address="Calle de prueba 12, Madrid, España";
 assert.equal(nodes(page()).find(n=>n.type==="TextInput"&&n.props.placeholder==="biz_address_placeholder").props.value,address);
 const input=nodes(page()).find(n=>n.type==="TextInput"&&n.props.placeholder==="biz_address_placeholder");input.props.onChangeText(address+", Local 2");await turn();ui.unmount(step.type);
 const restored=await f.make().load();assert.equal(restored.config.address,address+", Local 2");assert.deepEqual(plain(restored.config.coordinates),{latitude:40.4168,longitude:-3.7038});assert.deepEqual(gps.calls,["permission","position","address"]);assert.equal(ui.calls.external,0);
});

test("address resolution survives the location prompt remount without relying on the old screen instance",async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({address:""});let ui,step;
 const gps=nativeBusinessGPS(f,{onPermission:()=>ui.unmount(step.type)});ui=configurationUI(f,1,{gpsAdapter:gps.adapter});const opened=ui.enterStep("StepUbicacion");step=opened.step;
 await button(opened.page(),"biz_use_current_location").props.onPress();await turn();const restored=await f.make().load();assert.equal(restored.config.address,"Calle de prueba 12, Madrid, España");assert.deepEqual(plain(restored.config.coordinates),{latitude:40.4168,longitude:-3.7038});
});

test("unreliable DEMO lookup keeps coordinates and clearly requests manual address confirmation",async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({address:""});const gps=nativeBusinessGPS(f,{address:false}),ui=configurationUI(f,1,{gpsAdapter:gps.adapter}),{page}=ui.enterStep("StepUbicacion");
 await button(page(),"biz_use_current_location").props.onPress();await turn();assert.equal((await f.make().load()).config.address,"");assert.ok(text(page()).includes("confirma la dirección"));assert.ok(ui.alerts.some(alert=>String(alert[1]).includes("coordenadas quedan guardadas")));
});

test("denied native location permission leaves DEMO coordinates and address untouched",async()=>{
 const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot()),gps=nativeBusinessGPS(f,{permission:"denied"}),ui=configurationUI(f,1,{gpsAdapter:gps.adapter}),{page}=ui.enterStep("StepUbicacion");
 await button(page(),"biz_use_current_location").props.onPress();await turn();assert.deepEqual(plain(await f.make().load()),before);assert.deepEqual(gps.calls,["permission"]);assert.ok(ui.alerts.some(alert=>String(alert[0]).includes("Permiso")));
});

test("typing a manual address while the native lookup is pending is not overwritten",async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({address:""});let release;const waitForAddress=new Promise(resolve=>{release=resolve});
 const gps=nativeBusinessGPS(f,{waitForAddress}),ui=configurationUI(f,1,{gpsAdapter:gps.adapter}),{page}=ui.enterStep("StepUbicacion");const pending=button(page(),"biz_use_current_location").props.onPress();await turn();
 nodes(page()).find(n=>n.type==="TextInput"&&n.props.placeholder==="biz_address_placeholder").props.onChangeText("Dirección introducida manualmente");await turn();release();await pending;assert.equal((await f.make().load()).config.address,"Dirección introducida manualmente");
});

test("the floor review classifies only its selected ambiguous old element, keeping physical posts and history",async()=>{
 const f=dataFixture();await configuredSalon(f);const plan=plain(f.store.getSnapshot().plan),original=plain(plan.elements);plan.elements.push({...plan.elements[0],id:"old_unknown",label:"Profesional antiguo",demoStaffId:undefined,demoKind:undefined,demoArchived:undefined,x:350});await f.store.saveFloorPlan(plan);
 const ui=uiFixture(f),Floor=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();
 let tree=ui.render(Floor,props);button(tree,"Revisar elementos antiguos").props.onPress();const options=ui.alerts.at(-1)[2];options.find(option=>option.text==="Profesional obsoleto").onPress();await turn();tree=ui.render(Floor,props);
 assert.equal(f.store.getSnapshot().plan.elements.find(element=>element.id==="old_unknown").demoArchived,true);assert.deepEqual(plain(f.store.getSnapshot().plan.elements.slice(0,4)),original);assert.ok(!text(tree).includes("Profesional antiguo"));assert.equal(ui.calls.liveFloor,0);assert.equal(ui.calls.external,0);
});

test("a late blur after deleting a focused professional never renames the following slot",async()=>{
 const f=dataFixture();await configuredSalon(f);const original=plain(f.store.getSnapshot().config.plantillaItems[0]),ui=configurationUI(f,4),{step,page}=ui.enterStep("StepEspacios");
 const tree=page(),input=nodes(tree).find(n=>n.type==="TextInput"&&n.props.placeholder==="biz_professional_name_ph");
 input.props.onChangeText("Borrador del profesional eliminado");page();
 const row=nodes(tree).find(n=>n.type==="View"&&n.children?.includes(input));assert.ok(row);row.children.filter(n=>n.type==="TouchableOpacity").at(-1).props.onPress();
 ui.alerts.at(-1)[2].find(option=>option.text==="biz_delete_slot").onPress();ui.alerts.at(-1)[2].find(option=>option.text==="biz_delete_slot").onPress();page();
 input.props.onBlur();page();ui.unmount(step.type);await turn();const restored=await f.make().load();
 assert.deepEqual(plain(restored.config.plantillaItems[0].staffNames),original.staffNames.slice(1));assert.deepEqual(plain(restored.config.plantillaItems[0].staffIds),original.staffIds.slice(1));
 assert.equal(restored.plan.elements.find(element=>element.demoStaffId===original.staffIds[0]).demoArchived,true);
});

test("the individual schedule editor writes the persisted professional ID after renaming",async()=>{
 const f=dataFixture();await configuredSalon(f);const original=plain(f.store.getSnapshot().config.plantillaItems[0]);
 await f.store.updateConfig({plantillaItems:[{...original,staffNames:["Nombre cambiado",...original.staffNames.slice(1)]}]});
 const ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");page();const schedule=component(page(),"ProfessionalScheduleSection");assert.equal(schedule.props.staffId,original.staffIds[0]);
 let controls=ui.renderComponent(schedule.type,schedule.props);nodes(controls).find(n=>n.props.testID==='professional-schedule-toggle').props.onPress();controls=ui.renderComponent(schedule.type,schedule.props);
 button(controls,"biz_custom_schedule").props.onPress();await turn();page();controls=ui.renderComponent(schedule.type,schedule.props);
 component(controls,"GoTimeField").props.onConfirm("10:00");await turn();const restored=await f.make().load();
 assert.equal(restored.config.staffSchedules[original.staffIds[0]].daySchedules["0"].shift1.from,"10:00");
 const staff=storeModule.getBusinessDemoProfessionals(restored.config,f.store.businessId);const date="2030-01-07";assert.equal(storeModule.getBusinessDemoShifts(restored.config,date,staff[0])[0].from,600);
});

test("the professional calendar filters IDs after rename, distinguishes equal names and preserves retired history",async()=>{
 const f=dataFixture();await configuredSalon(f);const repo=bookingRepositoryModule.createDemoBookingRepository(f.store,{now:()=>Date.parse("2030-01-07T08:00:00")});
 const people=await repo.getStaff(f.store.businessId),service=(await repo.getBookableItems(f.store.businessId))[0];
 for(const person of people.slice(0,2)){const held=await repo.createHold({businessId:f.store.businessId,bookableItemId:service.id,staffId:person.id,customerId:owner,startDatetime:"2030-01-07T10:00:00",endDatetime:"2030-01-07T10:30:00",unitsReserved:1,peopleCount:1});assert.equal(held.ok,true);assert.equal((await repo.claimSlot({...held.booking,status:"CONFIRMED",holdExpiresAt:undefined})).ok,true);}
 const item=plain(f.store.getSnapshot().config.plantillaItems[0]);await f.store.updateConfig({plantillaItems:[{...item,staffNames:["Mismo nombre","Mismo nombre",...item.staffNames.slice(2)]}]});
 const ui=uiFixture(f,{reactCompiler:true}),Provider=ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider,Company=ui.load("components/booking/GoReservasConfigScreen.tsx").GoReservasDemoScreen,Customer=ui.load("components/booking/DemoCustomerCalendar.tsx").DemoCustomerCalendar,props={onClose(){},hideFAB:true};
 const render=()=>{ui.render(Provider);return ui.render(Company,props)};let tree=render();await turn();button(tree,"view_mode_calendario").props.onPress();tree=render();
 const pills=nodes(tree).filter(n=>n.type==="TouchableOpacity"&&text(n)==="Mismo nombre");assert.equal(pills.length,2);
 pills[0].props.onPress();assert.equal(component(render(),"AgendaBoard").props.goLog[0].staffId,people[0].id);assert.equal(component(render(),"AgendaBoard").props.goLog.length,1);
 pills[1].props.onPress();assert.equal(component(render(),"AgendaBoard").props.goLog[0].staffId,people[1].id);assert.equal(component(render(),"AgendaBoard").props.goLog.length,1);
 await f.store.updateConfig({plantillaItems:[{...item,staffNames:["Mismo nombre","Nuevo nombre segundo",...item.staffNames.slice(2)]}]});tree=render();assert.ok(button(tree,"Nuevo nombre segundo"));assert.equal(component(tree,"AgendaBoard").props.goLog[0].staffId,people[1].id);
 const updated=plain(f.store.getSnapshot().config.plantillaItems[0]);await f.store.updateConfig({plantillaItems:[{...updated,count:3,staffNames:updated.staffNames.filter((_,i)=>i!==1),staffIds:updated.staffIds.filter((_,i)=>i!==1),staffServices:updated.staffServices.filter((_,i)=>i!==1)}]});render();tree=render();assert.equal(button(tree,"Nuevo nombre segundo"),undefined);assert.equal(component(tree,"AgendaBoard").props.goLog.length,2);
 assert.equal(component(ui.render(Customer,{repository:repo,onPersonal(){}}),"AgendaBoard").props.goLog.length,2);assert.equal((await f.make().load()).bookings.length,2);assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.external,0);
});


test('selected business name appears in both wizard phases and a selected configured company opens its eight steps',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f);let tree=ui.render();
 assert.equal(text(nodes(tree).find(n=>n.props.testID==='config-business-name')),'GO PELUQUERIA');
 component(tree,'Step0Actividad').props.onSubConfirmed();tree=ui.render();assert.equal(text(nodes(tree).find(n=>n.props.testID==='config-business-name')),'GO PELUQUERIA');
 const selected=configurationUI(f);selected.props.startAtSteps=true;tree=selected.render();assert.ok(component(tree,'StepNombre'));assert.equal(component(tree,'Step0Actividad'),undefined);
});

test('return to My businesses awaits a focused professional name and specialties before changing company',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,4);let opened=0,saved;
 ui.props.onOpenCompanies=()=>{opened++;saved=plain(f.store.getSnapshot())};const {page}=ui.enterStep('StepEspacios');
 const write=f.storage.setItem;let release;const gate=new Promise(resolve=>release=resolve);f.storage.setItem=async(key,value)=>{await gate;await write(key,value)};
 button(page(),'biz_add_professional').props.onPress();const input=nodes(page()).filter(n=>n.props.placeholder==='biz_professional_name_ph').at(-1);input.props.onChangeText('Profesional antes de cambiar');
 nodes(page()).filter(n=>n.type==='TouchableOpacity'&&text(n)==='Servicio adicional').at(-1).props.onPress();
 const back=nodes(ui.render()).find(n=>n.props.testID==='config-company-list');back.props.onPress();back.props.onPress();await turn();assert.equal(opened,0);
 release();await turn();assert.equal(opened,1);assert.equal(saved.config.plantillaItems[0].staffNames[4],'Profesional antes de cambiar');assert.deepEqual(saved.config.plantillaItems[0].staffServices[4],['Servicio adicional']);
 const reopened=await f.make().load();assert.deepEqual(plain(reopened),saved);assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});

test('a failed save keeps the company configuration open instead of proceeding to the business selector',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,3);let opened=0;ui.props.onOpenCompanies=()=>opened++;
 const {page}=ui.enterStep('StepServicios');f.failWrites(true);nodes(page()).find(n=>n.props.placeholder?.startsWith('biz_service_placeholder')).props.onChangeText('Cambio con fallo');await turn();
 nodes(ui.render()).find(n=>n.props.testID==='config-company-list').props.onPress();await turn();assert.equal(opened,0);assert.ok(component(ui.render(),'StepServicios'));assert.ok(ui.alerts.some(row=>String(row[1]).includes('storage failure')));f.failWrites(false);
});

test('DEMO selector reuses the wizard, changes its business key and lets it return to the named list',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=uiFixture(f),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel,props={visible:true,previewReadOnly:true,onClose(){}};
 ui.render(Panel,props);let tree=ui.render(Panel,props),manager=nodes(tree).find(n=>n.type==='DemoCompanyManager');assert.ok(manager);
 manager.props.onOpenConfiguration();tree=ui.render(Panel,props);let screen=component(tree,'EmpresaConfigScreen');assert.ok(screen);assert.equal(screen.props.startAtSteps,true);assert.ok(screen.props.key.includes(f.store.businessId));const firstKey=screen.props.key;
 screen.props.onOpenCompanies();tree=ui.render(Panel,props);manager=nodes(tree).find(n=>n.type==='DemoCompanyManager');assert.equal(manager.props.open,true);
 const next=storeModule.createBusinessDemoStore({ownerUserId:owner,companyId:'33333333-3333-4333-8333-333333333333',storage:f.storage,initialConfig:initial,canUse:()=>true});await next.load();f.store=next;manager.props.onOpenConfiguration();screen=component(ui.render(Panel,props),'EmpresaConfigScreen');assert.notEqual(screen.props.key,firstKey);assert.ok(screen.props.key.includes(next.businessId));
 assert.equal(ui.calls.liveAgenda,0);assert.equal(ui.calls.external,0);
});

test('enterprise modal handles keyboard once and hides/restores its floating navigation controls',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=uiFixture(f),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel,props={visible:true,previewReadOnly:true,initialModulo:'empresa_config',onClose(){}};
 ui.render(Panel,props);let tree=ui.render(Panel,props),frame=nodes(tree).find(n=>n.props.testID==='empresa-keyboard-frame');
 assert.equal(frame.type,'KeyboardAvoidingView');assert.equal(frame.props.enabled,true);assert.equal(frame.props.behavior,'padding');assert.equal(frame.props.keyboardVerticalOffset,0);
 assert.equal(component(tree,'EmpresaConfigScreen').props.keyboardManagedByParent,true);assert.ok(nodes(tree).some(n=>n.props.accessibilityLabel==='biz_panel_close'));
 ui.emitKeyboard('keyboardWillShow');tree=ui.render(Panel,props);assert.equal(nodes(tree).some(n=>n.props.accessibilityLabel==='biz_panel_close'),false);assert.equal(nodes(tree).some(n=>n.props.accessibilityLabel==='biz_panel_back'),false);
 ui.emitKeyboard('keyboardWillHide');tree=ui.render(Panel,props);assert.ok(nodes(tree).some(n=>n.props.accessibilityLabel==='biz_panel_close'));assert.ok(nodes(tree).some(n=>n.props.accessibilityLabel==='biz_panel_back'));
});

test('Name and Location keep the scrollable form and tappable Next outside it with the keyboard open',async()=>{
 for(const [index,name] of [[0,'StepNombre'],[1,'StepUbicacion']]){
  const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,index);ui.props.keyboardManagedByParent=true;ui.enterStep(name);let tree=ui.render();
  const scroll=nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref);scroll.props.onScroll({nativeEvent:{contentOffset:{y:100}}});ui.emitKeyboard('keyboardWillShow');tree=ui.render();
  const keyboardFrame=nodes(tree).find(n=>n.type==='KeyboardAvoidingView');assert.ok(keyboardFrame);assert.equal(keyboardFrame.props.enabled,false,'The outer enterprise modal already adjusts the keyboard');
  assert.equal(scroll.props.keyboardShouldPersistTaps,'handled');const next=button(tree,'biz_next');assert.equal(typeof next.props.onPress,'function');
  assert.equal(nodes(scroll).includes(next),false,'Next stays in the footer outside the scrollable form');ui.emitKeyboard('keyboardWillHide');assert.ok(button(ui.render(),'biz_next'));
 }
});

test('all eight business steps share one compact safe-area footer and keep navigation clear of its CTA',async()=>{
 const f=dataFixture();await configuredSalon(f);
 for(let step=0;step<8;step++){
  const ui=configurationUI(f,step);ui.props.startAtSteps=true;
  const tree=ui.render();
  const footer=nodes(tree).find(n=>n.props.testID==='business-wizard-footer');
  assert.ok(footer,`step ${step+1} footer`);
  const style=Object.assign({},...(Array.isArray(footer.props.style)?footer.props.style:[footer.props.style]));
  assert.equal(style.height,106,`step ${step+1} reserves the floating CTA and safe area`);assert.equal(style.position,"absolute");assert.equal(style.backgroundColor,undefined);
  assert.equal(style.paddingBottom,42);
  const action=nodes(footer).find(n=>n.type==='TouchableOpacity'||n.type?.name==='GoPressable');
  assert.ok(action,`step ${step+1} action`);
  assert.equal(Object.assign({},...action.props.style).minHeight,56);
  assert.equal(nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref).props.contentContainerStyle.paddingBottom,[2,4,7].includes(step)?262:118);
  assert.ok(text(action).includes(step===7?'biz_finish_config':'biz_next'));
 }
 const panel=uiFixture(f),Panel=panel.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;
 const panelProps={visible:true,initialModulo:'empresa_config',onClose(){}};
 panel.render(Panel,panelProps);
 const outer=panel.render(Panel,panelProps);
 const fab=component(outer,'GoNavigationFloating');
 assert.ok(fab);assert.equal(fab.props.protectedBottom,96+8-34);
 assert.equal(fab.props.vertical,true);assert.equal(fab.props.width,64);assert.equal(fab.props.height,136);
});

test('guided addition follows the last professional, scrolls/focuses its stable input and prevents rapid/unfinished duplicate cards',async()=>{
 const f=dataFixture();await configuredSalon(f);const before=plain(f.store.getSnapshot().plan),ui=configurationUI(f,4),{step,page}=ui.enterStep('StepEspacios');
 const scrolled=[],focused=[],content={nativeContent:true};let tree=ui.render();nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref).props.ref.current={scrollTo:value=>scrolled.push(value)};
 nodes(tree).find(n=>n.props.testID==='config-scroll-content').props.ref.current=content;
 for(const name of ['Profesional guiado uno','Profesional guiado dos']){
  const currentPage=page(),currentNodes=nodes(currentPage),add=currentNodes.find(n=>n.props.testID==='add-professional');assert.ok(currentNodes.indexOf(add)>currentNodes.findLastIndex(n=>n.props.placeholder==='biz_professional_name_ph'));
  add.props.onPress();add.props.onPress();tree=page();const input=nodes(tree).filter(n=>n.props.placeholder==='biz_professional_name_ph').at(-1),id=input.props.testID;
  let inputFocused=false;const nativeInput={focus:()=>{inputFocused=true;focused.push(id)},isFocused:()=>inputFocused,measureLayout:(parent,callback)=>{assert.equal(parent,content);callback(0,800,200,40)}};input.props.ref(nativeInput);input.props.onLayout();assert.equal(focused.at(-1),id);assert.equal(scrolled.at(-1).y,776);
  const count=nodes(page()).filter(n=>n.props.placeholder==='biz_professional_name_ph').length;await turn();button(page(),'biz_add_professional').props.onPress();page();assert.equal(nodes(page()).filter(n=>n.props.placeholder==='biz_professional_name_ph').length,count,'Blank new card is re-used');
  ui.emitKeyboard('keyboardDidShow');assert.equal(scrolled.at(-1).y,776);inputFocused=false;const scrollsBefore=scrolled.length;ui.emitKeyboard('keyboardDidShow');assert.equal(scrolled.length,scrollsBefore,'Opening another input must not scroll back to the added professional');input.props.onChangeText(name);input.props.onSubmitEditing();await turn();
  nodes(page()).filter(n=>n.type==='TouchableOpacity'&&text(n)==='Servicio adicional').at(-1).props.onPress();await turn();
 }
 ui.unmount(step.type);await turn();const restored=await f.make().load();assert.equal(restored.config.plantillaItems[0].count,6);assert.deepEqual(plain(restored.config.plantillaItems[0].staffNames.slice(-2)),['Profesional guiado uno','Profesional guiado dos']);
 assert.equal(new Set(restored.config.plantillaItems[0].staffIds).size,6);assert.deepEqual(plain(restored.config.plantillaItems[0].staffServices.slice(-2)),[['Servicio adicional'],['Servicio adicional']]);assert.deepEqual(plain(restored.plan.elements.slice(0,4)),before.elements.slice(0,4));assert.equal(ui.calls.external,0);
});

test('the first professional in an empty business is created only once and keeps its name on reopen',async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:'Negocio vacío',sectorId:'belleza',subId:'peluqueria',plantillaItems:[]});const ui=configurationUI(f,4),{step,page}=ui.enterStep('StepEspacios');
 const add=button(page(),'biz_add_professional');add.props.onPress();add.props.onPress();let names=nodes(page()).filter(n=>n.props.placeholder==='biz_professional_name_ph');assert.equal(names.length,1);names[0].props.onChangeText('Primera persona');ui.unmount(step.type);await turn();
 const restored=await f.make().load();assert.equal(restored.config.plantillaItems.length,1);assert.equal(restored.config.plantillaItems[0].count,1);assert.equal(restored.config.plantillaItems[0].staffNames[0],'Primera persona');
});


test('configuration navigation survives the actual company-panel remount without removing its isolation key',async()=>{
 const root=source('app/index.tsx');assert.match(root,/const \[empresaDemoRoute, setEmpresaDemoRoute\]/);assert.match(root,/key=\{ownerDemo\.demo\?\.businessId\}[\s\S]*initialModulo=\{empresaDemoRoute === "configuration" \? "empresa_config" : empresaDemoRoute === "reservations" \? "reservas_config" : "home"\}/);assert.match(root,/onDemoNavigate=\{setEmpresaDemoRoute\}/);
 const f=dataFixture();await configuredSalon(f);const ui=uiFixture(f),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;let route='home';
 const props=()=>({visible:true,previewReadOnly:true,initialModulo:route==='configuration'?'empresa_config':'home',initialCompaniesOpen:route==='companies',onDemoNavigate:value=>route=value,onClose(){}});
 ui.render(Panel,props());let tree=ui.render(Panel,props());const opening=nodes(tree).find(n=>n.type==='DemoCompanyManager').props.onOpenConfiguration;
 ui.unmount(Panel);f.store=storeModule.createBusinessDemoStore({ownerUserId:owner,companyId:'44444444-4444-4444-8444-444444444444',storage:f.storage,initialConfig:initial,canUse:()=>true});await f.store.load();await configuredSalon(f);
 opening();assert.equal(route,'configuration');ui.render(Panel,props());tree=ui.render(Panel,props());const wizard=component(tree,'EmpresaConfigScreen');assert.ok(wizard);assert.equal(wizard.props.startAtSteps,true);assert.ok(wizard.props.key.includes(f.store.businessId));
 wizard.props.onOpenCompanies();assert.equal(route,'companies');tree=ui.render(Panel,props());assert.equal(nodes(tree).find(n=>n.type==='DemoCompanyManager').props.open,true);assert.equal(ui.calls.external,0);
});

test("a fixed clock preserves future reservation tests without permitting past bookings",async()=>{
 const f=dataFixture();await f.store.updateConfig({openFrom:"06:00",openTo:"20:00"});await f.store.saveFloorPlan(floor(f.store));
 await assert.rejects(f.store.saveReservations(f.store.planId,[{...reservation(f.store),date:"12/10/2026",dateISO:"2026-10-12",time:"07:00"}]),/hora futura/);
 assert.equal(f.store.getSnapshot().reservations.length,0);
 await f.store.saveReservations(f.store.planId,[reservation(f.store)]);assert.equal(f.store.getSnapshot().reservations.length,1);
});


test("step 3 exposes Calendar exceptions after the weekly summary, reuses one editor and keeps weekly settings unchanged",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"belleza",subId:"peluqueria",activeDays:[0,1,2,3,4],openFrom:"09:00",openTo:"13:00",timezone:"Europe/Madrid"});
 const ui=uiFixture(f),Screen=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
 const parent=ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2});const step=component(parent,"StepHorario");assert.ok(step,"The real third step is mounted");
 const scroll=nodes(parent).find(node=>node.type==="ScrollView"&&node.props.ref);assert.ok(nodes(scroll).includes(step));assert.notEqual(scroll.props.scrollEnabled,false);
 assert.ok(!nodes(scroll).some(node=>node.props.testID==="business-wizard-footer"),"The footer owns its space outside the scrolling form");
 const next=button(parent,"biz_next");assert.ok(next);assert.ok(!nodes(scroll).includes(next),"The existing Next control stays outside the scroll; the access stays inside");
 const before=plain(f.store.getSnapshot().config);let tree=ui.render(step.type,step.props),access=nodes(tree).find(node=>node.props?.testID==="calendar-exceptions-access");
 assert.ok(access);assert.equal(text(access),"Excepciones del calendario");assert.equal(access.props.accessibilityRole,"button");assert.equal(access.props.accessibilityState.expanded,false);assert.equal(component(tree,"CalendarExceptionsSection"),undefined);
 assert.ok(access.props.style.some(style=>style?.minHeight>=44));
 const summary=nodes(tree).find(node=>node.type==="View"&&node.props.style?.borderTopWidth===1&&node.props.style?.marginTop===18);
 assert.ok(summary);assert.ok(nodes(tree).indexOf(access)>nodes(tree).indexOf(summary),"The entry follows the existing weekly summary");
 access.props.onPress();tree=ui.render(step.type,step.props);access=nodes(tree).find(node=>node.props?.testID==="calendar-exceptions-access");
 assert.equal(access.props.accessibilityState.expanded,true);const editor=component(tree,"CalendarExceptionsSection");assert.ok(editor);assert.equal(nodes(tree).filter(node=>node.type?.name==="CalendarExceptionsSection").length,1);assert.equal(editor.props.businessId,before.businessId);
 assert.deepEqual(plain(f.store.getSnapshot().config),before);access.props.onPress();tree=ui.render(step.type,step.props);assert.equal(component(tree,"CalendarExceptionsSection"),undefined);assert.deepEqual(plain(f.store.getSnapshot().config),before);
 assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});

test("the configured business timezone persists independently of weekly hours across save and Reload",async()=>{
 const f=dataFixture();await f.store.load();const before=plain(f.store.getSnapshot().config);
 await f.store.updateConfig({timezone:"Europe/Madrid"});const again=f.make();await again.load();const saved=plain(again.getSnapshot().config);
 assert.equal(saved.timezone,"Europe/Madrid");delete saved.timezone;assert.deepEqual(saved,before);
 assert.equal((await dataFixture(other,f.shared).store.load()).config.timezone,undefined,"Another owner never inherits the timezone");
});

test("step 3 restores only a missing linked-company timezone and never overwrites another company or weekly hours",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"belleza",subId:"peluqueria"});const ui=uiFixture(f),Screen=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
 const parent=ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),step=component(parent,"StepHorario");let tree=ui.render(step.type,step.props);
 nodes(tree).find(n=>n.props?.testID==="calendar-exceptions-access").props.onPress();tree=ui.render(step.type,step.props);const editor=component(tree,"CalendarExceptionsSection"),before=plain(f.store.getSnapshot().config);
 editor.props.onBusinessResolved({businessId:owner,sourceId:"another-business",timezone:"Atlantic/Canary"});await turn();assert.deepEqual(plain(f.store.getSnapshot().config),before);
 editor.props.onBusinessResolved({businessId:owner,sourceId:before.businessId,timezone:"Europe/Madrid"});await turn();const saved=plain(f.store.getSnapshot().config);assert.equal(saved.timezone,"Europe/Madrid");delete saved.timezone;assert.deepEqual(saved,before);
});

test('the timezone selector has real dark readable choices, saves immediately, survives leaving the step and re-entry',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});const ui=uiFixture(f),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const parent=ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),step=component(parent,'StepHorario'),before=plain(f.store.getSnapshot().config);let tree=ui.render(step.type,step.props);
 const byId=(tree,id)=>nodes(tree).find(n=>n.props?.testID===id);assert.equal(nodes(tree).some(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Zona horaria del negocio'),false);
 assert.ok(text(byId(tree,'business-timezone-summary')).length>0);byId(tree,'business-timezone-selector').props.onPress();tree=ui.render(step.type,step.props);
 for(const value of ['Europe/Madrid','Atlantic/Canary']){const option=byId(tree,'business-timezone-option-'+value);assert.ok(option);assert.equal(option.props.accessibilityRole,'radio');assert.ok(option.props.style.minHeight>=44);const label=nodes(option).find(n=>n.type==='Text');const hex=label.props.style.color;assert.match(hex,/^#[0-9a-f]{6}$/i);const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);assert.ok(1.05/(0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2]+0.05)>=4.5,'Readable contrast on white');}
 byId(tree,'business-timezone-option-Europe/Madrid').props.onPress();await turn();tree=ui.render(step.type,step.props);assert.equal(text(byId(tree,'business-timezone-summary')),'España peninsular');
 ui.unmount(step.type);const restored=f.make();await restored.load();assert.equal(restored.getSnapshot().config.timezone,'Europe/Madrid');
 const again=ui.render(step.type,step.props);assert.equal(text(byId(again,'business-timezone-summary')),'España peninsular');
 const after=plain(restored.getSnapshot().config);delete after.timezone;assert.deepEqual(after,before);
});
test('DEMO timezone selection stays in the owner store, never calls production, and preserves other companies',async()=>{
 const shared=new Map(),a=dataFixture(owner,shared),b=dataFixture(other,shared);
 await a.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'Europe/Madrid'});
 await b.store.updateConfig({timezone:'Europe/Madrid'});
 let remoteCalls=0;
 const ui=uiFixture(a,{timezoneAdapter:async()=>{remoteCalls++;throw Error('No debe usar el servidor');},timezoneResolver:async()=>{remoteCalls++;throw Error('No debe consultar el vínculo');}});
 const Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const parent=ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),step=component(parent,'StepHorario');
 let tree=ui.render(step.type,step.props);
 const byId=(view,id)=>nodes(view).find(n=>n.props?.testID===id);
 byId(tree,'business-timezone-selector').props.onPress();tree=ui.render(step.type,step.props);
 byId(tree,'business-timezone-option-Atlantic/Canary').props.onPress();await turn();
 assert.equal(a.store.getSnapshot().config.timezone,'Atlantic/Canary');
 assert.equal(b.store.getSnapshot().config.timezone,'Europe/Madrid');
 assert.equal(remoteCalls,0,'Local preview must not call remote business synchronization');
 ui.unmount(step.type);
 const restored=a.make();await restored.load();
 assert.equal(restored.getSnapshot().config.timezone,'Atlantic/Canary');
 const failing=uiFixture(a,{timezoneAdapter:async()=>{remoteCalls++;throw Error('Unexpected remote write');}}),Failed=failing.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 a.failWrites(true);
 const failedParent=failing.render(Failed,{onBack(){},startAtSteps:true,initialStep:2}),failedStep=component(failedParent,'StepHorario');
 tree=failing.render(failedStep.type,failedStep.props);
 byId(tree,'business-timezone-selector').props.onPress();tree=failing.render(failedStep.type,failedStep.props);
 byId(tree,'business-timezone-option-Europe/Madrid').props.onPress();await turn();tree=failing.render(failedStep.type,failedStep.props);
 assert.ok(nodes(tree).some(n=>n.props?.accessibilityRole==='alert'&&text(n).length>0));
 assert.equal(a.store.getSnapshot().config.timezone,'Atlantic/Canary','A failed local save must not claim success');
 assert.equal(remoteCalls,0);
 a.failWrites(false);failing.unmount(failedStep.type);
});

test('an unlinked preview company does not resolve a fake registered timezone on opening Horarios',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});
 const before=plain(f.store.getSnapshot().config);
 let resolutions=0;
 const ui=uiFixture(f,{timezoneResolver:async()=>{resolutions++;return {sourceId:before.businessId,businessId:owner,timezone:'Europe/Madrid',name:'Wrong remote match'};}}),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const parent=ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),step=component(parent,'StepHorario');ui.render(step.type,step.props);
 await turn();const tree=ui.render(step.type,step.props);
 assert.equal(text(nodes(tree).find(n=>n.props?.testID==='business-timezone-selector')),'Ajustar');
 assert.equal(component(tree,'CalendarExceptionsSection'),undefined);
 assert.equal(resolutions,0,'A local draft must not seek a cloud identity');
 const again=f.make();await again.load();
 assert.deepEqual(plain(again.getSnapshot().config),before);
});

function timezoneStep(f, options = {}) {
 const ui=uiFixture(f,options),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;
 const step=component(ui.render(Screen,{onBack(){},startAtSteps:true,initialStep:2}),'StepHorario');
 return {ui,step,render:()=>ui.render(step.type,step.props)};
}
const timezoneNode=(tree,id)=>nodes(tree).find(n=>n.props?.testID===id);

const checkedTimezoneOptions=tree=>nodes(tree).filter(n=>n.props?.accessibilityRole==='radio'&&n.props.accessibilityState?.checked);
test('single-row timezone removes the technical block, returns to one row on close and leaves no spacer before all seven days',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'Europe/Madrid'});
 const before=plain(f.store.getSnapshot()),view=timezoneStep(f);view.render();await turn();let tree=view.render();
 const checkClosed=()=>{
  const row=timezoneNode(tree,'business-timezone-row'),summary=timezoneNode(tree,'business-timezone-summary');
  assert.equal(summary.type,'Text');assert.equal(text(summary),'España peninsular');assert.equal(text(row),'España peninsularAjustar');
  assert.equal(nodes(row).filter(n=>n.type==='Text').length,2);assert.equal(row.props.style.flexDirection,'row');
  assert.equal(timezoneNode(tree,'business-timezone-options'),undefined);assert.equal(timezoneNode(tree,'business-timezone-detected'),undefined);
  assert.doesNotMatch(text(row),/ZONA HORARIA|Europe\/Madrid|Confirma|dispositivo/);
  const card=nodes(tree).find(n=>n.children?.includes(row)),next=card.children.slice(card.children.indexOf(row)+1).find(n=>n&&typeof n==='object');
  assert.equal(next.type,'ScrollView','The days follow directly after the compact row');
  assert.equal(nodes(next).filter(n=>n.type==='TouchableOpacity').length,7);
 };
 checkClosed();timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();
 assert.equal(checkedTimezoneOptions(tree).length,1);assert.equal(checkedTimezoneOptions(tree)[0].props.testID,'business-timezone-option-Europe/Madrid');
 timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();checkClosed();
 assert.deepEqual(plain(f.store.getSnapshot()),before,'Opening and closing never saves a different zone');
});

test('single-row timezone keeps long names accessible and Adjust separate on narrow iPhones with enlarged text',async()=>{
 for(const width of [320,375,430]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'America/North_Dakota/New_Salem'});
  const view=timezoneStep(f,{width,fontScale:2}),tree=view.render(),row=timezoneNode(tree,'business-timezone-row'),summary=timezoneNode(tree,'business-timezone-summary'),adjust=timezoneNode(tree,'business-timezone-selector');
  assert.match(text(summary),/New Salem/);assert.equal(summary.props.accessibilityLabel,text(summary));
  assert.equal(summary.props.numberOfLines,1);assert.equal(summary.props.ellipsizeMode,'tail');assert.equal(summary.props.style.minWidth,0);assert.equal(summary.props.style.flex,1);
  assert.equal(adjust.props.style.flexShrink,0);assert.ok(adjust.props.style.minHeight>=44);assert.ok(row.props.style.marginBottom<=4);
  assert.doesNotMatch(text(row),/America\//);
 }
});

test('single-row timezone keeps real backend errors and their retry action visible',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});
 const view=timezoneStep(f,{liveMode:true,timezoneResolver:async()=>{throw Error('Servidor no disponible');}});
 view.render();await turn();const tree=view.render();
 assert.ok(nodes(tree).some(n=>n.props?.accessibilityRole==='alert'&&text(n).length>0));
 assert.ok(timezoneNode(tree,'business-timezone-retry'));assert.ok(timezoneNode(tree,'business-timezone-selector'));
});

test('timezone presentation preselects the displayed saved zone ahead of commercial and device alternatives without a write',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'Europe/Madrid',coordinates:{latitude:28.46,longitude:-16.25}});
 const before=plain(f.store.getSnapshot()),view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'Atlantic/Canary'}]}});
 view.render();await turn();let tree=view.render();await turn();tree=view.render();
 const summary=text(timezoneNode(tree,'business-timezone-summary'));
 assert.equal(summary,'España peninsular');
 assert.doesNotMatch(summary,/Provisional|dispositivo|ubicación|conserv/);
 timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();
 assert.equal(checkedTimezoneOptions(tree).length,1);assert.equal(checkedTimezoneOptions(tree)[0].props.testID,'business-timezone-option-Europe/Madrid');
 assert.equal(timezoneNode(tree,'business-timezone-option-Atlantic/Canary').props.accessibilityState.checked,false);
 assert.deepEqual(plain(f.store.getSnapshot()),before);
});

test('timezone presentation preselects an unsaved commercial detection while keeping legacy bookings and confirmation intact',async()=>{
 const f=dataFixture();await f.store.saveFloorPlan(floor(f.store));await f.store.saveReservations(f.store.planId,[reservation(f.store)]);
 await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25}});
 const before=plain(f.store.getSnapshot()),view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'Atlantic/Canary'}]}});
 view.render();await turn();view.render();await turn();let tree=view.render();
 assert.equal(text(timezoneNode(tree,'business-timezone-summary')),'Islas Canarias');
 assert.equal(timezoneNode(tree,'business-timezone-detected'),undefined);
 timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();
 assert.equal(checkedTimezoneOptions(tree).length,1);assert.equal(checkedTimezoneOptions(tree)[0].props.testID,'business-timezone-option-Atlantic/Canary');
 assert.equal(text(timezoneNode(tree,'business-timezone-detected')),'Confirma la zona en Ajustar.');
 assert.deepEqual(plain(f.store.getSnapshot()),before,'Opening Adjust only selects visually');
 timezoneNode(tree,'business-timezone-option-Atlantic/Canary').props.onPress();await turn();tree=view.render();
 assert.equal(f.store.getSnapshot().config.timezone,'Atlantic/Canary');assert.deepEqual(plain(f.store.getSnapshot().bookings),before.bookings);assert.deepEqual(plain(f.store.getSnapshot().reservations),before.reservations);
 const restored=f.make();await restored.load();const again=timezoneStep({...f,store:restored});let reopened=again.render();timezoneNode(reopened,'business-timezone-selector').props.onPress();reopened=again.render();
 assert.equal(checkedTimezoneOptions(reopened)[0].props.testID,'business-timezone-option-Atlantic/Canary');
});

test('timezone presentation selects the provisional device zone without saving it, and manual selection still persists',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});const before=plain(f.store.getSnapshot());
 const view=timezoneStep(f),device=view.ui.load('data/businessTimezone.ts').deviceTimezone();
 view.render();await turn();let tree=view.render();
 assert.ok(text(timezoneNode(tree,'business-timezone-summary')).length>0);
 assert.equal(timezoneNode(tree,'business-timezone-detected'),undefined);
 assert.doesNotMatch(text(tree),/Provisional \(dispositivo\)|La zona provisional no se guarda|Confirma la ubicación del negocio/);
 timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();
 assert.equal(checkedTimezoneOptions(tree).length,1);assert.equal(checkedTimezoneOptions(tree)[0].props.testID,'business-timezone-option-'+device);
 assert.deepEqual(plain(f.store.getSnapshot()),before);
 timezoneNode(tree,'business-timezone-option-Europe/Madrid').props.onPress();await turn();tree=view.render();
 assert.equal(f.store.getSnapshot().config.timezone,'Europe/Madrid');assert.match(text(timezoneNode(tree,'business-timezone-summary')),/España peninsular/);
});

test('timezone presentation normalizes aliases only for display and selection, and keeps dynamic names legible in narrow iPhone layouts',async()=>{
 for(const width of [320,375,430]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'US/Eastern'});
  const before=plain(f.store.getSnapshot()),view=timezoneStep(f,{width,fontScale:1.5});let tree=view.render();
  assert.equal(text(timezoneNode(tree,'business-timezone-summary')),'New York');
  for(const label of nodes(timezoneNode(tree,'business-timezone-summary')).filter(n=>n.type==='Text')){
   const rgb=[1,3,5].map(i=>parseInt(label.props.style.color.slice(i,i+2),16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
   assert.ok(1.05/(0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2]+0.05)>=4.5,'Readable summary text on the white card');
  }
  timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();
  assert.equal(checkedTimezoneOptions(tree).length,1);assert.equal(checkedTimezoneOptions(tree)[0].props.testID,'business-timezone-option-America/New_York');
  assert.deepEqual(plain(f.store.getSnapshot()),before,'A display alias never migrates stored data');
  view.ui.setLanguage('en');tree=view.render();assert.equal(text(timezoneNode(tree,'business-timezone-summary')),'New York');
 }
});

test('automatic timezone resolves a new unlinked company draft without registering it or contacting the backend',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:40.71,longitude:-74}});let remote=0;
 const view=timezoneStep(f,{unlinkedDraft:true,gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'America/New_York'}]},
  timezoneResolver:async()=>{remote++;throw Error('No registration');},timezoneAdapter:async()=>{remote++;throw Error('No remote write');}});
 view.render();await turn();view.render();await turn();view.render();await turn();
 assert.equal(f.store.getSnapshot().config.timezone,'America/New_York');assert.equal(remote,0);
 const restored=f.make();await restored.load();assert.equal(restored.getSnapshot().config.timezone,'America/New_York');
});

test('automatic timezone uses commercial coordinates, persists only the missing local zone and preserves another owner and all other data',async()=>{
 const shared=new Map(),a=dataFixture(owner,shared),b=dataFixture(other,shared);
 await a.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25},address:'Negocio en Tenerife'});
 await b.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'America/New_York'});
 const before=plain(a.store.getSnapshot()),points=[];
 const view=timezoneStep(a,{gpsAdapter:{async reverseGeocodeAsync(point){points.push(point);return[{timezone:'Atlantic/Canary'}];},requestForegroundPermissionsAsync(){throw Error('No new permission');},getCurrentPositionAsync(){throw Error('Owner may be travelling');}}});
 view.render();await turn();view.render();await turn();const tree=view.render();
 assert.equal(a.store.getSnapshot().config.timezone,'Atlantic/Canary');
 assert.equal(b.store.getSnapshot().config.timezone,'America/New_York');
 const after=plain(a.store.getSnapshot());delete after.config.timezone;assert.deepEqual(after.config,before.config);assert.deepEqual(after.bookings,before.bookings);assert.deepEqual(after.reservations,before.reservations);
 assert.deepEqual(plain(points),[{latitude:28.46,longitude:-16.25}]);
 assert.equal(text(timezoneNode(tree,'business-timezone-summary')),'Islas Canarias');
 assert.equal(timezoneNode(tree,'business-timezone-options'),undefined,'The usual form stays compact');
 const restored=a.make();await restored.load();assert.equal(restored.getSnapshot().config.timezone,'Atlantic/Canary');
});

test('automatic timezone never overwrites a saved zone, even for a travelling owner or a conflicting business location',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'Europe/Madrid',coordinates:{latitude:34.05,longitude:-118.24}});
 const before=plain(f.store.getSnapshot());const view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'America/Los_Angeles'}]}});
 view.render();await turn();view.render();await turn();const tree=view.render();
 assert.deepEqual(plain(f.store.getSnapshot()),before);
 assert.match(text(timezoneNode(tree,'business-timezone-detected')),/La ubicación indica Los Angeles/);
 timezoneNode(tree,'business-timezone-selector').props.onPress();const options=view.render();
 assert.ok(timezoneNode(options,'business-timezone-option-America/Los_Angeles'),'A controlled manual correction can use the detected IANA zone');
});

test('automatic timezone keeps device zone provisional without commercial location and offers the existing manual fallback on lookup failure',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria'});const view=timezoneStep(f);view.render();await turn();view.render();await turn();let tree=view.render();
 assert.equal(f.store.getSnapshot().config.timezone,undefined);assert.ok(text(timezoneNode(tree,'business-timezone-summary')).length>0);
 await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:40.42,longitude:-3.7}});tree=view.render();await turn();view.render();await turn();tree=view.render();
 assert.equal(f.store.getSnapshot().config.timezone,undefined);
 timezoneNode(tree,'business-timezone-selector').props.onPress();tree=view.render();timezoneNode(tree,'business-timezone-option-Europe/Madrid').props.onPress();await turn();
 assert.equal(f.store.getSnapshot().config.timezone,'Europe/Madrid');
});

test('automatic timezone requires explicit review for legacy appointments and never rewrites their date or DST instants',async()=>{
 const f=dataFixture();await f.store.saveFloorPlan(floor(f.store));await f.store.saveReservations(f.store.planId,[reservation(f.store)]);
 await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25}});const before=plain(f.store.getSnapshot());
 const view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'Atlantic/Canary'}]}});
 view.render();await turn();view.render();await turn();const tree=view.render();
 assert.deepEqual(plain(f.store.getSnapshot()),before);assert.equal(before.config.timezone,undefined);
 assert.equal(timezoneNode(tree,'business-timezone-detected'),undefined);
 timezoneNode(tree,'business-timezone-selector').props.onPress();timezoneNode(view.render(),'business-timezone-option-Atlantic/Canary').props.onPress();await turn();
 assert.equal(f.store.getSnapshot().config.timezone,'Atlantic/Canary');assert.deepEqual(plain(f.store.getSnapshot().bookings),before.bookings);assert.deepEqual(plain(f.store.getSnapshot().reservations),before.reservations);
});

test('automatic timezone discards a late commercial lookup after manual choice, location edit or unmount',async()=>{
 for(const mode of ['manual','location','unmount']){
  const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25}});let resolve;
  const pending=new Promise(yes=>{resolve=yes;});const view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:()=>pending}});let tree=view.render();
  if(mode==='manual'){timezoneNode(tree,'business-timezone-selector').props.onPress();timezoneNode(view.render(),'business-timezone-option-Europe/Madrid').props.onPress();await turn();}
  if(mode==='location'){await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:undefined,address:''});view.render();}
  if(mode==='unmount')view.ui.unmount(view.step.type);
  resolve([{timezone:'Atlantic/Canary'}]);await turn();
  if(mode!=='unmount'){view.render();await turn();view.render();}
  assert.equal(f.store.getSnapshot().config.timezone,mode==='manual'?'Europe/Madrid':undefined,mode);
 }
});

test('automatic timezone reports local persistence failure and revoked access without claiming a saved zone',async()=>{
 for(const revoked of [false,true]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:40.42,longitude:-3.7}});
  const view=timezoneStep(f,{gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'Europe/Madrid'}]}});
  if(revoked)f.authorize(false);else f.failWrites(true);
  view.render();await turn();view.render();await turn();const tree=view.render();
  assert.equal(f.store.getSnapshot().config.timezone,undefined);
  assert.ok(nodes(tree).some(n=>n.props?.accessibilityRole==='alert'&&text(n).length>0));
 }
});

test('automatic timezone cannot apply a pending result to a different business or account context',async()=>{
 const a=dataFixture(),b=dataFixture(other);
 await a.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25}});
 await b.store.updateConfig({sectorId:'belleza',subId:'peluqueria',timezone:'America/New_York',coordinates:{latitude:40.71,longitude:-74}});
 const originalStore=a.store;let resolve;const pending=new Promise(yes=>{resolve=yes;});
 const view=timezoneStep(a,{gpsAdapter:{reverseGeocodeAsync:point=>point.latitude===28.46?pending:Promise.resolve([{timezone:'America/New_York'}])}});
 view.render();a.store=b.store;view.render();resolve([{timezone:'Atlantic/Canary'}]);await turn();view.render();await turn();view.render();
 assert.equal(originalStore.getSnapshot().config.timezone,undefined);assert.equal(b.store.getSnapshot().config.timezone,'America/New_York');
});

test('automatic timezone preserves remote authority and shows actual backend errors without a local-success fallback',async()=>{
 for(const linked of [false,true]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'belleza',subId:'peluqueria',coordinates:{latitude:28.46,longitude:-16.25}});let writes=0;
  const view=timezoneStep(f,{liveMode:true,gpsAdapter:{reverseGeocodeAsync:async()=>[{timezone:'Atlantic/Canary'}]},
   timezoneResolver:async source=>{if(!linked)throw Error('Servidor no disponible');return{sourceId:source,businessId:owner,timezone:'Europe/Madrid',name:'Empresa vinculada'};},timezoneAdapter:async()=>{writes++;throw Error('No automatic remote change');}});
  view.render();await turn();view.render();await turn();const tree=view.render();
  assert.equal(writes,0);assert.equal(f.store.getSnapshot().config.timezone,linked?'Europe/Madrid':undefined);
  if(!linked)assert.ok(nodes(tree).some(n=>n.props?.accessibilityRole==='alert'&&/Servidor no disponible|No se pudo recuperar la zona horaria/.test(text(n))));
  else assert.match(text(timezoneNode(tree,'business-timezone-detected')),/La ubicación indica Islas Canarias/);
 }
});

test("Horarios and the existing calendar tools share one default-on business setting across reopening", async () => {
  const f = dataFixture();
  await f.store.updateConfig({sectorId:"belleza",subId:"peluqueria",timezone:"Europe/Madrid"});
  const ui = uiFixture(f,{reactCompiler:true});
  const {GoBusinessPreviewProvider:Provider} = ui.load("contexts/GoBusinessConfigContext.tsx");
  const {EmpresaConfigScreen:Config} = ui.load("components/empresa/EmpresaConfigScreen.tsx");
  const {GoReservasDemoScreen:Calendar} = ui.load("components/booking/GoReservasConfigScreen.tsx");
  const provider = () => ui.render(Provider,{children:"test"});
  const calendar = () => ui.render(Calendar,{onClose(){},hideFAB:true});
  provider(); await turn(); provider();
  const step = component(ui.render(Config,{onBack(){},startAtSteps:true,initialStep:2}),"StepHorario");
  const option = tree => component(tree,"BusinessWorkHoursSwitch").props.preference;
  const inSetup = () => option(ui.render(step.type,step.props));
  assert.equal(inSetup().value,true);
  assert.equal(inSetup().ready,true);
  button(calendar(),"view_mode_calendario").props.onPress();
  const gear = () => nodes(calendar()).filter(node=>node.props.accessibilityLabel==="Configuración de reservas");
  assert.equal(gear().length,1);
  gear()[0].props.onPress();
  assert.equal(option(calendar()).value,true);
  option(calendar()).setValue(false);
  provider();
  assert.equal(inSetup().value,false);
  await turn();
  const reopened = f.make();
  assert.equal(await reopened.preferences.getItem("go_business_calendar_work_hours"),"false");
  inSetup().setValue(true); provider();
  assert.equal(option(calendar()).value,true);
  await turn();
  assert.equal(await f.make().preferences.getItem("go_business_calendar_work_hours"),"true");
  assert.deepEqual(plain(f.store.getSnapshot().entries),[]);
  assert.equal(ui.calls.liveFloor,0);
  assert.equal(ui.calls.liveAgenda,0);
});


test("activity creates two independent restaurant drafts without New business or overwriting a salon", async () => {
  const f=dataFixture(), catalog=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});
  await catalog.load();await catalog.create("Negocio anterior");const old=catalog.getSelectedStore();await configuredSalon({store:old});const before=plain(old.getSnapshot());
  const ids=[];
  for(const name of ["Restaurante uno","Restaurante dos"]){
    const id=await catalog.createForActivity("restauracion","restaurante");ids.push(id);
    const store=catalog.getSelectedStore();assert.equal(store.getSnapshot().config.subId,"restaurante");assert.equal(store.getSnapshot().config.businessName,"");
    await store.updateConfig({businessName:name,address:"Dirección de prueba"});
    assert.equal(store.getSnapshot().config.isBusinessActive,false);
  }
  assert.notEqual(ids[0],ids[1]);assert.deepEqual(plain(old.getSnapshot()),before);
  const reopened=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await reopened.load();
  assert.equal(reopened.getSelectedId(),ids[1]);assert.ok(reopened.getCompanies().some(row=>row.id===ids[0]&&row.name==="Restaurante uno"));
  assert.equal(reopened.getStores().length,4); // Preserved compatibility document, salon, two restaurants.
});

test("direct activity creation rejects invalid activity, denied owner and failed writes without replacing the selected business",async()=>{
 const f=dataFixture();let allowed=true;const catalog=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>allowed,initialConfig:initial});await catalog.load();await catalog.create("Anterior");const id=catalog.getSelectedId(),before=plain(catalog.getSelectedStore().getSnapshot());
 await assert.rejects(()=>catalog.createForActivity("restauracion","inventada"),/compatible/);
 allowed=false;await assert.rejects(()=>catalog.createForActivity("restauracion","restaurante"),/autorizado/);allowed=true;
 f.failWrites(true);await assert.rejects(()=>catalog.createForActivity("restauracion","restaurante"),/storage failure/);f.failWrites(false);
 assert.equal(catalog.getSelectedId(),id);assert.deepEqual(plain(catalog.getSelectedStore().getSnapshot()),before);
});

test("ADMIN discovery shows incomplete restaurant requirements while writes and normal discovery remain blocked",async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:"Restaurante pendiente",sectorId:"restauracion",subId:"restaurante"});
 const ordinary=bookingRepositoryModule.createDemoBookingRepository(f.store),admin=bookingRepositoryModule.createDemoBookingRepository(f.store,{includeIncomplete:true});
 assert.equal((await ordinary.getActiveBusinesses()).length,0);
 const [business]=await admin.searchBusinesses("restaurante");assert.equal(business.id,f.store.businessId);assert.equal(business.bookingActive,false);assert.ok(business.setupMissingSteps.includes(6));
 assert.equal((await admin.getAllSlots(f.store.businessId,"invalid","2030-01-07")).length,0);
 await assert.rejects(()=>admin.createHold({businessId:f.store.businessId,bookableItemId:"invalid",customerId:owner,startDatetime:"2030-01-07T10:00:00",endDatetime:"2030-01-07T11:30:00",unitsReserved:1,peopleCount:1}),/Completa/);
 assert.equal(f.store.getSnapshot().bookings.length,0);
});

test("the existing restaurant booking engine persists one reservation in the same company's floor and calendar",async()=>{
 const f=dataFixture(),catalog=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await catalog.load();await catalog.create("Anterior");const old=catalog.getSelectedStore(),before=plain(old.getSnapshot());
 const id=await catalog.createForActivity("restauracion","restaurante"),store=catalog.getSelectedStore();
 await store.updateConfig({businessName:"Restaurante prueba",address:"Dirección sintética",completedSteps:[0,1,2,3,4,5,6,7],plantillaItems:[{id:"mesas",label:"Mesas",count:1,staffNames:[]}]});
 await store.saveFloorPlan({...floor(store),elements:[{...floor(store).elements[0],type:"mesa",label:"Mesa 1",capacity:4}]});
 const repo=bookingRepositoryModule.createDemoCatalogBookingRepository(catalog,{includeIncomplete:true});const business=(await repo.getActiveBusinesses()).find(b=>b.id===store.businessId);assert.ok(business);assert.equal(business.bookingActive,true);
 const [service]=await repo.getBookableItems(store.businessId),slots=await repo.getAllSlots(store.businessId,service.id,"2030-01-07");const slot=slots.find(value=>value.status==="available")??slots[0];assert.ok(slot,"Existing restaurant resources must produce availability");
 const four=(await repo.getAllSlots(store.businessId,service.id,"2030-01-07",undefined,[service.id],4)).find(s=>s.startDatetime===slot.startDatetime);
 const five=(await repo.getAllSlots(store.businessId,service.id,"2030-01-07",undefined,[service.id],5)).find(s=>s.startDatetime===slot.startDatetime);
 assert.equal(four.isAvailable,true);assert.equal(five.isAvailable,false);
 const hold=await repo.createHold({businessId:store.businessId,bookableItemId:service.id,customerId:owner,startDatetime:slot.startDatetime,endDatetime:slot.endDatetime,unitsReserved:1,peopleCount:1});assert.equal(hold.ok,true);
 const result=await repo.claimSlot({...hold.booking,status:"CONFIRMED",holdExpiresAt:undefined});assert.equal(result.ok,true);
 assert.equal((await repo.claimSlot({...result.booking,status:"CONFIRMED",holdExpiresAt:undefined})).ok,true);
 const saved=await catalog.getSelectedStore().load();assert.equal(saved.bookings.length,1);assert.equal(saved.reservations.length,1);assert.equal(saved.entries.length,1);assert.equal(saved.bookings[0].businessId,store.businessId);assert.equal(saved.plan.businessId,store.businessId);
 await catalog.select(id);assert.equal(catalog.getSelectedStore().getSnapshot().bookings[0].id,result.booking.id);assert.deepEqual(plain(old.getSnapshot()),before);
 assert.ok(f.writes.every(key=>key.startsWith("go_owner_business_demo_v1:")),"No real business or reservation storage");
});

test("the existing activity callback creates a draft once and enters the same wizard",async()=>{
 const f=dataFixture();f.catalog=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await f.catalog.load();f.store=f.catalog.getSelectedStore();
 let opened=0;const ui=uiFixture(f,{realActivity:true}),Screen=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
 const render=()=>ui.render(Screen,{onBack(){},onActivityCreated(){opened++;}});let activity=component(render(),"Step0Actividad");assert.equal(typeof activity.props.onSelectActivity,"function");
 const sector=ui.load("data/goSectorData.ts").SECTORS.find(row=>row.id==="restauracion");
 const choices=ui.render(activity.type,{...activity.props,sector});
 button(choices,"Restaurante").props.onPress();button(choices,"Restaurante").props.onPress();await turn();
 assert.equal(opened,1);assert.equal(f.catalog.getCompanies().filter(row=>!row.placeholder).length,1);assert.equal(f.catalog.getSelectedStore().getSnapshot().config.subId,"restaurante");
 assert.ok(component(render(),"StepNombre"));assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveAgenda,0);
});


test("ADMIN can select the same incomplete restaurant and sees missing setup without creating a reservation",async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:"Restaurante pendiente",sectorId:"restauracion",subId:"restaurante"});
 const repo=bookingRepositoryModule.createDemoBookingRepository(f.store,{includeIncomplete:true});
 const ui=uiFixture(f,{adminView:true}),Overlay=ui.load("components/booking/BookingSearchOverlay.tsx").BookingSearchOverlay;
 const props={visible:true,demoRepository:repo,initialBusinessId:f.store.businessId,onClose(){}};
 ui.render(Overlay,props);await turn();let tree=ui.render(Overlay,props);
 const choice=button(tree,"Restaurante pendiente");assert.ok(choice,"Incomplete restaurant remains selectable in Recents");choice.props.onPress();
 assert.ok(ui.alerts.some(args=>String(args[1]).includes("Mesas / recursos")));assert.equal(f.store.getSnapshot().bookings.length,0);assert.equal(ui.calls.external,0);
 const index=source("app/index.tsx"),binding=index.slice(index.indexOf("const demoBookingRepository ="),index.indexOf("const [demoCustomerCalendarSelected"));
 assert.match(binding,/goView.view === "ADMIN"/);assert.match(binding,/adminAccess.isOwner && !adminAccess.checking && ownerDemo.loaded/);assert.match(binding,/includeIncomplete:goView.view === "ADMIN"/);
});


async function existingTwoSalonDirectory() {
 const f=dataFixture();f.catalog=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await f.catalog.load();
 const salons=[];
 for(const name of ["PELUQUERÍA MARIA","PELUQUERÍA ROSA"]){const id=await f.catalog.create(name);const store=f.catalog.getSelectedStore();await configuredSalon({store});await store.updateConfig({businessName:name});salons.push({id,store,snapshot:plain(store.getSnapshot())});}
 f.store=f.catalog.getSelectedStore();return {f,salons};
}

test("GO IA recommends María and Rosa by activity and confirms through the isolated DEMO booking and calendar", async () => {
 const {f,salons}=await existingTwoSalonDirectory();
 const repo=bookingRepositoryModule.createDemoCatalogBookingRepository(f.catalog,{now:()=>Date.parse("2030-01-06T08:00:00")});
 const api={...loadPure("../../lib/api-zod/src/booking-assistant.ts",{zod:require("zod")}),...loadPure("../../lib/api-zod/src/module-publication.ts")};
 const {suggestDemoBookings,demoBookingSpeech}=loadPure("lib/centralDemoBookings.ts",{
   "@workspace/api-zod":api,"@/data/goSearchAliases":loadPure("data/goSearchAliases.ts"),"./time":{formatISODate:()=>"2030-01-06"},
 });
 const query="Recomiéndame una peluquería para mañana";
 const signal=new AbortController().signal;
 const results=await suggestDemoBookings(repo,query,activity=>activity==="peluqueria",signal);
 assert.deepEqual(plain(results.suggestions.map(s=>s.business)),["PELUQUERÍA MARIA","PELUQUERÍA ROSA"]);
 const reading=demoBookingSpeech(results.answer,results.suggestions);
 for(const suggestion of results.suggestions)assert.ok(reading.includes(`${suggestion.business}. ${suggestion.service}, a las ${suggestion.startsAt.slice(11,16)}`));
 assert.equal((await repo.getMyBookings()).length,0);
 assert.equal((await suggestDemoBookings(repo,query,()=>false,signal)).suggestions.length,0);
 const [maria,rosa]=results.suggestions;
 assert.equal(rosa.dateISO,"2030-01-07");
 const [staff]=await repo.getStaff(rosa.businessId);
 const ui=uiFixture(f,{reactCompiler:true,bookingToday:"2030-01-06T00:00:00"});
 const Overlay=ui.load("components/booking/BookingSearchOverlay.tsx").BookingSearchOverlay;
 const calendar=[];
 const props={visible:true,demoRepository:repo,initialBusinessId:rosa.businessId,initialDateISO:rosa.dateISO,
   initialDemoServiceId:rosa.serviceId,onClose(){},onDemoGoToBooking:(...args)=>calendar.push(args)};
 const render=()=>ui.render(Overlay,props);
 render();await turn();render();await turn();let tree=render();
 const complements=component(tree,"CatalogComplementSelector");
 ui.render(complements.type,complements.props);await turn();tree=render();
 button(tree,"save").props.onPress();tree=render();
 button(tree,staff.name).props.onPress();render();await turn();tree=render();
 assert.equal(nodes(tree).find(n=>n.props.testID===`booking-date-${rosa.dateISO}`).props.accessibilityState.selected,true);
 await button(tree,rosa.startsAt.slice(11,16)).props.onPress();await turn();tree=render();
 assert.equal(repo.getCustomerEntries().length,0);
 const confirm=button(tree,"BIZ_CONFIRM_BOOKING_BTN").props.onPress;
 await Promise.all([confirm(),confirm()]);tree=render();
 assert.ok(text(tree).includes("BIZ_BOOKING_CONFIRMED"));
 assert.equal(repo.getCustomerEntries().length,1);
 assert.equal((await repo.getMyBookings())[0].staffId,staff.id);
 button(tree,"biz_ok_view_calendar").props.onPress();assert.equal(calendar[0][0],rosa.dateISO);
 assert.equal(ui.calls.external,0);
 assert.equal(salons.find(s=>s.store.businessId===maria.businessId).store.getSnapshot().reservations.length,0);
 assert.equal(salons.find(s=>s.store.businessId===rosa.businessId).store.getSnapshot().reservations.length,1);
});

test("card 01 navigation: EMPRESA with Maria and Rosa exposes activity creation, opens the wizard, lists the restaurant and ADMIN finds it through Restauracion/Restaurante",async()=>{
 const {f,salons}=await existingTwoSalonDirectory();
 const ui=uiFixture(f,{realActivity:true,realCompanyManager:true,reactCompiler:true});
 const Provider=ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider,Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel,Config=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
 let route="home";const props=()=>({visible:true,previewReadOnly:true,onClose(){},initialModulo:route==="configuration"?"empresa_config":route==="reservations"?"reservas_config":"home",initialCompaniesOpen:route==="companies",onDemoNavigate:value=>{route=value;}});
 const panel=()=>{ui.render(Provider);return ui.render(Panel,props());};panel();await turn();let tree=panel();
 assert.ok(button(tree,"biz_panel_configuration"));assert.ok(button(tree,"biz_panel_daily"));
 const creation=nodes(tree).find(node=>node.props.testID==="empresa-create-by-activity");assert.ok(creation,"A visible home action is required, not just an internal catalogue method");assert.equal(creation.props.accessibilityLabel,"Crear negocio por actividad");
 creation.props.onPress();tree=panel();const wizard=component(tree,"EmpresaConfigScreen");assert.ok(wizard);assert.equal(wizard.props.startAtSteps,false);assert.equal(route,"configuration");
 let page=ui.render(Config,wizard.props);assert.equal(text(nodes(page).find(node=>node.props.testID==="config-business-name")),"Crear negocio por actividad");
 let activity=component(page,"Step0Actividad");let selection=ui.render(activity.type,activity.props);button(selection,"Restauración").props.onPress();page=ui.render(Config,wizard.props);activity=component(page,"Step0Actividad");selection=ui.render(activity.type,activity.props);
 for(const salon of salons)assert.deepEqual(plain(salon.store.getSnapshot()),salon.snapshot,"Opening/browsing activity must not edit either salon");
 button(selection,"Restaurante").props.onPress();await turn();
 const restaurantId=f.catalog.getSelectedId();assert.ok(!salons.some(s=>s.id===restaurantId));f.store=f.catalog.getSelectedStore();
 // The Landing uses the selected company ID as a key: exercise that actual remount contract.
 ui.unmount(Panel);ui.unmount(Config);tree=panel();await turn();tree=panel();const newWizard=component(tree,"EmpresaConfigScreen");assert.ok(newWizard);assert.equal(newWizard.props.startAtSteps,true);assert.ok(newWizard.props.key.includes(f.store.businessId));
 page=ui.render(Config,newWizard.props);let name=component(page,"StepNombre");assert.ok(name);let field=ui.render(name.type,name.props);const input=nodes(field).find(node=>node.type==="TextInput");input.props.onChangeText("RESTAURANTE PRUEBA 01");field=ui.render(name.type,name.props);nodes(field).find(node=>node.type==="TextInput").props.onBlur?.();await turn();
 ui.render(Provider);page=ui.render(Config,newWizard.props);button(page,"biz_next").props.onPress();await turn();ui.render(Provider);page=ui.render(Config,newWizard.props);assert.ok(component(page,"StepUbicacion"));
 nodes(page).find(node=>node.props.testID==="config-company-list").props.onPress();await turn();tree=panel();assert.equal(route,"companies");
 const manager=component(tree,"DemoCompanyManager");assert.ok(manager);const directory=ui.render(manager.type,manager.props);for(const label of ["PELUQUERÍA MARIA","PELUQUERÍA ROSA","RESTAURANTE PRUEBA 01"])assert.ok(text(directory).includes(label),label);
 const reopened=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule}).createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await reopened.load();assert.equal(reopened.getSelectedId(),restaurantId);assert.ok(reopened.getCompanies().some(row=>row.id===restaurantId&&row.name==="RESTAURANTE PRUEBA 01"));
 const repo=bookingRepositoryModule.createDemoCatalogBookingRepository(reopened,{includeIncomplete:true});const admin=uiFixture(f,{businessPreview:false,adminView:true});const Overlay=admin.load("components/booking/BookingSearchOverlay.tsx").BookingSearchOverlay;const bookingProps={visible:true,demoRepository:repo,onClose(){}};
 admin.render(Overlay,bookingProps);await turn();let booking=admin.render(Overlay,bookingProps);button(booking,"Restauración").props.onPress();booking=admin.render(Overlay,bookingProps);nodes(booking).find(node=>node.props.testID==="booking-subcategory-restaurante").props.onPress();admin.render(Overlay,bookingProps);await admin.flushSearchTimers();await turn();booking=admin.render(Overlay,bookingProps);
 const result=nodes(booking).find(node=>node.props.testID==="booking-business-"+f.store.businessId);assert.ok(result,"The real subcategory search must show the newly saved restaurant");assert.ok(text(result).includes("RESTAURANTE PRUEBA 01"));const requirements=nodes(result).find(node=>node.props.testID==="booking-business-requirements-"+f.store.businessId);assert.ok(requirements);assert.ok(text(requirements).includes("Mesas / recursos"));
 result.props.onPress();assert.ok(admin.alerts.some(args=>String(args[1]).includes("Mesas / recursos")));assert.equal(f.store.getSnapshot().bookings.length,0);
 for(const salon of salons)assert.deepEqual(plain(salon.store.getSnapshot()),salon.snapshot);
 assert.equal(ui.calls.external,0);assert.equal(admin.calls.external,0);assert.equal(ui.calls.liveAgenda,0);assert.equal(admin.calls.liveAgenda,0);
});

test("card 01: opening activity creation then cancelling keeps both existing salons and their selection unchanged",async()=>{
 const {f,salons}=await existingTwoSalonDirectory(),selected=f.catalog.getSelectedId();const ui=uiFixture(f,{realActivity:true,reactCompiler:true}),Provider=ui.load("contexts/GoBusinessConfigContext.tsx").GoBusinessPreviewProvider,Panel=ui.load("components/empresa/EmpresaPanel.tsx").EmpresaPanel,Config=ui.load("components/empresa/EmpresaConfigScreen.tsx").EmpresaConfigScreen;
 const props={visible:true,previewReadOnly:true,onClose(){}};const render=()=>{ui.render(Provider);return ui.render(Panel,props);};render();await turn();let tree=render();nodes(tree).find(node=>node.props.testID==="empresa-create-by-activity").props.onPress();tree=render();const wizard=component(tree,"EmpresaConfigScreen");ui.render(Config,wizard.props);wizard.props.goPrevRef.current();tree=render();assert.ok(nodes(tree).some(node=>node.props.testID==="empresa-create-by-activity"));
 assert.equal(f.catalog.getSelectedId(),selected);assert.equal(f.catalog.getCompanies().filter(row=>!row.placeholder).length,2);for(const salon of salons)assert.deepEqual(plain(salon.store.getSnapshot()),salon.snapshot);
});


test("field validation names every existing requirement and keeps optional contacts optional across activities",async()=>{
 const messages=loadPure("data/businessSetupValidation.ts");
 for(const [sectorId,subId] of [["restauracion","restaurante"],["belleza","peluqueria"],["deporte","padel"]]){
  const f=dataFixture();await f.store.updateConfig({sectorId,subId,businessName:"Negocio",address:"",coordinates:undefined,phone:"",mobile:"",whatsapp:""});
  const ui=configurationUI(f,1);ui.enterStep("StepUbicacion");let tree=ui.render();nodes(tree).find(n=>n.type==="ScrollView"&&n.props.onScroll).props.onScroll({nativeEvent:{contentOffset:{y:100}}});
  tree=ui.render();assert.equal(button(tree,"biz_next").props.disabled,false);button(tree,"biz_next").props.onPress();await turn();
  assert.ok(component(ui.render(),"StepUbicacion"));assert.equal(ui.alerts.at(-1)[1],"Cumplimenta la ubicación antes de continuar.");
  assert.ok(!f.store.getSnapshot().config.completedSteps.includes(1));
  await f.store.updateConfig({address:"Ubicación manual"});tree=ui.render();button(tree,"biz_next").props.onPress();await turn();assert.ok(component(ui.render(),"StepHorario"));
  const valid=storeModule.getBusinessDemoSetupState(f.store.getSnapshot().config);assert.deepEqual(plain(valid.missingFields[1]),[]);
 }
 const cfg={...initial,businessId:"demo_business_check",sectorId:null,subId:null,businessName:"",services:[{name:"",duration:0,price:-1,capacity:0}],activeDays:[],completedSteps:[]};
 const result=storeModule.getBusinessDemoSetupState(cfg,null);
 assert.deepEqual(plain(result.missingFields[0]),["businessName","sector","activity"]);
 assert.deepEqual(plain(result.missingFields[3]),["serviceName:1","serviceDuration:1","servicePrice:1","serviceCapacity:1"]);
 const es=messages.businessSetupValidationMessage(result.missingFields[3],"es"),en=messages.businessSetupValidationMessage(result.missingFields[3],"en");
 for(const field of ["Nombre","Duración","Precio","Capacidad"])assert.ok(es.includes(field));for(const field of ["name","duration","price","capacity"])assert.ok(en.includes(field));
});

test("wizard progress preserves legacy IDs while counting only the activity's applicable floor-plan step",()=>{
 const base={...initial,businessId:"demo_business_flow",businessName:"Negocio de prueba",address:"Dirección de prueba",activeDays:[1],openFrom:"09:00",openTo:"17:00",
  services:[{name:"Servicio de prueba",duration:30,price:0,capacity:1}],plantillaItems:[{id:"resource",label:"Puesto",count:1}],
  paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,completedSteps:[0,1,2,3,4,5,7]};
 const home=storeModule.getBusinessDemoSetupState({...base,sectorId:"hogar",subId:"fontanero"},null);
 assert.deepEqual(plain(home.stepOrder),[0,1,2,3,4,5,7]);assert.equal(home.total,7);assert.equal(home.completed,7);assert.equal(home.ready,true);assert.equal(home.steps[6],true);
 const restaurantConfig={...base,sectorId:"restauracion",subId:"restaurante",completedSteps:[0,1,2,3,4,6,7]};
 const restaurantPlan={id:"plan",businessId:restaurantConfig.businessId,elements:[{id:"table",type:"mesa",label:"Mesa",capacity:2,x:0,y:0,width:60,height:60,status:"disponible",reservable:true}],updatedAt:1};
 const restaurant=storeModule.getBusinessDemoSetupState(restaurantConfig,restaurantPlan);
 assert.deepEqual(plain(restaurant.stepOrder),[0,1,2,3,4,6,5,7]);assert.equal(restaurant.total,8);assert.equal(restaurant.nextStep,5);assert.equal(restaurant.nextStepPosition,6);assert.equal(restaurant.ready,false);
 const missingPlan=storeModule.getBusinessDemoSetupState({...restaurantConfig,completedSteps:[0,1,2,3,4,5,7]},null);
 assert.equal(missingPlan.nextStep,6);assert.equal(missingPlan.nextStepPosition,5);assert.equal(missingPlan.missingFields[6][0],"floorPlan");
});

test("location reports each invalid optional contact plus missing location without requiring blank contacts",async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:"Restaurante",sectorId:"restauracion",subId:"restaurante",address:"",countryCode:"ES",phone:"abc",mobile:"123",whatsapp:"xyz"});
 const ui=configurationUI(f,1);ui.enterStep("StepUbicacion");button(ui.render(),"biz_next").props.onPress();await turn();
 const message=ui.alerts.at(-1)[1];for(const field of ["Ubicación","Teléfono fijo","Móvil","WhatsApp"])assert.ok(message.includes(field));
 assert.ok(component(ui.render(),"StepUbicacion"));assert.ok(!f.store.getSnapshot().config.completedSteps.includes(1));
});

test("restaurant spaces: icon-only Add reports required name, restored zones and quantities survive Next, Back and reopening without editing salons",async()=>{
 const {f,salons}=await existingTwoSalonDirectory();await f.catalog.createForActivity("restauracion","restaurante");f.store=f.catalog.getSelectedStore();
 const bar={id:"bar-kept",label:"Barra",emoji:"🍺",count:1,staffNames:[""],staffServices:[[]]};await f.store.updateConfig({businessName:"Restaurante",plantillaItems:[bar]});
 const savedBar=plain(f.store.getSnapshot().config.plantillaItems[0]);const beforeOther=salons.map(s=>plain(s.store.getSnapshot()));const ui=configurationUI(f,4),{step,page}=ui.enterStep("StepEspacios");
 const addButton=()=>nodes(page()).find(n=>n.props.testID==="add-space-confirm");
 button(page(),"Añadir").props.onPress();let tree=page();button(tree,"🌿").props.onPress();tree=page();addButton().props.onPress();await turn();
 tree=page();assert.ok(text(nodes(tree).find(n=>n.props.testID==="new-space-error")).includes("Escribe el nombre"));assert.deepEqual(plain(f.store.getSnapshot().config.plantillaItems),[savedBar]);
 for(const [name,emoji] of [["Terraza","🌿"],["Mesas interiores","🪑"],["Sala nueva","🪑"]]){
  if(!nodes(page()).some(n=>n.props.testID==="new-space-name"))button(page(),"Añadir").props.onPress();
  tree=page();button(tree,emoji).props.onPress();nodes(page()).find(n=>n.props.testID==="new-space-name").props.onChangeText(name);page();addButton().props.onPress();await turn();
  assert.ok(!nodes(page()).some(n=>n.props.testID==="new-space-name"));
 }
 const itemRow=label=>{const tree=page();const input=nodes(tree).find(n=>n.type==="TextInput"&&n.props.value===label);assert.ok(input);return nodes(tree).find(n=>n.props.testID?.startsWith("space-group-")&&nodes(n).includes(input));};
 const iconButton=(row,icon)=>nodes(row).find(n=>n.type==="TouchableOpacity"&&nodes(n).some(child=>child.props.name===icon));
 iconButton(itemRow("Mesas interiores"),"plus").props.onPress();await turn();assert.equal(f.store.getSnapshot().config.plantillaItems.find(i=>i.label==="Mesas interiores").count,2);
 iconButton(itemRow("Mesas interiores"),"minus").props.onPress();await turn();assert.equal(f.store.getSnapshot().config.plantillaItems.find(i=>i.label==="Mesas interiores").count,1);assert.equal(iconButton(itemRow("Mesas interiores"),"minus").props.disabled,true);
 iconButton(itemRow("Sala nueva"),"x").props.onPress();await turn();ui.alerts.at(-1)[2].find(b=>b.text==="Eliminar").onPress();await turn();assert.ok(!f.store.getSnapshot().config.plantillaItems.some(i=>i.label==="Sala nueva"));
 const saved=plain(f.store.getSnapshot().config.plantillaItems);button(ui.render(),"biz_next").props.onPress();await turn();assert.ok(component(ui.render(),"StepReservas"));
 ui.props.goPrevRef.current();await turn();assert.ok(component(ui.render(),"StepEspacios"));ui.unmount(step.type);await turn();
 const catalogAPI=loadPure("data/businessDemoCatalog.ts",{"./businessDemoStore":storeModule});const reopened=catalogAPI.createBusinessDemoCatalog({ownerUserId:owner,storage:f.storage,canUse:()=>true,initialConfig:initial});await reopened.load();
 assert.deepEqual(plain(reopened.getSelectedStore().getSnapshot().config.plantillaItems),saved);assert.deepEqual(plain(saved.find(i=>i.id==="bar-kept")),savedBar);
 for(const [index,salon]of salons.entries())assert.deepEqual(plain(salon.store.getSnapshot()),beforeOther[index]);assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveFloor,0);
});


async function resourceGroupsFixture(){
 const f=dataFixture();await f.store.updateConfig({businessName:"Restaurante sintético",sectorId:"restauracion",subId:"restaurante",address:"Dirección sintética",activeDays:[0,1,2,3,4,5,6],services:[{name:"Comida",duration:30,price:0}],plantillaItems:[{id:"tables",label:"Mesas interiores",emoji:"🍽️",elementType:"mesa",count:2},{id:"chairs",label:"Nombre personalizado mesa",emoji:"🪑",elementType:"silla",count:1},{id:"seats",label:"Nombre personalizado silla",emoji:"💺",elementType:"butaca",count:1}]});
 await f.store.reconcileProfessionalPlan();return f;
}

test("explicit table/chair/armchair types ignore custom names, persist and render identical physical glyphs in business and customer floors",async()=>{
 const f=await resourceGroupsFixture(),ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");
 const floorAPI=ui.load("data/floorPlan.ts"),sectorAPI=ui.load("data/goSectorData.ts");assert.equal(sectorAPI.initPlantillaItems("restaurante")[0].elementType,"mesa");assert.equal(sectorAPI.initPlantillaItems("teatro")[0].elementType,"butaca");
 for(const [id,type] of [["tables","mesa"],["chairs","silla"],["seats","butaca"]]){
  const row=nodes(page()).find(n=>n.props.testID==="space-group-"+id),icon=component(row,"PhysicalElementIcon");assert.equal(icon.props.type,type);
  const field=nodes(row).find(n=>n.type==="TextInput");field.props.onChangeText("Etiqueta que no determina el tipo "+id);await turn();
  const element=f.store.getSnapshot().plan.elements.find(e=>e.demoSpaceId.includes("_space_"+id+"_"));assert.equal(element.type,type);
 }
 const saved=plain(f.store.getSnapshot());const again=f.make();await again.load();assert.deepEqual(plain(again.getSnapshot()),saved);
 const floorUI=uiFixture({...f,store:again}),Floor=floorUI.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen,props={businessId:again.businessId,onClose(){},hideFAB:true};floorUI.render(Floor,props);await turn();
 for(const mode of ["editor","cliente"]){let tree=floorUI.render(Floor,props);if(mode==="cliente"){nodes(tree).find(n=>n.type==="TouchableOpacity"&&n.props.accessibilityLabel===localized.es.floor_client).props.onPress();tree=floorUI.render(Floor,props);}
  const cards=nodes(tree).filter(n=>n.type?.name==="FloorElementView");assert.equal(cards.length,4);
  for(const card of cards){const visual=floorUI.render(card.type,card.props),glyph=component(visual,"PhysicalElementIcon");assert.ok(glyph);assert.equal(glyph.props.type,card.props.el.type);const rendered=floorUI.render(glyph.type,glyph.props);assert.equal(rendered.props.name,floorAPI.PHYSICAL_ELEMENT_ICONS[card.props.el.type]);}
 }
});

test("space removal confirms selected group, Cancel leaves data unchanged, and counter/delete touch zones remain separated on narrow and enlarged layouts",async()=>{
 for(const width of [320,390,430]){const f=await resourceGroupsFixture(),ui=configurationUI(f,4,{width,fontScale:1.6}),{page}=ui.enterStep("StepEspacios");const before=plain(f.store.getSnapshot());
  const row=nodes(page()).find(n=>n.props.testID==="space-group-tables"),counter=nodes(row).find(n=>n.props.testID==="space-counter-tables"),remove=nodes(row).find(n=>n.props.testID==="space-remove-tables");
  const style=Object.assign({},...counter.props.style);assert.ok(style.width>=78);assert.equal(row.children[0].props.style.flexGrow,1);assert.equal(row.children.at(-1).props.style.width,44);assert.equal(row.children.at(-1).props.style.marginLeft,8);assert.equal(style.justifyContent,"center");assert.equal(remove.props.hitSlop,undefined);
  assert.equal(Object.assign({},...row.props.style).columnGap+row.children.at(-1).props.style.marginLeft,16);
  await remove.props.onPress();await turn();let alert=ui.alerts.at(-1);assert.ok(alert[1].includes("grupo de mesas"));assert.ok(alert[1].includes("Mesas interiores"));assert.deepEqual(plain(alert[2].map(b=>b.text)),["Cancelar","Eliminar"]);assert.equal(alert[2][0].style,"cancel");assert.deepEqual(plain(f.store.getSnapshot()),before);
  await remove.props.onPress();await turn();alert=ui.alerts.at(-1);await alert[2].find(b=>b.text==="Eliminar").onPress();await turn();assert.ok(!f.store.getSnapshot().config.plantillaItems.some(i=>i.id==="tables"));
  assert.ok(f.store.getSnapshot().plan.elements.filter(e=>e.demoSpaceId.includes("_space_tables_")).every(e=>e.demoArchived));assert.equal(f.store.getSnapshot().plan.elements.length,before.plan.elements.length);
 }
});

test("active reservations block group removal and quantity reduction; confirmation is rechecked and cancelled history is retained",async()=>{
 const f=await resourceGroupsFixture(),ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios"),element=f.store.getSnapshot().plan.elements.find(e=>e.demoSpaceId.endsWith("_tables_1"));
 const remove=()=>nodes(page()).find(n=>n.props.testID==="space-remove-tables");await remove().props.onPress();await turn();const pending=ui.alerts.at(-1)[2].find(b=>b.text==="Eliminar");
 const booking={...reservation(f.store),elementId:element.id};await f.store.saveReservations(f.store.planId,[booking]);const before=plain(f.store.getSnapshot());
 await pending.onPress();await turn();assert.deepEqual(plain(f.store.getSnapshot()),before);assert.equal(ui.alerts.at(-1)[0],"Grupo protegido");
 await remove().props.onPress();await turn();assert.equal(ui.alerts.at(-1)[0],"Grupo protegido");assert.equal(ui.alerts.at(-1)[2],undefined);
 await assert.rejects(()=>f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>i.id==="tables"?{...i,count:1}:i)}),/reserva activa/);assert.deepEqual(plain(f.store.getSnapshot()),before);
 await f.store.saveReservations(f.store.planId,[{...booking,status:"cancelada"}]);const history=plain(f.store.getSnapshot().reservations);await remove().props.onPress();await turn();let alert=ui.alerts.at(-1);assert.ok(alert[1].includes("historial"));await alert[2].find(b=>b.text==="Eliminar").onPress();await turn();assert.deepEqual(plain(f.store.getSnapshot().reservations),history);assert.ok(f.store.getSnapshot().plan.elements.some(e=>e.id===element.id&&e.demoArchived));
});

test("legacy chairs keep ID, type, capacity, geometry and reservation history instead of being converted to restaurant tables",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"restauracion",subId:"restaurante",plantillaItems:[{id:"old",label:"Mesas",emoji:"🪑",count:1}]});
 const chair={...floor(f.store).elements[0],id:"legacy-chair",type:"silla",label:"Mesas 1",height:48,width:48,capacity:1};await f.store.saveFloorPlan({...floor(f.store),elements:[chair]});
 await f.store.saveReservations(f.store.planId,[{...reservation(f.store),elementId:"legacy-chair",status:"cancelada"}]);const history=plain(f.store.getSnapshot().reservations);const before=plain(f.store.getSnapshot().plan.elements.find(e=>e.id==="legacy-chair"));await f.store.updateConfig({businessName:"Nombre actualizado"});await f.store.reconcileProfessionalPlan();const actual=f.store.getSnapshot().plan.elements.find(e=>e.id==="legacy-chair");assert.deepEqual(plain(actual),before);assert.equal(actual.type,"silla");assert.equal(f.store.getSnapshot().plan.elements.length,1);assert.deepEqual(plain(f.store.getSnapshot().reservations),history);
});


test("the existing space form offers Table by default and adds real chair/armchair groups with independent names",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"restauracion",subId:"restaurante",plantillaItems:[]});const ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");
 for(const [type,label]of [["mesa","Nombre libre 1"],["silla","Mesa VIP"],["butaca","Silla VIP"]]){
  button(page(),"Añadir").props.onPress();let tree=page();assert.ok(nodes(tree).some(n=>n.props.testID==="space-type-mesa"));
  if(type==="mesa")assert.equal(nodes(tree).find(n=>n.props.testID==="space-type-mesa").props.accessibilityState.selected,true);
  nodes(tree).find(n=>n.props.testID==="space-type-"+type).props.onPress();nodes(page()).find(n=>n.props.testID==="new-space-name").props.onChangeText(label);nodes(page()).find(n=>n.props.testID==="add-space-confirm").props.onPress();await turn();
  const item=f.store.getSnapshot().config.plantillaItems.find(i=>i.label===label);assert.equal(item.elementType,type);assert.equal(item.count,1);
 }
 await f.store.reconcileProfessionalPlan();assert.deepEqual(plain(f.store.getSnapshot().plan.elements.map(e=>e.type)),["mesa","silla","butaca"]);
});


test("required space name adapts title and example, highlights empty/whitespace values and restores normal styling without changing the selected type",async()=>{
 for(const [sectorId,subId]of [["restauracion","restaurante"],["deportes","padel"]]){
  const f=dataFixture();await f.store.updateConfig({sectorId,subId,plantillaItems:[]});const ui=configurationUI(f,4),{page}=ui.enterStep("StepEspacios");button(page(),"Añadir").props.onPress();
  const field=()=>nodes(page()).find(n=>n.props.testID==="new-space-name"),style=()=>Object.assign({},...field().props.style);
  if(sectorId==="deportes"){assert.equal(field().props.accessibilityLabel,"Nombre del espacio. Obligatorio");assert.ok(field().props.placeholder.includes("Zona principal"));}
  for(const [type,title,example]of [["mesa","Nombre del grupo de mesas","Mesas de la sala"],["silla","Nombre del grupo de sillas","Sillas de la primera fila"],["butaca","Nombre del grupo de butacas","Butacas del patio"]]){
   nodes(page()).find(n=>n.props.testID==="space-type-"+type).props.onPress();assert.equal(field().props.accessibilityLabel,title+". Obligatorio");assert.equal(field().props.placeholder,"Ejemplo: "+example);assert.ok(text(nodes(page()).find(n=>n.props.testID==="new-space-name-title")).includes(title));
   assert.equal(style().backgroundColor,"#FFF4BF");assert.equal(style().color,"#000000");assert.ok(style().borderWidth>0);assert.ok(nodes(page()).some(n=>n.props.testID==="new-space-name-required"));
   field().props.onChangeText("   ");assert.equal(style().backgroundColor,"#FFF4BF");field().props.onChangeText("Nombre válido");assert.equal(style().backgroundColor,"#FFFFFF");assert.ok(!nodes(page()).some(n=>n.props.testID==="new-space-name-required"));field().props.onChangeText("");
  }
  for(const [emoji,title,example]of [["🌿","Nombre de la terraza","Terraza del jardín"],["🍺","Nombre de la barra","Barra principal"]]){button(page(),emoji).props.onPress();assert.equal(field().props.accessibilityLabel,title+". Obligatorio");assert.ok(field().props.placeholder.includes(example));}
  ui.setLanguage("en");assert.equal(field().props.accessibilityLabel,"Bar name. Required");assert.equal(field().props.placeholder,"Example: Main bar");assert.ok(field().props.accessibilityHint.includes("before pressing Add"));
  assert.equal(f.store.getSnapshot().config.plantillaItems.length,0,"Presentation and selection do not create data");
 }
});


test("space rows give ordinary words their available width, align all counters and adapt to measured widths and enlarged text",async()=>{
 for(const width of [320,390,430])for(const fontScale of [1,1.6]){
  const f=await resourceGroupsFixture(),ui=configurationUI(f,4,{width,fontScale}),{page}=ui.enterStep("StepEspacios");
  const rows=()=>nodes(page()).filter(n=>n.props.testID?.startsWith("space-group-"));let tree=rows();tree[0].props.onLayout({nativeEvent:{layout:{width:width-62}}});tree=rows();
  const counterWidths=tree.map(row=>Object.assign({},...nodes(row).find(n=>n.props.testID?.startsWith("space-counter-")).props.style).width);assert.equal(new Set(counterWidths).size,1);
  for(const row of tree){const style=Object.assign({},...row.props.style),label=row.children[0];assert.equal(label.props.style.flexGrow,1);assert.equal(row.children.at(-1).props.style.width,44);assert.equal(style.columnGap+row.children.at(-1).props.style.marginLeft,16);
   if(style.flexWrap==="wrap")assert.equal(label.props.style.flexBasis,"100%");else{const nameWidth=width-88-counterWidths[0]-44-16-8;assert.ok(nameWidth>width*.30-34,"Name gains real width over the old 30% column");}
  }
  const sectorAPI=ui.load("data/goSectorData.ts"),geometry=sectorAPI.spaceRowLayout([{label:"Terraza",count:2},{label:"Barra",count:12}],width-88,fontScale);
  const needed=34+7*14*.58*fontScale;assert.ok(geometry.stacked||geometry.usableNameWidth>=needed);
 }
});

const noFloorOverlaps=elements=>{for(let i=0;i<elements.length;i++)for(let j=i+1;j<elements.length;j++){const a=elements[i],b=elements[j];assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y, a.id+" overlaps "+b.id);}};
test("shared automatic floor packing balances new mixed resources, is deterministic and preserves all input geometry",()=>{
 for(const count of [2,4,9,25,50]){
  const input=Array.from({length:count},(_,i)=>({id:"new-"+i,x:0,y:0,width:i%3===0?104:88,height:i%3===0?76:88})),before=plain(input);
  const result=storeModule.layoutNewFloorElements(input);assert.deepEqual(plain(input),before);assert.deepEqual(plain(storeModule.layoutNewFloorElements(input)),plain(result));noFloorOverlaps(result);
  assert.ok(new Set(result.map(e=>e.x)).size>=2);if(count>=4)assert.ok(new Set(result.map(e=>e.y)).size>=2);
  const w=Math.max(...result.map(e=>e.x+e.width))-10,h=Math.max(...result.map(e=>e.y+e.height))-10;assert.ok(w/h>.45&&w/h<2.8);
 }
 const fixed=[{id:"custom",x:200,y:40,width:170,height:90},{id:"custom2",x:200,y:170,width:110,height:80}],before=plain(fixed),added=storeModule.layoutNewFloorElements([{id:"added",x:0,y:0,width:88,height:88}],fixed);assert.deepEqual(plain(fixed),before);noFloorOverlaps([...fixed,...added]);
});

test("table defaults scale by seating capacity, ignore labels, and automatic layout preserves owner-sized tables",()=>{
 const size=capacity=>storeModule.newFloorElementSize("mesa","Mesa",72,72,capacity);
 const two=size(2),four=size(4),six=size(6),eight=size(8),twelve=size(12);
 assert.ok(two.width<four.width&&four.width<six.width&&six.width<eight.width&&eight.width<twelve.width);
 assert.deepEqual(plain(size(2)),plain(storeModule.newFloorElementSize("mesa","VIP terraza",120,62,2)));
 assert.equal(four.width,four.height);assert.equal(two.width,two.height);
 const original=[
  {id:"two",type:"mesa",label:"Mesa 2",capacity:2,x:0,y:0,width:88,height:88,dimensionsCustomized:false,status:"disponible",reservable:true},
  {id:"four",type:"mesa",label:"Mesa 4",capacity:4,x:0,y:0,width:64,height:64,dimensionsCustomized:false,status:"disponible",reservable:true},
  {id:"custom",type:"mesa",label:"Mesa especial",capacity:2,x:0,y:0,width:150,height:92,dimensionsCustomized:true,status:"disponible",reservable:true},
 ];
 const plan=storeModule.arrangeAutomaticFloorPlan({id:"capacity-plan",businessId:"capacity-business",layout:{mode:"automatic"},elements:original,updatedAt:1},1.2);
 assert.equal(plan.elements.find(el=>el.id==="two").width,two.width);
 assert.equal(plan.elements.find(el=>el.id==="four").width,four.width);
 assert.deepEqual([plan.elements.find(el=>el.id==="custom").width,plan.elements.find(el=>el.id==="custom").height],[150,92]);
 noFloorOverlaps(plan.elements);
 const manual=storeModule.arrangeAutomaticFloorPlan({id:"manual-plan",businessId:"capacity-business",layout:{mode:"manual"},elements:original,updatedAt:1},1.2);
 assert.deepEqual(manual.elements.map(el=>[el.width,el.height]),original.map(el=>[el.width,el.height]));
});

test("restaurant table creation and automatic capacity changes use real capacity without changing IDs or reservations",()=>{
 const businessId="restaurant-capacity-test",group=(id,label,capacity)=>({id,label,emoji:"🍽️",elementType:"mesa",count:1,capacity,zone:"Interior"});
 const data={config:{businessId,sectorId:"restauracion",plantillaItems:[group("two-auto","Mesa pequeña",2),group("four","Mesa grande",4),group("two-custom","Mesa especial",2)]},
  plan:{id:"capacity-plan",businessId,layout:{mode:"automatic"},elements:[],updatedAt:1},bookings:[],reservations:[]};
 storeModule.reconcileBusinessDemoPhysicalPlan(data,true);
 let tables=data.plan.elements;const automaticTwo=tables.find(el=>el.demoSpaceId.endsWith("two-auto_0")),four=tables.find(el=>el.demoSpaceId.endsWith("four_0")),custom=tables.find(el=>el.demoSpaceId.endsWith("two-custom_0"));
 assert.ok(automaticTwo.width<four.width);assert.equal(four.width,storeModule.newFloorElementSize("mesa","Otro nombre",72,72,4).width);
 custom.width=148;custom.height=96;custom.dimensionsCustomized=true;
 const preservedId=automaticTwo.id,customId=custom.id;data.reservations=[{id:"reservation-kept",elementId:customId,status:"confirmada"}];
 data.config.plantillaItems[0].capacity=6;data.config.plantillaItems[2].capacity=6;
 storeModule.reconcileBusinessDemoPhysicalPlan(data,true);
 tables=storeModule.arrangeAutomaticFloorPlan(data.plan,1.25).elements;
 const resized=tables.find(el=>el.id===preservedId),preserved=tables.find(el=>el.id===customId);
 assert.equal(resized.capacity,6);assert.equal(resized.width,storeModule.newFloorElementSize("mesa","Mesa pequeña 1",72,72,6).width);
 assert.deepEqual([preserved.width,preserved.height],[148,96]);assert.equal(preserved.capacity,6);
 assert.deepEqual(data.reservations,[{id:"reservation-kept",elementId:customId,status:"confirmada"}]);
 assert.equal(new Set(tables.map(el=>el.id)).size,tables.length);noFloorOverlaps(tables);
});

test("a manually resized table keeps its size override through store reload and automatic arrangement",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"restauracion",subId:"restaurante",plantillaItems:[{id:"table-group",label:"Mesas interiores",emoji:"🍽️",elementType:"mesa",count:1,capacity:2}]});
 await f.store.reconcileProfessionalPlan();const plan=plain(f.store.getSnapshot().plan);plan.layout={mode:"automatic"};
 const table=plan.elements.find(el=>el.type==="mesa");table.width=150;table.height=92;table.dimensionsCustomized=true;
 await f.store.saveFloorPlan(plan);const reopened=f.make();await reopened.load();const saved=reopened.getSnapshot().plan;
 assert.deepEqual([saved.elements[0].width,saved.elements[0].height,saved.elements[0].dimensionsCustomized],[150,92,true]);
 const arranged=storeModule.arrangeAutomaticFloorPlan(saved);assert.deepEqual([arranged.elements[0].width,arranged.elements[0].height],[150,92]);
});

test("manual restaurant quantity fills horizontal gaps without moving saved tables; reload, capacities and types remain stable",async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:"restauracion",subId:"restaurante",plantillaItems:[{id:"table-group",label:"Mesas interiores",emoji:"🍽️",elementType:"mesa",count:1}]});await f.store.reconcileProfessionalPlan();await f.store.saveFloorPlan({...f.store.getSnapshot().plan,layout:{mode:"manual"}});
 for(let count=2;count<=12;count++){const old=plain(f.store.getSnapshot().plan.elements);await f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>({...i,count}))});const current=f.store.getSnapshot().plan.elements;for(const element of old)assert.deepEqual(plain(current.find(e=>e.id===element.id)),element);noFloorOverlaps(current);}
 const saved=plain(f.store.getSnapshot().plan);assert.equal(saved.elements.length,12);assert.ok(new Set(saved.elements.map(e=>e.x)).size>=2);assert.ok(saved.elements.every(e=>e.type==="mesa"&&e.capacity===4));
 const again=f.make();await again.load();assert.deepEqual(plain(again.getSnapshot().plan),saved);
});

test("floor viewport fit includes complete bounds at real portrait, landscape and split sizes; generated labels have no line truncation",async()=>{
 const f=await resourceGroupsFixture(),elements=f.store.getSnapshot().plan.elements,before=plain(elements);
 for(const [width,height]of [[320,280],[390,460],[430,600],[700,300],[210,500]]){const view=storeModule.floorViewportTransform(elements,width,height);for(const el of elements){assert.ok(el.x*view.scale+view.panX>=-0.01);assert.ok(el.y*view.scale+view.panY>=-0.01);assert.ok((el.x+el.width)*view.scale+view.panX<=width+.01);assert.ok((el.y+el.height)*view.scale+view.panY<=height+.01);}}
 assert.deepEqual(plain(elements),before);
 const ui=uiFixture(f),Floor=ui.load("components/booking/PlanoEmpresaScreen.tsx").PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);
 const viewport=nodes(tree).find(n=>n.props.testID==="floor-canvas-viewport");viewport.props.onLayout({nativeEvent:{layout:{width:320,height:320}}});tree=ui.render(Floor,props);
 for(const card of nodes(tree).filter(n=>n.type?.name==="FloorElementView")){const rendered=ui.render(card.type,card.props),label=nodes(rendered).find(n=>n.props.testID==="floor-element-label-"+card.props.el.id);assert.ok(label);assert.equal(text(label),card.props.el.label);assert.equal(label.props.numberOfLines,undefined);assert.equal(label.props.ellipsizeMode,undefined);const metric=storeModule.floorElementTextMetrics(card.props.el);assert.ok(metric.width<=card.props.el.width);assert.ok(metric.fontSize>0);}
});


test("recovering a reduced group keeps its saved coordinates and never overlaps later additions",async()=>{
 const f=await resourceGroupsFixture();await f.store.saveFloorPlan({...f.store.getSnapshot().plan,layout:{mode:'manual'}});const original=plain(f.store.getSnapshot().plan.elements);await f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>i.id==="tables"?{...i,count:1}:i)});
 await f.store.updateConfig({plantillaItems:[...f.store.getSnapshot().config.plantillaItems,{id:"extra-group",label:"Zona añadida",elementType:"mesa",emoji:"🍽️",count:2}]});
 await f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>i.id==="tables"?{...i,count:2}:i)});const visible=f.store.getSnapshot().plan.elements.filter(e=>!e.demoArchived);noFloorOverlaps(visible);
 for(const el of original){const actual=visible.find(e=>e.id===el.id);assert.ok(actual);for(const field of ["x","y","width","height","capacity","type"])assert.equal(actual[field],el[field]);}
});

test('floor navigation: all wizard steps keep their previous route and full-screen editor returns or exits independently',async()=>{
 const f=dataFixture();await configuredSalon(f);
 for(let step=0;step<8;step++){
  const ui=configurationUI(f,step);ui.props.startAtSteps=true;let tree=ui.render();const previous=text(nodes(tree).find(n=>n.props.testID==='config-step-heading'));
  ui.props.goPrevRef.current();tree=ui.render();
  if(step===0)assert.ok(component(tree,'Step0Actividad'));else assert.notEqual(text(nodes(tree).find(n=>n.props.testID==='config-step-heading')),previous);
 }
 const ui=configurationUI(f,6);let exits=0;Object.assign(ui.props,{startAtSteps:true,onExit:()=>exits++,navigationScreenKey:'empresa-demo',navigationButtonKey:'navigation',navigationHandedness:'left'});
 const open=async()=>{const step=component(ui.render(),'StepPlano');await step.props.onOpenEditor();const tree=ui.render(),floor=component(tree,'PlanoEmpresaScreen');assert.equal(component(tree,'OwnerContextModal').props.visible,true);return floor;};
 let editor=await open();assert.equal(editor.props.navigationScreenKey,'empresa-demo');assert.equal(editor.props.navigationButtonKey,'navigation');assert.equal(editor.props.navigationHandedness,'left');assert.equal(editor.props.showBackButton,true);
 editor.props.onBack();assert.equal(component(ui.render(),'OwnerContextModal').props.visible,false);assert.equal(exits,0);assert.ok(component(ui.render(),'StepPlano'));
 editor=await open();editor.props.onClose();assert.equal(component(ui.render(),'OwnerContextModal').props.visible,false);assert.equal(exits,1);
 editor=await open();editor.props.onNext();assert.equal(component(ui.render(),'OwnerContextModal').props.visible,false);assert.equal(exits,1);
 assert.equal(ui.calls.external,0);assert.equal(ui.calls.liveAgenda,0);
});

test('floor navigation: company panel forwards existing handedness, preference keys and container exit into the editor',async()=>{
 const f=dataFixture();await configuredSalon(f);
 for(const width of [320,390,430])for(const hand of ['left','right'])for(const previewReadOnly of [false,true]){
  const ui=uiFixture(f,{width}),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;let exited=0,previous=0;
  const props={visible:true,initialModulo:'empresa_config',previewReadOnly,handedness:hand,onClose:()=>exited++};ui.render(Panel,props);let tree=ui.render(Panel,props);
  const pair=component(tree,'GoNavigationFloating'),screen=component(tree,'EmpresaConfigScreen');assert.ok(pair&&screen);
  assert.equal(pair.props.handedness,hand);assert.equal(pair.props.vertical,true);assert.equal(pair.props.width,64);assert.equal(pair.props.height,136);
  assert.equal(pair.props.screenKey,previewReadOnly?'empresa-demo':'empresa');assert.equal(pair.props.buttonKey,previewReadOnly?'navigation':'main');
  assert.equal(screen.props.navigationScreenKey,pair.props.screenKey);assert.equal(screen.props.navigationButtonKey,pair.props.buttonKey);assert.equal(screen.props.navigationHandedness,hand);
  screen.props.goPrevRef.current=()=>previous++;nodes(pair).find(n=>n.props.level==='panel').props.onPress();assert.equal(previous,1);assert.equal(exited,0);
  screen.props.onExit();assert.equal(exited,1);
 }
});

async function existingRestaurantOrganizeFixture(){
 const f=dataFixture();await f.store.load();await f.store.updateConfig({businessName:'Go restaurante pruebas',sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'bars',label:'Barra',emoji:'🍺',elementType:'zona',count:2},{id:'tables',label:'Mesa',emoji:'🍽️',elementType:'mesa',count:8},{id:'terraces',label:'Terraza',emoji:'🌿',elementType:'zona',count:2}]});
 const plan=plain(await f.store.reconcileProfessionalPlan());plan.elements=plan.elements.map((element,index)=>({...element,x:20,y:index*220+20}));plan.backgroundImage='file://existing-local-background.jpg';plan.layout={mode:'manual'};await f.store.saveFloorPlan(plan);
 const table=plan.elements.find(e=>e.type==='mesa');await f.store.saveReservations(f.store.planId,[{...reservation(f.store),elementId:table.id}]);
 f.store=f.make();await f.store.load();return f;
}
const floorCards=tree=>nodes(tree).filter(n=>n.type?.name==='FloorElementView').map(n=>plain(n.props.el));
const floorOrganizeButton=tree=>nodes(tree).find(n=>n.props.testID==='floor-auto-organize');

test('existing restaurant auto-organize: saved 2 bars, 8 tables, 2 terraces remain vertical until confirmation; save/reopen preserves identities, bookings and other business',async()=>{
 const f=await existingRestaurantOrganizeFixture();const otherStore=storeModule.createBusinessDemoStore({ownerUserId:owner,companyId:'33333333-3333-4333-8333-333333333333',storage:f.storage,initialConfig:initial,canUse:()=>true});await otherStore.load();await otherStore.updateConfig({businessName:'Otra empresa intacta'});const otherBefore=plain(otherStore.getSnapshot());
 const before=plain(f.store.getSnapshot()),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);
 const original=floorCards(tree);assert.equal(original.length,12);assert.equal(original.filter(e=>e.label.startsWith('Barra')).length,2);assert.equal(original.filter(e=>e.type==='mesa').length,8);assert.equal(original.filter(e=>e.label.startsWith('Terraza')).length,2);assert.equal(new Set(original.map(e=>e.x)).size,1);assert.deepEqual(original,before.plan.elements);
 floorOrganizeButton(tree).props.onPress();const cancel=ui.alerts.at(-1)[2];assert.equal(cancel[0].style,'cancel');assert.deepEqual(floorCards(ui.render(Floor,props)),original);assert.deepEqual(plain(f.store.getSnapshot().plan),before.plan);
 floorOrganizeButton(tree).props.onPress();const confirm=ui.alerts.at(-1)[2][1];confirm.onPress();confirm.onPress();tree=ui.render(Floor,props);const arranged=floorCards(tree);noFloorOverlaps(arranged);
 assert.ok(new Set(arranged.map(e=>e.x)).size>=2);assert.ok(new Set(arranged.map(e=>e.y)).size>=2);assert.ok(Math.max(...arranged.map(e=>e.y+e.height))<Math.max(...original.map(e=>e.y+e.height))/2);
 const withoutPosition=e=>{const {x,y,...rest}=e;return rest;};assert.deepEqual(arranged.map(withoutPosition),original.map(withoutPosition));assert.deepEqual(plain(f.store.getSnapshot().plan),before.plan,'Only a draft until Save');
 await button(tree,'Guardar').props.onPress();await turn();tree=ui.render(Floor,props);const saved=plain(f.store.getSnapshot());assert.deepEqual(saved.plan.elements,arranged);assert.equal(saved.plan.backgroundImage,before.plan.backgroundImage);assert.deepEqual(saved.reservations,before.reservations);assert.deepEqual(saved.bookings,before.bookings);assert.deepEqual(plain(otherStore.getSnapshot()),otherBefore);
 const reopened=f.make();await reopened.load();assert.deepEqual(plain(reopened.getSnapshot().plan),saved.plan);assert.deepEqual(plain(reopened.getSnapshot().reservations),before.reservations);
 const row=nodes(tree).find(n=>n.props.testID==='floor-tools-scroll');assert.ok(!nodes(row).includes(floorOrganizeButton(tree)));assert.equal(floorOrganizeButton(tree).props.accessibilityRole,'button');assert.equal(ui.calls.external,0);
});

test('existing restaurant auto-organize: adapts to actual viewport, preserves archived resources and refuses a stale confirmation',async()=>{
 const f=await existingRestaurantOrganizeFixture(),archived={...f.store.getSnapshot().plan.elements[0],id:'archived-old-zone',demoSpaceId:undefined,demoArchived:true,reservable:false,x:600,y:200};await f.store.saveFloorPlan({...f.store.getSnapshot().plan,elements:[...f.store.getSnapshot().plan.elements,archived]});
 for(const [width,height]of [[320,420],[390,500],[430,600],[700,320]]){
  const ui=uiFixture(f,{width,height:844}),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);nodes(tree).find(n=>n.props.testID==='floor-canvas-viewport').props.onLayout({nativeEvent:{layout:{width,height}}});
  floorOrganizeButton(tree).props.onPress();const stale=ui.alerts.at(-1)[2][1];button(tree,'Cliente').props.onPress();tree=ui.render(Floor,props);const unchanged=floorCards(tree);assert.equal(floorOrganizeButton(tree),undefined);stale.onPress();assert.equal(ui.alerts.at(-1)[1],localized.es.floor_organize_changed);assert.deepEqual(floorCards(ui.render(Floor,props)),unchanged);
  button(tree,'Empresa').props.onPress();tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const arranged=floorCards(tree);assert.equal(arranged.length,12);noFloorOverlaps([...arranged,archived]);
  const view=storeModule.floorViewportTransform(arranged,width,height);for(const element of arranged){assert.ok(element.x*view.scale+view.panX>=0);assert.ok(element.y*view.scale+view.panY>=0);assert.ok((element.x+element.width)*view.scale+view.panX<=width);assert.ok((element.y+element.height)*view.scale+view.panY<=height);}
  await button(tree,'Guardar').props.onPress();await turn();assert.deepEqual(plain(f.store.getSnapshot().plan.elements.find(e=>e.id===archived.id)),plain(archived));
 }
});

test('existing restaurant auto-organize: failed save keeps the draft for retry and never changes reservations',async()=>{
 const f=await existingRestaurantOrganizeFixture(),before=plain(f.store.getSnapshot()),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const arranged=floorCards(tree);
 f.failWrites(true);assert.equal(await button(tree,'Guardar').props.onPress(),false);tree=ui.render(Floor,props);assert.equal(ui.alerts.at(-1)[0],localized.es.floor_plan_write_error);assert.deepEqual(floorCards(tree),arranged);assert.deepEqual(plain(f.store.getSnapshot().plan),before.plan);assert.deepEqual(plain(f.store.getSnapshot().reservations),before.reservations);assert.equal(button(tree,'Guardar').props.disabled,false);
 f.failWrites(false);assert.equal(await button(tree,'Guardar').props.onPress(),true);assert.deepEqual(plain(f.store.getSnapshot().plan.elements),arranged);
});

const engineRows=elements=>[...new Set(elements.map(e=>e.y))].sort((a,b)=>a-b).map(y=>elements.filter(e=>e.y===y));
test('floor engine: 2 bars, 7 tables, 2 terraces occupy grouped balanced rows at phone widths with unchanged resources',()=>{
 const input=[...Array.from({length:2},(_,i)=>({id:'b'+i,type:'zona',label:'Barra '+(i+1),x:20,y:i*180,width:150,height:110,capacity:20,status:'disponible',reservable:true})),...Array.from({length:7},(_,i)=>({id:'m'+i,type:'mesa',label:'Mesa '+(i+1),x:20,y:400+i*160,width:88,height:88,capacity:4,status:i===0?'reservado':'disponible',reservable:true})),...Array.from({length:2},(_,i)=>({id:'t'+i,type:'zona',label:'Terraza '+(i+1),x:20,y:1600+i*180,width:150,height:110,capacity:20,status:'disponible',reservable:true}))];
 const original=plain(input);for(const width of [320,390,430]){const plan=storeModule.arrangeAutomaticFloorPlan({id:'existing',businessId:'test',elements:input,updatedAt:1},storeModule.floorLayoutAspect(width,560)),els=plan.elements;
 noFloorOverlaps(els);assert.deepEqual(plain(input),original);assert.equal(els[0].y,els[1].y);assert.equal(els[9].y,els[10].y);assert.deepEqual(engineRows(els.filter(e=>e.type==='mesa')).map(row=>row.length),[4,3]);
 for(let i=0;i<els.length;i++){const {x,y,...rest}=els[i],{x:oldX,y:oldY,...oldRest}=original[i];assert.deepEqual(plain(rest),oldRest);}
 const view=storeModule.floorViewportTransform(els,width,560);const span=(Math.max(...els.map(e=>e.x+e.width))-Math.min(...els.map(e=>e.x)))*view.scale;assert.ok(span>=width*.93);assert.ok(88*view.scale>=60);
 }
});
test('floor engine: generated restaurant reflows 8 to 7 to 9 tables, survives reload and preserves archived identities and reservations',async()=>{
 const f=await existingRestaurantOrganizeFixture();let p=plain(f.store.getSnapshot().plan);delete p.backgroundImage;await f.store.saveFloorPlan(storeModule.arrangeAutomaticFloorPlan(p));const reserved=plain(f.store.getSnapshot().reservations),identities=new Map(f.store.getSnapshot().plan.elements.map(e=>[e.id,{capacity:e.capacity,type:e.type}]));
 for(const count of [7,9,8]){await f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>i.id==='tables'?{...i,count}:i)});const plan=f.store.getSnapshot().plan,visible=storeModule.visibleBusinessDemoElements(plan);assert.equal(plan.layout.mode,'automatic');assert.equal(visible.length,count+4);noFloorOverlaps(visible);assert.equal(new Set(visible.filter(e=>e.label.startsWith('Barra')).map(e=>e.y)).size,1);assert.equal(new Set(visible.filter(e=>e.label.startsWith('Terraza')).map(e=>e.y)).size,1);assert.ok(new Set(visible.filter(e=>e.type==='mesa').map(e=>e.y)).size<=2);for(const el of visible)if(identities.has(el.id))assert.deepEqual({capacity:el.capacity,type:el.type},identities.get(el.id));assert.deepEqual(plain(f.store.getSnapshot().reservations),reserved);
 const restored=f.make();await restored.load();assert.deepEqual(plain(restored.getSnapshot().plan),plain(plan));}
});
test('floor engine: actual editor reflows added/removed resources, manual drag locks geometry until existing confirmation restores automatic mode',async()=>{
 const f=await existingRestaurantOrganizeFixture();await f.store.saveFloorPlan(storeModule.arrangeAutomaticFloorPlan({...f.store.getSnapshot().plan,backgroundImage:undefined}));
 const ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);const original=floorCards(tree);component(tree,'ElementTypeSelector').props.onSelect('mesa');tree=ui.render(Floor,props);const added=floorCards(tree).find(e=>!original.some(old=>old.id===e.id));assert.ok(added);noFloorOverlaps(floorCards(tree));component(tree,'ElementEditor').props.onDelete(added.id);tree=ui.render(Floor,props);assert.deepEqual(floorCards(tree),original);
 const resource=component(tree,'FloorElementView');resource.props.onDragEnd(resource.props.el.id,900,730);tree=ui.render(Floor,props);const moved=floorCards(tree);component(tree,'ElementTypeSelector').props.onSelect('mesa');tree=ui.render(Floor,props);for(const el of moved)assert.deepEqual(floorCards(tree).find(e=>e.id===el.id),el);await button(tree,'Guardar').props.onPress();await turn();assert.equal(f.store.getSnapshot().plan.layout.mode,'manual');
 tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);await button(tree,'Guardar').props.onPress();await turn();assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');noFloorOverlaps(f.store.getSnapshot().plan.elements);
});
test('floor engine: fresh auto plans cover salons and event seating; legacy and manual plans never repack on configuration changes',async()=>{
 for(const [sectorId,subId,elementType]of [['belleza','peluqueria','silla'],['actividades','teatro','butaca']]){const f=dataFixture();await f.store.load();await f.store.updateConfig({sectorId,subId,services:[{name:'Servicio',duration:30,price:0}],plantillaItems:[{id:'resources',label:'Puestos',elementType,count:12,...(sectorId==='belleza'?{staffNames:Array.from({length:12},(_,i)=>'Profesional '+(i+1))}:{})}]});await f.store.reconcileProfessionalPlan();assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');noFloorOverlaps(f.store.getSnapshot().plan.elements);assert.ok(new Set(f.store.getSnapshot().plan.elements.map(e=>e.x)).size>1);}
 for(const layout of [undefined,{mode:'manual'}]){const f=await existingRestaurantOrganizeFixture(),plan=plain(f.store.getSnapshot().plan);if(layout)plan.layout=layout;else delete plan.layout;await f.store.saveFloorPlan(plan);const fixed=plain(f.store.getSnapshot().plan.elements);await f.store.updateConfig({plantillaItems:f.store.getSnapshot().config.plantillaItems.map(i=>i.id==='tables'?{...i,count:9}:i)});for(const el of fixed)assert.deepEqual(plain(f.store.getSnapshot().plan.elements.find(e=>e.id===el.id)),el);}
});

test('floor screen integration: live wizard forwards the selected business identity rather than a legacy placeholder',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=uiFixture(f,{liveMode:true}),Screen=ui.load('components/empresa/EmpresaConfigScreen.tsx').EmpresaConfigScreen;const tree=ui.render(Screen,{startAtSteps:true,initialStep:6,onBack(){}});assert.equal(component(tree,'PlanoEmpresaScreen').props.businessId,ui.configApi().config.businessId);
});
test('floor screen integration: step-pill navigation waits for pending form persistence before opening the real editor',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=configurationUI(f,4);ui.props.startAtSteps=true;let tree=ui.render();const step=component(tree,'StepEspacios');ui.renderComponent(step.type,step.props);let release;const gate=new Promise(resolve=>release=resolve),save=step.props.saveRef.current;step.props.saveRef.current=async()=>{await gate;await save?.();};
 const pill=nodes(tree).find(n=>n.props.testID==='config-step-plano'||n.type==='TouchableOpacity'&&text(n).includes('biz_cfg_step_plan'));assert.ok(pill);const pending=pill.props.onPress();assert.ok(component(ui.render(),'StepEspacios'),'Do not leave the form while its save is pending');release();await pending;await turn();tree=ui.render();const plano=component(tree,'StepPlano');assert.ok(plano);await plano.props.onOpenEditor();tree=ui.render();const props=component(tree,'PlanoEmpresaScreen').props,Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;ui.renderComponent(Floor,props);await turn();const floor=ui.renderComponent(Floor,props);assert.equal(floorCards(floor).length,12);assert.equal(props.businessId,f.store.businessId);
});
test('floor screen integration: reorganization and current mode are visible outside the horizontally scrolling toolbar',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);const control=floorOrganizeButton(tree),mode=nodes(tree).find(n=>n.props.testID==='floor-layout-mode');assert.ok(mode);assert.ok(control);for(const scroll of nodes(tree).filter(n=>n.type==='ScrollView'))assert.ok(!nodes(scroll).includes(control),'Main reorganization action must not require horizontal scrolling');
});
test('floor screen integration: a stationary long press does not silently turn an automatic plan into a manual plan',async()=>{
 const f=await existingRestaurantOrganizeFixture();await f.store.saveFloorPlan(storeModule.arrangeAutomaticFloorPlan({...f.store.getSnapshot().plan,backgroundImage:undefined}));const ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);const node=component(tree,'FloorElementView'),e=node.props.el;node.props.onDragEnd(e.id,e.x,e.y);tree=ui.render(Floor,props);await button(tree,'Guardar').props.onPress();assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');
});

test('floor screen integration: delayed opening and action fits cannot overwrite the current arranged canvas with stale geometry',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);nodes(tree).find(n=>n.props.testID==='floor-canvas-viewport').props.onLayout({nativeEvent:{layout:{width:390,height:500}}});tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const expected=storeModule.floorViewportTransform(floorCards(tree),390,500).scale;await ui.flushFloorTimers();assert.equal(component(tree,'FloorElementView').props.canvasScale.value,expected);
 component(tree,'ElementTypeSelector').props.onSelect('mesa');tree=ui.render(Floor,props);await ui.flushFloorTimers();assert.equal(component(tree,'FloorElementView').props.canvasScale.value,storeModule.floorViewportTransform(floorCards(tree),390,500).scale);
});

test('floor screen integration: actual spaces counter -> Plano pill -> full-screen editor -> organize/save -> counter change/reopen uses the same plan and current scale',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=configurationUI(f,4);ui.props.startAtSteps=true;const originalIds=f.store.getSnapshot().plan.elements.map(e=>e.id),reservations=plain(f.store.getSnapshot().reservations),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;
 const pill=key=>nodes(ui.render()).find(n=>n.props.testID==='config-step-'+key);
 const open=async()=>{await component(ui.render(),'StepPlano').props.onOpenEditor();const props=component(ui.render(),'PlanoEmpresaScreen').props;ui.renderComponent(Floor,props);await turn();let tree=ui.renderComponent(Floor,props);nodes(tree).find(n=>n.props.testID==='floor-canvas-viewport').props.onLayout({nativeEvent:{layout:{width:390,height:500}}});tree=ui.renderComponent(Floor,props);return {props,tree};};
 await pill('plano').props.onPress();let {props,tree}=await open();floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.renderComponent(Floor,props);await button(tree,'Guardar').props.onPress();await turn();tree=ui.renderComponent(Floor,props);await ui.flushFloorTimers();assert.equal(component(tree,'FloorElementView').props.canvasScale.value,storeModule.floorViewportTransform(floorCards(tree),390,500).scale);props.onBack();ui.unmount(Floor);
 await pill('espacios').props.onPress();let step=component(ui.render(),'StepEspacios'),page=ui.renderComponent(step.type,step.props),counter=nodes(page).find(n=>n.props.testID==='space-counter-tables');const minus=nodes(counter).find(n=>n.type==='TouchableOpacity'&&nodes(n).some(icon=>icon.props.name==='minus'));assert.ok(minus);minus.props.onPress();await pill('plano').props.onPress();ui.unmount(step.type);await turn();({props,tree}=await open());await ui.flushFloorTimers();const cards=floorCards(tree);assert.equal(cards.length,11);assert.deepEqual(engineRows(cards.filter(e=>e.type==='mesa')).map(row=>row.length),[4,3]);assert.equal(cards.filter(e=>e.label.startsWith('Barra')).length,2);assert.equal(cards.filter(e=>e.label.startsWith('Terraza')).length,2);assert.equal(component(tree,'FloorElementView').props.canvasScale.value,storeModule.floorViewportTransform(cards,390,500).scale);assert.ok(cards.every(e=>originalIds.includes(e.id)));assert.deepEqual(plain(f.store.getSnapshot().reservations),reservations);
});
test('floor screen integration: failed pending form write keeps the current step and reports the error instead of opening a stale plan',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=configurationUI(f,4);ui.props.startAtSteps=true;let tree=ui.render(),step=component(tree,'StepEspacios');ui.renderComponent(step.type,step.props);step.props.saveRef.current=async()=>{throw Error('No se pudo guardar la cantidad');};const pill=nodes(tree).find(n=>n.props.testID==='config-step-plano');await pill.props.onPress();tree=ui.render();assert.ok(component(tree,'StepEspacios'));assert.ok(ui.alerts.at(-1)[1].includes('No se pudo guardar la cantidad'));assert.equal(component(tree,'OwnerContextModal').props.visible,false);
});

test('floor persistence: leaving through actual Back must commit the edited layout before returning',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;let back=0;const props={businessId:f.store.businessId,onBack:()=>back++,onClose(){},showBackButton:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const expected=floorCards(tree);await nodes(tree).find(n=>n.props.testID==='floor-navigation-back').props.onPress();ui.unmount(Floor);const fresh=await f.make().load();assert.equal(back,1);assert.equal(fresh.plan.layout.mode,'automatic');assert.deepEqual(plain(fresh.plan.elements),expected);
});
test('floor persistence: an old mounted adapter cannot overwrite a more recent saved layout',async()=>{
 const f=await existingRestaurantOrganizeFixture(),old=plain(await f.store.loadFloorPlan(f.store.businessId));const newer=storeModule.arrangeAutomaticFloorPlan({...old,updatedAt:old.updatedAt+10});await f.store.saveFloorPlan(newer);const stale=f.make();await stale.load();await assert.rejects(stale.saveFloorPlan(old),/plano.*actualiz|plano.*camb|versión/i);assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');
});

test('floor persistence: disk JSON and a fresh module runtime recover the acknowledged automatic and manual plans exactly',async()=>{
 const disk=await import('node:fs/promises'),os=await import('node:os'),paths=await import('node:path');const folder=await disk.mkdtemp(paths.join(os.tmpdir(),'go-floor-persistence-'));const key=storeModule.businessDemoStorageKey(owner),filename=paths.join(folder,'owner-business.json');
 const seed=await existingRestaurantOrganizeFixture();await disk.writeFile(filename,JSON.stringify(seed.store.getSnapshot()));const storage={async getItem(k){assert.equal(k,key);return disk.readFile(filename,'utf8');},async setItem(k,value){assert.equal(k,key);await disk.writeFile(filename,value);}};
 const cold=()=>loadPure('data/businessDemoStore.ts').createBusinessDemoStore({ownerUserId:owner,storage,initialConfig:initial,canUse:()=>true});let store=cold();await store.load();
 const show=async()=>{const ui=uiFixture({...seed,store,storage}),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;let exits=0;const props={businessId:store.businessId,onBack(){},onClose:()=>exits++,showBackButton:true};ui.render(Floor,props);const deadline=Date.now()+3000;let hydrated=false;while(Date.now()<deadline){await turn();if(component(ui.render(Floor,props),'FloorElementView')){hydrated=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}assert.ok(hydrated,'Disk hydration renders the saved elements without requiring a redundant write notification');return {ui,Floor,props,render:()=>ui.render(Floor,props),exits:()=>exits};};
 let view=await show(),tree=view.render();floorOrganizeButton(tree).props.onPress();view.ui.alerts.at(-1)[2][1].onPress();tree=view.render();await nodes(tree).find(n=>n.props.testID==='floor-navigation-close').props.onPress();assert.equal(view.exits(),1);view.ui.unmount(view.Floor);let committed=JSON.parse(await disk.readFile(filename,'utf8')).plan;assert.equal(committed.layout.mode,'automatic');assert.ok(committed.persistenceRevision>0);store=cold();await store.load();assert.deepEqual(plain(store.getSnapshot().plan),committed);
 await store.updateConfig({plantillaItems:store.getSnapshot().config.plantillaItems.map(i=>i.id==='tables'?{...i,count:7}:i)});committed=JSON.parse(await disk.readFile(filename,'utf8')).plan;assert.equal(committed.elements.filter(e=>e.type==='mesa'&&!e.demoArchived).length,7);assert.equal(committed.layout.mode,'automatic');store=cold();await store.load();assert.deepEqual(plain(store.getSnapshot().plan),committed);
 view=await show();tree=view.render();const card=component(tree,'FloorElementView'),e=card.props.el;card.props.onDragEnd(e.id,800,600);tree=view.render();component(tree,'FloorElementView').props.onResizeEnd(e.id,e.width+22,e.height+14);tree=view.render();await nodes(tree).find(n=>n.props.testID==='floor-navigation-close').props.onPress();view.ui.unmount(view.Floor);committed=JSON.parse(await disk.readFile(filename,'utf8')).plan;assert.equal(committed.layout.mode,'manual');assert.equal(committed.elements.find(x=>x.id===e.id).width,e.width+22);assert.equal(committed.elements.find(x=>x.id===e.id).x,800);store=cold();await store.load();assert.deepEqual(plain(store.getSnapshot().plan),committed);assert.deepEqual(plain(store.getSnapshot().reservations),plain(seed.store.getSnapshot().reservations));await disk.unlink(filename);await disk.rmdir(folder);
});
test('floor persistence: failed exit save keeps the editor open with its latest draft and permits a safe retry',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;let exits=0;const props={businessId:f.store.businessId,onClose:()=>exits++,showBackButton:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const expected=floorCards(tree);f.failWrites(true);await nodes(tree).find(n=>n.props.testID==='floor-navigation-close').props.onPress();assert.equal(exits,0);assert.equal(f.store.getSnapshot().plan.layout.mode,'manual');tree=ui.render(Floor,props);assert.deepEqual(floorCards(tree),expected);f.failWrites(false);await nodes(tree).find(n=>n.props.testID==='floor-navigation-close').props.onPress();assert.equal(exits,1);assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');
});
test('floor persistence: a later edit during a pending write is drained without a duplicate save or an older acknowledgement erasing it',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const original=f.store.saveFloorPlan;let release,calls=0;const gate=new Promise(resolve=>release=resolve);f.store.saveFloorPlan=async p=>{calls++;if(calls===1)await gate;return original(p);};const save=button(tree,'Guardar').props.onPress(),duplicate=button(tree,'Guardar').props.onPress();assert.equal(save,duplicate);await turn();const card=component(tree,'FloorElementView');card.props.onDragEnd(card.props.el.id,900,500);tree=ui.render(Floor,props);release();assert.equal(await save,true);assert.equal(calls,2);const stored=f.store.getSnapshot().plan;assert.equal(stored.layout.mode,'manual');assert.equal(stored.elements.find(e=>e.id===card.props.el.id).x,900);
});
test('floor persistence: late hydration and old reservation snapshots never replace the newly acknowledged layout or booking state',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props),old=plain(f.store.getSnapshot().plan);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const expected=floorCards(tree);let release;const gate=new Promise(resolve=>release=resolve);f.store.reconcileProfessionalPlan=async()=>{await gate;return old;};await f.store.saveReservations(f.store.planId,f.store.getSnapshot().reservations.map(r=>({...r,status:'cancelada'})));tree=ui.render(Floor,props);await turn();await button(tree,'Guardar').props.onPress();tree=ui.render(Floor,props);release();await turn();tree=ui.render(Floor,props);assert.equal(f.store.getSnapshot().plan.layout.mode,'automatic');assert.equal(f.store.getSnapshot().reservations[0].status,'cancelada');assert.deepEqual(floorCards(tree).map(e=>[e.id,e.x,e.y,e.width,e.height]),expected.map(e=>[e.id,e.x,e.y,e.width,e.height]));assert.ok(text(nodes(tree).find(n=>n.props.testID==='floor-layout-mode')).includes('automática'));
});

test('floor persistence: canonical comparison ignores JSON property order and cache failures propagate',async()=>{
 const f=await existingRestaurantOrganizeFixture(),plan=plain(f.store.getSnapshot().plan),reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).reverse().map(([k,value])=>[k,reorder(value)])):v;assert.equal(storeModule.floorPlanPersistenceSignature(plan),storeModule.floorPlanPersistenceSignature(reorder(plan)));
 const cache=loadPure('data/floorPlan.ts',{'@react-native-async-storage/async-storage':{default:{getItem:async()=>null,setItem:async()=>{throw Error('Storage unavailable');}}}});await assert.rejects(cache.saveFloorPlan(plan),/Storage unavailable/);const unreadable=loadPure('data/floorPlan.ts',{'@react-native-async-storage/async-storage':{default:{getItem:async()=>{throw Error('Storage read unavailable');},setItem:async()=>{throw Error('Must not overwrite');}}}});await assert.rejects(unreadable.loadFloorPlan(plan.businessId),/Storage read unavailable/);
});
test('floor persistence: a store from an earlier module instance must reread the durable document before attempting a stale write',async()=>{
 const f=await existingRestaurantOrganizeFixture(),old=plain(f.store.getSnapshot().plan),laterModule=loadPure('data/businessDemoStore.ts'),later=laterModule.createBusinessDemoStore({ownerUserId:owner,storage:f.storage,initialConfig:initial,canUse:()=>true});await later.load();await later.saveFloorPlan(laterModule.arrangeAutomaticFloorPlan(old));await assert.rejects(f.store.saveFloorPlan(old),/plano.*actualiz|plano.*camb|versión/i);const restored=await f.make().load();assert.equal(restored.plan.layout.mode,'automatic');
});

test('floor persistence: a write acknowledgement without durable data is rejected before publishing success',async()=>{
 const f=await existingRestaurantOrganizeFixture();const committed=plain(f.store.getSnapshot().plan),storage={getItem:f.storage.getItem,setItem:async()=>{}},adapter=storeModule.createBusinessDemoStore({ownerUserId:owner,storage,initialConfig:initial,canUse:()=>true});await adapter.load();await assert.rejects(adapter.saveFloorPlan(storeModule.arrangeAutomaticFloorPlan(committed)),/verificar.*plano|plano.*almacenado/);assert.deepEqual(plain(adapter.getSnapshot().plan),committed);const fresh=await f.make().load();assert.deepEqual(plain(fresh.plan),committed);
});

test('floor persistence: conflict retains the draft until explicit loading of the newer saved version',async()=>{
 const f=await existingRestaurantOrganizeFixture(),ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props);floorOrganizeButton(tree).props.onPress();ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);const latest=plain(f.store.getSnapshot().plan);latest.elements[0].x=1100;await f.store.saveFloorPlan(latest);assert.equal(await button(tree,'Guardar').props.onPress(),false);tree=ui.render(Floor,props);assert.ok(ui.alerts.at(-1)[2][0].style==='cancel');assert.ok(floorCards(tree)[0].x!==1100);await ui.alerts.at(-1)[2][1].onPress();tree=ui.render(Floor,props);assert.equal(floorCards(tree)[0].x,1100);assert.equal(f.store.getSnapshot().plan.elements[0].x,1100);
});

test('restaurant capacities: existing eight-step form creates 5 tables of 4 and 6 of 2 with stable IDs and areas',async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:'Capacity restaurant',sectorId:'restauracion',subId:'restaurante',plantillaItems:[]});await f.store.reconcileProfessionalPlan();
 const ui=configurationUI(f,4),{page}=ui.enterStep('StepEspacios'),field=id=>nodes(page()).find(n=>n.props.testID===id);
 const add=async(name,count,capacity,zone,emoji)=>{button(page(),'Añadir').props.onPress();page();if(emoji)button(page(),emoji).props.onPress();else field('space-type-mesa').props.onPress();page();field('new-space-name').props.onChangeText(name);field('new-space-count').props.onChangeText(String(count));field('new-space-capacity').props.onChangeText(String(capacity));field('new-space-zone').props.onChangeText(zone);page();await field('add-space-confirm').props.onPress();await turn();page();};
 await add('Mesas cuatro',5,4,'Sala');await add('Mesas dos',6,2,'Terraza');await add('Barra',2,3,'Barra','🍺');
 const before=plain(f.store.getSnapshot()),elements=before.plan.elements.filter(e=>!e.demoArchived);assert.equal(elements.length,13);assert.equal(new Set(elements.map(e=>e.id)).size,13);
 assert.equal(elements.filter(e=>e.type==='mesa'&&e.capacity===4&&e.zone==='Sala').length,5);assert.equal(elements.filter(e=>e.type==='mesa'&&e.capacity===2&&e.zone==='Terraza').length,6);assert.equal(elements.filter(e=>e.type==='zona'&&e.capacity===3&&e.zone==='Barra').length,2);
 const cold=await f.make().load();assert.deepEqual(plain(cold),before);assert.equal(ui.calls.external,0);
});

test('restaurant capacities: invalid numbers remain editable and cannot save or advance; a focused valid capacity is saved by Next',async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:'Restaurant',sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'tables',label:'Mesas',count:5,capacity:4,zone:'Sala'}]});await f.store.reconcileProfessionalPlan();
 const ui=configurationUI(f,4),{page}=ui.enterStep('StepEspacios'),field=id=>nodes(page()).find(n=>n.props.testID===id),before=plain(f.store.getSnapshot());
 for(const value of ['0','-1','1.5','']){field('space-capacity-tables').props.onChangeText(value);page();field('space-capacity-tables').props.onBlur();await turn();assert.equal(f.store.getSnapshot().config.plantillaItems[0].capacity,4);assert.ok(nodes(page()).some(n=>n.props.accessibilityRole==='alert'));}
 field('space-capacity-tables').props.onChangeText('2');page();await button(ui.render(),'biz_next').props.onPress();await turn();
 assert.ok(component(ui.render(),'StepReservas'));assert.equal(f.store.getSnapshot().config.plantillaItems[0].capacity,2);assert.equal(f.store.getSnapshot().plan.elements.length,5);
 assert.deepEqual(plain(f.store.getSnapshot().plan.elements.map(e=>e.id)),before.plan.elements.map(e=>e.id));
});

test('restaurant capacities: manual geometry and individual capacity survive reopening; linked bookings prevent unsafe reductions',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'tables',label:'Mesas',count:2,capacity:4,zone:'Sala'}]});await f.store.reconcileProfessionalPlan();
 let plan=plain(f.store.getSnapshot().plan);plan.layout.mode='manual';plan.elements[0].x=612;plan.elements[0].width=121;plan.elements[0].capacity=6;await f.store.saveFloorPlan(plan);await f.store.reconcileProfessionalPlan();
 const original=plain(f.store.getSnapshot()),el=original.plan.elements[0];assert.equal(el.capacity,6);assert.equal(el.x,612);assert.equal(el.width,121);
 await f.store.transactBookings(data=>{data.bookings.push({id:'protected-capacity',businessId:f.store.businessId,elementId:el.id,bookableItemId:'test',customerId:owner,startDatetime:'2090-01-10T10:00:00',endDatetime:'2090-01-10T11:00:00',status:'CONFIRMED',unitsReserved:1,peopleCount:4,paymentStatus:'none'});});
 await assert.rejects(f.store.updateConfig({plantillaItems:[{...original.config.plantillaItems[0],capacity:2}]}),/reserva vinculada/);
 const invalidPlan=plain(f.store.getSnapshot().plan);invalidPlan.elements[0].capacity=2;await assert.rejects(f.store.saveFloorPlan(invalidPlan),/reserva vinculada/i);
 const cold=await f.make().load();assert.equal(cold.bookings[0].id,'protected-capacity');assert.equal(cold.plan.elements[0].id,el.id);assert.equal(cold.plan.elements[0].capacity,6);assert.equal(cold.plan.elements[0].x,612);
 for(const capacity of [0,-1,1.5])await assert.rejects(f.store.updateConfig({plantillaItems:[{...original.config.plantillaItems[0],capacity}]}),/entero positivo/);
});

test('restaurant capacities: legacy registered floor groups adopt their current IDs instead of duplicating equal emoji labels',()=>{
 const config={...initial,sectorId:'restauracion',plantillaItems:[{id:'four',label:'Mesas cuatro',count:2,capacity:4,zone:'Sala'},{id:'two',label:'Mesas dos',count:2,capacity:2,zone:'Terraza'}]};
 const elements=['four','four','two','two'].map((group,index)=>({id:'stable-'+index,layoutGroup:group,type:'mesa',label:'🍽️ '+(index%2+1),capacity:8,x:index*100,y:50,width:72,height:72,status:'disponible',reservable:true}));
 const data={config,plan:{id:'registered-floor',businessId:owner,elements,layout:{mode:'manual'},updatedAt:1},bookings:[],reservations:[]};storeModule.reconcileBusinessDemoPhysicalPlan(data,true);
 assert.deepEqual(data.plan.elements.map(e=>e.id),elements.map(e=>e.id));assert.deepEqual(data.plan.elements.map(e=>e.capacity),[4,4,2,2]);assert.deepEqual(data.plan.elements.map(e=>e.x),[0,100,200,300]);
});

test('restaurant capacities: existing booking repository chooses a suitable resource and rejects a party larger than every free unit',async()=>{
 const f=dataFixture();await f.store.updateConfig({businessName:'Restaurant',sectorId:'restauracion',subId:'restaurante',address:'Synthetic address',completedSteps:[0,1,2,3,4,5,6,7],services:[{name:'Lunch',duration:30,price:20}],plantillaItems:[{id:'small',label:'Small',count:1,capacity:2,zone:'Sala'},{id:'large',label:'Large',count:1,capacity:4,zone:'Sala'}]});await f.store.reconcileProfessionalPlan();
 const repo=bookingRepositoryModule.createDemoBookingRepository(f.store),[service]=await repo.getBookableItems(f.store.businessId),slot=(await repo.getAllSlots(f.store.businessId,service.id,'2030-01-07'))[0];assert.ok(slot);
 const input={businessId:f.store.businessId,bookableItemId:service.id,customerId:owner,startDatetime:slot.startDatetime,endDatetime:slot.endDatetime,unitsReserved:1,peopleCount:4};const hold=await repo.createHold(input);assert.equal(hold.ok,true);assert.equal(f.store.getSnapshot().plan.elements.find(e=>e.id===hold.booking.elementId).capacity,4);
 const result=await repo.createHold({...input,peopleCount:3});assert.equal(result.ok,false);assert.equal(f.store.getSnapshot().bookings.length,1);
});
test('restaurant capacities: a later input survives an earlier save acknowledgement and repeated Add never duplicates a group',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'tables',label:'Mesas',count:1,capacity:4,zone:'Sala'}]});await f.store.reconcileProfessionalPlan();const ui=configurationUI(f,4),{page}=ui.enterStep('StepEspacios'),field=id=>nodes(page()).find(n=>n.props.testID===id);
 const write=f.storage.setItem;let release,once=true;f.storage.setItem=async(key,value)=>{if(once){once=false;await new Promise(resolve=>release=resolve)}return write(key,value)};
 field('space-capacity-tables').props.onChangeText('2');page();field('space-capacity-tables').props.onBlur();await turn();assert.ok(release);
 field('space-capacity-tables').props.onChangeText('5');page();release();await turn();assert.equal(field('space-capacity-tables').props.value,'5');assert.equal(f.store.getSnapshot().config.plantillaItems[0].capacity,2);
 field('space-capacity-tables').props.onBlur();await turn();assert.equal(f.store.getSnapshot().config.plantillaItems[0].capacity,5);
 button(page(),'Añadir').props.onPress();page();field('new-space-name').props.onChangeText('Duplicado evitado');field('new-space-count').props.onChangeText('5');field('new-space-capacity').props.onChangeText('4');page();const add=field('add-space-confirm').props.onPress;await Promise.all([add(),add()]);await turn();assert.equal(f.store.getSnapshot().config.plantillaItems.filter(i=>i.label==='Duplicado evitado').length,1);
});
test('restaurant capacities: the existing floor editor edits an individual area without changing the table ID or group defaults',async()=>{
 const f=dataFixture();await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'tables',label:'Mesas',count:1,capacity:4,zone:'Sala'}]});await f.store.reconcileProfessionalPlan();
 const ui=uiFixture(f),Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen,props={businessId:f.store.businessId,onClose(){},hideFAB:true};ui.render(Floor,props);await turn();let tree=ui.render(Floor,props),card=component(tree,'FloorElementView');const id=card.props.el.id;card.props.onDoubleTap(id);tree=ui.render(Floor,props);
 const editor=component(tree,'ElementEditor');assert.equal(editor.props.showZone,true);ui.render(editor.type,editor.props);let sheet=ui.render(editor.type,editor.props);const zone=nodes(sheet).find(n=>n.props.testID==='floor-element-zone');assert.ok(zone);zone.props.onChangeText('Rincón de la sala');sheet=ui.render(editor.type,editor.props);await button(sheet,localized.es.floor_save_changes).props.onPress();tree=ui.render(Floor,props);await button(tree,'Guardar').props.onPress();const restored=await f.make().load();assert.equal(restored.plan.elements[0].id,id);assert.equal(restored.plan.elements[0].zone,'Rincón de la sala');assert.equal(restored.config.plantillaItems[0].zone,'Sala');
});
test('restaurant compact layout: black full labels, centered narrow numbers and expanding areas on iPhone/tablet without data writes',async()=>{
 for(const [width,fontScale] of [[320,1],[390,1],[768,1],[1024,1.5]]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'tables',label:'Mesas de la sala',count:5,capacity:4,zone:'Sala'}]});const before=JSON.stringify(f.store.getSnapshot()),ui=configurationUI(f,4,{width,fontScale}),{page}=ui.enterStep('StepEspacios'),flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
  const row=nodes(page()).find(n=>n.props.testID==='space-resources-tables'),field=nodes(row).find(n=>n.props.testID==='space-capacity-tables'),zone=nodes(row).find(n=>n.props.testID==='space-zone-tables');
  assert.equal(flat(field.props.style).textAlign,'center');assert.ok(flat(field.props.style).height<=42);const numberColumn=nodes(row).find(n=>n.children?.includes(field));assert.equal(numberColumn.props.style.width,Math.ceil(76*fontScale));const zoneColumn=nodes(row).find(n=>n.children?.includes(zone));assert.equal(zoneColumn.props.style.flexGrow,1);assert.equal(zoneColumn.props.style.flexBasis,0);
  for(const label of ['Comensales por elemento','Zona']){const node=nodes(row).find(n=>n.type==='Text'&&text(n)===label);assert.ok(node);assert.equal(flat(node.props.style).color,'#000000');}
  button(page(),'Añadir').props.onPress();const newField=nodes(page()).find(n=>n.props.testID==='new-space-capacity');assert.equal(flat(newField.props.style).textAlign,'center');assert.equal(newField.props.accessibilityLabel,'Comensales por elemento');assert.equal(JSON.stringify(f.store.getSnapshot()),before);
 }
});

test('wizard speed: revisiting a completed step performs no I/O and Next gives immediate feedback while a dirty field is saving',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,0);ui.props.startAtSteps=true;let tree=ui.render();await turn();let reads=f.reads.length,writes=f.writes.length,start=performance.now();await button(tree,'biz_next').props.onPress();console.log(JSON.stringify({scenario:'Actual compiled wizard clean Next',ms:performance.now()-start,reads:f.reads.length-reads,writes:f.writes.length-writes}));assert.equal(f.reads.length,reads);assert.equal(f.writes.length,writes);assert.ok(component(ui.render(),'StepUbicacion'));
 await button(ui.render(),'biz_cfg_step_name').props.onPress();tree=ui.render();let release;f.blockRead(new Promise(r=>release=r));const edit=f.store.updateConfig({businessName:'Latest acknowledged name'}),next=button(tree,'biz_next').props.onPress;const first=next(),duplicate=next();tree=ui.render();assert.equal(nodes(tree).find(n=>n.props.testID==='business-wizard-next').props.busy,true);assert.ok(component(tree,'StepNombre'));release();await Promise.all([edit,first,duplicate]);f.blockRead(null);assert.ok(component(ui.render(),'StepUbicacion'));assert.equal((await f.make().load()).config.businessName,'Latest acknowledged name');
});
test('wizard speed: a failed central field save prevents Next; retry advances only after actual acknowledgement',async()=>{
 const f=dataFixture();await configuredSalon(f);const ui=configurationUI(f,0);ui.props.startAtSteps=true;f.failWrites(true);await assert.rejects(f.store.updateConfig({businessName:'Pending name'}));await button(ui.render(),'biz_next').props.onPress();assert.ok(component(ui.render(),'StepNombre'));assert.match(ui.alerts.at(-1)[1],/guardar|storage failure/);f.failWrites(false);await button(ui.render(),'biz_next').props.onPress();assert.ok(component(ui.render(),'StepUbicacion'));assert.equal((await f.make().load()).config.businessName,'Pending name');
});



test('spaces visual: a compact corporate card contains each complete group and centered Area on iPhone/tablet without data writes',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
 for(const [width,fontScale] of [[320,1],[390,1],[768,1],[1024,1.5]]){
  const f=dataFixture();await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',plantillaItems:[{id:'bar',label:'Barra',count:2,capacity:4,zone:'Interior'},{id:'tables',label:'Mesas',count:7,elementType:'mesa',capacity:4,zone:'Sala'},{id:'terrace',label:'Terraza',count:2,capacity:6,zone:'Exterior'},{id:'custom',label:'Reservado',count:1,capacity:8,zone:'Privado'}]});
  const before=JSON.stringify(f.store.getSnapshot()),ui=configurationUI(f,4,{width,fontScale}),{page}=ui.enterStep('StepEspacios'),blocks=nodes(page()).filter(n=>n.props.testID?.startsWith('space-group-block-'));assert.equal(blocks.length,4);
  for(const block of blocks){
   assert.equal(block.type.name,'BusinessSpaceGroup');const card=ui.renderComponent(block.type,{...block.props,children:block.children}),style=flat(card.props.style),id=block.props.testID.replace('space-group-block-','');assert.equal(card.type,'View');assert.equal(style.borderColor,'#f97316');assert.equal(style.borderWidth,2);assert.ok(style.borderRadius>=12);assert.ok(style.marginBottom<=8);assert.ok(style.paddingVertical<=4);assert.equal(style.borderBottomWidth,undefined);assert.equal(style.maxWidth,640);
   for(const prefix of ['space-group-','space-counter-','space-remove-','space-capacity-','space-zone-'])assert.ok(nodes(card).some(n=>n.props.testID===prefix+id),prefix+' remains inside the same group');
   const header=nodes(card).find(n=>n.props.testID==='space-group-'+id);assert.equal(flat(header.props.style).borderWidth,0);assert.ok(nodes(header).some(n=>n.type==='TextInput'));assert.ok(nodes(header).some(n=>n.type==='Feather'||n.type?.name==='PhysicalElementIcon'||n.type==='Text'));
   const label=nodes(card).find(n=>n.type==='Text'&&text(n)==='Zona');assert.equal(flat(label.props.style).textAlign,'center');assert.equal(flat(label.props.style).color,'#000000');const column=nodes(card).find(n=>n.children?.includes(label));assert.ok(column.children.some(n=>n.props?.testID==='space-zone-'+id));
  }
  const scroll=nodes(ui.render()).find(n=>n.type==='ScrollView'&&n.props.contentContainerStyle);assert.equal(scroll.props.style.flex,1);assert.ok(scroll.props.contentContainerStyle.paddingBottom>=84+136);button(page(),'Añadir').props.onPress();const addingPage=page(),newCard=nodes(addingPage).find(n=>n.props.testID==='new-space-group');assert.equal(newCard.type.name,'BusinessSpaceGroup');assert.equal(newCard.props.color,'#f97316');const newField=nodes(addingPage).find(n=>n.props.testID==='new-space-zone'),newColumn=nodes(addingPage).find(n=>n.children?.includes(newField)),label=newColumn.children.find(n=>n.type==='Text'&&text(n)==='Zona');assert.equal(flat(label.props.style).textAlign,'center');assert.equal(JSON.stringify(f.store.getSnapshot()),before);
 }
});
test('spaces visual: the same shared group uses existing activity colors, with no sector-specific card implementation',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
 const sectors=loadPure('data/goSectorData.ts',{react:{},'@react-native-async-storage/async-storage':{},'@/data/goSectorTranslations':loadPure('data/goSectorTranslations.ts'),'@/data/hairSalonBaseCatalog':loadPure('data/hairSalonBaseCatalog.ts')}).SECTORS;
 // Food has preparation capacity, not the physical space-group editor. Keep all nine original sectors here.
 for(const sector of sectors.filter(sector=>sector.id!=='alimentacion')){const f=dataFixture();await f.store.updateConfig({sectorId:sector.id,subId:sector.subs[0].id,plantillaItems:[{id:'shared',label:'Grupo',count:1}]});const before=JSON.stringify(f.store.getSnapshot()),ui=configurationUI(f,4),{page}=ui.enterStep('StepEspacios'),block=nodes(page()).find(n=>n.props.testID==='space-group-block-shared');assert.equal(block.type.name,'BusinessSpaceGroup');assert.equal(block.props.color,sector.color);const card=ui.renderComponent(block.type,{...block.props,children:block.children});assert.equal(flat(card.props.style).borderColor,sector.color);assert.equal(flat(card.props.style).borderWidth,2);assert.equal(JSON.stringify(f.store.getSnapshot()),before);}
 // Travel already has this corporate color in GO; the shared frame accepts it
 // without creating a travel configuration flow or altering the sector catalogue.
 const travel=source('app/index.tsx').match(/viaje:\s*["'](#[0-9a-f]{6})["']/i)?.[1];assert.equal(travel,'#0d9488');const f=dataFixture(),ui=uiFixture(f),Group=ui.load('components/empresa/BusinessSpaceGroup.tsx').BusinessSpaceGroup;assert.equal(flat(ui.render(Group,{color:travel,children:'Viajes'}).props.style).borderColor,travel);
});

test('activity theme: all eight actual wizard steps keep one corporate header and themed actions without changing configuration',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
 for(const [sectorId,subId,color]of [['restauracion','restaurante','#f97316'],['belleza','peluqueria','#eab308']]){
  const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId,subId,countryCode:'ES',timezone:'Europe/Madrid'});const ui=configurationUI(f,0);ui.props.startAtSteps=true;const children=['StepNombre','StepUbicacion','StepHorario','StepServicios','StepEspacios','StepReservas','StepPlano','StepPublicar'];
  for(let i=0;i<8;i++){let tree=ui.render();if(i)await nodes(tree).find(n=>n.props.testID==='config-step-'+['nombre','ubicacion','horario','servicios','espacios','reservas','plano','publicar'][i]).props.onPress();tree=ui.render();const heading=nodes(tree).find(n=>n.props.testID==='config-step-heading');assert.ok(heading);const header=nodes(tree).find(n=>n.children?.includes(heading));assert.ok(header);const strip=nodes(tree).find(n=>n.props.style&&flat(n.props.style).borderLeftColor===color);assert.ok(strip,'Corporate header on '+children[i]);const step=component(tree,children[i]);assert.ok(step);const page=ui.renderComponent(step.type,step.props);const old=f.writes.length;if(i===0)assert.ok(nodes(page).some(n=>flat(n.props.style).borderColor===color+'55'),'Name module border follows activity');
   if(i<7){const next=nodes(tree).find(n=>n.props.testID==='business-wizard-next');assert.equal(flat(next.props.style).backgroundColor,color);}
   for(const node of nodes(page)){if(typeof node.props.color==='string'&&['#4A80BD','#7C69BE','#8B5CF6'].includes(node.props.color))assert.fail('Unscoped decorative icon on '+children[i]+': '+node.props.color);}
   assert.equal(f.writes.length,old);ui.unmount(step.type);
  }
 }
});

test('activity theme: floor editor actions follow the wizard while a standalone floor keeps its existing palette',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante'});const ui=configurationUI(f,6);ui.props.startAtSteps=true;let tree=ui.render();await component(tree,'StepPlano').props.onOpenEditor();tree=ui.render();const floor=component(tree,'PlanoEmpresaScreen');assert.ok(floor);const Floor=ui.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;ui.renderComponent(Floor,floor.props);await turn();tree=ui.renderComponent(Floor,floor.props);const organize=nodes(tree).find(n=>n.props.testID==='floor-auto-organize');assert.ok(organize);assert.equal(flat(organize.props.style).borderColor,'#f9731644');const next=button(tree,'biz_next');assert.ok(next);assert.equal(flat(next.props.style).backgroundColor,'#f97316');
 const outside=uiFixture(f),Other=outside.load('components/booking/PlanoEmpresaScreen.tsx').PlanoEmpresaScreen;outside.render(Other,{businessId:f.store.businessId,onClose(){}});await turn();const normal=outside.render(Other,{businessId:f.store.businessId,onClose(){}});assert.equal(flat(nodes(normal).find(n=>n.props.testID==='floor-auto-organize').props.style).borderColor,'#4A80BD44');
});


test('corporate navigation: fresh and existing companies keep activity circles and white numbers/checks without changing completion',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));
 for(const completed of [false,true])for(const [sectorId,subId,color]of [['restauracion','restaurante','#f97316'],['belleza','peluqueria','#eab308']]){
  const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId,subId,completedSteps:completed?[0,1,2,3,4,5,6,7]:[]});const before=JSON.stringify(f.store.getSnapshot()),ui=configurationUI(f,0);ui.props.startAtSteps=true;const tree=ui.render(),pills=nodes(tree).filter(n=>n.type?.name==='GoPressable'&&n.props.testID?.startsWith('config-step-'));assert.equal(pills.length,8);
  for(const pill of pills){const dot=pill.children.find(n=>n.type==='View');assert.equal(flat(dot.props.style).backgroundColor,color);for(const n of nodes(dot)){if(n.type==='Text')assert.equal(flat(n.props.style).color,'#ffffff');if(n.type==='Feather')assert.equal(n.props.color,'#ffffff');}const label=pill.children.find(n=>n.type==='Text');assert.equal(flat(label.props.style).color,color);}
  const next=nodes(tree).find(n=>n.props.testID==='business-wizard-next');assert.equal(flat(next.props.style).backgroundColor,color);assert.equal(flat(nodes(next).find(n=>n.type==='Text').props.style).color,'#ffffff');assert.equal(nodes(next).find(n=>n.type==='Feather').props.color,'#ffffff');assert.equal(JSON.stringify(f.store.getSnapshot()),before);
 }
});
test('corporate navigation: orange plan/day actions use white labels while final confirmation stays green',async()=>{
 const flat=style=>Object.assign({},...(Array.isArray(style)?style.flat(Infinity):[style]).filter(Boolean));const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',timezone:'Europe/Madrid',countryCode:'ES'});
 for(const [index,name]of [[2,'StepHorario'],[6,'StepPlano'],[7,'StepPublicar']]){const ui=configurationUI(f,index);ui.props.startAtSteps=true;const tree=ui.render(),step=component(tree,name),page=ui.renderComponent(step.type,step.props);if(index===2){const active=nodes(page).filter(n=>n.type==='TouchableOpacity'&&flat(n.props.style).backgroundColor==='#f97316');assert.ok(active.length>0);for(const n of active)for(const label of n.children.filter(c=>c.type==='Text'))assert.equal(flat(label.props.style).color,'#ffffff');}if(index===6){const plan=button(page,'biz_layout_btn');assert.ok(plan);assert.equal(flat(nodes(plan).find(n=>n.type==='Text').props.style).color,'#ffffff');assert.equal(nodes(plan).find(n=>n.type==='Feather').props.color,'#ffffff');}if(index===7){const next=nodes(tree).find(n=>n.props.testID==='business-wizard-next');assert.equal(flat(next.props.style).backgroundColor,'#3D9A84');assert.equal(flat(nodes(next).find(n=>n.type==='Text').props.style).color,'#ffffff');await next.props.onPress();const methods=ui.render(),forward=nodes(methods).find(n=>n.props.testID==='payment-preview-next');assert.ok(forward);assert.equal(flat(forward.props.style).backgroundColor,'#f97316');assert.equal(flat(nodes(forward).find(n=>n.type==='Text').props.style).color,'#ffffff');}}
});
test('corporate navigation: schedule and summary retain measured floating clearance and safe footer on either hand and tablet',async()=>{
 const f=dataFixture();await configuredSalon(f);for(const width of [320,390,768,1024])for(const index of [2,7]){const ui=configurationUI(f,index,{width});ui.props.startAtSteps=true;for(const companyAlignment of ['left','right']){ui.props.companyAlignment=companyAlignment;ui.props.floatingNavigationRef={current:{measureInWindow:fn=>fn(companyAlignment==='left'?0:width-80,400,80,170)}};let tree=ui.render(),scroll=nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref);scroll.props.onLayout();tree=ui.render();scroll=nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref);assert.equal(scroll.props.contentContainerStyle.paddingBottom,84+34+170+8);const footer=nodes(tree).find(n=>n.props.testID==='business-wizard-footer');assert.equal(footer.props.style.position,'absolute');assert.equal(footer.props.style.height,106);ui.emitKeyboard('keyboardWillShow');tree=ui.render();assert.equal(nodes(tree).find(n=>n.type==='ScrollView'&&n.props.ref).props.contentContainerStyle.paddingBottom,84);ui.emitKeyboard('keyboardWillHide');}}
});


test('central company service screen opens camera, gallery, PDF and GO AI, reviews before import and persists without duplicate services',async()=>{
 const f=dataFixture();await configuredSalon(f);let camera=0,gallery=0,pdf=0,capabilities=0,granted=true;
 const ui=configurationUI(f,3,{catalogAdapter:{catalogImportCapabilities:async(id,scope)=>{capabilities++;assert.equal(id,f.store.businessId);assert.equal(scope.ownerUserId,owner);assert.equal(scope.document,'legacy');return {image:true,pdf:true,goAi:true,url:true};}},imagePickerAdapter:{requestCameraPermissionsAsync:async()=>({granted}),launchCameraAsync:async()=>{camera++;return{assets:[{uri:'file:camera.heic',width:4032,height:3024}]};},launchImageLibraryAsync:async()=>{gallery++;return{assets:[{uri:'file:gallery.png',width:1800,height:2600}]};}},documentPickerAdapter:{getDocumentAsync:async()=>{pdf++;return{assets:[{uri:'file:chosen.pdf',size:120}]};}},fileSystemAdapter:{EncodingType:{Base64:'base64'},readAsStringAsync:async()=>'%PDF-selected'}}),{page}=ui.enterStep('StepServicios');
 const control=id=>nodes(page()).find(n=>n.props?.testID===id),sheet=()=>component(page(),'GoOcrImportSheet');
 assert.ok(sheet());assert.equal(sheet().props.visible,false);await control('service-import-go-ai').props.onPress();await sheet().props.onChooseAiCamera();assert.equal(camera,0);assert.equal(sheet().props.cameraMode,true);await sheet().props.onCameraCaptured({uri:'file:camera.heic',width:4032,height:3024});assert.equal(sheet().props.sourceFile.mime,'image/jpeg');assert.equal(sheet().props.visible,true);assert.equal(f.store.getSnapshot().config.services.length,2);sheet().props.onClose();
 await control('service-import-go-ai').props.onPress();await sheet().props.onChooseAiImage();assert.equal(gallery,1);assert.equal(sheet().props.sourceFile.mime,'image/jpeg');const selected=sheet().props.sourceFile;await sheet().props.onTryAi();assert.equal(sheet().props.sourceFile,selected);assert.equal(sheet().props.isAi,true);sheet().props.onClose();await control('service-import-go-ai').props.onPress();await sheet().props.onChooseAiPdf();assert.equal(pdf,1);assert.equal(sheet().props.sourceFile.content_base64,'%PDF-selected');sheet().props.onClose();
 await control('service-import-go-ai').props.onPress();assert.equal(sheet().props.isAi,true);assert.equal(sheet().props.aiAvailable,true);assert.equal(f.store.getSnapshot().config.services.length,2);sheet().props.onClose();
 await control('service-import-go-ai').props.onPress();await sheet().props.onChooseAiCamera();assert.equal(camera,0);sheet().props.onCameraClose();assert.equal(sheet().props.cameraMode,false);assert.equal(sheet().props.visible,true);sheet().props.onClose();
 await sheet().props.onImport([{name:'Tratamiento importado',price:12.5,duration:20,capacity:1,description:'Revisado',kind:'service'}]);assert.equal(f.store.getSnapshot().config.services.length,3);await sheet().props.onImport([{name:'Tratamiento importado',price:12.5,duration:20,capacity:1,description:'Revisado',kind:'service'}]);assert.equal(f.store.getSnapshot().config.services.length,3);assert.equal((await f.make().load()).config.services.at(-1).name,'Tratamiento importado');assert.ok(capabilities>=4);assert.equal(ui.calls.external,0);
});

test('restaurant product confirmation never validates or saves an unrelated unfinished booking-service duration',async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',services:[{catalogId:'existing-pending',name:'Servicio de reserva pendiente',duration:0,price:0,capacity:4}]});
 const before=JSON.parse(JSON.stringify(f.store.getSnapshot().config.services)),ui=configurationUI(f,3),{page}=ui.enterStep('StepServicios');
 const sheet=()=>component(page(),'GoOcrImportSheet');assert.equal(sheet().props.defaultKind,'product');
 const rows=Array.from({length:28},(_,i)=>({name:`Plato independiente ${i+1}`,price:4+i,duration:0,capacity:1,kind:'product',category:i<14?'Entrantes':'Platos',description:'Revisado',variant:''}));
 await sheet().props.onImport(rows);assert.deepEqual(JSON.parse(JSON.stringify(f.store.getSnapshot().config.services)),before);assert.equal(f.store.getSnapshot().config.catalogProducts.length,28);
 const ids=f.store.getSnapshot().config.catalogProducts.map(v=>v.id);await sheet().props.onImport(rows);assert.equal(f.store.getSnapshot().config.catalogProducts.length,28);
 const cold=await f.make().load();assert.deepEqual(cold.config.catalogProducts.map(v=>v.id),ids);assert.deepEqual(JSON.parse(JSON.stringify(cold.config.services)),before);assert.equal(ui.calls.external,0);
 await assert.rejects(sheet().props.onImport([{name:'Servicio nuevo',price:10,duration:0,capacity:1,kind:'service',description:''}]),/duraci|minut|tiempo/i);
});

for(const [sectorId,subId] of [['restauracion','restaurante'],['belleza','peluqueria'],['belleza','unas'],['salud','clinica']])test(subId+' wizard has one GO IA reader, no classic entry points, and accepts sources into the automatic review contract',async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId,subId});const prior=JSON.parse(JSON.stringify(f.store.getSnapshot().config));
 let probes=0,classic=0;const ui=configurationUI(f,3,{catalogAdapter:{catalogImportCapabilities:async(_id,_scope,aiOnly)=>{assert.equal(aiOnly,true);probes++;return{goAi:true};}},imagePickerAdapter:{launchCameraAsync:()=>{classic++;throw Error('Legacy camera forbidden');}}}),{page}=ui.enterStep('StepServicios');
 const control=id=>nodes(page()).find(n=>n.props?.testID===id),sheet=()=>component(page(),'GoOcrImportSheet');
 for(const name of ['camera','gallery','pdf','web'])assert.equal(control('service-import-'+name),undefined);
 const entry=control('service-import-go-ai'),entryStyle=Object.assign({},...(Array.isArray(entry.props.style)?entry.props.style:[entry.props.style]));
 assert.equal(entryStyle.width,entryStyle.height);assert.ok(component(entry,'GoAiIdentity'));
 await control('service-import-go-ai').props.onPress();assert.equal(sheet().props.automaticMenu,true);assert.equal(sheet().props.isAi,true);assert.equal(sheet().props.aiAvailable,true);assert.equal(sheet().props.selectionId,undefined);
 await sheet().props.onChooseAiCamera();assert.equal(sheet().props.cameraMode,true);await sheet().props.onCameraCaptured({uri:'file://accepted',width:2000,height:3000});assert.match(sheet().props.selectionId,/^[0-9a-f-]{36}$/);assert.equal(sheet().props.sourceFile.mime,'image/jpeg');assert.equal(classic,0);assert.equal(probes,1);
 sheet().props.onClose();assert.equal(sheet().props.sourceFile,null);assert.deepEqual(JSON.parse(JSON.stringify(f.store.getSnapshot().config)),prior);assert.equal(ui.calls.external,0);
});

for(const [sectorId,subId]of [['restauracion','restaurante'],['belleza','peluqueria'],['belleza','unas'],['salud','clinica'],['hoteles','hotel']])test(subId+' registered company edits its saved activity directly and first Back leaves configuration',async()=>{
 const f=dataFixture();await configuredSalon(f);await f.store.updateConfig({sectorId,subId});
 const prior=JSON.stringify(f.store.getSnapshot()),ui=configurationUI(f,0,{liveMode:true});let closed=0;
 ui.props.startAtSteps=true;ui.props.onBack=()=>closed++;
 let tree=ui.render();tree=ui.render();assert.equal(component(tree,'Step0Actividad'),undefined);assert.ok(component(tree,'StepNombre'));
 await ui.props.goPrevRef.current();assert.equal(closed,1);assert.equal(JSON.stringify(f.store.getSnapshot()),prior);
 const panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel;
 const props={visible:true,initialModulo:'empresa_config',onClose(){}};ui.renderComponent(panel,props);const page=ui.renderComponent(panel,props);
 assert.equal(component(page,'EmpresaConfigScreen').props.startAtSteps,true);
});


test("business recovery issues stay inside Empresa with an actionable retry, no editor fallback and preserved navigation",async()=>{
 const f=dataFixture();f.syncProblem=true;let retried=0;f.retrySync=async()=>{retried++;};
 const ui=uiFixture(f),Panel=ui.load('components/empresa/EmpresaPanel.tsx').EmpresaPanel,props={visible:true,previewReadOnly:true,initialModulo:'empresa_config',onClose(){}};
 ui.render(Panel,props);let tree=ui.render(Panel,props);assert.ok(nodes(tree).some(n=>n.props.testID==='business-sync-problem'));
 assert.equal(component(tree,'EmpresaConfigScreen'),undefined);assert.equal(ui.alerts.length,0);
 const retry=button(tree,'Reintentar sincronización');assert.ok(retry);await retry.props.onPress();assert.equal(retried,1);
 f.syncProblem=false;tree=ui.render(Panel,props);assert.equal(nodes(tree).some(n=>n.props.testID==='business-sync-problem'),false);assert.ok(component(tree,'EmpresaConfigScreen'));
});


test('restaurant table conditions survive the shared configuration store and a fresh instance',async()=>{
 const f=dataFixture();await f.store.load();const conditions={version:1,durationMinutes:105,bufferMinutes:15,shifts:[{from:'14:00',to:'16:00'}]};
 await f.store.updateConfig({sectorId:'restauracion',subId:'restaurante',restaurantBooking:conditions});
 const fresh=f.make();await fresh.load();assert.deepEqual(plain(fresh.getSnapshot().config.restaurantBooking),conditions);
 const other=dataFixture('88888888-8888-4888-8888-888888888888',f.shared);await other.store.load();assert.equal(other.store.getSnapshot().config.restaurantBooking,undefined);
});

test('food pickup has optional products and no staff/floor-plan requirement; beauty keeps service duration',()=>{
 const base={...initial,businessName:'COMERCIO SINTÉTICO',address:'LOCALIDAD SINTÉTICA',sectorId:'alimentacion',subId:'pescaderia',completedSteps:[0,1,2,3,4,5,7]};
 const food=storeModule.getBusinessDemoSetupState(base,null);assert.equal(food.missingFields[3].length,0);assert.equal(food.missingFields[4].length,0);assert.equal(food.stepOrder.includes(6),false);
 const beauty=storeModule.getBusinessDemoSetupState({...base,sectorId:'belleza',subId:'peluqueria',services:[{name:'SERVICIO SINTÉTICO',duration:0,price:0}]},null);assert.ok(beauty.missingFields[3].some(x=>x.startsWith('serviceDuration')));assert.ok(beauty.missingFields[4].includes('spaces'));
});

test('food preparation uses the same wizard without asking for a physical space group',async()=>{const f=dataFixture();await f.store.updateConfig({sectorId:'alimentacion',subId:'pescaderia',completedSteps:[0,1,2,3]});const ui=configurationUI(f,4),{step}=ui.enterStep('StepPickup');assert.equal(step.type.name,'StepPickup');assert.equal(component(ui.render(),'StepEspacios'),undefined);});
