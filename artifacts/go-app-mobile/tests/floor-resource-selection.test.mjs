import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
const source = readFileSync('components/booking/PlanoEmpresaScreen.tsx', 'utf8');
const ast = ts.createSourceFile('floor.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const nodes = [];
(function visit(node) { nodes.push(node); ts.forEachChild(node, visit); })(ast);
const declaration = name => nodes.find(node => ts.isVariableDeclaration(node) && node.name.getText(ast) === name);
function evaluate(expression, context) {
  const exports = {};
  const code = ts.transpileModule('exports.run=' + expression, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
  } }).outputText;
  vm.runInNewContext(code, { exports, Promise, ...context });
  return exports.run;
}
function callback(name, context) {
  let node = declaration(name).initializer;
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useCallback') node = node.arguments[0];
  return evaluate(node.getText(ast), context);
}
const effect = nodes.find(node => ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
  && node.arguments[0]?.getText(ast).includes('floorRepository.loadFloorPlan(businessId)')).arguments[0].getText(ast);
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

test('resource selection loads only the persisted plan, with no reconciliation, templates or writes', async () => {
  for (const saved of [null, { id: 'plan', businessId: 'company', elements: [{ id: 'kept' }, { id: 'old', demoArchived: true }] }]) {
    const calls = [];
    const run = evaluate(effect, { resourceSelection: { onSelect() {} }, businessId: 'company',
      floorRepository: { loadFloorPlan: async () => { calls.push('read'); return saved; },
        saveFloorPlan() { throw Error('Read-only selection attempted a write'); } },
      demo: { reconcileProfessionalPlan() { throw Error('Read-only selection attempted reconciliation'); } },
      acceptLoadedPlan: plan => calls.push(plan), fitCurrentPlan: { current: () => calls.push('fit') },
      setTimeout: fn => fn(), Alert: { alert() { throw Error('Unexpected load error'); } }, t: value => value,
      bizConfig: { plantillaItems: [{}] }, templateId: 'template-must-not-be-applied' });
    run(); await flush();
    assert.equal(calls[0], 'read');
    if (saved) assert.deepEqual(JSON.parse(JSON.stringify(calls[1].elements)), [{ id: 'kept' }]);
    else assert.deepEqual(calls, ['read', 'fit']);
  }
});

test('normal configuration still follows its original reconciliation path', async () => {
  const calls = [], saved = { id: 'plan', businessId: 'company', elements: [{ id: 'kept' }] };
  evaluate(effect, { resourceSelection: undefined, businessId: 'company',
    floorRepository: { loadFloorPlan: async () => saved },
    demo: { reconcileProfessionalPlan: async () => { calls.push('reconcile'); return saved; } },
    visibleBusinessDemoElements: plan => plan.elements,
    acceptLoadedPlan: plan => calls.push(plan.id), fitCurrentPlan: { current: () => calls.push('fit') },
    setTimeout: fn => fn(), Alert: { alert() { throw Error('Unexpected load error'); } }, t: value => value })();
  await flush(); assert.deepEqual(calls, ['reconcile', 'plan', 'fit']);
});

test('selection emits the exact original ID once and closes only its presenter without booking', () => {
  const calls = [], context = { resourceSelection: { onSelect: id => calls.push(['selected', id]) },
    selectionCommitted: { current: false }, plan: { elements: [{ id: 'resource' }, { id: 'archived', demoArchived: true }] },
    setSelectedId: id => calls.push(['highlight', id]), closeDestination: () => calls.push('close'),
    Alert: { alert() { throw Error('Unexpected selection error'); } }, t: value => value };
  const select = callback('handleSelect', context);
  select('missing'); select('archived'); assert.equal(calls.length, 0);
  select('resource'); select('resource');
  assert.deepEqual(calls, [['highlight', 'resource'], ['selected', 'resource'], 'close']);
});

test('normal element tap still toggles selection and does not close or book', () => {
  let selected = null;
  const select = callback('handleSelect', { resourceSelection: undefined,
    setSelectedId: update => { selected = update(selected); } });
  select('resource'); assert.equal(selected, 'resource');
  select('resource'); assert.equal(selected, null);
});

test('selection cannot mutate the plan and back/close never tries to save', async () => {
  let left = 0, writes = 0;
  callback('updatePlan', { resourceSelection: {}, setPlan: () => writes++ })(() => { throw Error('No edits'); });
  assert.equal(await callback('handleSave', { resourceSelection: {} })(), true);
  await callback('leaveAfterSave', { resourceSelection: {}, handleSave: async () => { writes++; return true; } })(() => left++);
  assert.equal(left, 1); assert.equal(writes, 0);
  await callback('leaveAfterSave', { resourceSelection: undefined, exitFlight: { current: false },
    handleSave: async () => { writes++; return true; } })(() => left++);
  assert.equal(left, 2); assert.equal(writes, 1);
});

test('selected representation uses all visible original IDs, fixed client mode, and unknown availability by default', () => {
  const plan = { elements: [{ id: 'free', status: 'disponible', reservable: true },
    { id: 'occupied', status: 'ocupado', reservable: true }, { id: 'blocked', status: 'bloqueado', reservable: false },
    { id: 'old', demoArchived: true }] };
  const visible = evaluate(declaration('visibleElements').initializer.getText(ast), { plan, resourceSelection: {}, mode: 'cliente' });
  assert.deepEqual(Array.from(visible, row => row.id), ['free', 'occupied', 'blocked']);
  const normal = evaluate(declaration('visibleElements').initializer.getText(ast), { plan, resourceSelection: undefined, mode: 'cliente', demo: false });
  assert.deepEqual(Array.from(normal, row => row.id), ['free']);
  assert.equal(evaluate(declaration('mode').initializer.getText(ast), { resourceSelection: {}, normalMode: 'editor' }), 'cliente');
  const statusProp = nodes.find(node => ts.isJsxAttribute(node) && node.name.getText(ast) === 'statusColorOverride');
  const expression = statusProp.initializer.expression.getText(ast);
  const colors = { unknown: '#F59E0B', available: '#22C55E' };
  assert.equal(evaluate(expression, { resourceSelection: {}, resourceAvailabilityColors: colors, el: { id: 'free' } }), colors.unknown);
});
