import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const parsed = file => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const root = parsed('app/index.tsx');
const screen = parsed('components/espacios/GoEspaciosScreen.tsx');
const orbit = parsed('components/espacios/SpaceOrbitWheel.tsx');
const find = (node, predicate) => {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
};
const run = (expression, tree, globals) => {
  const code = ts.transpileModule(`exports.callback = ${expression.getText(tree)};`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const scope = { exports: {}, ...globals };
  vm.runInNewContext(code, scope);
  return scope.exports.callback();
};
const jsxProp = (element, name) => (element.openingElement ?? element).attributes.properties.find(attribute =>
  ts.isJsxAttribute(attribute) && attribute.name.text === name);

test('the central face opens the shared assistant while the Espacios orbit keeps its own destination', () => {
  const center = find(orbit, node => ts.isJsxElement(node) && jsxProp(node, 'accessibilityLabel')?.initializer?.text === 'Hablar o escribir a GO IA');
  assert.ok(center);
  assert.equal(jsxProp(center, 'onPress').initializer.expression.getText(orbit), 'onGoAi');
  assert.ok(find(center, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(orbit) === 'GoAiIdentity'));
  const entry = find(screen, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(screen) === 'SpaceCapturePanel');
  const pushed = [];
  run(jsxProp(entry, 'onGoAi').initializer.expression, screen, { router: { push: route => pushed.push(route) }, Date: { now: () => 123 } });
  assert.deepEqual(JSON.parse(JSON.stringify(pushed)), [{ pathname: '/', params: { openSpaceAi: 'espacios', spaceAiToken: '123' } }]);
});

test('the shared assistant opens only for an authorized ADMIN and returns to GO Espacios on close', () => {
  const effect = find(root, node => ts.isCallExpression(node) && node.expression.getText(root) === 'useEffect'
    && node.arguments[0]?.getText(root).includes('openSpaceAi !== "espacios"'));
  assert.ok(effect);
  const calls = [];
  const token = { current: null }, origin = { current: false };
  const globals = {
    openSpaceAi: 'espacios', spaceAiToken: '123', openedSpaceAiHomeToken: token,
    spaceAiHomeOriginRef: origin, authBootstrapComplete: true, goView: { isAdminView: true },
    adminAccess: { allowed: false, checking: false, userId: 'admin' },
    setSpaceAiIncidentId: value => calls.push(['incident', value]),
    setGoChatListenRequest: value => calls.push(['listen', value]),
    setGoChatOpen: value => calls.push(['open', value]),
    router: { setParams: params => calls.push(['params', params]) },
  };
  run(effect.arguments[0], root, globals);
  assert.equal(calls.length, 0);
  globals.adminAccess.allowed = true;
  run(effect.arguments[0], root, globals);
  assert.equal(origin.current, true);
  assert.ok(calls.some(call => call[0] === 'open' && call[1] === true));
  calls.length = 0;
  run(effect.arguments[0], root, globals);
  assert.equal(calls.length, 0, 'the same navigation token cannot reopen the assistant');

  const chat = find(root, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(root) === 'GOChatScreen');
  const back = [];
  run(jsxProp(chat, 'onClose').initializer.expression, root, {
    spaceAiHomeOriginRef: origin, setGoChatOpen: value => back.push(['open', value]),
    setSpaceAiIncidentId: value => back.push(['incident', value]),
    setTimeout: callback => callback(), Platform: { OS: 'ios' },
    router: { canGoBack: () => true, back: () => back.push(['route']) },
  });
  assert.equal(origin.current, false);
  assert.deepEqual(back, [['open', false], ['incident', null], ['route']]);
});
