import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { detailFixture, detailEntry } from './calendar-detail-lifecycle.mjs';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const { ts } = require('./tests/helpers/react-lifecycle.cjs');
const { nativePanResponder, touchStream } = require('./tests/helpers/native-pan-responder.cjs');

/** Original Calendar recognizer and shared Home gesture with mounted detail and installed RN responder. */
export async function nestedCalendarFixture({ hand = 'right', homeSource = fs.readFileSync('app/index.tsx', 'utf8') } = {}) {
  const responder = nativePanResponder(), detail = await detailFixture({ handedness: hand, responder });
  const ast = ts.createSourceFile('home.tsx', homeSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), declarations = new Map();
  function visit(n) { if (ts.isVariableDeclaration(n)) declarations.set(n.name.getText(ast), n); ts.forEachChild(n, visit); } visit(ast);
  const counters = { calendarCloses: 0, globalCloses: 0, resetFields: 0, detailCloses: 0, collapsed: 0, monthOpened: 0 };
  const calendarOpenRef = { current: true }, nativeConfigs = [];
  const scope = { useRef: x => ({ current: x }), useMemo: fn => fn(), PanResponder: responder, calendarOpenRef,
    createCalendarCloseResponder: detail.calendarCloseResponder.createCalendarCloseResponder,
    createScreenCloseGesture: detail.createScreenCloseGesture,
    calCloseGuideRef: { current: { x:292.5,y:422,width:97.5,height:422 } },
    calendarTouchRef: { current: null }, calendarGestureGrantedRef: { current: false }, monthGridOpenRef: { current: false }, calScreenWRef: { current: 390 },
    calendarGestureOwnership: detail.ownership, calCloseRef: { current: () => { counters.calendarCloses++; calendarOpenRef.current = false; } },
    calPanelCollapseRef: { current: () => counters.collapsed++ }, calOpenMonthGridRef: { current: () => counters.monthOpened++ },
    goAuthOpen: false, calOpen: true, detailGestureOpen: false, otrosOpen:true, activeSatCtx:null, orbitSecondLevel:null, marketplaceCheckout:null, respondOpen:false, aiOpen:false, contactOpen:false, modeOpen:false, mapOpen:false, genericMode:false, otroSelected:false, swipeStartZoneRef: { current: { valid: false, ticket: null } },
    swipeHandlersRef: { current: { closeAllOverlays: () => { counters.globalCloses++; calendarOpenRef.current = false; }, resetContactFields: () => counters.resetFields++, setOtrosOpen() {} } },
    Dimensions: { get: () => ({ width: 390, height: 844 }) }, Haptics: { impactAsync() {}, ImpactFeedbackStyle: { Light: 'light' } } };
  scope.Gesture = { Pan: () => {
    const config = {}; const chain = new Proxy({}, { get: (_, method) => (...args) => { config[method] = args[0]; return chain; } });
    nativeConfigs.push(config); return chain;
  } };
  vm.createContext(scope);
  const run = text => vm.runInContext(ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, alwaysStrict: false } }).outputText, scope);
  run('calendarPan = (' + declarations.get('calTopSwipeRef').initializer.getText(ast) + ').panHandlers;');
  let root, rootTouch, rootPan;
  let rootSurface;
  function findRoot(n) { if(ts.isJsxOpeningElement(n)&&n.tagName.getText(ast)==='GoScreenCloseSurface'&&n.attributes.properties.some(p=>p.name?.getText(ast)==='onClose'&&p.initializer?.expression?.getText(ast)==='closeTopLayer'))rootSurface=n;ts.forEachChild(n,findRoot); }findRoot(ast);
  if(!rootSurface)throw Error('Home must use the shared close surface');
  const enabledExpression=rootSurface.attributes.properties.find(p=>p.name?.getText(ast)==='enabled').initializer.expression.getText(ast);
  const refreshRoot = () => {
    rootPan?.release();
    scope.calOpen = calendarOpenRef.current; scope.detailGestureOpen = detail.ownership.detailOpen();
    const enabled=run('('+enabledExpression+')');
    const gesture=detail.createScreenCloseGesture({guide:()=>({x:hand==='right'?292.5:0,y:422,width:97.5,height:422}),handedness:()=>hand,enabled:()=>enabled,onClose:()=>{counters.globalCloses++;counters.resetFields++;},scrollEnabled:()=>{}});
    const pan=gesture.panHandlers;rootPan=gesture;
    root={enabled,pan,onFinalize:()=>gesture.release()};
  };
  let selected = false, time = 1000;
  const render = async entry => {
    selected = !!entry;
    await detail.render({ entry, onClose: () => { counters.detailCloses++; } }); refreshRoot();
  };
  await render(null);
  return { detail, counters, calendarOpenRef, scope, refreshRoot, get root() { return root; }, get calendarPan() { return scope.calendarPan; },
    async open(entry = detailEntry) { if (!calendarOpenRef.current) throw Error('Calendar is not open'); await render(entry); },
    async acknowledge() { await detail.nativeDismiss(); await render(null); },
    async reopenCalendar() { calendarOpenRef.current = true; refreshRoot(); },
    stream(x = hand === 'right' ? 380 : 10, y = 450) { time += 1000; return touchStream({ x, y, time }); },
    rootDown() { rootTouch=touchStream({x:hand==='right'?380:10,y:450,time:time+=1000});root.pan.onStartShouldSetResponderCapture(rootTouch.event()); },
    rootStart() { const e=rootTouch.event(0,13,40);if(root.pan.onMoveShouldSetResponderCapture(e))root.pan.onResponderGrant(e); },
    rootEnd(dy = 260, success = true) { if(!rootTouch)return;root.pan.onResponderMove(rootTouch.event(0,dy,600));const up=rootTouch.event(0,dy,10,true);if(success)root.pan.onResponderRelease(up);else root.pan.onResponderTerminate(up);root.onFinalize(); },
    async releaseDetail(stream, distance = 260, duration = 600) {
      const pan = detail.props.get('entry-details-sheet');
      const down = stream.event(); pan.onStartShouldSetResponderCapture(down);
      const activation = stream.event(0, 13, 40); pan.onMoveShouldSetResponderCapture(activation); const claim = pan.onMoveShouldSetResponder(activation);
      if (!claim) return { claimed: false, down };
      pan.onResponderGrant(activation); pan.onResponderMove(stream.event(0, distance, duration));
      const up = stream.event(0, distance, 10, true);
      await detail.settle(() => pan.onResponderRelease(up));
      return { claimed: true, down, up, pan };
    },
    async dispose() { await detail.dispose(); if (detail.ownership.detailOpen()) throw Error('Detail ownership leaked'); } };
}
