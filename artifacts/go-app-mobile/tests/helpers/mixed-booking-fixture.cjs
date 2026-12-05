const fs=require('fs'),path=require('path'),vm=require('vm');
const ts = require('typescript'), owner = '11111111-1111-4111-8111-111111111111', business = '22222222-2222-4222-8222-222222222222', service = '33333333-3333-4333-8333-333333333333', professional = '44444444-4444-4444-8444-444444444444';
const plain = x => JSON.parse(JSON.stringify(x));
function modules(api) { const cache = new Map(); function load(file) { file = path.resolve(file); if (cache.has(file))
    return cache.get(file); const exports = {}; cache.set(file, exports); vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports, console, Date, Intl, Set, Map, URLSearchParams, require(name) { if(name === '@workspace/api-zod') return load(path.resolve('../../lib/api-zod/src/pickup.ts')); if (name === 'react')
        return {}; if (name === '@react-native-async-storage/async-storage')
        return { getItem() { throw Error('Real storage forbidden'); } }; if (name === './booking')
        return api; if (name === './catalogAssociations')
        return {}; if (name.startsWith('.') || name.startsWith('@/'))
        return load((name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(file), name)) + '.ts'); throw Error('External dependency forbidden ' + name); } }, { filename: file }); return exports; } return load; }
const seed = { businessName: '', address: '', cartaUrl: '', sectorId: null, subId: null, plantillaItems: [], activeDays: [0, 1, 2, 3, 4], openFrom: '09:00', openTo: '11:00', daySchedules: {}, services: [], paymentPolicy: 0, approvalPolicy: 0, cancelPolicy: 0, bookingEnabled: false, completedSteps: [], paymentMethod: null, isBusinessActive: false, staffSchedules: {} };
async function fixture() {
    const calls = [], memory = new Map();
    let offline = false, source;
    const api = { getAuthenticatedUserId: async () => owner, supabaseApiRequest: async () => { if (offline)
            throw Error('Explicit offline fixture'); return source; }, getOwnedBookableItems: async () => [{ id: service, businessId: business, title: 'Servicio servidor', active: true, visible: true }], getOwnedStaff: async () => [{ id: professional, businessId: business, active: true, name: 'Profesional servidor', serviceIds: [service] }], getTimelineAvailability: async (...a) => { calls.push(a); return { availableDates: ['2030-01-08'], slots: [] }; }, BookingApiError: class extends Error {
        } };
    const load = modules(api), stores = load('data/businessDemoStore.ts'), repos = load('data/demoBookingRepository.ts'), storage = { getItem: async (k) => memory.get(k) ?? null, setItem: async (k, v) => memory.set(k, v) };
    const make = companyId => stores.createBusinessDemoStore({ ownerUserId: owner, companyId, storage, canUse: () => true, initialConfig: seed });
    const local = make('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), baseServer = make('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    for (const store of [local, baseServer]) {
        await store.updateConfig({ businessName: 'Negocio ficticio', address: 'Dirección ficticia', sectorId: 'belleza', subId: 'peluqueria', services: [{ name: 'Corte', duration: 30, price: 0 }], plantillaItems: [{ id: 'p', label: 'Profesional', count: 1, staffNames: ['Profesional ficticio'], staffServices: [['Corte']] }], completedSteps: [0, 1, 2, 3, 4, 5, 6, 7] });
        await store.saveFloorPlan({ id: store.planId, businessId: store.businessId, updatedAt: 1, elements: [{ id: 'chair', type: 'silla', label: 'Profesional ficticio', x: 10, y: 20, width: 30, height: 40, capacity: 1, status: 'disponible', reservable: true }] });
    }
    const server = new Proxy(baseServer, { get: (t, k) => k === 'serverBookings' ? true : Reflect.get(t, k) }), base = repos.createDemoBookingRepository(baseServer), item = (await base.getBookableItems(baseServer.businessId))[0], staff = (await base.getStaff(baseServer.businessId))[0];
    source = { sourceId: server.businessId, businessId: business, timezone: 'Europe/Madrid', serviceLinks: [{ id: service, sourceId: item.id }], staffLinks: [{ id: professional, sourceId: staff.id }], bookingLinks: [] };
    let selected = server;
    const catalog = { ownerUserId: owner, getStores: () => [local, server], getSelectedStore: () => selected, subscribe: () => () => { } };
    return { local, server, repo: () => repos.createDemoCatalogBookingRepository(catalog, { now: () => Date.parse('2030-01-07T08:00:00') }), calls, make, select: s => { selected = s; }, failRemote: () => { offline = true; } };
}
module.exports={fixture,plain,owner,business,service,professional};
