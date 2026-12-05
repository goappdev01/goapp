import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
const compiled = await build({ entryPoints: [fileURLToPath(new URL('../components/espacios/localModelIncidentRepository.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm', plugins: [{ name: 'native-storage-port', setup(b) {
    b.onResolve({ filter: /^@react-native-async-storage\/async-storage$/ }, () => ({ path: 'port', namespace: 'test-storage' }));
    b.onLoad({ filter: /.*/, namespace: 'test-storage' }, () => ({ contents: 'export default {}', loader: 'js' }));
  } }] });
const { createLocalModelIncidentRepository } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const user = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const space = '33333333-3333-4333-8333-333333333333', version = '44444444-4444-4444-8444-444444444444';
const request = '55555555-5555-4555-8555-555555555555';
const fixture = () => { const data = new Map(); return { data,
  getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { data.set(key, value); } }; };
const record = () => ({ id: 'incident-one', number: 1, title: 'Revisión', description: 'Punto real en el contrato de prueba',
  createdAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z', detectedOn: '2026-12-02',
  plannedFor: '2026-12-03', status: 'pendiente', priority: 'media', responsibleId: user,
  anchor: { homeId: 'private-space', roomId: 'sin_asignar', modelVersion: 'colmap-' + 'a'.repeat(32),
    surfaceId: 'mesh-0', point: { x: 1.23456789, y: 2, z: 3 }, normal: { x: 0, y: 1, z: 0 },
    camera: { position: { x: 4, y: 5, z: 6 }, yaw: .1, pitch: .2 } },
  spatialAnchor: { spaceId: space, versionId: version, roomId: null,
    location: { mode: 'mesh3d', frameId: version, surfaceId: 'mesh-0', point: { x: 1.23456789, y: 2, z: 3 },
      normal: { x: 0, y: 1, z: 0 }, camera: { position: { x: 4, y: 5, z: 6 }, yaw: .1, pitch: .2 }, calibratedMeters: false } },
  attachments: [{ id: 'photo-one', fileKey: `go-espacios-demo/${user}/photo-one.jpg`, kind: 'photo', mimeType: 'image/jpeg', bytes: 42 }] });

test('local adapter persists the same anchor/photo contract across reload, isolates accounts and replays without duplicates', async () => {
  const storage = fixture(), repo = createLocalModelIncidentRepository(storage), value = record();
  const first = await repo.put(user, space, value, -1, request);
  assert.equal(first.revision, 0);
  assert.deepEqual(await repo.put(user, space, value, -1, request), first);
  const restored = createLocalModelIncidentRepository(storage);
  assert.deepEqual((await restored.load(user, space))[0].record, value);
  assert.deepEqual(await restored.load(other, space), []);
  assert.equal((await restored.all(user)).length, 1);
  await assert.rejects(repo.put(other, space, value, -1, request), /Revisa/);
  await assert.rejects(repo.put(user, space, { ...value, title: 'Changed request' }, -1, request), /solicitud anterior/);
});

test('revision conflicts cannot overwrite changes or move the anchor/detection date; resolving keeps the original point', async () => {
  const repo = createLocalModelIncidentRepository(fixture()), value = record();
  await repo.put(user, space, value, -1, request);
  const next = { ...value, status: 'resuelta', resolvedAt: '2026-12-02T11:00:00Z', plannedFor: undefined };
  const saved = await repo.put(user, space, next, 0, '66666666-6666-4666-8666-666666666666');
  assert.equal(saved.revision, 1); assert.equal(saved.record.plannedFor, undefined);
  assert.deepEqual(saved.record.spatialAnchor.location.point, value.spatialAnchor.location.point);
  await assert.rejects(repo.put(user, space, value, 0, '77777777-7777-4777-8777-777777777777'), /ha cambiado/);
  await assert.rejects(repo.put(user, space, { ...next, detectedOn: '2026-12-01' }, 1,
    '88888888-8888-4888-8888-888888888888'), /detección/);
});

test('estimated hybrid surfaces persist their own version without migrating existing reconstructed anchors', async () => {
  const storage = fixture(), repo = createLocalModelIncidentRepository(storage), previous = record();
  await repo.put(user, space, previous, -1, request);
  const hybrid = structuredClone(previous);
  hybrid.id = 'estimated-incident'; hybrid.number = 2;
  hybrid.anchor.modelVersion = 'hybrid-' + 'b'.repeat(32);
  hybrid.anchor.surfaceId = 'estimated:pared-entrada';
  hybrid.spatialAnchor.versionId = '99999999-9999-4999-8999-999999999999';
  hybrid.spatialAnchor.location.frameId = hybrid.spatialAnchor.versionId;
  hybrid.spatialAnchor.location.surfaceId = hybrid.anchor.surfaceId;
  const id = '66666666-6666-4666-8666-666666666666';
  const saved = await repo.put(user, space, hybrid, -1, id);
  assert.deepEqual(await repo.put(user, space, hybrid, -1, id), saved);
  const restored = await createLocalModelIncidentRepository(storage).load(user, space);
  assert.deepEqual(restored.find(r => r.id === previous.id).record.spatialAnchor, previous.spatialAnchor);
  assert.deepEqual(restored.find(r => r.id === hybrid.id).record, hybrid);
  assert.equal(restored.length, 2);
  assert.deepEqual(await repo.load(other, space), []);
});

test('old local records can add a verified anchor on explicit edit without losing legacy fields or dates',async()=>{
 const storage=fixture(),repo=createLocalModelIncidentRepository(storage),value={...record(),history:[{id:'h',summary:'Antes'}],comments:[{id:'c',text:'Original'}]};
 await repo.put(user,space,value,-1,request);
 const key=[...storage.data.keys()].find(k=>!k.endsWith(':index')),doc=JSON.parse(storage.data.get(key));delete doc.rows[0].record.spatialAnchor;delete doc.rows[0].record.detectedOn;storage.data.set(key,JSON.stringify(doc));
 const loaded=(await repo.load(user,space))[0];assert.equal(loaded.record.spatialAnchor,undefined);
 const next={...loaded.record,title:'Edición compatible',spatialAnchor:value.spatialAnchor};
 const saved=await repo.put(user,space,next,0,'66666666-6666-4666-8666-666666666666');
 assert.deepEqual(saved.record.anchor,value.anchor);assert.deepEqual(saved.record.history,value.history);assert.deepEqual(saved.record.attachments,value.attachments);assert.equal(saved.record.detectedOn,undefined);
 const moved={...saved.record,spatialAnchor:{...value.spatialAnchor,location:{...value.spatialAnchor.location,point:{x:99,y:2,z:3}}}};
 await assert.rejects(repo.put(user,space,moved,1,'77777777-7777-4777-8777-777777777777'),/ubicación/);
});
