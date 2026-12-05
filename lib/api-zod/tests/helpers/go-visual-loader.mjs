import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import {z} from 'zod';
import {fileURLToPath} from 'node:url';
const context=vm.createContext({console,Map,Set,Error}),cache=new Map();
const zod=new vm.SyntheticModule(['z'],function(){this.setExport('z',z);},{context});
async function load(file){
 if(cache.has(file))return cache.get(file);
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const m=new vm.SourceTextModule(code,{context,identifier:file});cache.set(file,m);
 await m.link(async(spec,source)=>spec==='zod'?zod:load(path.resolve(path.dirname(source.identifier),spec+'.ts')));return m;
}
const module=await load(fileURLToPath(new URL('../../src/go-visual.ts',import.meta.url)));await module.evaluate();
export const visual=module.namespace;
