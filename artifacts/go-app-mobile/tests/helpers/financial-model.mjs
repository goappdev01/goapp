import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// Load the real schemas/calculation engine without a native bundler scanning
// inaccessible ancestor directories on restricted Windows workspaces.
export function loadFinancialModel() {
  const modules = new Map();
  function load(filename) {
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const localRequire = createRequire(filename);
    const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
      fileName: filename,
    }).outputText;
    const execute = vm.runInThisContext('(function(exports, require, module) {' + compiled + '\n})', { filename });
    execute(module.exports, name => {
      if (!name.startsWith('.')) return localRequire(name);
      const target = path.resolve(path.dirname(filename), name);
      return load(existsSync(target + '.ts') ? target + '.ts' : path.join(target, 'index.ts'));
    }, module);
    return module.exports;
  }
  return load(fileURLToPath(new URL('../../../../lib/api-zod/src/index.ts', import.meta.url)));
}
