import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { visual } from '../../../lib/api-zod/tests/helpers/go-visual-loader.mjs';

const scope = { exports: {}, require(name) {
  if (name === '@workspace/api-zod') return visual;
  throw Error('Unexpected dependency: ' + name);
} };
vm.runInNewContext(ts.transpileModule(readFileSync('data/goVisualExampleDrafts.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, scope);
const { createGoVisualExampleDraftRepository: repository } = scope.exports;
const normalize = value => JSON.parse(JSON.stringify(value));
const business = { kind: 'business', businessId: '11111111-1111-4111-8111-111111111111' };
const items = [{ id: 'red', businessId: business.businessId, kind: 'service', currency: 'EUR' }];
const catalog = { version: 1, revision: 1, scope: business,
  groups: [{ id: 'cg', name: 'Explicit fixture', order: 0, archived: false }],
  subgroups: [{ id: 'cs', name: 'Options', groupId: 'cg', order: 0, archived: false }],
  memberships: [{ id: 'offer-red', itemId: 'red', subgroupId: 'cs', order: 0, archived: false }],
};
function fixture() {
  return { id: 'example-fixture', templateRevision: 1, catalog: structuredClone(catalog), items: structuredClone(items),
    document: { version: 1, id: 'example-document', revision: 1, catalogRevision: 1, scope: { ...business }, state: 'draft',
      surface: { kind: 'illustration', aspectRatio: 1, name: 'Explicit fixture' },
      groups: [{ id: 'color', name: 'Color', offerMembershipIds: ['offer-red'], childGroupIds: [], min: 1, max: 1 }],
      zones: [{ id: 'one', name: 'One', shape: 'rectangle', box: { x: 0, y: 0, width: .4, height: .4 }, groupIds: ['color'] }],
      rules: [],
    },
  };
}
function disk() {
  const values = new Map(), writes = [], reads = [];
  return { values, writes, reads,
    async getItem(key) { reads.push(key); return values.get(key) ?? null; },
    async setItem(key, value) { writes.push({ key, value }); values.set(key, value); },
  };
}
const changed = state => ({ document: structuredClone(normalize(state.document)),
  selection: { documentId: state.document.id, revision: state.document.revision,
    zones: [{ zoneId: 'one', offerMembershipIds: ['offer-red'] }] } });
const isCode = code => error => error.code === code;

// Incomplete required choices remain empty, visible and editable; loading is read-only.
test('loads the seed without writes, validates it, and returns independent snapshots', async () => {
  const storage = disk(), example = fixture(), before = JSON.stringify(example);
  const repo = repository(storage, async () => 'alice');
  const initial = await repo.load('alice', example);
  assert.equal(initial.draftRevision, 0);
  assert.equal(initial.selection.zones.length, 0);
  initial.document.zones[0].name = 'Mutated returned value';
  assert.equal((await repo.load('alice', example)).document.zones[0].name, 'One');
  assert.equal(JSON.stringify(example), before);
  assert.equal(storage.writes.length, 0);
  example.document.zones[0].groupIds = ['invented'];
  await assert.rejects(repo.load('alice', example), /VISUAL_GROUP_MISSING/);
  assert.equal(storage.writes.length, 0);
});

test('saves/reloads acknowledged snapshots and never persists catalogue fixtures', async () => {
  const storage = disk(), example = fixture(), repo = repository(storage, async () => 'alice');
  const initial = await repo.load('alice', example), next = changed(initial), before = JSON.stringify(next);
  next.document.zones[0].name = 'Local edit';
  const pending = repo.save('alice', example, 0, next);
  next.document.zones[0].name = 'Later mutation';
  const ack = await pending;
  assert.equal(ack.draftRevision, 1);
  assert.equal(ack.document.zones[0].name, 'Local edit');
  assert.equal(ack.selection.zones[0].offerMembershipIds[0], 'offer-red');
  assert.deepEqual(normalize(await repo.load('alice', example)), normalize(ack));
  const stored = JSON.parse(storage.writes[0].value);
  assert.deepEqual(Object.keys(stored).sort(), ['accountId', 'document', 'draftRevision', 'exampleId', 'selection', 'templateRevision', 'version'].sort());
  assert.equal(stored.document.groups[0].price, undefined);
  assert.notEqual(JSON.stringify(next), before);
  ack.document.zones[0].name = 'Caller mutation';
  assert.equal((await repo.load('alice', example)).document.zones[0].name, 'Local edit');
});

test('isolates accounts, example IDs, and template revisions with collision-safe versioned keys', async () => {
  let account = 'alice';
  const storage = disk(), example = fixture(), repo = repository(storage, async () => account);
  const initial = await repo.load('alice', example);
  await repo.save('alice', example, 0, changed(initial));
  const firstKey = storage.writes[0].key;
  account = 'bob';
  assert.equal((await repo.load('bob', example)).draftRevision, 0);
  account = 'alice';
  assert.equal((await repo.load('alice', { ...example, id: 'another' })).draftRevision, 0);
  assert.equal((await repo.load('alice', { ...example, templateRevision: 2 })).draftRevision, 0);
  assert.equal(storage.values.has(firstKey), true);
  assert.equal(storage.writes.length, 1);
  const colonExample = { ...example, id: 'b:c' };
  account = 'a'; await repo.load('a', colonExample);
  account = 'a:b'; await repo.load('a:b', { ...example, id: 'c' });
  assert.notEqual(storage.reads.at(-2), storage.reads.at(-1));
  assert.match(firstKey, /^go:visual:examples:draft:v1:/);
});

test('rejects a changed identity before reads and checks again after reads', async () => {
  let account = 'bob';
  const storage = disk(), example = fixture(), repo = repository(storage, async () => account);
  await assert.rejects(repo.load('alice', example), isCode('VISUAL_EXAMPLE_ACCOUNT_CHANGED'));
  assert.equal(storage.reads.length, 0);
  account = 'alice';
  const get = storage.getItem;
  storage.getItem = async key => { const raw = await get(key); account = 'bob'; return raw; };
  await assert.rejects(repo.load('alice', example), isCode('VISUAL_EXAMPLE_ACCOUNT_CHANGED'));
  account = 'alice';
  await assert.rejects(repo.save('alice', example, 0, changed({ document: example.document })), isCode('VISUAL_EXAMPLE_ACCOUNT_CHANGED'));
  assert.equal(storage.writes.length, 0);
});

test('checks identity immediately before writing and after write acknowledgement', async () => {
  const storage = disk(), example = fixture();
  let identityReads = 0;
  const repo = repository(storage, async () => ++identityReads === 3 ? 'bob' : 'alice');
  await assert.rejects(repo.save('alice', example, 0, changed({ document: example.document })), isCode('VISUAL_EXAMPLE_ACCOUNT_CHANGED'));
  assert.equal(storage.writes.length, 0);
  let account = 'alice';
  const after = repository(storage, async () => account), set = storage.setItem;
  storage.setItem = async (key, value) => { await set(key, value); account = 'bob'; };
  await assert.rejects(after.save('alice', example, 0, changed({ document: example.document })), isCode('VISUAL_EXAMPLE_ACCOUNT_CHANGED'));
  assert.equal(storage.writes.length, 1);
  assert.equal(JSON.parse(storage.writes[0].value).accountId, 'alice');
  account = 'alice';
  assert.equal((await after.load('alice', example)).draftRevision, 1);
});

test('shares the per-key lock between repositories and rejects concurrent stale revisions', async () => {
  const storage = disk(), example = fixture();
  let release, entered;
  const blocked = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const set = storage.setItem;
  storage.setItem = async (key, value) => { entered(); await blocked; await set(key, value); };
  const a = repository(storage, async () => 'alice'), b = repository(storage, async () => 'alice');
  const initial = await a.load('alice', example);
  const first = a.save('alice', example, 0, changed(initial));
  await started;
  const second = b.save('alice', example, 0, changed(initial));
  const rejection = assert.rejects(second, isCode('VISUAL_EXAMPLE_DRAFT_CONFLICT'));
  release();
  assert.equal((await first).draftRevision, 1);
  await rejection;
  assert.equal(storage.writes.length, 1);
  assert.equal((await b.load('alice', example)).draftRevision, 1);
});

test('storage errors preserve confirmed state, release the lock, and permit a safe retry', async () => {
  const storage = disk(), example = fixture(), repo = repository(storage, async () => 'alice');
  const initial = await repo.load('alice', example);
  const ack = await repo.save('alice', example, 0, changed(initial));
  const before = JSON.stringify(ack), persisted = storage.writes[0].value, set = storage.setItem;
  storage.setItem = async () => { throw Error('disk unavailable'); };
  const next = changed(ack); next.document.zones[0].name = 'Unconfirmed edit';
  await assert.rejects(repo.save('alice', example, 1, next), /disk unavailable/);
  assert.equal(JSON.stringify(ack), before);
  assert.equal(storage.values.get(storage.writes[0].key), persisted);
  assert.deepEqual(normalize(await repo.load('alice', example)), normalize(ack));
  storage.setItem = set;
  assert.equal((await repo.save('alice', example, 1, next)).draftRevision, 2);
  const get = storage.getItem; storage.getItem = async () => { throw Error('read unavailable'); };
  await assert.rejects(repo.load('alice', example), /read unavailable/);
  storage.getItem = get;
  assert.equal((await repo.load('alice', example)).draftRevision, 2);
});

for (const [label, corrupt, code] of [
  ['invalid JSON', () => '{', 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
  ['foreign account', value => JSON.stringify({ ...value, accountId: 'bob' }), 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
  ['old template', value => JSON.stringify({ ...value, templateRevision: 0 }), 'VISUAL_EXAMPLE_TEMPLATE_STALE'],
  ['catalogue field', value => JSON.stringify({ ...value, catalog }), 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
  ['invalid document', value => { value.document.zones[0].groupIds = ['unknown']; return JSON.stringify(value); }, 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
  ['stale selection', value => { value.selection.revision = 8; return JSON.stringify(value); }, 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
  ['prototype key', value => JSON.stringify(value).replace('"version":1', '"__proto__":{"polluted":true},"version":1'), 'VISUAL_EXAMPLE_DRAFT_CORRUPT'],
]) test('preserves ' + label + ' instead of silently overwriting it', async () => {
  const storage = disk(), example = fixture(), repo = repository(storage, async () => 'alice');
  const initial = await repo.load('alice', example);
  await repo.save('alice', example, 0, changed(initial));
  const key = storage.writes[0].key, raw = corrupt(JSON.parse(storage.values.get(key)));
  storage.values.set(key, raw);
  await assert.rejects(repo.load('alice', example), isCode(code));
  await assert.rejects(repo.save('alice', example, 1, changed(initial)), isCode(code));
  assert.equal(storage.values.get(key), raw);
  assert.equal(storage.writes.length, 1);
  assert.equal(Object.prototype.polluted, undefined);
});

test('rejects unsafe IDs and invalid proposals without reading or writing storage', async () => {
  const storage = disk(), example = fixture(), repo = repository(storage, async () => 'alice');
  for (const id of ['__proto__', 'constructor', 'prototype', ' alice', 'a\u0000b']) {
    await assert.rejects(repo.load(id, example), isCode('VISUAL_EXAMPLE_SCOPE_INVALID'));
    await assert.rejects(repo.load('alice', { ...example, id }), isCode('VISUAL_EXAMPLE_SCOPE_INVALID'));
  }
  const next = changed({ document: example.document }); next.selection.zones[0].offerMembershipIds = ['invented'];
  await assert.rejects(repo.save('alice', example, 0, next), /VISUAL_OFFER_NOT_ALLOWED/);
  await assert.rejects(repo.save('alice', example, -1, changed({ document: example.document })), isCode('VISUAL_EXAMPLE_REVISION_INVALID'));
  assert.equal(storage.reads.length, 0);
  assert.equal(storage.writes.length, 0);
});

test('pins account/example/template fixtures while IO is pending', async () => {
  const storage = disk(), example = fixture(), repo = repository(storage, async () => 'alice');
  const original = structuredClone(example);
  const pending = repo.save('alice', example, 0, changed({ document: example.document }));
  example.id = 'changed-example'; example.templateRevision = 2;
  example.document.id = 'changed-document'; example.catalog.memberships.length = 0;
  example.items.length = 0;
  const ack = await pending;
  assert.equal(ack.document.id, original.document.id);
  const stored = JSON.parse(storage.writes[0].value);
  assert.equal(stored.exampleId, original.id);
  assert.equal(stored.templateRevision, original.templateRevision);
  assert.deepEqual(normalize(await repo.load('alice', original)), normalize(ack));
});
