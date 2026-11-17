// Read-only baseline for the two neighbouring suites with pre-existing failures.
// Replace only sources edited by this card with HEAD in memory; never check out or change files.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const snapshots = new Map(['app/index.tsx', 'contexts/LanguageContext.tsx'].map(file => [
  path.resolve(file), execFileSync('git', ['show', 'HEAD:artifacts/go-app-mobile/' + file], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  }),
]));
const read = fs.readFileSync;
fs.readFileSync = function(file, options) {
  const snapshot = typeof file === 'string' ? snapshots.get(path.resolve(file)) : undefined;
  if (snapshot !== undefined) {
    const encoding = typeof options === 'string' ? options : options?.encoding;
    return encoding ? snapshot : Buffer.from(snapshot);
  }
  return read.apply(this, arguments);
};
require('node:module').syncBuiltinESMExports();
