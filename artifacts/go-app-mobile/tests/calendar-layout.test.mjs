import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/calendar-fixture.mjs';
import { ast, find, transpile } from './helpers/calendar-container-fixture.mjs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const nodes = (tree, predicate) => !tree || typeof tree !== 'object' ? [] :
  [...(predicate(tree) ? [tree] : []), ...(tree.children ?? []).flatMap(child => nodes(child, predicate))];
const texts = tree => nodes(tree, n => n.type === 'Text').flatMap(n => n.children).filter(x => typeof x === 'string');
const style = value => Array.isArray(value) ? Object.assign({}, ...value.filter(Boolean)) : value;
const header = find(n => ts.isJsxAttribute(n) && n.name.getText(ast) === 'renderHeader').initializer.expression.getText(ast);
function renderHeader(monthNavigation, demo = false, insets = { top: 44, left: 0, right: 0 }) {
  const calls = [];
  const scope = { exports: {}, monthNavigation, React: { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }) },
    View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Feather: 'Feather', GoCalendarViewSelector: 'GoCalendarViewSelector',
    insets, calBgViewMode: 'mes_lineal', calConfigVisible: false, showBookingFromCal: false, demoBookingRepository: demo,
    changeCalendarView: value => calls.push(['view', value]), Haptics: { selectionAsync() {} },
    setCalConfigVisible: value => calls.push(['settings', value]), setCalQuickCreateOpen: value => calls.push(['task', value]), setCalPanelOpen: value => calls.push(['panel', value]), closeMonthGrid: () => calls.push(['monthGrid']), setDemoCustomerCalendarSelected: value => calls.push(['demo', value]),
  };
  vm.runInNewContext(transpile(`exports.tree = (${header})(monthNavigation);`), scope);
  return { tree: scope.exports.tree, calls };
}
const event = () => ({ stopPropagation() {} });

test('the embedded header reuses one month navigation between MES and configuration, preserving the DEMO shortcut', () => {
  const nav = { type: 'MonthNavigation', props: {}, children: [] };
  for (const demo of [false, true]) {
    const { tree, calls } = renderHeader(nav, demo);
    assert.equal(tree.props.style.flexDirection, 'row');
    assert.ok(tree.props.style.zIndex > 0, 'The view menu remains above the calendar content');
    assert.equal(tree.children.length, 3);
    assert.equal(nodes(tree.children[0], n => n.type === 'GoCalendarViewSelector').length, 1);
    assert.equal(tree.children[1].children[0], nav);
    assert.equal(nodes(tree, n => n.type === 'MonthNavigation').length, 1);
    assert.deepEqual(texts(tree.children[2]), ['CONFIG']);
    const selector = nodes(tree, n => n.type === 'GoCalendarViewSelector')[0];
    assert.equal(selector.props.compact, true);
    selector.props.onChange('semana');
    tree.children[2].props.onPress(event());
    assert.deepEqual(calls.slice(0, 2), [['view', 'semana'], ['settings', true]]);
    if (demo) {
      const shortcut = nodes(tree, n => n.type === 'TouchableOpacity' && texts(n).includes('DEMO LOCAL'))[0];
      shortcut.props.onPress(event());
      assert.deepEqual(calls.slice(-5), [['settings', false], ['task', false], ['panel', false], ['monthGrid'], ['demo', true]]);
    }
  }
});

test('embedded and standalone month navigation use the same controlled month and cross years once', () => {
  for (const lang of ['es', 'en']) {
    const app = fixture(); app.setLanguage(lang);
    const { AgendaBoard } = app.load('components/AgendaOperativa.tsx');
    const props = { goLog: [], viewMode: 'mes_lineal', calViewMonth: '2026-12', selectedDateISO: '2026-12-20', contentRightInset: 64 };
    props.renderHeader = nav => renderHeader(nav).tree;
    const directions = [];
    props.onChangeMonth = direction => { directions.push(direction); props.calViewMonth = direction === 1 ? '2027-01' : '2026-12'; };
    let tree = app.render(AgendaBoard, props);
    const nextLabel = lang === 'en' ? 'Next month' : 'Mes siguiente';
    assert.equal(nodes(tree, n => n.props.accessibilityLabel === nextLabel).length, 1);
    const next = nodes(tree, n => n.props.accessibilityLabel === nextLabel)[0];
    assert.equal(style(next.props.style).width, 32);
    assert.equal(style(next.props.style).height, 44);
    next.props.onPress(event()); tree = app.render(AgendaBoard, props);
    assert.deepEqual(directions, [1]);
    assert.equal(props.selectedDateISO, '2026-12-20');
    assert.ok(texts(tree).includes(lang === 'en' ? 'January 2027' : 'Enero 2027'));
    const monthTitle = nodes(tree, n => n.type === 'Text' && texts(n).some(x => x.endsWith('2027')))[0];
    assert.equal(monthTitle.props.numberOfLines, 1);
    assert.equal(monthTitle.props.adjustsFontSizeToFit, true);
    assert.equal(style(monthTitle.props.style).minWidth, 0);
    const previous = nodes(tree, n => n.props.accessibilityLabel === (lang === 'en' ? 'Previous month' : 'Mes anterior'))[0];
    previous.props.onPress(event()); app.render(AgendaBoard, props);
    assert.deepEqual(directions, [1, -1]);
    delete props.renderHeader;
    tree = app.render(AgendaBoard, props);
    assert.equal(style(nodes(tree, n => n.props.accessibilityLabel === nextLabel)[0].props.style).width, 44);
    assert.equal(nodes(tree, n => n.props.testID === 'calendar-header').length, 0);
    props.viewMode = 'semana'; assert.equal(nodes(app.render(AgendaBoard, props), n => n.props.accessibilityLabel === nextLabel).length, 0);
    props.viewMode = 'dia'; assert.equal(nodes(app.render(AgendaBoard, props), n => n.props.accessibilityLabel === nextLabel).length, 0);
  }
});

test('the compact existing view selector opens its menu without adding another header row and keeps all three views', () => {
  const app = fixture(), { GoCalendarViewSelector } = app.load('components/ui/GoCalendarViewSelector.tsx');
  const chosen = [], props = { value: 'mes_lineal', compact: true, onChange: value => chosen.push(value) };
  let tree = app.render(GoCalendarViewSelector, props);
  tree.children[0].props.onPress(event()); tree = app.render(GoCalendarViewSelector, props);
  const menu = tree.children[1];
  assert.equal(style(menu.props.style).position, 'absolute');
  assert.ok(style(menu.props.style).top >= style(tree.children[0].props.style).minHeight);
  assert.deepEqual(texts(menu), ['DÍA', 'SEMANA', 'MES']);
  menu.children[0].props.onPress(event());
  assert.deepEqual(chosen, ['dia']);
  tree = app.render(GoCalendarViewSelector, props);
  assert.equal(tree.children.filter(Boolean).length, 1);
});

const pending = { id: 'pending-note', kind: 'sent', type: 'TAREA_INTERNA', intentKey: 'nota_interna', intentLabel: 'Tarea interna',
  color: '#7c3aed', dateISO: '2026-10-13', date: '13/10/2026', time: '17:00', duration: '', place: '', contactName: '', phone: '',
  estado: 'pendiente', isGeneric: true, notes: 'Revisión de prueba', messages: [{ id: 'message', goId: 'pending-note', text: 'Contenido que debe conservarse', senderId: 'yo', createdAt: 1, deliveryMode: 'internal' }], sharedChatId: 'existing-shared-chat' };

test('Pending cards keep 17:00 and TAREA.INT on one closed line and open the same conversation from inside', () => {
  const app = fixture({ now: '2026-10-14T12:00:00' }), { AgendaBoard } = app.load('components/AgendaOperativa.tsx');
  const opened = [], stateChanges = [], snapshot = JSON.stringify(pending);
  const props = { goLog: [pending], viewMode: 'mes_lineal', calViewMonth: '2026-10', onOpenMessage: item => opened.push(item), onChangeEstado: (...args) => stateChanges.push(args), contentRightInset: 64 };
  let tree = app.render(AgendaBoard, props);
  const card = nodes(tree, n => n.type === 'GestureDetector' && n.props.key === pending.id)[0];
  assert.ok(card);
  const top = nodes(card, n => n.type === 'View' && texts(n).includes('17:00') && texts(n).includes('TAREA.INT') && style(n.props.style)?.flexDirection === 'row')[0];
  assert.equal(style(top.props.style).flexWrap, 'nowrap');
  assert.equal(nodes(top, n => n.type === 'Feather' && n.props.name === 'message-circle').length, 0);
  assert.equal(nodes(card, n => n.props.accessibilityLabel === 'agenda_write_msg').length, 0);
  const body = nodes(card, n => n.type === 'TouchableOpacity' && texts(n).includes('17:00') && texts(n).includes('TAREA.INT'))[0];
  body.props.onPress(); tree = app.render(AgendaBoard, props);
  const expanded = nodes(tree, n => n.type === 'GestureDetector' && n.props.key === pending.id)[0];
  const message = nodes(expanded, n => n.type === 'TouchableOpacity' && n.props.accessibilityLabel === 'agenda_write_msg')[0];
  assert.ok(message);
  assert.equal(message.props.style.minHeight, 44);
  assert.equal(message.props.accessibilityRole, 'button');
  assert.ok(texts(message).includes('agenda_write_msg'));
  message.props.onPress();
  assert.equal(opened.length, 1); assert.equal(opened[0], pending);
  assert.equal(opened[0].sharedChatId, 'existing-shared-chat');
  assert.equal(JSON.stringify(pending), snapshot);
  assert.deepEqual(stateChanges, []);
});

test('the side safety margin removes no card width, while the embedded board uses its whole available height', () => {
  for (const viewMode of ['dia', 'semana', 'mes_lineal']) {
    const base = fixture({ now: '2026-10-14T12:00:00' }), shifted = fixture({ now: '2026-10-14T12:00:00' });
    const original = base.load('components/AgendaOperativa.tsx').AgendaBoard, withFloats = shifted.load('components/AgendaOperativa.tsx').AgendaBoard;
    const props = { goLog: [], viewMode, calViewMonth: '2026-10' };
    const originalTree = base.render(original, props), shiftedTree = shifted.render(withFloats, { ...props, contentRightInset: 64 });
    const content = nodes(shiftedTree, n => n.props.testID === 'calendar-board-content')[0];
    assert.equal(content.props.style.flex, 1); assert.equal(content.props.style.marginRight, 64);
    assert.equal(content.props.style.paddingBottom ?? 0, 0);
    const columns = tree => nodes(tree, n => typeof n.props.key === 'string' && n.props.key.startsWith('day_'));
    assert.equal(columns(originalTree).length, columns(shiftedTree).length);
    assert.equal(style(columns(originalTree)[0].props.style).width, style(columns(shiftedTree)[0].props.style).width);
  }
});

test('dragging onto the floating-control rail cannot move a task to a hidden day', () => {
  const source = require('node:fs').readFileSync('components/AgendaOperativa.tsx', 'utf8');
  const boardAst = ts.createSourceFile('board.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const scan = node => { if (ts.isVariableDeclaration(node) && node.name.getText(boardAst) === 'jsDropAt') callback = node.initializer.arguments[0]; ts.forEachChild(node, scan); };
  scan(boardAst); assert.ok(callback);
  for (const [contentRightInset, pointerX, expectedMoves, expectedCancelled] of [[64, 350, 0, 1], [64, 280, 1, 0], [0, 350, 1, 0]]) {
    const calls = [], moves = [], scope = { exports: {}, contentRightInset, contentWidth: 390 - contentRightInset,
      allowedEntryIdsRef: { current: new Set(['pending-note']) }, jsCancelDragRef: { current: () => calls.push('cancelled') },
      boardX: { current: 0 }, scrollX: { current: 0 }, allColumnsRef: { current: [{ id: 'day', dateISO: '2026-10-15' }] }, colLayouts: { current: { day: { x: 200, w: 180 } } },
      clearEdgeScroll() {}, floatOp: {}, floatSc: {}, withTiming: value => value, withSpring: value => value,
      dragItemRef: { current: pending }, selectedIdsRef: { current: new Set() }, onOpenMoveFlow: (...args) => moves.push(args),
      onMoveItemRef: { current: null }, Haptics: { notificationAsync: async () => {}, NotificationFeedbackType: { Success: 'success' } },
      setDragItem() {}, setDragTargetColId() {},
    };
    vm.runInNewContext(transpile(`(${callback.getText(boardAst)})(${pointerX}, 'pending-note', '17:00');`), scope);
    assert.equal(moves.length, expectedMoves); assert.equal(calls.length, expectedCancelled);
    if (moves.length) assert.deepEqual(moves[0], ['pending-note', '2026-10-15', pending.dateISO, '17:00', false]);
  }
});

test('drag edge scrolling follows the visible content edge and stops inside the floating-control rail', () => {
  const source = require('node:fs').readFileSync('components/AgendaOperativa.tsx', 'utf8');
  const boardAst = ts.createSourceFile('board.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const scan = node => { if (ts.isVariableDeclaration(node) && node.name.getText(boardAst) === 'jsUpdateTarget') callback = node.initializer.arguments[0]; ts.forEachChild(node, scan); };
  scan(boardAst); assert.ok(callback);
  for (const [contentRightInset, pointerX, expectedTimers, expectedClears] of [[64, 300, 1, 0], [64, 350, 0, 1], [0, 300, 0, 0]]) {
    const timers = [], cleared = [], scope = { exports: {}, contentRightInset, contentWidth: 390 - contentRightInset,
      boardX: { current: 0 }, scrollX: { current: 0 }, allColumnsRef: { current: [{ id: 'day' }] }, colLayouts: { current: { day: { x: 200, w: 180 } } },
      edgeScrollDir: { current: null }, edgeScrollTimer: { current: null }, scrollViewRef: { current: null },
      clearEdgeScroll: () => cleared.push(true), clearInterval() {}, setInterval: callback => { timers.push(callback); return 1; },
      Haptics: { selectionAsync: async () => {} }, setDragTargetColId() {},
    };
    vm.runInNewContext(transpile(`(${callback.getText(boardAst)})(${pointerX});`), scope);
    assert.equal(timers.length, expectedTimers); assert.equal(cleared.length, expectedClears);
  }
});
