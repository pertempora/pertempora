// Runs the Node test files unchanged in a browser, through small shims for node:test, node:assert and node:fs.
import { tests } from 'node:test';
import '../conformance.test.ts';
import '../units.test.ts';
globalThis.__run = async () => {
  const results = [];
  for (const t of tests) {
    try { await t.fn(); results.push({ name: t.name, ok: true }); }
    catch (error) { results.push({ name: t.name, ok: false, error: String(error?.message ?? error).slice(0, 300) }); }
  }
  return results;
};
