import { loadAuthSession } from "./helpers/auth-session-fixture.mjs";
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const user = '11111111-1111-4111-8111-111111111111';
const business = '22222222-2222-4222-8222-222222222222';
const service = '33333333-3333-4333-8333-333333333333';
const booked = '44444444-4444-4444-8444-444444444444';
const demo = { id: 'demo_biz_padel', name: 'Demo local', bookingActive: true };
const plain = value => JSON.parse(JSON.stringify(value));

function fixture() {
  const storage = new Map([
    ['go_supabase_session_v1', JSON.stringify({ access_token: 'test-only', user: { id: user } })],
    ['go_businesses_v1', JSON.stringify([demo])],
    ['go_bookable_items_v1', JSON.stringify([{ id: service, businessId: business, title: 'Cache local', active: true }])],
  ]);
  const calls = [];
  const behavior = { businesses: [], services: [], bookings: [], staff: [], availability: [], contractReady: false, bookingReply: null, status: 200 };
  // Simulate the phone's +02:00 locale for zone-less slots, independently of CI.
  class PhoneDate extends Date {
    constructor(...args) {
      if (typeof args[0] === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(args[0])) args[0] += '+02:00';
      super(...args);
    }
    localParts() { return new Date(this.getTime() + 2 * 60 * 60 * 1000); }
    getFullYear() { return this.localParts().getUTCFullYear(); }
    getMonth() { return this.localParts().getUTCMonth(); }
    getDate() { return this.localParts().getUTCDate(); }
    getHours() { return this.localParts().getUTCHours(); }
    getMinutes() { return this.localParts().getUTCMinutes(); }
    getSeconds() { return this.localParts().getUTCSeconds(); }
  }
  const storageApi = {
    getItem: async key => storage.get(key) ?? null,
    setItem: async (key, value) => storage.set(key, value),
    multiRemove: async keys => keys.forEach(key => storage.delete(key)),
  };
  let sessionApi;
  const context = {
    exports: {}, Date: PhoneDate, Headers, process: { env: { EXPO_PUBLIC_API_URL: 'https://test.invalid/api' } },
    console: { log() {}, warn() {} },
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return { default: storageApi };
      if (name === '@/lib/authSession') return sessionApi;
      if (name === './goSearchAliases') return { normalize: value => value.toLowerCase(), expandSearchTerms: value => [value.toLowerCase()] };
      throw new Error(`Unexpected import: ${name}`);
    },
    fetch: async (url, init) => {
      calls.push({ url, init });
      if (behavior.status !== 200) return Response.json({ error: 'Backend unavailable' }, { status: behavior.status });
      if (url.includes('/staff?')) return Response.json(behavior.staff);
      if (url.includes('/availability?')) return Response.json(behavior.availability);
      if (url.includes('/booking-capabilities')) return behavior.contractReady ? Response.json({version:2,multiService:true}) : Response.json({code:'MULTI_SERVICE_UNAVAILABLE'}, {status:503});
      if (init.method === 'POST') {
        assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-only');
        return Response.json([behavior.bookingReply ?? { id: booked, ...JSON.parse(init.body) }], { status: 201 });
      }
      return Response.json(url.includes('/services') ? behavior.services : url.includes('/bookings') ? behavior.bookings : behavior.businesses);
    },
  };
  sessionApi = loadAuthSession(context, storageApi);
  vm.runInNewContext(ts.transpileModule(readFileSync('data/booking.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, context);
  return { api: context.exports, auth: sessionApi, storage, calls, behavior, Date: PhoneDate };
}

test('empty live customer catalogue never offers local demos; legacy local reads stay unchanged', async () => {
  const f = fixture();
  assert.deepEqual(plain(await f.api.getActivebusinesses()), []);
  assert.deepEqual(plain(await f.api.searchBusinesses('padel')), []);
  assert.deepEqual(plain(await f.api.getBusinesses()), [demo]);
});

test('customer catalogue preserves backend failures rather than falling back to demo businesses', async () => {
  const f = fixture(); f.behavior.status = 503;
  await assert.rejects(f.api.searchBusinesses('padel'), error => error.status === 503);
  assert.equal(f.storage.has('go_supabase_session_v1'), false, 'Migration removes the plaintext copy');
  assert.equal((await f.auth.readAuthSession()).user.id, user, 'Temporary backend failure preserves protected authentication');
  assert.deepEqual(plain(await f.api.getBusinesses()), [demo]);
});

test('live business services do not fall back to stale local items in customer mode', async () => {
  const f = fixture();
  assert.deepEqual(plain(await f.api.getBookableItems(business, true)), []);
  assert.equal((await f.api.getBookableItems(business)).length, 1);
  f.behavior.status = 503;
  await assert.rejects(f.api.getBookableItems(business, true), error => error.status === 503);
});

test('only live bookable UUID businesses enter the customer catalogue', async () => {
  const f = fixture();
  f.behavior.businesses = [{ id: business, name: 'Published', booking_enabled: true },
    { id: service, name: 'Disabled', booking_enabled: false }, { id: demo.id, name: 'Local' }];
  assert.deepEqual(plain((await f.api.getActivebusinesses()).map(row => row.id)), [business]);
});

const candidate = { id: 'local-hold', businessId: business, bookableItemId: service,
  customerId: 'me', status: 'CONFIRMED', startDatetime: '2035-10-07T10:00:00',
  endDatetime: '2035-10-07T11:00:00', unitsReserved: 1, peopleCount: 1 };

test('stale demo business/service/professional selections cannot send a real confirmation or erase a hold', async () => {
  for (const fields of [{ businessId: demo.id }, { bookableItemId: 'local-service' }, { staffId: 'st-isa' }]) {
    const f = fixture();
    f.storage.set('go_bookings_v1', JSON.stringify([candidate]));
    await assert.rejects(f.api.checkAndClaimBookingSlot({ ...candidate, ...fields }),
      error => error.code === 'LOCAL_BOOKING_NOT_SUPPORTED');
    assert.equal(f.calls.length, 0);
    assert.deepEqual(JSON.parse(f.storage.get('go_bookings_v1')), [candidate]);
  }
});

test('real confirmation sends session identity, valid IDs, UTC instants and unchanged status/notes', async () => {
  const f = fixture();
  const result = await f.api.checkAndClaimBookingSlot({ ...candidate, notes: 'Nota del usuario' });
  assert.equal(result.ok, true);
  assert.equal(result.booking.id, booked);
  assert.equal(result.booking.startDatetime, candidate.startDatetime);
  assert.equal(result.booking.endDatetime, candidate.endDatetime);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(JSON.parse(f.calls[0].init.body), {
    business_id: business, service_id: service, staff_id: null, customer_id: user,
    starts_at: '2035-10-07T08:00:00.000Z', ends_at: '2035-10-07T09:00:00.000Z',
    status: 'CONFIRMED', notes: 'Nota del usuario',
  });
});

test('explicit offsets preserve their instant and failed confirmations never become a local success', async () => {
  const f = fixture();
  await f.api.checkAndClaimBookingSlot({ ...candidate, startDatetime: '2035-10-07T10:00:00-04:00', endDatetime: '2035-10-07T11:00:00-04:00' });
  assert.equal(JSON.parse(f.calls[0].init.body).starts_at, '2035-10-07T14:00:00.000Z');
  const rejected = fixture(); rejected.behavior.status = 400;
  await assert.rejects(rejected.api.checkAndClaimBookingSlot(candidate), error => error.status === 400);
  assert.equal(rejected.storage.has('go_bookings_v1'), false);
});

test('UTC transport crossing midnight returns the selected local calendar day and hour', async () => {
  const f = fixture();
  const result = await f.api.checkAndClaimBookingSlot({ ...candidate,
    startDatetime: '2035-10-07T00:30:00', endDatetime: '2035-10-07T01:30:00' });
  assert.equal(JSON.parse(f.calls[0].init.body).starts_at, '2035-10-06T22:30:00.000Z');
  assert.equal(result.booking.startDatetime, '2035-10-07T00:30:00');
  assert.equal(result.booking.endDatetime, '2035-10-07T01:30:00');
  const bridge = { exports: {}, Date: f.Date, console: { log() {}, warn() {} }, require(name) {
    if (name === '@/data/booking') return f.api;
    if (name === './goLogStore') return goLogStore.exports;
    if (name === './goTaskAccess') return taskAccess.exports;
    if (name === '@react-native-async-storage/async-storage') return { default: {
      getItem: async key => f.storage.get(key) ?? null,
      setItem: async (key, value) => f.storage.set(key, value),
    } };
    throw new Error(name);
  } };
  const taskAccess = { ...bridge, exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync('lib/goTaskAccess.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, taskAccess);
  const goLogStore = { ...bridge, exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync('lib/goLogStore.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, goLogStore);
  vm.runInNewContext(ts.transpileModule(readFileSync('lib/goLogBridge.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, bridge);
  await bridge.exports.syncBookingToGoLog(result.booking, { id: business, name: 'Published' }, { id: service, title: 'Service' });
  const [entry] = JSON.parse(f.storage.get('go_log_v1'));
  assert.equal(entry.dateISO, '2035-10-07');
  assert.equal(entry.time, '00:30');
  assert.equal(entry.startTime, '00:30');
  assert.equal(entry.endTime, '01:30');
});


test('multi-service confirmation against an old contract makes no booking write and preserves the HOLD', async () => {
 const f=fixture(),hold={...candidate,status:'HOLD'},services=[{id:service,title:'Corte',durationMinutes:30,price:12},{id:business,title:'Tinte',durationMinutes:30,price:20}];
 f.storage.set('go_bookings_v1',JSON.stringify([hold]));
 await assert.rejects(f.api.checkAndClaimBookingSlot({...candidate,services}),error=>error.code==='MULTI_SERVICE_UNAVAILABLE');
 assert.equal(f.calls.length,1);assert.ok(f.calls[0].url.endsWith("/booking-capabilities"));assert.deepEqual(JSON.parse(f.storage.get('go_bookings_v1')),[hold]);
});

test('v2 transport preserves all services, UTC interval, stable retry identity and canonical response',async()=>{
 const f=fixture(),second=business,services=[{id:service,title:'Corte',durationMinutes:30,price:12},{id:second,title:'Tinte',durationMinutes:60,price:20}];
 f.behavior.contractReady=true;
 f.behavior.bookingReply={id:booked,business_id:business,service_id:service,service_ids:[service,second],customer_id:user,
  starts_at:'2035-10-07T08:00:00Z',ends_at:'2035-10-07T09:30:00Z',status:'CONFIRMED',
  service_details:services,total_price:32,total_duration_minutes:90,currency:'EUR'};
 const input={...candidate,services,endDatetime:'2035-10-07T11:30:00'};
 f.storage.set('go_bookings_v1',JSON.stringify([{...input,status:'HOLD'}]));
 const first=await f.api.checkAndClaimBookingSlot(input),secondResult=await f.api.checkAndClaimBookingSlot(input);
 assert.equal(first.ok,true);assert.equal(secondResult.booking.id,first.booking.id);assert.equal(first.booking.services.length,2);
 const writes=f.calls.filter(call=>call.init.method==='POST');assert.equal(writes.length,2);
 const body=JSON.parse(writes[0].init.body);assert.deepEqual(body.service_ids,[service,second]);assert.equal(body.request_key,candidate.id);
 assert.equal(body.ends_at,'2035-10-07T09:30:00.000Z');assert.equal('price' in body,false);assert.equal('services' in body,false);
 assert.equal(JSON.parse(writes[1].init.body).request_key,body.request_key);assert.deepEqual(JSON.parse(f.storage.get('go_bookings_v1')),[]);
 f.behavior.bookings=[f.behavior.bookingReply];const reopened=await f.api.getLiveCustomerBookings();
 assert.deepEqual(plain(reopened[0].services),services.map(service=>({...service,priceKnown:true})));assert.equal(reopened[0].endDatetime,input.endDatetime);
});

test('malformed multi-service selections and missing stable request keys cannot write',async()=>{
 for(const patch of [{services:[]},{services:[{id:service},{id:service}]},{services:[{id:service},{id:'demo'}]},
  {id:undefined,services:[{id:service},{id:business}]}]){
  const f=fixture();await assert.rejects(f.api.checkAndClaimBookingSlot({...candidate,...patch}));assert.equal(f.calls.length,0);
 }
});

test('v2 response cannot silently discard a selected service',async()=>{
 const f=fixture();f.behavior.contractReady=true;
 await assert.rejects(f.api.checkAndClaimBookingSlot({...candidate,services:[{id:service},{id:business}]}),error=>error.code==='INVALID_BOOKING_CONTRACT');
 assert.equal(f.calls.filter(call=>call.init.method==='POST').length,1);
});

test('live slot preview uses aggregate duration, every specialty and the whole busy interval',async()=>{
 const f=fixture(),pro=booked;
 f.behavior.services=[{id:service,business_id:business,name:'Corte',duration_minutes:30,price:12,active:true},
  {id:user,business_id:business,name:'Tinte',duration_minutes:60,price:20,active:true}];
 f.behavior.staff=[{id:pro,business_id:business,display_name:'Profesional',active:true,ui_metadata:{serviceIds:[service,user]}}];
 const day='2035-10-07',weekday=new f.Date(day+'T00:00:00').getDay();
 f.behavior.availability=[{id:'shift',business_id:business,staff_id:pro,weekday,start_time:'09:00:00',end_time:'12:00:00',active:true}];
 f.behavior.bookings=[{id:service,business_id:business,service_id:service,staff_id:pro,customer_id:user,
  starts_at:'2035-10-07T08:00:00Z',ends_at:'2035-10-07T08:15:00Z',status:'CONFIRMED'}];
 const slots=await f.api.getAllSlots(business,service,day,pro,[service,user]);
 assert.equal(slots.length,2);assert.equal(slots[0].startDatetime,day+'T09:00:00');assert.equal(slots[0].endDatetime,day+'T10:30:00');assert.equal(slots[0].isAvailable,false);assert.equal(slots[1].isAvailable,true);
 f.behavior.staff[0].ui_metadata.serviceIds=[service];assert.deepEqual(plain(await f.api.getAllSlots(business,service,day,pro,[service,user])),[]);
});
