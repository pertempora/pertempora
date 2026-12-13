// Static source checks (Node only): the date/time dependency stays behind the private civil module.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('only the private civil module depends on the Temporal implementation', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../src/', import.meta.url);
  const importers = readdirSync(dir).filter(file => file.endsWith('.ts')
    && /from ['"]temporal-polyfill/.test(readFileSync(new URL(file, dir), 'utf8')));
  assert.deepEqual(importers, ['civil.ts']);
  // Nothing outside the boundary handles Temporal objects.
  for (const file of readdirSync(dir).filter(f => f.endsWith('.ts') && f !== 'civil.ts')) {
    assert.equal(/\bTemporal\.[A-Z]/.test(readFileSync(new URL(file, dir), 'utf8')), false, file);
  }
  const index = readFileSync(new URL('index.ts', dir), 'utf8');
  assert.equal(/civil/.test(index), false, 'civil.ts must not be re-exported');
});
