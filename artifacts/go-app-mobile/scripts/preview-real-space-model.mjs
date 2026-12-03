#!/usr/bin/env node
/** Local technical preview of the SAME product viewer and a private real model. Loopback only. */
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
const requireApi = createRequire(new URL('../../api-server/package.json', import.meta.url));
const { build } = requireApi('esbuild');
const modelDir = resolve(process.argv[2] ?? ''), metadata = JSON.parse(await readFile(join(modelDir, 'manifest.json'), 'utf8'));
const file = join(modelDir, 'model.glb'), bytes = await readFile(file);
if (createHash('sha256').update(bytes).digest('hex') !== metadata.sha256) throw Error('Model hash mismatch.');
const prefix = '/' + randomBytes(24).toString('hex');
const payload = JSON.stringify({ sourceUrl: prefix + '/model.glb', spaceId: metadata.spaceId, versionId: metadata.versionId,
  initialCamera: metadata.initialCamera, clearSelectionToken: 0, savedIncidents: [], focusRequest: null });
const bundle = await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';
import Viewer from './components/espacios/SpaceModelReview.dom';
window.ReactNativeWebView={postMessage(text){const packet=JSON.parse(text);window.goLastPacket=packet;
document.getElementById('status').textContent=JSON.stringify(packet);}};
createRoot(document.getElementById('root')).render(React.createElement(Viewer,${payload}));`,
  resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'tsx' },
  bundle: true, write: false, platform: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"development"' } });
const server = http.createServer((req, res) => {
  if (req.url === prefix + '/model.glb') { res.writeHead(200, { 'Content-Type': 'model/gltf-binary',
    'Content-Length': bytes.length, 'Cache-Control': 'no-store' }); createReadStream(file).pipe(res); }
  else if (req.url === prefix + '/viewer.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(bundle.outputFiles[0].text); }
  else if (req.url === prefix + '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html><head><meta charset="utf-8"><title>SALÓN real — comprobación local</title></head>
<body style="margin:0"><div id="root"></div><pre id="status" style="position:fixed;z-index:100;bottom:0;right:4px;max-width:60%;white-space:pre-wrap;color:white;background:#123b;padding:6px;pointer-events:none">Abriendo geometría real…</pre><script src="${prefix}/viewer.js"></script></body></html>`); }
  else { res.writeHead(404); res.end(); }
});
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}${prefix}/`,
  sourceSha256: metadata.sha256, bytes: bytes.length, calibratedMeters: false, viewer: 'SpaceModelReview.dom.tsx' })));
