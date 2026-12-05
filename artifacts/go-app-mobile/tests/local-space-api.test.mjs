import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { privateSpacesUrl } = require('../scripts/local-space-api.cjs');
test('private model adapters use the explicitly configured API, without historical fallback', () => {
  assert.equal(privateSpacesUrl('https://dev-api.example/api/'), 'https://dev-api.example/api/supabase/admin/spaces/private-captures');
  for (const base of ['', 'https://user:password@example.org/api', 'http://example.org/api', 'https://example.org/api?token=hidden', 'https://example.org/other'])
    assert.throws(() => privateSpacesUrl(base));
});
