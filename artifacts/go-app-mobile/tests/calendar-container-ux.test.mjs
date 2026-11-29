
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const source = readFileSync("app/index.tsx", "utf8");
import { fixture, find, ast, declaration, transpile } from "./helpers/calendar-container-fixture.mjs";
function evaluate(code, globals = {}) {
  const scope = { exports: {}, ...globals }; vm.runInNewContext(transpile(code), scope); return scope.exports;
}

test('quick panel close preserves the day; container exit safely cancels an existing move', () => {
  const { scope, calls } = fixture(); scope.calQuickCreateOpen = true; scope.closeCalendarTaskPanel();
  assert.equal(scope.calQuickCreateOpen, false); assert.equal(scope.calOpen, true); assert.equal(scope.dateISODraft, '2027-02-28');
  scope.pendingMoveCtxRef.current = { itemId: 'existing-task' }; scope.exitCalendarContainer();
  assert.equal(scope.calOpen, false); assert.ok(calls.some(call => call[0] === 'cancelMove'));
  assert.ok(!calls.some(call => call[0] === 'saveCal'));
});
test('standalone task close does not restore a calendar context', () => {
  const { scope, calls } = fixture(); scope.calOpen = false; scope.fieldSelectorOpen = true; scope.closeFieldSelectorPanel();
  assert.equal(scope.fieldSelectorOpen, false); assert.equal(scope.calOpen, false);
  assert.ok(!calls.some(call => call[0] === 'setDateISODraft' || call[0] === 'cancelFlow'));
});
test('principal selector changes all existing views without changing the day or month', () => {
  const { scope, calls } = fixture();
  const selector = find(n => ts.isJsxSelfClosingElement(n) && n.tagName.getText(ast) === 'GoCalendarViewSelector');
  assert.equal(selector.attributes.properties.find(n => n.name?.getText(ast) === 'onChange').initializer.expression.getText(ast), 'changeCalendarView');
  for (const view of ['dia', 'semana', 'mes_lineal']) {
    scope.changeCalendarView(view);
    assert.equal(scope.calBgViewMode, view); assert.equal(scope.dateISODraft, '2027-02-28'); assert.equal(scope.calBgViewMonth, '2027-02');
    assert.deepEqual(calls.at(-1), ['multiSet', [['cal_view', view], ['go_cal_view_mode_v1', view]]]);
  }
});
test('month navigation crosses years and targets the chosen date', () => {
  const { scope } = fixture(); scope.navigateCalendarDay('2028-01-10');
  assert.equal(scope.dateISODraft, '2028-01-10'); assert.equal(scope.calBgViewMonth, '2028-01');
  assert.equal(scope.dateDraft, '2028-01-10'); assert.equal(scope.scrollTarget.dateISO, '2028-01-10');
});
const byId = id => find(n => ts.isJsxAttribute(n) && n.name.getText(ast) === 'testID' && n.initializer?.text === id).parent.parent.parent;
const nodes = (tree, predicate) => !tree || typeof tree !== 'object' ? [] :
  [...(predicate(tree) ? [tree] : []), ...(tree.children ?? []).flatMap(child => nodes(child, predicate))];
const textOf = tree => nodes(tree, n => n.type === 'Text').flatMap(n => n.children).filter(n => typeof n === 'string').join('');
function renderFragment(node, globals = {}) {
  return evaluate('exports.tree = (' + node.getText(ast) + ')', {
    goView: { view: 'USER' }, adminAccess: { allowed: false, checking: false },
    React: { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }) },
    View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Feather: 'Feather',
    MaterialCommunityIcons: 'MaterialCommunityIcons', GoCloseButton: 'GoCloseButton',GoNavigationFloating:'GoNavigationFloating',handedness:'right',calendarDragOverlay:{current:null},
    lang: 'es', isBusinessMode: false, demoCustomerCalendarSelected: false, calQuickCreateOpen: false, calConfigVisible: false,
    spaceCalendarOriginRef: { current: false }, ...globals,
  }).tree;
}
test('clock minute entry and CONTINUAR remain separate accessible controls', () => {
  const minute = nodes(renderFragment(byId('calendar-clock-minute'), { GoMinuteInput: 'GoMinuteInput', FACE: 216, calFlow: { clockMinuteDraft: '00', setClockMinuteDraft() {} } }), n => n.type === 'GoMinuteInput')[0];
  assert.equal(minute.props.style.width, 72);
  assert.ok(minute.props.style.minHeight >= 44);
  const calls = [];
  const action = renderFragment(byId('calendar-clock-continue'), {
    Keyboard: { dismiss: () => calls.push('keyboard') },
    calFlow: { commitClock: () => calls.push('commit') },
  });
  assert.equal(action.props.accessibilityRole, 'button');
  assert.ok(action.props.style.minHeight >= 44);
  assert.equal(action.props.style.backgroundColor, '#00845A');
  assert.equal(nodes(action, n => n.type === 'Text')[0].props.style.color, '#fff');
  action.props.onPress();
  assert.deepEqual(calls, ['keyboard', 'commit']);
});
test('clock calendar and close controls have their own footer and mirror handedness', () => {
  for (const [handedness, edge] of [['right', 'flex-end'], ['left', 'flex-start']]) {
    const calls = [];
    const tree = renderFragment(byId('calendar-clock-footer-controls'), {
      handedness,
      demoCustomerCalendarSelected: false,
      Haptics: { selectionAsync: () => calls.push('haptic') },
      calFlow: { returnToDate: () => calls.push('date') },
      exitCalendarContainer: () => calls.push('exit'),
    });
    assert.equal(tree.props.style.alignSelf, edge);
    assert.ok(tree.props.style.gap >= 8);
    assert.ok(tree.props.style.marginTop >= 8);
    const date = nodes(tree, n => n.props?.testID === 'calendar-clock-open-date')[0];
    const close = nodes(tree, n => n.props?.testID === 'calendar-clock-close')[0];
    assert.ok(date.props.style.width >= 44 && date.props.style.height >= 44);
    assert.ok(close.props.touchSize >= 44);
    date.props.onPress(); close.props.onPress();
    assert.deepEqual(calls, ['haptic', 'date', 'haptic', 'exit']);
  }
});
test('bottom controls emphasize RESERVAR, fit a narrow viewport and retain every action', () => {
  const calls = [];
  const tree = renderFragment(byId('calendar-actions'), {
    GO_GOLD: '#C8A037', GO_ASSISTANT_LABEL: { color: '#FFFFFF' }, t: key => ({ new_task_label: 'Nueva tarea', cal_today_btn: 'HOY', biz_book_btn: 'RESERVAR', cal_book_new_btn: 'RESERVAR +', cal_book_new_accessibility: 'Iniciar otra reserva' })[key],
    Haptics: { selectionAsync: async () => {}, impactAsync: async () => {}, ImpactFeedbackStyle: { Medium: 'medium', Heavy: 'heavy' } },
    openCalendarNote: () => calls.push(['task', true]), setCalScrollToTodayToken: update => calls.push(['today', update(7)]),
    openCalendarReservation: () => calls.push(['book', true]), setDiagBookingOpen: value => calls.push(['diagnostics', value]),
    openAi: () => calls.push(['go']), startVoiceMode: () => calls.push(['voice']),
  });
  const actions = nodes(tree, n => n.type === 'TouchableOpacity'); assert.equal(actions.length, 4);
  const [task, today, reserve, go] = actions;
  assert.equal(nodes(task, n => n.type === 'MaterialCommunityIcons')[0].props.name, 'note-edit-outline');
  assert.equal(textOf(today), 'HOY'); assert.equal(textOf(reserve), 'RESERVAR +'); assert.equal(textOf(go), 'GO');
  assert.ok(reserve.props.style.height > today.props.style.height);
  assert.ok(nodes(reserve, n => n.type === 'Text')[0].props.style.fontSize > nodes(today, n => n.type === 'Text')[0].props.style.fontSize);
  const primary = nodes(tree, n => n.props.testID === 'calendar-primary-actions')[0];
  assert.ok(actions.every(action => action.props.hitSlop * 2 < primary.props.style.gap));
  const minimumWidth = task.props.style.width + today.props.style.width + reserve.props.style.minWidth + go.props.style.minWidth + 3 * primary.props.style.gap;
  const sheet = find(n => ts.isPropertyAssignment(n) && n.name.getText(ast) === 'sheet');
  const sheetStyle = evaluate('exports.style = (' + sheet.initializer.getText(ast) + ')', { BACKGROUND_MASTER: { baseColor: '#000' } }).style;
  assert.ok(minimumWidth <= 320 - 2 * sheetStyle.paddingHorizontal - 2 * tree.props.style.paddingHorizontal);
  assert.equal(reserve.props.style.height, 60);
  assert.equal(go.props.style.maxWidth, 76); assert.equal(go.props.style.aspectRatio, 1);
  assert.ok(go.props.style.minWidth > reserve.props.style.height);
  for (const action of actions) action.props.onPress();
  reserve.props.onLongPress(); go.props.onLongPress();
  assert.deepEqual(calls, [['task', true], ['today', 8], ['book', true], ['go'], ['diagnostics', true], ['voice']]);
  assert.equal(reserve.props.delayLongPress, 800); assert.equal(go.props.delayLongPress, 400);
});

test('the real bottom composition keeps GO taller and RESERVAR wider across iPhone widths, safe insets, handedness and ADMIN wrapping',()=>{
  const sheet=find(n=>ts.isPropertyAssignment(n)&&n.name.getText(ast)==='sheet');
  const sheetStyle=evaluate('exports.style=('+sheet.initializer.getText(ast)+')',{BACKGROUND_MASTER:{baseColor:'#000'}}).style;
  for(const handedness of ['left','right'])for(const calQuickCreateOpen of [false,true])for(const admin of [false,true]){
    const tree=renderFragment(byId('calendar-actions'),{handedness,calQuickCreateOpen,goView:{view:admin?'ADMIN':'USER'},adminAccess:{allowed:admin,checking:false},GO_GOLD:'#C8A037',GO_ASSISTANT_LABEL:{color:'#FFFFFF'},t:key=>key,Haptics:{},openCalendarNote(){},openCalendarReservation(){},setBoardsOpen(){}});
    const group=nodes(tree,n=>n.props.testID==='calendar-primary-actions')[0],buttons=nodes(group,n=>n.type==='TouchableOpacity');
    const reserve=buttons.at(-2),go=buttons.at(-1),secondary=buttons.slice(0,-2);
    assert.equal(go.props.accessibilityRole,'button');assert.equal(go.props.style.backgroundColor,'#C8A037');
    assert.equal(tree.props.style.flexWrap,'wrap');assert.equal(group.props.style.flexWrap,undefined,'The main actions never split onto separate rows');
    for(const [width,safe] of [[320,0],[375,0],[390,0],[430,0],[568,88],[844,118]]){
      const available=width-safe-2*sheetStyle.paddingHorizontal-2*tree.props.style.paddingHorizontal;
      // The ADMIN control is a separate flex item; if its enlarged label cannot fit beside
      // the intact primary group, native wrapping moves only that item to the prior line.
      for(const adminWidth of admin?[66,100]:[0]){
        const remaining=available-(adminWidth?adminWidth+tree.props.style.gap:0);
        const groupWidth=remaining>=group.props.style.minWidth?remaining:available;
        assert.ok(groupWidth>=group.props.style.minWidth);
        const diameter=Math.min(go.props.style.maxWidth,Math.max(go.props.style.minWidth,groupWidth*parseFloat(go.props.style.width)/100));
        const reserveWidth=groupWidth-secondary.reduce((sum,button)=>sum+button.props.style.width,0)-diameter-(buttons.length-1)*group.props.style.gap;
        assert.ok(diameter>reserve.props.style.height&&diameter>=64&&diameter<=76);
        assert.ok(reserveWidth>=reserve.props.style.minWidth&&reserveWidth>diameter,'Reservation retains the horizontal emphasis');
        assert.ok(buttons.every(button=>button.props.hitSlop*2<group.props.style.gap),'Touch targets do not overlap');
        assert.equal(go.props.style.aspectRatio,1);assert.ok(go.props.style.borderRadius>=diameter/2);
      }
    }
  }
});
test('root keeps hierarchical closes and overlays the original floats without reserving calendar space', () => {
  const globals = { insets: { right: 34, bottom: 0 }, overlayPanelHeight: 90, calFlow: {}, Haptics: {}, closeCalendarTaskPanel() {}, setCalConfigVisible() {}, exitCalendarContainer() {} };
  let tree = renderFragment(byId('calendar-floating-controls'), globals);
  assert.deepEqual(nodes(tree, n => n.type === 'GoCloseButton').map(n => n.props.level), ['container']);
  tree = renderFragment(byId('calendar-floating-controls'), { ...globals, calQuickCreateOpen: true });
  assert.deepEqual(nodes(tree, n => n.type === 'GoCloseButton').map(n => n.props.level), ['panel', 'container']);
  const calendar = nodes(tree, n => n.type === 'TouchableOpacity')[0];
  const style = byId('calendar-agenda-viewport').openingElement.attributes.properties.find(n => n.name?.getText(ast) === 'style').initializer.expression.getText(ast);
  const viewport = evaluate('exports.style = (' + style + ')', { insets: globals.insets }).style;
  assert.equal(viewport.paddingBottom ?? 0, 0, 'The calendar regains the full available height');
  assert.equal(tree.type, 'GoNavigationFloating');
  assert.equal(tree.props.screenKey, 'personal-calendar');
  assert.equal(tree.props.width, 188);
  assert.equal(calendar.props.style.width, 44);
  assert.equal(calendar.props.style.height, 44);
  assert.ok(calendar.props.hitSlop * 2 < 8);
  assert.ok(!source.includes('contentRightInset'), 'No inset narrows the Calendar or DEMO customer viewport');
  assert.ok(tree.props.protectedBottom > globals.overlayPanelHeight);
  const demoTree = renderFragment(byId('calendar-floating-controls'), { ...globals, demoCustomerCalendarSelected: true });
  assert.deepEqual(nodes(demoTree, n => n.type === 'GoCloseButton').map(n => n.props.level), ['container']);
  assert.equal(nodes(demoTree, n => n.type === 'TouchableOpacity').length, 0, 'DEMO keeps its container exit without exposing the personal calendar shortcut');
});
test('GO Espacios adds a contextual Back to the one shared calendar while Close stays distinct', () => {
  const calls = [];
  const tree = renderFragment(byId('calendar-floating-controls'), {
    insets: { bottom: 0 }, overlayPanelHeight: 90, calFlow: {},
    Haptics: { selectionAsync() {} },
    spaceCalendarOriginRef: { current: true },
    returnToSpaceCalendarOrigin: () => calls.push('back'),
    exitCalendarContainer: () => calls.push('close'),
  });
  const buttons = nodes(tree, node => node.type === 'GoCloseButton');
  assert.deepEqual(buttons.map(button => button.props.level), ['panel', 'container']);
  assert.equal(tree.props.vertical, true);
  assert.equal(tree.props.width, 64);
  assert.equal(tree.props.height, 188);
  assert.equal(tree.props.screenKey, 'space-calendar-navigation-vertical');
  assert.deepEqual(tree.children.filter(child => child?.type).map(child => child.props.testID ?? child.type),
    ['TouchableOpacity', 'space-calendar-back', 'GoCloseButton'], 'date, Back and Close follow the shared vertical navigation order');
  assert.equal(buttons[0].props.accessibilityLabel, 'Volver a GO Espacios');
  buttons[0].props.onPress();
  buttons[1].props.onPress();
  assert.deepEqual(calls, ['back', 'close']);
});
test('contextual calendar Back closes first and returns through the existing route exactly once', () => {
  const origin = { current: true }, pending = { current: false };
  let closes = 0, backs = 0;
  const handlers = evaluate(`exports.finish = ${declaration('finishSpaceCalendarReturn')};
    exports.back = ${declaration('returnToSpaceCalendarOrigin')};`, {
    spaceCalendarOriginRef: origin, spaceCalendarReturnPendingRef: pending,
    exitCalendarContainer: () => { closes++; },
    router: { canGoBack: () => true, back: () => { backs++; } },
  });
  handlers.back();
  assert.equal(closes, 1);
  assert.equal(backs, 0, 'the origin remains mounted until the modal closes');
  assert.equal(pending.current, true);
  handlers.finish(); handlers.finish();
  assert.equal(backs, 1);
  assert.equal(origin.current, false);
  assert.equal(pending.current, false);
});
test('Calendar tools toggle and downward panel close are coherent without leaving Calendar or closing another panel',()=>{
  for(const handedness of ['left','right']){
    let expanded=false,exits=0,taskCloses=0;
    const setCalConfigVisible=update=>{expanded=typeof update==='function'?update(expanded):update;};
    const globals={handedness,insets:{right:0,bottom:34},overlayPanelHeight:90,calFlow:{},Haptics:{selectionAsync(){}},setCalConfigVisible,
      closeCalendarTaskPanel:()=>taskCloses++,exitCalendarContainer:()=>exits++};
    const tools=find(n=>ts.isJsxSelfClosingElement(n)&&n.attributes.properties.some(a=>a.name?.getText(ast)==='testID'&&a.initializer?.text==='calendar-tools-toggle'));
    const toggle=renderFragment(tools,globals);
    toggle.props.onPress();assert.equal(expanded,true);
    let floats=renderFragment(byId('calendar-floating-controls'),{...globals,calConfigVisible:expanded});
    let panel=nodes(floats,n=>n.type==='GoCloseButton'&&n.props.level==='panel')[0];
    assert.equal(panel.props.collapsePanel,true);panel.props.onPress();assert.equal(expanded,false);assert.equal(exits,0);assert.equal(taskCloses,0);
    toggle.props.onPress();assert.equal(expanded,true);toggle.props.onPress();assert.equal(expanded,false);
    floats=renderFragment(byId('calendar-floating-controls'),{...globals,calConfigVisible:expanded,calQuickCreateOpen:true});
    panel=nodes(floats,n=>n.type==='GoCloseButton'&&n.props.level==='panel')[0];assert.equal(panel.props.collapsePanel,false,'The existing task back arrow is restored');
    panel.props.onPress();assert.equal(taskCloses,1);assert.equal(exits,0);
    floats=renderFragment(byId('calendar-floating-controls'),{...globals,calConfigVisible:true,calQuickCreateOpen:true});
    panel=nodes(floats,n=>n.type==='GoCloseButton'&&n.props.level==='panel')[0];assert.equal(panel.props.collapsePanel,false);panel.props.onPress();assert.equal(taskCloses,2,'Nested task priority remains intact');
  }
});

test('the shared note editor is embedded in Calendar and the former task layer is absent', () => {
  const call = find(n => ts.isCallExpression(n) && n.getText(ast) === 'renderUnifiedNoteEditor()');
  let modal = call?.parent;
  while (modal && !(ts.isJsxElement(modal) && modal.openingElement.tagName.getText(ast) === 'Modal')) modal = modal.parent;
  assert.equal(modal?.openingElement.attributes.properties.find(n => n.name?.getText(ast) === 'visible').initializer.expression.getText(ast), 'calOpen');
  assert.ok(!source.includes('renderFieldSelector('));
});
test('exiting month navigation never calls a stale creation callback', () => {
  const { scope, calls } = fixture(); scope.calFlow.step = 'nav'; scope.calFlow.isActive = true;
  scope.exitCalendarContainer();
  assert.equal(scope.calOpen, false); assert.ok(calls.some(call => call[0] === 'closeMonth'));
  assert.ok(!calls.some(call => call[0] === 'saveCal' || call[0] === 'cancelFlow'));
});


test('customer calendar shares the single tools toggle and panel close without exposing personal shortcuts',()=>{
 const customer=find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='DemoCustomerCalendar');
 const slot=customer.attributes.properties.find(p=>p.name?.getText(ast)==='toolsControl');assert.equal(slot.initializer.expression.getText(ast),'renderCalendarToolsToggle()');
 assert.equal((source.match(/testID="calendar-tools-toggle"/g)||[]).length,1);
 assert.match(declaration('renderCalendarToolsToggle'),/setCalConfigVisible\(visible => !visible\)/);
 const panel=find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='GoCalConfigPanel');
 let condition=panel.parent;while(condition&&!ts.isBinaryExpression(condition))condition=condition.parent;assert.equal(condition.left.getText(ast),'calConfigVisible');
 for(const handedness of ['left','right']){
  let open=true,exits=0;const floats=renderFragment(byId('calendar-floating-controls'),{handedness,demoCustomerCalendarSelected:true,calConfigVisible:open,insets:{bottom:34},overlayPanelHeight:120,Haptics:{selectionAsync(){}},setCalConfigVisible:v=>{open=v;},exitCalendarContainer:()=>exits++});
  const close=nodes(floats,n=>n.type==='GoCloseButton'&&n.props.level==='panel')[0];assert.ok(close);assert.equal(close.props.collapsePanel,true);close.props.onPress();assert.equal(open,false);assert.equal(exits,0);
  assert.equal(nodes(floats,n=>n.type==='TouchableOpacity').length,0);assert.equal(floats.props.width,136);
 }
});
