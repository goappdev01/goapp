import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const { evaluate } = require('./tests/helpers/react-lifecycle.cjs');
const { catalogImportErrorMessage } = evaluate('data/catalogImportError.ts');

test('the review screen error includes the original safe error and reference, never arbitrary diagnostic data', () => {
  const id = '77777777-7777-4777-8777-777777777777';
  assert.equal(catalogImportErrorMessage({message:'El lector agotó su tiempo.',code:'CATALOG_ENGINE_TIMEOUT',requestId:id}),
    `El lector agotó su tiempo.\nCATALOG_ENGINE_TIMEOUT\nRef: ${id}`);
  assert.equal(catalogImportErrorMessage({message:'Error',code:'private/path',requestId:'secret'}),'Error');
  assert.match(catalogImportErrorMessage(null),/No se importó nada/);
});
