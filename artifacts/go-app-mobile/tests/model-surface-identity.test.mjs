import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
import { fileURLToPath } from 'node:url';
const code = await build({entryPoints:[fileURLToPath(new URL('../components/espacios/modelSurfaceIdentity.ts',import.meta.url))],bundle:true,write:false,platform:'node',format:'esm'});
const { modelSurfaceIdentity } = await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));
test('original meshes keep their prior IDs, estimated surfaces retain explicit provenance across reloads',()=>{
  assert.equal(modelSurfaceIdentity({},4),'mesh-4');
  assert.equal(modelSurfaceIdentity({geometryOrigin:'estimated',surfaceId:'estimated:pared-entrada'},16),'estimated:pared-entrada');
  assert.equal(modelSurfaceIdentity({geometryOrigin:'reconstructed-unverified',surfaceId:'estimated:pared-entrada'},4),'mesh-4');
  assert.equal(modelSurfaceIdentity({geometryOrigin:'estimated',surfaceId:'mesh-4'},16),'mesh-16');
  assert.equal(modelSurfaceIdentity({geometryOrigin:'estimated',surfaceId:'estimated:../private'},16),'mesh-16');
});
