import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url), ts = require('typescript');
const source = readFileSync('app/index.tsx','utf8');
const tree = ts.createSourceFile('index.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isArrowFunction(node) && node.getText(tree).startsWith('events =>') && node.getText(tree).includes('spaceCalendarIdRef.current')) callback = node;
  ts.forEachChild(node,visit);
}
visit(tree);
test('the existing GO calendar filters the selected space, preserves event IDs and leaves other origins unchanged', () => {
  assert.ok(callback);
  const events = [{ id:'actuation-1',spaceDbId:'salon' },{ id:'deadline-1',spaceDbId:'cocina' }];
  let actual;
  const scope = { exports:{}, active:true, spaceCalendarOriginRef:{current:true},spaceCalendarIdRef:{current:'salon'},
    setSpaceCalendarEvents: value => { actual=value; } };
  vm.runInNewContext(ts.transpileModule('exports.apply='+callback.getText(tree), { compilerOptions:{target:ts.ScriptTarget.ES2022} }).outputText,scope);
  scope.exports.apply(events); assert.deepEqual(actual,[events[0]]);
  scope.spaceCalendarOriginRef.current=false; scope.exports.apply(events); assert.strictEqual(actual,events);
  scope.spaceCalendarOriginRef.current=true; scope.spaceCalendarIdRef.current=null; scope.exports.apply(events); assert.strictEqual(actual,events);
  scope.active=false; actual=null; scope.exports.apply(events); assert.equal(actual,null,'a closed calendar ignores stale responses');
});
