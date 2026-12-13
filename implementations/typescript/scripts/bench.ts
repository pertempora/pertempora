// Workload benchmark for the shipped implementation. Run: node --experimental-strip-types scripts/bench.ts
import {
  between, bounded, calendar, calendarAge, contains, instant, interval, intersects, local, point, unknownBoundary,
  validateDataset, wholePeriod,
} from '../src/index.ts';

const time = (label: string, n: number, fn: (i: number) => unknown) => {
  for (let i = 0; i < Math.min(n, 200); i++) fn(i);
  const start = performance.now();
  for (let i = 0; i < n; i++) fn(i);
  console.log(`${label.padEnd(44)} ${((1000 * (performance.now() - start)) / n).toFixed(2).padStart(10)} µs/op  (n=${n})`);
};
const years = Array.from({ length: 200 }, (_, i) => String(1900 + i));
const days = Array.from({ length: 365 }, (_, i) => `2024-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`);
const residence = interval(bounded(between('2000-01-01', '2005-01-01')), '2015-01-01');
const records = Array.from({ length: 1000 }, (_, i) => ({
  id: `o${i}`, kind: 'occurrence', type: { id: 'example.event', version: '1.0.0' }, basis: 'reported',
  time: i % 3 === 0 ? point(years[i % 200]!) : i % 3 === 1 ? interval(days[i % 365]!, unknownBoundary)
    : point(local(`2024-03-${String(1 + (i % 28)).padStart(2, '0')}T10:30`)),
}));
time('parse calendar positions', 20000, i => calendar(days[i % 365]!));
time('contains: year in an uncertain interval', 20000, i => contains(residence, calendar(years[i % 200]!)));
time('intersects: exact day intervals', 20000, i => intersects(interval(days[i % 365]!, '2025-01-01'), interval('2023-12-01', days[(i + 7) % 365]!)));
time('overlaps via wholePeriod', 10000, i => intersects(residence, wholePeriod(years[i % 200]!)));
time('calendarAge: month birth, day reference', 10000, i => calendarAge(calendar('1986-06'), calendar(days[i % 365]!), { leapDay: 'march-1' }));
time('instant vs civil date with a time zone', 5000, i => contains(point(days[i % 365]!), instant('2024-03-01T03:00:00Z'), { timeZone: 'Asia/Taipei' }));
time('validateDataset: 1,000 records', 5, () => validateDataset({ specificationVersion: '0.0.1', records }));

// Prepared extents: preparation cost, repeated queries, memory.
{
  const { prepare } = await import('../src/index.ts');
  const gc = (globalThis as { gc?: () => void }).gc;
  const extents = Array.from({ length: 10000 }, (_, i) => i % 4 === 0 ? point(years[i % 200]!)
    : i % 4 === 1 ? interval(days[i % 365]!, unknownBoundary)
      : i % 4 === 2 ? interval(bounded(between(years[i % 200]!, String(Number(years[i % 200]) + 3))), "2150")
        : point(local(`2024-03-${String(1 + (i % 28)).padStart(2, '0')}T10:30`)));
  const queries = Array.from({ length: 50 }, (_, i) => wholePeriod(String(1950 + i)));

  time('prepare one extent', 10000, i => prepare(extents[i % 10000]!));

  const filter = (items: readonly unknown[], query: unknown) =>
    items.filter(item => intersects(item as never, query as never) !== 'impossible').length;
  time('filter 10,000 plain extents (per query)', 10, i => filter(extents, queries[i % 50]));
  const prepared = extents.map(extent => prepare(extent));
  const preparedQueries = queries.map(query => prepare(query));
  for (const query of preparedQueries) filter(prepared, query); // first use normalizes on each axis
  time('filter 10,000 prepared extents (per query)', 50, i => filter(prepared, preparedQueries[i % 50]));

  if (gc) {
    gc(); const before = process.memoryUsage().heapUsed;
    const fresh = extents.map(extent => prepare(extent));
    for (const query of preparedQueries) filter(fresh, query);
    gc(); const after = process.memoryUsage().heapUsed;
    console.log(`${'memory retained per prepared extent'.padEnd(44)} ${((after - before) / fresh.length).toFixed(0).padStart(10)} B      (10,000 handles, normalized on use)`);
  } else console.log('memory: run with --expose-gc (npm run bench does)');
}
