// Load the real TypeScript contracts without a native bundler's ancestor-directory scan.
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const require=createRequire(import.meta.url),ts=require('typescript');
const root=fileURLToPath(new URL('../../../../lib/api-zod/src/',import.meta.url));
const cache=new Map();
function load(file){
  if(!existsSync(file))file=file.replace(/\.ts$/,'/index.ts');
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInThisContext('(function(exports,require,module){'+code+'\n})',{filename:file})(module.exports,name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):createRequire(file)(name),module);
  return module.exports;
}
export const financialModel=load(path.join(root,'index.ts'));
