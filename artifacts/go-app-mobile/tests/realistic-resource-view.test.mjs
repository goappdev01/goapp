import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), ts = require('typescript'), THREE = require('three');
const compile = source => ts.transpileModule(source, { fileName: 'module.ts', compilerOptions: { module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
const assetScope = { exports: {} };
vm.runInNewContext(compile(fs.readFileSync('components/espacios/spaceAssetContract.ts', 'utf8')), assetScope);
const scope = { exports: {}, URL, require: () => assetScope.exports };
vm.runInNewContext(compile(fs.readFileSync('components/booking/realisticResourceViewModel.ts', 'utf8')), scope);
const { resourceAvailability, resourceAnchorMatches, activeResourceBindings, resourceModelCanOpen,
  readResourceViewerMessage } = scope.exports;
const model = { id: 'm', spaceId: 's', versionId: 'v', authorized: true, state: 'publicado_dev', assetRef: 'test-room-v1' };
const anchor = { spaceId: 's', versionId: 'v', roomId: null, location: { mode: 'mesh3d', frameId: 'v', surfaceId: 'wall',
  point: { x: 1, y: 1, z: 0 }, normal: { x: 0, y: 0, z: 1 },
  camera: { position: { x: 1, y: 1, z: 3 }, yaw: 0, pitch: 0 }, calibratedMeters: false } };
const binding = { resourceId: 'existing-resource-id', modelVersionId: 'v', anchor, reviewed: true };
const packet = (kind, value, extra = {}) => JSON.stringify({ type: 'GO_SPACE_MODEL', kind, value,
  spaceId: 's', versionId: 'v', ...extra });

test('availability is supplied by the existing engine; unknown never means available', () => {
  assert.equal(resourceAvailability(true), 'unknown');
  assert.equal(resourceAvailability(true, '__proto__'), 'unknown');
  assert.equal(resourceAvailability(true, 'available'), 'available');
  assert.equal(resourceAvailability(false, 'available'), 'unavailable');
  assert.equal(resourceAvailability(true, 'occupied'), 'occupied');
});

test('binding uses exact resource id, space, version, frame and finite coordinates', () => {
  assert.equal(resourceAnchorMatches(anchor, model), true);
  for (const bad of [null, {}, { ...anchor, spaceId: 'other' }, { ...anchor, versionId: 'old' },
    { ...anchor, location: { ...anchor.location, frameId: 'old' } },
    { ...anchor, location: { ...anchor.location, point: { x: Infinity, y: 0, z: 0 } } },
    { ...anchor, location: { ...anchor.location, camera: null } }])
    assert.equal(resourceAnchorMatches(bad, model), false);
  assert.equal(activeResourceBindings(model, [binding, binding], ['existing-resource-id'], false).length, 1);
  assert.equal(activeResourceBindings(model, [binding], ['different-resource'], false).length, 0);
  assert.equal(activeResourceBindings(model, [{ ...binding, reviewed: false }], ['existing-resource-id'], false).length, 0);
  assert.equal(activeResourceBindings(model, [{ ...binding, reviewed: false }], ['existing-resource-id'], true).length, 1);
  assert.equal(activeResourceBindings({ ...model, authorized: false }, [binding], ['existing-resource-id'], true).length, 1);
  assert.equal(activeResourceBindings({ ...model, authorized: false }, [binding], ['existing-resource-id'], false).length, 0);
});

test('only an authorized version opens; customer cannot open an unreviewed private version', () => {
  assert.equal(resourceModelCanOpen(model, 'data:model/gltf-binary;base64,AAAA', false), true);
  assert.equal(resourceModelCanOpen({ ...model, assetRef: undefined }, 'data:model/gltf-binary;base64,AAAA', false), false);
  assert.equal(resourceModelCanOpen({ ...model, state: 'revision' }, 'https://example.invalid/signed', false), false);
  assert.equal(resourceModelCanOpen({ ...model, state: 'revision' }, 'https://example.invalid/signed', true), true);
  for (const url of ['javascript:alert(1)', 'https://user:secret@example.invalid/model', 'not-a-url'])
    assert.equal(resourceModelCanOpen(model, url, true), false);
  assert.equal(resourceModelCanOpen({ ...model, authorized: false }, 'https://example.invalid/model', true), true);
  assert.equal(resourceModelCanOpen({ ...model, authorized: false }, 'https://example.invalid/model', false), false);
});

test('runtime protocol rejects stale messages, foreign pins and customer picking', () => {
  assert.equal(readResourceViewerMessage('not-json', model, [binding], true), null);
  assert.equal(readResourceViewerMessage(packet('ready', {}, { versionId: 'old' }), model, [binding], true), null);
  assert.equal(readResourceViewerMessage(packet('resource', 'foreign-id'), model, [binding], true), null);
  assert.equal(readResourceViewerMessage(packet('selection', anchor), model, [binding], false), null);
  assert.equal(readResourceViewerMessage(packet('selection', anchor), model, [binding], true).kind, 'selection');
});

test('runtime protocol accepts exact pins and finite download progress without inventing a timeout', () => {
  assert.equal(readResourceViewerMessage(packet('resource', binding.resourceId), model, [binding], false).resourceId, binding.resourceId);
  assert.equal(readResourceViewerMessage(packet('selection', anchor), model, [binding], true).anchor.spaceId, 's');
  assert.equal(readResourceViewerMessage(packet('progress', { loaded: 10, total: 40 }), model, [], true).fraction, .25);
  assert.equal(readResourceViewerMessage(packet('progress', { loaded: 10, total: 0 }), model, [], true).fraction, null);
});

test('real store draft remains reviewable, then explicit publication exposes the same reviewed resource to customer', async () => {
  const modules = new Map();
  function loadTs(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const target = { exports: {}, require: specifier => loadTs(path.resolve(path.dirname(filename), `${specifier}.ts`)) };
    vm.runInNewContext(compile(fs.readFileSync(filename, 'utf8')), target); modules.set(filename, target.exports);
    return target.exports;
  }
  const { createRealisticBookingStore } = loadTs('data/realisticBookingStore.ts');
  const { emptyRealisticPriceComponents } = loadTs('data/realisticBookingContract.ts');
  const disk = new Map(), store = createRealisticBookingStore({ scope: { ownerUserId: 'owner-synthetic', businessId: 'company-synthetic' },
    storage: { getItem: async key => disk.get(key) ?? null, setItem: async (key, value) => disk.set(key, value) },
    canUse: () => true, isAdmin: () => true, now: () => '2026-12-05T10:00:00.000Z' });
  await store.load();
  await store.savePlan({ id: 'zero-dev', label: 'Synthetic DEV terms', minM2: 1, maxM2: 100,
    setupCents: 0, monthlyCents: 0, annualCents: null, conditions: 'No charges', published: true,
    components: emptyRealisticPriceComponents() }, 0);
  await store.confirmContract({ planId: 'zero-dev', areaM2: 20, cadence: 'mensual' }, 1);
  const draft = await store.saveVersion({ ...model, label: 'Synthetic room', createdAt: '2026-12-05T10:00:00.000Z' }, 2);
  assert.equal(draft.versions[0].authorized, false);
  assert.equal(resourceModelCanOpen(draft.versions[0], 'data:model/gltf-binary;base64,AAAA', true), true);
  assert.equal(resourceModelCanOpen(draft.versions[0], 'data:model/gltf-binary;base64,AAAA', false), false);
  const picked = readResourceViewerMessage(packet('selection', anchor), draft.versions[0], [], true);
  await store.saveBindings('v', [{ ...binding, anchor: picked.anchor }], 3);
  const published = await store.publishVersion('v', { authorized: true, resourceIds: [binding.resourceId] }, 4);
  assert.equal(published.activeVersionId, 'v');
  assert.equal(resourceModelCanOpen(published.versions[0], 'data:model/gltf-binary;base64,AAAA', false), true);
  assert.equal(activeResourceBindings(published.versions[0], published.bindings, [binding.resourceId], false)[0].resourceId, binding.resourceId);
  assert.equal(readResourceViewerMessage(packet('resource', binding.resourceId), published.versions[0], published.bindings, false).resourceId, binding.resourceId);
  assert.equal(published.contract.realEntitlement, false);
});

const dom = fs.readFileSync('components/espacios/SpaceModelReview.dom.tsx', 'utf8');
const ast = ts.createSourceFile('viewer.tsx', dom, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(name, predicate) { let found; const walk = node => { if (predicate(node) && node.name?.getText(ast) === name) found = node;
  ts.forEachChild(node, walk); }; walk(ast); return found; }
test('resource choice delegates acceptance to parent; a rejected hold change cannot move the camera', () => {
  const source = fs.readFileSync('components/booking/RealisticResourceView.tsx', 'utf8');
  const tree = ts.createSourceFile('view.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration; const walk = node => { if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'selectResource') declaration = node;
    ts.forEachChild(node, walk); }; walk(tree);
  const calls = [], focus = [];
  const runtime = { onSelectResource: id => { calls.push(id); return undefined; }, setFocus: value => focus.push(value),
    selectedResourceId: 'original-held-resource', activeBindings: [binding] };
  vm.runInNewContext(compile(`const ${declaration.getText(tree)};this.select=selectResource;`), runtime);
  runtime.select('other-resource');
  assert.deepEqual(calls, ['other-resource']); assert.deepEqual(focus, []);
  assert.match(source, /\[selectedResourceId, selectedAnchorKey, loadKey\]/);
});

test('actual renderer creates separate resource pins and filters cross-version anchors', () => {
  const fn = find('updateResourcePins', ts.isFunctionDeclaration), runtime = { THREE };
  vm.runInNewContext(compile(`${fn.getText(ast)};this.update=updateResourcePins`), runtime);
  const group = new THREE.Group(); group.userData.radius = 3;
  runtime.update(group, [{ id: 'resource', color: '#16a34a', anchor },
    { id: 'wrong', color: '#dc2626', anchor: { ...anchor, versionId: 'old' } }], 's', 'v');
  assert.equal(group.children.length, 1); assert.equal(group.children[0].userData.resourceId, 'resource');
  assert.equal(group.children[0].userData.incidentId, undefined);
  assert.equal(group.children[0].material.color.getHexString(), '16a34a');
  runtime.update(group, [{ id: 'resource', color: '#dc2626', anchor }], 's', 'v');
  assert.equal(group.children.length, 1); assert.equal(group.children[0].material.color.getHexString(), 'dc2626');
});

test('actual pointer-up keeps incident opening and distinguishes resource selection without moving either anchor', () => {
  const declaration = find('up', ts.isVariableDeclaration);
  for (const resource of [false, true]) {
    const sent = [], savedChildren = [], resourceChildren = [];
    class Raycaster { setFromCamera() {} intersectObjects(children) { return children === resourceChildren
      ? resource ? [{ object: { userData: { resourceId: 'existing-resource-id' } } }] : []
      : [{ object: { userData: { incidentId: 'preserved-incident' } } }]; } }
    const runtime = { THREE: { ...THREE, Raycaster }, start: { id: 1, x: 4, y: 4 }, fingers: 1,
      selectionFired: false, canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) },
      camera: {}, resourceGroup: { children: resourceChildren }, savedGroup: { children: savedChildren },
      send: (kind, value) => sent.push({ kind, value }), touches: new Map([[1, {}]]), pinchDistance: 1,
      navigationStart: {}, cancel() {} };
    vm.runInNewContext(compile(`const ${declaration.getText(ast)};this.up=up;`), runtime);
    runtime.up({ type: 'pointerup', pointerId: 1, clientX: 4, clientY: 4 });
    assert.deepEqual(sent, [resource ? { kind: 'resource', value: 'existing-resource-id' }
      : { kind: 'incident', value: 'preserved-incident' }]);
  }
  assert.match(dom, /selectionEnabled = true/); assert.match(dom, /resourceMarkers = noResourceMarkers/);
  assert.match(dom, /}, 550\)/);
});

test('synthetic fixture is a valid GLB, carries no external resources and is never presented as a captured room', async () => {
  const fixture = { exports: {}, require };
  vm.runInNewContext(compile(fs.readFileSync('data/realisticBookingDevFixture.ts', 'utf8')), fixture);
  const url = fixture.exports.realisticBookingDevSourceUrl(), bytes = Buffer.from(url.split(',')[1], 'base64');
  assert.equal(bytes.readUInt32LE(0), 0x46546c67); assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  assert.match(json.asset.generator, /synthetic DEV/); assert.equal(json.buffers[0].uri, undefined);
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  assert.equal(gltf.scene.children.length, 7);
  assert.match(fs.readFileSync('components/booking/RealisticResourceView.tsx', 'utf8'), /Datos de prueba DEV · no es una reconstrucción/);
});
