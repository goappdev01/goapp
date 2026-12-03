#!/usr/bin/env node
/** Actual capture panel + RN Web. Explicit UI fixtures; no backend/provider calls. */
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
const requireMobile = createRequire(new URL('../package.json', import.meta.url));
const requireApi = createRequire(new URL('../../api-server/package.json', import.meta.url));
const ts = requireMobile('typescript'), { build } = requireApi('esbuild');
const entry = fileURLToPath(new URL('../components/espacios/SpaceCapturePanel.tsx', import.meta.url));
const source = ts.createSourceFile(entry, await readFile(entry, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const modules = new Map();
for (const statement of source.statements) if (ts.isImportDeclaration(statement) && statement.importClause && !statement.importClause.isTypeOnly) {
  const clause = statement.importClause, names = [];
  if (clause.name) names.push(['default', clause.name.text]);
  if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const specifier of clause.namedBindings.elements)
    if (!specifier.isTypeOnly) names.push([(specifier.propertyName || specifier.name).text, specifier.name.text]);
  modules.set(statement.moduleSpecifier.text, names);
}
const fixtures = `const SPACE='5111d445-783c-44e4-be07-0360014ae4af';
const video=i=>({id:'fixture-'+i,name:'Captura SALÓN número '+i+'.MOV',kind:'video',phase:null,mimeType:'video/mp4',bytes:1000,width:1920,height:1080,durationSeconds:30,fileKey:'fixture-not-a-real-file'});
const pending=Array.from({length:10},(_,i)=>video(i));`;
const specific = {
  GoNavigationHand: 'React.createContext(window.__FIXTURE_HAND || "right")',
  Feather: `({name,size})=>React.createElement('span',{style:{fontSize:size,width:size}},'◉')`,
  useSafeAreaInsets: '()=>({top:24,bottom:34,left:0,right:0})',
  loadPrivateCaptureSpaces: `async()=>[{id:SPACE,name:'SALÓN',import_key:'go-capture-'+SPACE}]`,
  loadHostedCaptureMedia: 'async()=>[video(11)]', loadLocalReconstructions: 'async()=>[]',
  loadModelIncidents: `async()=>Array.from({length:window.__FIXTURE_COUNT??12},(_,i)=>({id:'fixture-incident-'+i,space_id:SPACE,record:{number:i+1,title:'Revisión de pared '+(i+1),description:'Datos ficticios de prueba',status:'pendiente',priority:'media',plannedFor:'2026-12-03',spatialAnchor:{versionId:'fixture-version'}}}))`,
  loadSpaceReconstructionJobs: `async()=>[{id:'fixture-job',source_media_id:'fixture-11',state:'failed'}]`,
  reconstructionRetryAvailable: 'async()=>true',
  spaceCaptureDraftStore: '({load:async()=>pending,save:async()=>{throw Error("Fixture must preserve its queue")}})',
  pendingCaptureItems: '(local,hosted)=>local.filter(item=>!hosted.some(remote=>remote.id===item.id))',
  canRecoverCapturesOnPc1: '()=>false',
  SpaceFloatingNavigation: `({onBack,onExit})=>React.createElement('div',{style:{position:'fixed',bottom:34,...(window.__FIXTURE_HAND==='left'?{left:8}:{right:8}),display:'flex',flexDirection:'column',gap:10,zIndex:100}},...[[onBack,'←'],[onExit,'×']].map(([onClick,text])=>React.createElement('button',{onClick,style:{width:64,height:64,borderRadius:18,background:'#c6ced5c9',border:'1px solid #9faab5',fontSize:32}},text)))`,
  projectModelIncidentCalendar: '()=>[]',
};
const plugin = { name: 'explicit-capture-ui-fixtures', setup(builder) {
  builder.onResolve({ filter: /^react-native$/ }, () => ({ path: requireMobile.resolve('react-native-web') }));
  builder.onResolve({ filter: /^react-native-svg$/ }, () => ({ path: requireMobile.resolve('react-native-svg/lib/module/ReactNativeSVG.web.js') }));
  builder.onResolve({ filter: /^@\/components\/ai\/GoAiIdentity$/ }, () => ({ path: fileURLToPath(new URL('../components/ai/GoAiIdentity.tsx', import.meta.url)) }));
  builder.onResolve({ filter: /^@\/components\/ui\/GoNavigationHand$/ }, () => ({ path: fileURLToPath(new URL('../components/ui/GoNavigationHand.tsx', import.meta.url)) }));
  builder.onResolve({ filter: /^\.\/commercialDemoStore$/ }, () => ({ path: 'fixture-commercial-store', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /^\.\/SpaceFloatingNavigation$/ }, () => ({ path: 'fixture-floating', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /^react-native-safe-area-context$/ }, () => ({ path: 'fixture-insets', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /^@\/lib\/goAiVisualState$/ }, () => ({ path: fileURLToPath(new URL('../lib/goAiVisualState.ts', import.meta.url)) }));
  builder.onResolve({ filter: /^@expo\/vector-icons$/ }, () => ({ path: 'icons', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /^@react-native\/assets-registry\/registry$/ }, () => ({ path: 'assets', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /.*/ }, args => {
    if (args.importer !== entry || args.path.startsWith('react/') || ['react', 'react-native', './spaceOrbit', './SpaceOrbitWheel', './SpaceTrashRow', './spaceRemoval', './spaceReferenceStoreCore', './spaceWorkspace', './SpaceChoicePicker', './incidentWorkflow', './spaceNavigationBridge', '@/components/ui/GoPressable'].includes(args.path)) return;
    return { path: args.path, namespace: 'capture-fixture' };
  });
  builder.onResolve({ filter: /^@\/components\/ui\/SwipeableRow$/ }, () => ({ path: 'fixture-swipe', namespace: 'capture-fixture' }));
  builder.onResolve({ filter: /^@\/components\/ui\/GoPressable$/ }, () => ({ path: fileURLToPath(new URL('../components/ui/GoPressable.tsx', import.meta.url)) }));
  builder.onLoad({ filter: /.*/, namespace: 'capture-fixture' }, args => {
    if (args.path === 'fixture-commercial-store') return { contents: `export const loadCommercialDemo=async()=>({version:2,plans:[],contracts:[],usage:{representedM2:88,visits:0,modelBytes:null,textureBytes:null,processingMs:null,incidentBytes:0}});export const updateCommercialDemo=async()=>{throw Error('Read-only UI fixture');};` };
    if (args.path === 'fixture-floating') return { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `import React from 'react';export const SpaceFloatingNavigation=${specific.SpaceFloatingNavigation};` };
    if (args.path === 'fixture-insets') return { contents: 'export const useSafeAreaInsets=()=>({top:24,bottom:34,left:0,right:0});' };
    if (args.path === 'fixture-swipe') return { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `import React from 'react';export const SwipeableRow=({children})=>React.createElement('div',{},children);` };
    if (args.path === 'assets') return { contents: 'export const getAssetByID=()=>{throw Error("No native image assets in this vector UI fixture")};' };
    if (args.path === 'icons') return { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `import React from 'react';export const Feather=({name,size})=>React.createElement('span',{style:{fontSize:size,lineHeight:1}},({aperture:'◉',video:'▣',film:'▥',map:'▱',image:'▧','alert-circle':'⚠',calendar:'▦','file-text':'▤',settings:'⚙',home:'⌂','chevron-down':'⌄',camera:'▣',upload:'↑',box:'◇'}[name]||'·'));` };
    if (args.path === '@react-native-async-storage/async-storage') return { contents: `export default {getItem:async()=>JSON.stringify({activeSpaceId:'5111d445-783c-44e4-be07-0360014ae4af',models:{}}),setItem:async()=>{}};` };
    if (args.path === 'expo-image-picker') return { contents: 'export const requestCameraPermissionsAsync=async()=>({granted:false}); export const requestMediaLibraryPermissionsAsync=requestCameraPermissionsAsync; export const launchCameraAsync=async()=>({canceled:true}); export const launchImageLibraryAsync=launchCameraAsync; export const VideoExportPreset={Passthrough:0},UIImagePickerControllerQualityType={High:0},UIImagePickerPreferredAssetRepresentationMode={Current:0};' };
    if (args.path === 'expo-sharing') return { contents: 'export const isAvailableAsync=async()=>false;export const shareAsync=async()=>{throw Error("No files in UI fixture")};' };
    const names = modules.get(args.path) || [];
    return { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `import React from 'react';${fixtures}\n` + names.map(([name, local]) => {
      const value = specific[name] || specific[local] || (/^[A-Z]/.test(name) ? '()=>null' : 'async()=>[]');
      return name === 'default' ? `export default ${value};` : `export const ${name}=${value};`;
    }).join('\n') };
  });
} };
const bundle = await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{SpaceCapturePanel}from'./components/espacios/SpaceCapturePanel';import{CommercialDemoPanel}from'./components/espacios/CommercialDemoPanel';import{GoNavigationHand}from'@/components/ui/GoNavigationHand';
function Fixture(){const[commercial,setCommercial]=React.useState(false);return React.createElement(GoNavigationHand.Provider,{value:window.__FIXTURE_HAND||'right'},React.createElement(React.Fragment,null,React.createElement(SpaceCapturePanel,{visible:!commercial,userId:'fixture-owner',onClose(){},onExit(){},onGoAi(){},onExternal:action=>{if(action==='commercial')setCommercial(true);}}),React.createElement(CommercialDemoPanel,{visible:commercial,userId:'fixture-owner',onClose:()=>setCommercial(false),onExit:()=>setCommercial(false)})));}createRoot(document.getElementById('root')).render(React.createElement(Fixture));`,
  resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'tsx' }, plugins: [plugin], bundle: true, write: false,
  platform: 'browser', format: 'iife', resolveExtensions: ['.web.tsx','.web.ts','.web.jsx','.web.js','.tsx','.ts','.jsx','.js','.json'],
  define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true' } });
const server = http.createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const route = new URL(req.url,'http://127.0.0.1').pathname;
  if (route === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); }
  else if (route === '/fixture') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body,#root{margin:0;height:100%;font-family:Arial}</style><pre id="errors" style="color:red;white-space:pre-wrap"></pre><div id="root"></div><script>window.onerror=(m)=>document.getElementById("errors").textContent=String(m);window.onunhandledrejection=e=>document.getElementById("errors").textContent=String(e.reason);</script><script>window.__FIXTURE_COUNT=Math.max(0,Math.min(12,Number(new URLSearchParams(location.search).get("count")??12)));window.__FIXTURE_HAND=new URLSearchParams(location.search).get("hand")==="left"?"left":"right";</script><script src="/fixture.js"></script><div style="position:fixed;top:24px;left:16px;width:58px;height:58px;z-index:999999;background:#078bf0;border-radius:50%;display:grid;place-items:center;color:white;font-size:30px;pointer-events:none">⚙</div>`); }
  else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<!doctype html><title>GO — prueba visual de biblioteca (fixtures)</title><h2>Interfaz real · datos ficticios · sin red externa</h2><div style="display:flex;gap:12px">${[320,390,430].map(width=>`<div>${width}px · ${width===320?1:width===390?2:12} fichas<iframe title="Prueba a ${width} píxeles" src="/fixture?hand=${new URL(req.url,'http://127.0.0.1').searchParams.get('hand')==='left'?'left':'right'}&count=${width===320?1:width===390?2:12}" width="${width}" height="844"></iframe></div>`).join('')}</div>`); }
});
server.listen(Number(process.argv[2] || 0), '127.0.0.1', () => console.log('UI_FIXTURE_URL=http://127.0.0.1:' + server.address().port));
