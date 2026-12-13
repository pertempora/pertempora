/**
 * Experiment, not library code: can an application index select candidates so a
 * year step over a large public layer stays fast, while pertempora still decides
 * every answer? Buckets prepared extents by the years their bounds can touch,
 * then evaluates only those candidates, and checks the results are identical.
 */
import { bounds, intersects, prepare, wholePeriod, type PreparedExtent, type TemporalExtent, type Truth } from '../../implementations/typescript/src/index.ts';
import { generate } from './generate.ts';

const records = generate(Number(process.argv[2] ?? 100_000), 7);
const extents: TemporalExtent[] = [];
for (const r of records) {
  if (r.kind === 'relationship') extents.push(...r.validity);
  else if ((r.kind === 'observation' || r.kind === 'occurrence') && r.time.kind !== 'subject') extents.push(r.time);
}
const prepared = extents.map(e => prepare(e));
const yearOf = (b: ReturnType<typeof bounds>['earliest'], fallback: number) => b.kind === 'known' ? Number(String((b.position as { value: string }).value).slice(0, 4)) : fallback;

// Candidate index: years 1926–2026, plus an "always check" list for unknown or unbounded extents.
let t = performance.now();
const buckets = new Map<number, number[]>();
const always: number[] = [];
prepared.forEach((p, i) => {
  const b = bounds(p.extent);
  // Only an extent with neither bound known can match any year; a half-known one is indexed from its known side.
  if (b.earliest.kind !== 'known' && b.latest.kind !== 'known') { always.push(i); return; }
  const from = Math.max(1926, yearOf(b.earliest, 1926)), to = Math.min(2026, yearOf(b.latest, 2026));
  for (let y = from; y <= to; y++) { const l = buckets.get(y); if (l) l.push(i); else buckets.set(y, [i]); }
});
const indexMs = performance.now() - t;

const years = Array.from({ length: 101 }, (_, i) => 1926 + i);
const periods = years.map(y => prepare(wholePeriod(String(y))));
const scan: number[] = [], indexed: number[] = [];
let identical = true;
years.forEach((y, k) => {
  t = performance.now();
  const full = prepared.map(p => intersects(p, periods[k]!));
  scan.push(performance.now() - t);
  t = performance.now();
  const out = new Map<number, Truth>();
  for (const i of [...(buckets.get(y) ?? []), ...always]) out.set(i, intersects(prepared[i]!, periods[k]!));
  indexed.push(performance.now() - t);
  // Every extent outside the candidates must be impossible in the full scan, and candidates must agree.
  full.forEach((v, i) => { const c = out.get(i); if (c === undefined ? v !== 'impossible' : c !== v) identical = false; });
});
const p95 = (a: number[]) => +[...a].sort((x, y) => x - y)[Math.floor(0.95 * a.length)]!.toFixed(2);
console.log(JSON.stringify({ records: records.length, extents: prepared.length, alwaysChecked: always.length, indexBuildMs: +indexMs.toFixed(1),
  fullScanPerYearP95: p95(scan), indexedPerYearP95: p95(indexed), identicalResults: identical }));
