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
  Feather: `({name,size})=>React.createElement('span',{style:{fontSize:size,width:size}},'◉')`,
  useSafeAreaInsets: '()=>({top:24,bottom:34,left:0,right:0})',
  loadPrivateCaptureSpaces: `async()=>[{id:SPACE,name:'SALÓN',import_key:'go-capture-'+SPACE}]`,
  loadHostedCaptureMedia: 'async()=>[video(11)]', loadLocalReconstructions: 'async()=>[]',
  loadSpaceReconstructionJobs: `async()=>[{id:'fixture-job',source_media_id:'fixture-11',state:'failed'}]`,
  reconstructionRetryAvailable: 'async()=>true',
  spaceCaptureDraftStore: '({load:async()=>pending,save:async()=>{throw Error("Fixture must preserve its queue")}})',
  pendingCaptureItems: '(local,hosted)=>local.filter(item=>!hosted.some(remote=>remote.id===item.id))',
  canRecoverCapturesOnPc1: '()=>false',
  SpaceOrbitWheel: `({onAction})=>React.createElement('button',{onClick:()=>onAction('videos')},'Abrir Vídeos guardados — fixture')`,
};
const plugin = { name: 'explicit-capture-ui-fixtures', setup(builder) {
  builder.onResolve({ filter: /^react-native$/ }, () => ({ path: requireMobile.resolve('react-native-web') }));
  builder.onResolve({ filter: /.*/ }, args => {
    if (args.importer !== entry || args.path.startsWith('react/') || ['react', 'react-native', './spaceOrbit', '@/components/ui/GoPressable'].includes(args.path)) return;
    return { path: args.path, namespace: 'capture-fixture' };
  });
  builder.onResolve({ filter: /^@\/components\/ui\/GoPressable$/ }, () => ({ path: fileURLToPath(new URL('../components/ui/GoPressable.tsx', import.meta.url)) }));
  builder.onLoad({ filter: /.*/, namespace: 'capture-fixture' }, args => {
    if (args.path === 'expo-image-picker') return { contents: 'export const requestCameraPermissionsAsync=async()=>({granted:false}); export const requestMediaLibraryPermissionsAsync=requestCameraPermissionsAsync; export const launchCameraAsync=async()=>({canceled:true}); export const launchImageLibraryAsync=launchCameraAsync; export const VideoExportPreset={Passthrough:0},UIImagePickerControllerQualityType={High:0};' };
    if (args.path === 'expo-sharing') return { contents: 'export const isAvailableAsync=async()=>false;export const shareAsync=async()=>{throw Error("No files in UI fixture")};' };
    const names = modules.get(args.path) || [];
    return { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `import React from 'react';${fixtures}\n` + names.map(([name, local]) => {
      const value = specific[name] || specific[local] || (/^[A-Z]/.test(name) ? '()=>null' : 'async()=>[]');
      return name === 'default' ? `export default ${value};` : `export const ${name}=${value};`;
    }).join('\n') };
  });
} };
const bundle = await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{SpaceCapturePanel}from'./components/espacios/SpaceCapturePanel';
createRoot(document.getElementById('root')).render(React.createElement(SpaceCapturePanel,{visible:true,userId:'fixture-owner',onClose(){},onExit(){},onGoAi(){}}));`,
  resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'tsx' }, plugins: [plugin], bundle: true, write: false,
  platform: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true' } });
const server = http.createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); }
  else if (req.url === '/fixture') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body,#root{margin:0;height:100%;font-family:Arial}</style><div id="root"></div><script src="/fixture.js"></script><div style="position:fixed;top:24px;left:16px;width:58px;height:58px;z-index:999999;background:#078bf0;border-radius:50%;display:grid;place-items:center;color:white;font-size:30px;pointer-events:none">⚙</div>`); }
  else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(`<!doctype html><title>GO — prueba visual de biblioteca (fixtures)</title><h2>Interfaz real · datos ficticios · sin red externa</h2><div style="display:flex;gap:12px">${[320,390,430].map(width=>`<div>${width}px<iframe title="Prueba a ${width} píxeles" src="/fixture" width="${width}" height="844"></iframe></div>`).join('')}</div>`); }
});
server.listen(0, '127.0.0.1', () => console.log('UI_FIXTURE_URL=http://127.0.0.1:' + server.address().port));
