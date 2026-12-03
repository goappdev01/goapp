import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
export const source = () => readFileSync('app/index.tsx', 'utf8');

// Exercise the actual shared list-card JSX and its existing press/swipe handlers.
export function extractProposalCard(text = source()) {
  text = text.replace(/\r\n/g, '\n');
  const ast = ts.createSourceFile('index.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(ast.parseDiagnostics.length, 0);
  const all = [];
  function visit(n) { all.push(n); ts.forEachChild(n, visit); } visit(ast);
  const header = all.find(n => ts.isJsxElement(n) && n.openingElement.getText(ast).includes('"go-proposal-header-"'));
  assert.ok(header);
  const declarations = names => names.map(name => all.find(n => ts.isVariableDeclaration(n) && n.name.getText(ast) === name)).filter(Boolean).map(n => `const ${n.name.getText(ast)} = ${n.initializer.getText(ast)};`).join('\n');
  const expression = prefix => all.find(n => ts.isJsxExpression(n) && n.expression?.getText(ast).startsWith(prefix));
  const info = expression('!compactProposal && <View');
  const proposal = expression('!isPapelaraView && isProposalEstado && !!(g as any).changeProposal &&');
  assert.ok(info && proposal);
  const body = header.parent, swipe = body.parent;
  assert.equal(body.openingElement.tagName.getText(ast), 'Pressable');
  assert.equal(swipe.openingElement.tagName.getText(ast), 'SwipeableRow');
  const format = all.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'formatCompactProposalSlot');
  const actions = Object.fromEntries(['acceptProposal', 'rejectProposal', 'updateGoStatus'].map(name => [name, all.find(n => ts.isVariableDeclaration(n) && n.name.getText(ast) === name).initializer.getText(ast)]));
  return {
    format: format.getText(ast), actions,
    declarations: declarations(['curSlot', 'slotMeta', 'nextRight', 'nextLeft', 'onSwipeRight', 'onSwipeLeft', 'rightStatusButton', 'statusControl', 'proposalStatusLine']),
    jsx: `${swipe.openingElement.getText(ast)}${body.openingElement.getText(ast)}${header.getText(ast)}${info.getText(ast)}${proposal.getText(ast)}</Pressable></SwipeableRow>`,
  };
}

export const sampleProposal = (extra = {}) => ({
  id: 'proposal', kind: 'sent', type: 'GO', intentKey: 'deporte', intentLabel: 'DEPORTE',
  contactName: 'Contacto de prueba', phone: '600000001', notes: '',
  date: 'Lunes, 12 octubre 2026', dateISO: '2026-10-12', time: '14:15', estado: 'propuesta_pendiente',
  changeProposal: { date: 'Martes, 13 octubre 2026', dateISO: '2026-10-13', time: '18:28', note: '' }, ...extra,
});

export const setup = `
  const lv = n => Math.round(n * scale);
  const isProposalEstado = g.estado === 'propuesto' || g.estado === 'propuesta_pendiente';
  const compactProposal = !isPapelaraView && isProposalEstado && !!g.changeProposal;
  const stateColor = g.estado === 'aceptado' ? '#16a34a' : isProposalEstado ? '#f97316' : '#eab308';
  const intentColor = '#4A80BD', intentDef = {icon:'activity'}, checkBg = isProposalEstado ? stateColor : 'transparent', checkBorder = stateColor;
  const statusLabel = g.estado === 'pendiente' ? 'PENDIENTE' : 'ACEPTADO';
`;

export function fixture(parts = extractProposalCard()) {
  const calls = [];
  const React = { Fragment: 'Fragment', createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }) };
  const record = name => (...args) => calls.push([name, ...args]);
  const context = { React, View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Feather: 'Feather', Pressable: 'Pressable', SwipeableRow: 'SwipeableRow',
    Math, Date, Haptics: { selectionAsync: async () => {} }, localizeLabel: x => x, displayContact: (n, p) => n || p, t: x => x,
    setInitialMessagesContact: record('contact'), setMessagesOpen: record('messages'), setExpandedId: fn => calls.push(['expanded', fn(null)]),
    setAllExpanded: record('allExpanded'), updateGoStatus: record('status'), acceptProposal: record('accept'), rejectProposal: record('reject'),
    rejectGo: record('rejectGo'), showToast: record('toast'), scheduleUndo: record('undo'), openProposalFromList: record('propose'),
    cycleGoSlot: (id, direction) => { calls.push(['cycle', id, direction]); return direction === 'advance' ? 'aceptado' : 'pendiente'; },
    slotOf: g => g.estado === 'aceptado' ? 'aceptado' : 'pendiente', setCalBookingDetailEntry: record('booking'),
    expandedId: null, allExpanded: false, lastTapRef: { current: { id: null, t: 0 } }, marketplacePedidos: [],
  };
  vm.createContext(context);
  const code = `${parts.format}\nfunction render(g, scale, handedness, isPapelaraView) {${setup}\n${parts.declarations}\nreturn (${parts.jsx});}`;
  vm.runInContext(ts.transpileModule(code, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { calls, render: (g, { scale = 1, handedness = 'right', trash = false } = {}) => context.render(g, scale, handedness, trash) };
}

export const nodes = t => !t || typeof t !== 'object' ? [] : [t, ...t.children.flatMap(nodes)];
export const byId = (t, id) => nodes(t).find(n => n.props.testID === id);
export const text = t => typeof t === 'string' ? t : (t?.children || []).map(text).join('');
export const canonical = t => !t || typeof t !== 'object' ? t : { ...t, children: t.children.filter(c => c !== false && c != null).map(canonical) };
