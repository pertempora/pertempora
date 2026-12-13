/**
 * Reference examples (examples/): evidence that unrelated domains can use the
 * foundational records without modifying the core. For each example:
 * - it imports only the public API;
 * - its dataset carries its own definitions and validates cleanly and completely without any other registry;
 * - it round-trips through JSON unchanged, and matches its committed dataset.json;
 * - deliberately invalid or incomplete variants are reported with the expected code and severity;
 * - every query, run against the dataset as read back, gives the expected answer.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { TypeRegistry, createDataset, readDataset, validateDataset, writeDataset } from '../src/index.ts';
import type { Example } from '../../../examples/example.ts';

const root = new URL('../../../examples/', import.meta.url).pathname;
const names = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();

for (const name of names) {
  const { example } = await import(join(root, name, 'example.ts')) as { example: Example };

  test(`example ${name}: imports only the public API`, () => {
    for (const file of readdirSync(join(root, name)).filter(f => f.endsWith('.ts'))) {
      const source = readFileSync(join(root, name, file), 'utf8');
      for (const [, spec] of source.matchAll(/from\s+'([^']+)'/g)) {
        assert.ok(spec === '../../implementations/typescript/src/index.ts' || spec === '../example.ts' || spec!.startsWith('node:') || spec!.startsWith('./'),
          `${name}/${file} imports ${spec}`);
      }
    }
  });

  const dataset = createDataset(example.records, { registry: new TypeRegistry(example.definitions), metadata: { example: name } });
  const text = writeDataset(dataset);

  test(`example ${name}: committed dataset.json is current`, () => {
    const path = join(root, name, 'dataset.json');
    assert.ok(existsSync(path), 'run: npm run examples:write');
    assert.equal(readFileSync(path, 'utf8'), text + '\n', 'run: npm run examples:write');
  });

  test(`example ${name}: self-contained, valid and complete`, () => {
    assert.equal(dataset.typeDefinitions.length, example.definitions.length, 'every definition is used by some record');
    const result = validateDataset(readDataset(text).dataset!);
    assert.deepEqual(result.diagnostics.map(d => `${d.severity} ${d.recordId} ${d.code}`).sort(),
      (example.expectedWarnings ?? []).map(w => `warning ${w}`).sort());
    assert.ok(result.valid && result.complete);
  });

  test(`example ${name}: JSON round trip`, () => {
    const { dataset: read, diagnostics } = readDataset(text);
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(read, dataset);
    assert.equal(writeDataset(read!), text);
  });

  for (const variant of example.invalid ?? []) {
    const severity = variant.severity ?? 'error';
    test(`example ${name}: ${severity === 'error' ? 'rejects' : 'flags'} ${variant.description}`, () => {
      const records = [...example.records.filter(r => !variant.records.some(v => v.id === r.id)), ...variant.records];
      const result = validateDataset({ ...dataset, records });
      assert.ok(result.diagnostics.some(d => d.code === variant.code && d.severity === severity),
        `expected ${severity} ${variant.code}; got ${JSON.stringify(result.diagnostics.map(d => `${d.severity} ${d.code}`))}`);
    });
  }

  for (const query of example.queries) {
    test(`example ${name}: ${query.question}`, () => {
      const { dataset: read } = readDataset(text);
      assert.deepEqual(query.run(read!), query.expected);
    });
  }
}
