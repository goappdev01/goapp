// Isolated React Native Web check; does not start or contact Metro.
// Run from go-app-mobile. GO_TEST_BROWSER selects a Chromium executable;
// GO_TEST_BASE_REF selects the unpatched baseline (defaults to local origin/main).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, readdir, access } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(app, 'package.json'));
const pnpm = path.resolve(app, '../../node_modules/.pnpm');
const esbuildPackage = (await readdir(pnpm)).find(name => /^esbuild@\d/.test(name));
assert.ok(esbuildPackage, 'The local workspace must have esbuild installed');
const { build } = require(path.join(pnpm, esbuildPackage, 'node_modules/esbuild'));
const out = path.join(app, '.expo/tools-guidance');
await mkdir(out, { recursive: true });
const panelPath = 'artifacts/go-app-mobile/components/herramientas/HerramientasPanel.tsx';
const baselineRef = process.env.GO_TEST_BASE_REF ?? 'origin/main';
const before = execFileSync('git', ['show', `${baselineRef}:${panelPath}`], { cwd: app, encoding: 'utf8' });
assert.ok(before.includes('numBtn'), 'GO_TEST_BASE_REF must identify the original nine-button panel');
const source = await readFile(path.join(app, 'app/index.tsx'), 'utf8');
const hydration = source.match(/AsyncStorage.getItem\("go_guidance_level_v1"\)[\s\S]*?\.catch\(\(\) => \{\}\);/)?.[0];
assert.ok(hydration, 'Use the real app storage hydration');
const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { HerramientasPanel } from './components/herramientas/HerramientasPanel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { computeAutoBoost } from './utils/guidance';
function App() {
  const [visible, setVisible] = React.useState(true);
  const [guidanceLevel, setGuidanceLevel] = React.useState(5);
  const [actions, setActions] = React.useState(0);
  const [handedness, setHandedness] = React.useState('right');
  const [uiScale, setUiScale] = React.useState('estandar');
  const [shakeAiEnabled, setShakeAiEnabled] = React.useState(true);
  const [shakeAiSensitivity, setShakeAiSensitivity] = React.useState('media');
  const [shakeAiAction, setShakeAiAction] = React.useState('abrir');
  const [calBgDensity, setCalBgDensity] = React.useState('auto');
  const [calBgDayNightMode, setCalBgDayNightMode] = React.useState('claro');
  const [calConfigVisible, setCalConfigVisible] = React.useState(true);
  const autoBoost = computeAutoBoost(actions);
  React.useEffect(() => { ${hydration} }, []);
  window.openTools = () => setVisible(true);
  window.setExperience = setActions;
  return <HerramientasPanel
    visible={visible} onClose={() => setVisible(false)} handedness={handedness}
    toggleHandedness={() => setHandedness(handedness === 'left' ? 'right' : 'left')}
    {...{uiScale, setUiScale, guidanceLevel, setGuidanceLevel, autoBoost,
      shakeAiEnabled, setShakeAiEnabled, shakeAiSensitivity, setShakeAiSensitivity,
      shakeAiAction, setShakeAiAction, calBgDensity, setCalBgDensity,
      calBgDayNightMode, setCalBgDayNightMode, calConfigVisible, setCalConfigVisible}}
    effectiveGuidanceLevel={Math.min(9, guidanceLevel + autoBoost)}
    userGoPhoneDraft="" setUserGoPhoneDraft={() => {}} phoneGoSaved={false} commitUserPhone={() => {}}
    demoSelfSend={false} setDemoSelfSend={() => {}} showToast={() => {}}
    userMarket="es" setUserMarket={() => {}} userRegion="" setUserRegion={() => {}}
  />;
}
createRoot(document.getElementById('root')).render(<App/>);
`;
const mocks = {
  '@react-native-async-storage/async-storage': 'export default { getItem: async k => localStorage.getItem(k), setItem: async (k,v) => localStorage.setItem(k,v) };',
  'expo-haptics': 'export const impactAsync=async()=>{}, selectionAsync=async()=>{}, notificationAsync=async()=>{}, ImpactFeedbackStyle={Light:"light"}, NotificationFeedbackType={Success:"success"};',
  'react-native-safe-area-context': 'export const useSafeAreaInsets=()=>({top:20,bottom:16});',
  '@/contexts/LanguageContext': `import {translations} from ${JSON.stringify(path.join(app, 'i18n/translations.ts'))}; export const useLanguage=()=>({lang:'es',setLang(){},t:key=>translations.es[key]??key});`,
  '@/components/dev/GoDevPanel': 'export const GoDevPanel=()=>null;',
  '../DraggableFAB': 'import React from "react"; import {View} from "react-native"; export const DraggableFAB=({children})=><View style={{position:"absolute",right:20,bottom:40}}>{children}</View>;',
  'expo-linear-gradient': 'export const LinearGradient=()=>null;',
  '@expo/vector-icons': 'import React from "react";import {Text} from "react-native";export const Feather=({name,size,color})=><Text accessible={false} style={{fontSize:size,color}}>{({eye:"◉",settings:"⚙",zap:"ϟ",calendar:"▦",x:"×"})[name]??"·"}</Text>;',
};
for (const baseline of [false, true]) {
  await build({
    absWorkingDir: app,
    tsconfigRaw: { compilerOptions: { baseUrl: '.', paths: { '@/*': ['./*'] } } },
    stdin: { contents: entry, resolveDir: app, loader: 'tsx' },
    outfile: path.join(out, baseline ? 'before.js' : 'after.js'),
    bundle: true, platform: 'browser', format: 'iife', logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
    plugins: [{
      name: 'isolated-tools-fixture',
      setup(plugin) {
        // Resolve through Node inside this workspace. The sandbox denies esbuild's
        // normal directory scan of Windows volume ancestors.
        plugin.onResolve({ filter: /.*/ }, async args => {
          if (args.path in mocks) return { path: args.path, namespace: 'fixture' };
          const name = args.path === 'react-native' ? 'react-native-web' : args.path;
          const local = name.startsWith('@/') ? path.join(app, name.slice(2))
            : name.startsWith('.') ? path.resolve(args.resolveDir, name) : name;
          const resolver = createRequire(path.join(args.resolveDir || app, '_browser_fixture.cjs'));
          for (const suffix of ['', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js']) {
            try { return { path: resolver.resolve(local + suffix), namespace: 'source' }; } catch {}
          }
          throw Error(`Cannot resolve ${name} from ${args.resolveDir}`);
        });
        plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'tsx', resolveDir: app }));
        plugin.onLoad({ filter: /.*/, namespace: 'source' }, async args => ({
          contents: baseline && args.path.endsWith('HerramientasPanel.tsx') ? before : await readFile(args.path, 'utf8'),
          loader: args.path.endsWith('.json') ? 'json' : args.path.endsWith('.tsx') ? 'tsx' : args.path.endsWith('.ts') ? 'ts' : 'js',
          resolveDir: path.dirname(args.path),
        }));
      },
    }],
  });
}
const fonts = ['700Bold', '900Black'].map(name => `@font-face{font-family:Inter_${name};src:url('/font/${name}')}`).join('');
const html = baseline => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${fonts}html,body,#root{margin:0;width:100%;height:100%;font-family:Arial}</style><div id="root"></div><script src="/${baseline ? 'before' : 'after'}.js"></script>`;
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(html(url.searchParams.has('baseline'))); }
    else if (url.pathname.startsWith('/font/')) {
      const name = url.pathname.slice(6);
      assert.ok(['700Bold', '900Black'].includes(name));
      response.end(await readFile(require.resolve(`@expo-google-fonts/inter/${name}/Inter_${name}.ttf`)));
    } else if (['/before.js', '/after.js'].includes(url.pathname)) {
      response.setHeader('Content-Type', 'application/javascript');
      response.end(await readFile(path.join(out, url.pathname.slice(1))));
    } else { response.writeHead(404); response.end(); }
  } catch (error) { response.writeHead(500); response.end(String(error)); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browserPath = process.env.GO_TEST_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
await access(browserPath);
const profile = path.join(out, `profile-${Date.now()}`);
const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--in-process-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let browserErrors = '';
browser.stderr.on('data', chunk => { browserErrors = (browserErrors + chunk).slice(-2000); });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(callback, message) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const value = await callback();
    if (value) return value;
    await pause(80);
  }
  throw Error(message);
}
let ws;
try {
  const port = await until(async () => {
    try { return (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { return null; }
  }, 'Chromium did not expose a local debugging port');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timeout = setTimeout(() => { pending.delete(requestId); reject(Error(`CDP timed out: ${method}`)); }, 15000);
    pending.set(requestId, message => { clearTimeout(timeout); message.error ? reject(Error(JSON.stringify(message.error))) : resolve(message.result); });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  console.log('Chromium:', (await send('Browser.getVersion')).product);
  const navigate = async (baseline = false) => {
    await send('Page.navigate', { url: `${origin}/${baseline ? '?baseline' : ''}` });
    await until(() => evaluate(`document.readyState==='complete' && [...document.querySelectorAll('[dir="auto"]')].some(e=>e.textContent==='NIVEL DE GUÍA VISUAL')`), 'Tools did not render');
    await evaluate('document.fonts.ready.then(()=>true)');
    await pause(100);
  };
  const metrics = () => evaluate(`(() => {
    const title=[...document.querySelectorAll('[dir="auto"]')].find(e=>e.textContent==='NIVEL DE GUÍA VISUAL');
    let card=title; while(card && getComputedStyle(card).borderRadius!=='16px') card=card.parentElement;
    const slider=document.querySelector('[data-testid="guidance-level-slider"]');
    const rect=slider?.getBoundingClientRect();
    return {height:card.getBoundingClientRect().height,slider:rect?{x:rect.x,right:rect.right,width:rect.width,height:rect.height}:null,
      value:slider?.getAttribute('aria-valuenow'),valueText:slider?.getAttribute('aria-valuetext'),
      textOverflow:[...card.querySelectorAll('[dir="auto"]')].some(e=>e.scrollWidth>e.clientWidth+1)};
  })()`);
  const report = { viewportChecks: [], interaction: [], limitations: ['React Native Web in desktop Chromium with simulated iPhone sizes; native iPhone/VoiceOver requires owner validation.'] };
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await navigate(true);
    const beforeMetrics = await metrics();
    await navigate();
    const after = await metrics();
    assert.equal(after.slider.height, 44);
    assert.ok(after.slider.x >= 0 && after.slider.right <= width);
    assert.equal(after.textOverflow, false);
    assert.ok(beforeMetrics.height - after.height >= 25, 'Guidance card must clearly shrink');
    await evaluate(`document.querySelector('[data-testid="guidance-level-slider"]').scrollIntoView({block:'center'})`);
    await pause(80);
    const image = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(out, `iphone-${width}.png`), Buffer.from(image.data, 'base64'));
    await evaluate(`document.querySelector('[data-testid="guidance-level-slider"]').parentElement.querySelectorAll('[dir="auto"]').forEach(e=>{const s=getComputedStyle(e);e.style.fontSize=parseFloat(s.fontSize)*1.6+'px';e.style.lineHeight=parseFloat(s.lineHeight)*1.6+'px'})`);
    const large = await metrics();
    assert.equal(large.textOverflow, false);
    assert.ok(large.slider.right <= width);
    report.viewportChecks.push({ width, height, beforeHeight: beforeMetrics.height, afterHeight: after.height, savedHeight: beforeMetrics.height - after.height, largeTextScale: 1.6, largeTextOverflow: large.textOverflow });
  }
  await navigate();
  const select = async level => {
    const rect = await evaluate(`(() => {const e=document.querySelector('[data-testid="guidance-level-slider"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width}})()`);
    const x = rect.x + 12 + (rect.w - 24) * (level - 1) / 8, y = rect.y + 22;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await until(async () => (await metrics()).value === String(level), `Click did not select level ${level}`);
  };
  for (let level = 1; level <= 9; level++) await select(level);
  report.interaction.push('All nine discrete levels selected with real browser input');
  await evaluate(`document.querySelector('[data-testid="guidance-level-slider"]').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await until(async () => (await metrics()).value === '8', 'Keyboard did not decrement');
  assert.equal(await evaluate(`localStorage.getItem('go_guidance_level_v1')`), '8');
  const tree = await send('Accessibility.getFullAXTree');
  const axSlider = tree.nodes.find(node => node.role?.value === 'slider' && node.name?.value === 'NIVEL DE GUÍA VISUAL');
  assert.ok(axSlider);
  assert.equal(axSlider.value.value, 8);
  report.interaction.push('Focusable slider and level 8 exposed in browser accessibility tree; keyboard decrements and persists');
  await evaluate(`document.querySelector('[aria-label="Cerrar Herramientas"]').click()`);
  await until(() => evaluate(`!document.querySelector('[data-testid="guidance-level-slider"]')`), 'Panel did not close');
  await evaluate('window.openTools()');
  await until(async () => (await metrics()).value === '8', 'Panel reopen did not retain level');
  await navigate();
  assert.equal((await metrics()).value, '8');
  report.interaction.push('Level 8 recovered after panel close/reopen and full page reload using production hydration code');
  await evaluate('window.setExperience(60)');
  await until(() => evaluate(`document.body.textContent.includes('Máxima ayuda visual · Adaptado automáticamente desde nivel 8')`), 'Automatic adaptation description changed');
  assert.equal((await metrics()).value, '8');
  report.interaction.push('Automatic boost still displays effective level 9 while base slider remains at 8');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-testid="guidance-level-slider"]').parentElement).backgroundColor`), 'rgb(255, 255, 255)');
  assert.deepEqual(errors, []);
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await send('Browser.close');
} catch (error) {
  console.error(browserErrors);
  throw error;
} finally {
  ws?.close();
  browser.kill();
  await new Promise(resolve => server.close(resolve));
}
