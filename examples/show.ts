/**
 * Prints an example's questions and answers, computed from its dataset as read
 * back from JSON, with a mark showing whether each matches the expected answer.
 *
 *   npm run examples:show                 lists the examples
 *   npm run examples:show <name> [...]    shows one or more
 *   npm run examples:show all             shows every example
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, inspect } from 'node:util';
import { TypeRegistry, createDataset, readDataset, validateDataset, writeDataset } from '../implementations/typescript/src/index.ts';
import type { Example } from './example.ts';

const root = new URL('./', import.meta.url).pathname;
const names = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (text: string) => color ? `\x1b[${code}m${text}\x1b[0m` : text;
const [bold, dim, green, red, yellow] = [paint(1), paint(2), paint(32), paint(31), paint(33)];
const show = (value: unknown) => inspect(value, { depth: null, colors: color, breakLength: 100, compact: 4 })
  .split('\n').map(line => '    ' + line).join('\n');

const requested = process.argv.slice(2);
if (!requested.length) {
  console.log('Examples:\n' + names.map(n => `  ${n}`).join('\n') + '\n\nUsage: npm run examples:show <name> [...] | all');
  process.exit(0);
}
const chosen = requested.includes('all') ? names : requested;
const unknown = chosen.filter(n => !names.includes(n));
if (unknown.length) {
  console.error(`No such example: ${unknown.join(', ')}\nAvailable: ${names.join(', ')}`);
  process.exit(1);
}

let mismatches = 0;
for (const name of chosen) {
  const { example } = await import(join(root, name, 'example.ts')) as { example: Example };
  const text = writeDataset(createDataset(example.records, { registry: new TypeRegistry(example.definitions), metadata: { example: name } }));
  const dataset = readDataset(text).dataset!;
  const validation = validateDataset(dataset);
  const warnings = validation.diagnostics.filter(d => d.severity === 'warning').length;

  console.log(`\n${bold(name)}\n${example.summary}`);
  console.log(dim(`${example.records.length} records · ${example.definitions.length} definitions · `
    + `${validation.valid ? 'valid' : 'INVALID'}${validation.complete ? '' : ', incomplete'}${warnings ? ` · ${warnings} expected warning(s)` : ''}`));
  if (!validation.valid || !validation.complete) {
    const problems = validation.diagnostics.filter(d => d.severity !== 'warning');
    const counts = new Map<string, number>();
    for (const d of problems) counts.set(`${d.code}: ${d.message}`, (counts.get(`${d.code}: ${d.message}`) ?? 0) + 1);
    for (const [line, n] of [...counts].slice(0, 5)) console.log(red(`    ${line}${n > 1 ? ` (×${n})` : ''}`));
    if (counts.size > 5) console.log(red(`    … ${counts.size - 5} more kinds of problem`));
  }

  for (const query of example.queries) {
    let answer: unknown;
    try { answer = query.run(dataset); } catch (error) { answer = error; }
    const ok = isDeepStrictEqual(answer, query.expected);
    if (!ok) mismatches++;
    console.log(`\n  ${ok ? green('✓') : red('✗')} ${bold(query.question)}`);
    console.log(show(answer));
    if (!ok) console.log(red('    expected:') + '\n' + show(query.expected));
  }

  console.log(`\n  ${bold('Gaps')}`);
  for (const gap of example.gaps) {
    const mark = gap.handling === 'direct' ? green(`[${gap.handling}]`) : yellow(`[${gap.handling}]`);
    console.log(`  ${mark} ${gap.need}${gap.addressedBy ? dim(` → ${gap.addressedBy}`) : ''}`);
  }
}
if (mismatches) {
  console.log(red(`\n${mismatches} answer(s) differ from the expected answer.`));
  process.exitCode = 1;
}
