import {build} from "esbuild";
import {mkdir,copyFile} from "node:fs/promises";
import path from "node:path";
const root=path.resolve(import.meta.dirname,"../..");
await mkdir(path.join(import.meta.dirname,"dist"),{recursive:true});
await build({entryPoints:[path.join(import.meta.dirname,"src/cli.ts")],outfile:path.join(import.meta.dirname,"dist/agent.mjs"),bundle:true,platform:"node",format:"esm",banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'},alias:{"@workspace/api-zod/go-print":path.join(root,"lib/api-zod/src/go-print/index.ts")}});
await copyFile(path.join(import.meta.dirname,"src/windows-bridge.ps1"),path.join(import.meta.dirname,"dist/windows-bridge.ps1"));

