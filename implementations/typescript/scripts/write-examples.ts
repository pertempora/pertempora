/** Writes examples/<name>/dataset.json from each example's definitions and records. */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TypeRegistry, createDataset, writeDataset } from '../src/index.ts';
import type { Example } from '../../../examples/example.ts';

const root = new URL('../../../examples/', import.meta.url).pathname;
for (const entry of readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory())) {
  const { example } = await import(join(root, entry.name, 'example.ts')) as { example: Example };
  const dataset = createDataset(example.records, { registry: new TypeRegistry(example.definitions), metadata: { example: entry.name } });
  writeFileSync(join(root, entry.name, 'dataset.json'), writeDataset(dataset) + '\n');
  console.log(`${entry.name}: ${example.records.length} records, ${example.definitions.length} definitions`);
}
