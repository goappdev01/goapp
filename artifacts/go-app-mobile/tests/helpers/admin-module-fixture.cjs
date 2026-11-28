const fs=require('fs'),vm=require('vm'),ts=require('typescript'),path=require('path');
const cache={};
function load(name){if(cache[name])return cache[name];const exports={};cache[name]=exports;
 const source=fs.readFileSync(path.resolve('../../lib/api-zod/src',name+'.ts'),'utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Set,Map,Date,
  require:n=>n==='zod'?require('zod'):n.startsWith('./')?load(n.slice(2)):(()=>{throw Error('Unexpected '+n);})()});return exports;
}
module.exports={...load('admin-module-catalogue'),...load('admin-module-progress'),...load('admin-module-review')};
