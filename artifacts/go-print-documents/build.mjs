import {build} from 'esbuild';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
await build({entryPoints:{worker:path.join(root,'artifacts/api-server/src/go-print/document-worker-cli.ts'),runtime:fileURLToPath(new URL('./runtime.ts',import.meta.url))},outdir:fileURLToPath(new URL('./dist/',import.meta.url)),outExtension:{'.js':'.mjs'},bundle:true,platform:'node',format:'esm',
  alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts'),'@workspace/db/go-print':path.join(root,'lib/db/src/go-print.ts')},
  banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
