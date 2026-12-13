import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  prepare, isPrepared, contains, intersects, intersection, within, duration, bounds, holdsAt, wholePeriod,
  interval, point, calendar, instant, between, bounded, unknownBoundary, writeDataset, readDataset, TemporalError,
  type TemporalExtent, type TemporalPosition,
} from '../src/index.ts';

const fixtures = ['time.json', 'records.json', 'applicability.json', 'values.json', 'assertions.json', 'definitions.json', 'interchange.json'].flatMap(file =>
  JSON.parse(readFileSync(new URL(`../../../conformance/${file}`, import.meta.url), 'utf8')).cases as { id: string; operation: string; input: any }[]);

const outcome = (run: () => unknown) => {
  try {
    return { value: JSON.parse(JSON.stringify(run())) };
  } catch (error) {
    return { error: (error as { code?: string }).code ?? String(error) };
  }
};

function same(label: string, plain: () => unknown, prepared: () => unknown) {
  assert.deepEqual(outcome(prepared), outcome(plain), label);
}

test('prepared and unprepared operands give identical results on every applicable fixture', () => {
  let checked = 0;
  const maybe = (extent: TemporalExtent, context?: object) => {
    try {
      return prepare(extent, context);
    } catch {
      return extent; // invalid input: both forms must then report the same error, checked below
    }
  };
  for (const c of fixtures) {
    const { input } = c;
    const context = input.context;
    switch (c.operation) {
      case 'intersects':
      case 'intersection':
      case 'intersectionSymmetric': {
        const op = c.operation === 'intersects' ? intersects : intersection;
        same(c.id, () => op(input.a, input.b, context), () => op(maybe(input.a, context), maybe(input.b, context)));
        same(`${c.id} mixed`, () => op(input.a, input.b, context), () => op(maybe(input.a, context), input.b, context));
        checked += 2;
        break;
      }
      case 'contains':
        same(c.id, () => contains(input.extent, input.position, context), () => contains(maybe(input.extent, context), input.position, context));
        checked++;
        break;
      case 'containsEach':
        for (const value of Object.keys(input.positions)) {
          const position = calendar(value);
          same(`${c.id} ${value}`, () => contains(input.extent, position), () => contains(maybe(input.extent), prepare(position)));
          checked++;
        }
        break;
      case 'holdsAtEach':
        for (const value of Object.keys(input.positions)) {
          same(`${c.id} ${value}`, () => holdsAt(input.validity, calendar(value)), () => holdsAt(input.validity.map((e: TemporalExtent) => maybe(e)), calendar(value)));
          checked++;
        }
        break;
      case 'duration':
        same(c.id, () => duration(input.extent), () => duration(maybe(input.extent)));
        checked++;
        break;
      case 'bounds':
        same(c.id, () => bounds(input.value), () => bounds(prepare(input.value)));
        checked++;
        break;
      case 'intersectsEach':
        for (const [name, against] of Object.entries(input.against) as [string, TemporalExtent][]) {
          same(`${c.id} ${name}`, () => intersects(input.extent, against), () => intersects(maybe(input.extent), maybe(against)));
          checked++;
        }
        break;
    }
  }
  assert.ok(checked >= 40, `only ${checked} comparisons`);
});

test('random extents: within, intersection and duration agree for prepared and unprepared forms', () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) % n;
  const years = ['1990', '1995', '1995-06', '2000', '2000-02-29', '2005'];
  const edge = () => [unknownBoundary, bounded(years[random(years.length)]!, random(2) === 0), bounded(between('1990', '2000'))][random(3)]!;
  for (let i = 0; i < 300; i++) {
    const a: TemporalExtent = random(3) === 0 ? point(years[random(years.length)]!) : interval(edge(), edge());
    const b: TemporalExtent = interval(edge(), edge());
    const pa = (() => { try { return prepare(a); } catch { return a; } })();
    const pb = (() => { try { return prepare(b); } catch { return b; } })();
    same(`within ${i}`, () => within(a, b), () => within(pa, pb));
    same(`intersection ${i}`, () => intersection(a, b), () => intersection(pa, pb));
    same(`duration ${i}`, () => duration(a), () => duration(pa));
  }
});

test('mutating the source after preparation does not change results', () => {
  const source = interval('2000-01-01', '2010-01-01') as { kind: 'interval'; start: any; end: any };
  const prepared = prepare(source);
  const query = wholePeriod('2005');
  assert.equal(intersects(prepared, query), 'definite');
  source.start = { kind: 'bounded', position: calendar('2008-01-01') };
  source.end.position.value = '2008-06-01';
  assert.equal(intersects(prepared, query), 'definite');
  assert.equal(intersects(source, query), 'impossible', 'the mutated source itself now answers differently');
  assert.equal((prepared.extent as any).start.position.value, '2000-01-01');
});

test('prepared handles are immutable and expose no computational state', () => {
  const prepared = prepare(interval('2000', unknownBoundary), { timeZone: 'Asia/Taipei' });
  assert.ok(Object.isFrozen(prepared) && Object.isFrozen(prepared.extent) && Object.isFrozen(prepared.context));
  assert.ok(Object.isFrozen((prepared.extent as any).start.position));
  assert.throws(() => { (prepared.extent as any).kind = 'point'; }, TypeError);
  assert.throws(() => { (prepared.context as any).timeZone = 'UTC'; }, TypeError);
  assert.deepEqual(Object.keys(prepared).sort(), ['context', 'extent', 'toJSON']);
  intersects(prepared, wholePeriod('2001')); // populate the private cache
  assert.deepEqual(Object.keys(prepared).sort(), ['context', 'extent', 'toJSON'], 'no axes or granules on the handle');
});

test('preparation captures the evaluation context and reports mismatches', () => {
  const day: TemporalPosition = calendar('2026-01-01');
  const moment = instant('2026-01-01T03:00:00Z');
  assert.equal(contains(point(day), moment), 'indeterminate', 'no time zone, no comparison');
  const zoned = prepare(point(day), { timeZone: 'America/Los_Angeles' });
  assert.equal(contains(zoned, moment), 'impossible', 'the captured zone applies');
  assert.equal(contains(zoned, moment, { timeZone: 'America/Los_Angeles' }), 'impossible');
  assert.throws(() => contains(zoned, moment, { timeZone: 'Asia/Taipei' }), (e: unknown) => (e as TemporalError).code === 'context-mismatch');
  assert.throws(() => intersects(zoned, prepare(point(moment), { timeZone: 'UTC' })), (e: unknown) => (e as TemporalError).code === 'context-mismatch');
  assert.throws(() => prepare(point(day), { timeZone: 'Mars/Olympus' }), (e: unknown) => (e as TemporalError).code === 'invalid-time-zone');
});

test('preparation validates once and rejects what operations reject', () => {
  assert.throws(() => prepare(interval('2010-01-01', '2000-01-01')), (e: unknown) => (e as TemporalError).code === 'invalid-interval');
  assert.throws(() => prepare({ kind: 'point', position: { kind: 'calendar', value: '2023-02-29' } }), (e: unknown) => (e as TemporalError).code === 'invalid-calendar-date');
  assert.throws(() => prepare(prepare(point('2000')) as never), (e: unknown) => (e as TemporalError).code === 'already-prepared');
});

test('prepared extents are not an interchange representation', () => {
  const extent = interval('1980-01-01', unknownBoundary);
  const prepared = prepare(extent);
  assert.equal(JSON.stringify(prepared), JSON.stringify(extent));
  const dataset = (time: unknown) => ({ specificationVersion: '0.0.1', requiredFeatures: [], typeDefinitions: [], metadata: {},
    records: [{ id: 'r', kind: 'occurrence', type: { id: 'a.b', version: '1.0.0' }, basis: 'reported', time } as never] });
  assert.throws(() => writeDataset(dataset(prepared)), (e: unknown) => (e as TemporalError).code === 'prepared-extent');
  const { dataset: read } = readDataset(writeDataset(dataset(prepared.extent)));
  assert.deepEqual((read!.records[0] as any).time, extent);
  assert.equal(isPrepared((read!.records[0] as any).time), false);
});
