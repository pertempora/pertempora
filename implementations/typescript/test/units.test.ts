import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  unitsCompatible,
  between, bounded, calendar, approximately, instant, interval, local, parsePosition, point, wholePeriod, unbounded, unknownBoundary, unknownPosition, window,
  bounds, compare, contains, duration, intersection, intersects, within, not,
  isExactObservedPosition, fromEDTF, toEDTF, readDataset, writeDataset,
  validateDataset, validateRecord, TypeRegistry, definitionProblems, implementation, TemporalError,
  type ObservationRecord, type TemporalExtent,
} from '../src/index.ts';
// Internal modules, tested directly.
import { addDecimals, compareDecimals, convertQuantity, decimalString, scaleDecimal } from '../src/values.ts';
import { checkSchema, valueInstance } from '../src/schema.ts';
import { spatialProblems } from '../src/spatial.ts';
import { normalize } from '../src/reasoning.ts';
import { FIRST_DAY, LAST_DAY, completedYears, epochDay, formatEpochDay } from '../src/civil.ts';

test('the private granule index round-trips across the calendar profile', () => {
  assert.equal(epochDay(1970, 1, 1), 0);
  for (let day = FIRST_DAY; day <= LAST_DAY; day += 99_997) {
    const [year, month, date] = formatEpochDay(day).match(/^(\d{4}|[+-]\d{6})-(\d{2})-(\d{2})$/)!.slice(1).map(Number) as [number, number, number];
    assert.equal(epochDay(year, month, date), day);
  }
  assert.equal(formatEpochDay(FIRST_DAY), '-271820-01-01');
  assert.equal(formatEpochDay(LAST_DAY), '+275759-12-31');
  assert.equal(epochDay(2000, 3, 1) - epochDay(2000, 2, 28), 2);
  assert.equal(epochDay(1900, 3, 1) - epochDay(1900, 2, 28), 1);
});

test('the leap-day age convention is explicit and independent of the Temporal implementation', () => {
  const d = (value: string) => { const [y, m, day] = value.split('-').map(Number) as [number, number, number]; return epochDay(y, m, day); };
  assert.equal(completedYears(d('2000-02-29'), d('2004-02-28'), 'march-1'), 3);
  assert.equal(completedYears(d('2000-02-29'), d('2004-02-29'), 'march-1'), 4);
  assert.equal(completedYears(d('2000-02-29'), d('2001-02-28'), 'march-1'), 0);
  assert.equal(completedYears(d('2000-02-29'), d('2001-02-28'), 'february-28'), 1);
  assert.equal(completedYears(d('2000-03-01'), d('2001-02-28'), 'february-28'), 0);
});

test('expanded calendar and clock inputs respect whole-year limits', () => {
  assert.equal(parsePosition('-000449').kind, 'calendar');
  assert.equal(parsePosition('+010000-02').kind, 'calendar');
  assert.equal(calendar('0000-02-29').value, '0000-02-29');
  assert.equal(local('-271820-01-01T00:00').value, '-271820-01-01T00:00');
  assert.equal(instant('+275759-12-31T23:59:59.999Z').value, '+275759-12-31T23:59:59.999Z');
  for (const year of ['-000000', '+009999', '-0449', '-271821', '+275760']) {
    assert.throws(() => calendar(year), TemporalError);
  }
  assert.throws(() => instant('+275759-12-31T23:00-02:00'), /outside the supported range/);
  assert.throws(() => approximately('-271820', 'P1Y'), /outside|beyond the supported range/);
  assert.throws(() => approximately('+275759-12-31T00:00', 'P1D'), /outside|beyond the supported range/);
  const last = wholePeriod('+275759-12-31');
  assert.equal(contains(last, calendar('+275759-12-31')), 'definite');
  assert.deepEqual(intersection(last, last).definite, last);
  assert.equal(duration(interval('-271820-01-01T00:00:00.000Z', '+275759-12-31T23:59:59.999Z')).kind, 'indeterminate');
  assert.equal(compare(instant('-271820-01-01T00:00:00.000Z'), calendar('-271820-01-01'), { timeZone: 'America/Los_Angeles' }).before, 'indeterminate');
});

test('calendar utilities are not part of the public API', async () => {
  const api = await import('../src/index.ts');
  for (const name of ['addMonths', 'addYears', 'addDays', 'isLeapYear', 'daysInMonth', 'parseCivilDate', 'isoWeekday', 'dayNumber', 'completedYears', 'epochDay']) {
    assert.equal(name in api, false, name);
  }
});

test('exact decimals keep precision and reject non-finite numbers', () => {
  assert.equal(addDecimals('0.1', '0.2'), '0.3');
  assert.equal(addDecimals('3.40', '1'), '4.40');
  assert.equal(compareDecimals('-0.50', '-0.5'), 0);
  assert.equal(decimalString(1e-7), '0.0000001');
  assert.equal(decimalString(1.5e21), '1500000000000000000000');
  assert.throws(() => decimalString(Number.NaN));
  assert.equal(scaleDecimal('10', 1n, 3n, 4), '3.3333');
  assert.equal(scaleDecimal('-1', 1n, 2n, 0), '-1');
});

test('units convert exactly within a dimension and refuse other dimensions', () => {
  assert.equal(convertQuantity('3.42', 'm', 'cm'), '342.00');
  assert.equal(convertQuantity('212', '[degF]', 'Cel'), '100');
  assert.equal(convertQuantity('36', 'km/h', 'm/s'), '10');
  assert.equal(unitsCompatible('m', 'kg'), false);
  assert.equal(unitsCompatible('org.example.unit', 'org.example.unit'), true);
  assert.throws(() => convertQuantity('1', 'm', 's'), /Cannot convert/);
});

test('positions parse to their own precision and reject impossible values', () => {
  assert.deepEqual(parsePosition('1986-09'), { kind: 'calendar', value: '1986-09' });
  assert.equal(parsePosition('1986-09-15T10:30').kind, 'local');
  assert.equal(parsePosition('1986-09-15T10:30:00+08:00').kind, 'instant');
  assert.throws(() => calendar('1986-13'), TemporalError);
  assert.throws(() => local('1986-09-15T24:00'), TemporalError);
  assert.throws(() => local('1986-09-15T10:00', 'Mars/Olympus'), TemporalError);
  assert.throws(() => between('1990', '1980'), /earliest is after latest/);
});

test('reasoning over local times, instants and mixed precision', () => {
  const day = calendar('2026-12-07');
  assert.equal(contains(point(day), local('2026-12-07T10:30')), 'possible');
  assert.equal(contains(interval(day, '2026-12-08'), local('2026-12-07T00:00')), 'definite');
  assert.equal(contains(interval(day, '2026-12-08'), local('2026-12-08T00:00')), 'impossible');
  assert.equal(contains(interval('2026-12-07T09:00', '2026-12-07T17:00'), day), 'possible');
  assert.equal(compare(local('2026-12-07T10:30'), local('2026-12-07T10:31')).before, 'definite');
  assert.equal(compare(instant('2026-12-07T10:30:00.000Z'), instant('2026-12-07T11:30:00.000+01:00')).equal, 'definite');
  assert.equal(compare(local('2026-12-07T10:30:00.000', 'Asia/Taipei'), instant('2026-12-07T02:30:00.000Z')).equal, 'definite');
  assert.equal(compare(unknownPosition, day).before, 'possible');
  assert.equal(not('definite'), 'impossible');
});

test('windows, points and unknown extents', () => {
  const fire = window('1800', bounded('1950', true));
  assert.equal(contains(fire, calendar('1900')), 'possible');
  assert.equal(contains(fire, calendar('1960')), 'impossible');
  assert.equal(intersects(fire, interval('1700', '1801')), 'possible');
  assert.equal(intersects(fire, interval('1700', unbounded)), 'definite');
  assert.equal(intersects({ kind: 'unknown' }, interval('1700', '1701')), 'possible');
  assert.equal(intersects(interval(unbounded, unbounded), { kind: 'unknown' }), 'definite');
  assert.equal(within(interval('2001-01-01', '2002-01-01'), interval('2000', '2010')), 'definite');
  assert.equal(within(interval('2001', '2002'), interval('2001', '2010')), 'possible');
  assert.equal(within(interval('1990-01-01', '1991-01-01'), interval('2000', '2010')), 'impossible');
  assert.equal(within(point('2001-02'), point('2002')), 'impossible');
  assert.equal(within(point('2001-02-03'), point('2001')), 'possible');
  assert.deepEqual(duration(point('2001')), { kind: 'not-a-duration', reason: 'A point does not establish a duration' });
  assert.equal(duration(interval(unknownBoundary, '2001-01-01')).kind, 'duration');
  assert.equal(normalize(interval('2001-01-01', '2001-01-02')).kind === 'normalized' && (normalize(interval('2001-01-01', '2001-01-02')) as { exact: boolean }).exact, true);
  const b = bounds(interval(unknownBoundary, unbounded));
  assert.deepEqual([b.earliest.kind, b.latest.kind], ['unknown', 'unbounded']);
  assert.equal(intersection(point('2001'), interval('2001-06-01', '2002-01-01')).extent?.kind, 'window');
});

test('intersection truth is symmetric for random extents', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) % n;
  const years = ['1990', '1995', '2000', '2005', '2010'];
  const boundary = (): ReturnType<typeof bounded> => {
    const r = random(5);
    return r === 0 ? unknownBoundary : r === 1 ? unbounded : bounded(years[random(years.length)]!, random(2) === 0);
  };
  const extent = (): TemporalExtent => {
    const r = random(4);
    if (r === 0) return point(years[random(years.length)]!);
    if (r === 1) return window(boundary(), boundary());
    return interval(boundary(), boundary());
  };
  let checked = 0;
  while (checked < 300) {
    const a = extent();
    const b = extent();
    let ab: string;
    try {
      ab = intersects(a, b);
    } catch {
      continue;
    }
    assert.equal(intersects(b, a), ab, JSON.stringify([a, b]));
    assert.deepEqual(intersection(a, b).truth, intersection(b, a).truth);
    checked++;
  }
});

test('schema subset compares decimals exactly and reports unsupported keywords', () => {
  const schema = { minimum: 0, maximum: 0.3, pattern: 'x' };
  const issues = checkSchema(schema, valueInstance({ kind: 'decimal', value: '0.30000000000000000001' }));
  assert.deepEqual(issues.map(i => `${i.kind}:${i.keyword}`).sort(), ['unsupported:pattern', 'violation:maximum']);
  assert.deepEqual(checkSchema({ multipleOf: 0.5 }, valueInstance({ kind: 'integer', value: '3' })), []);
  // Structure, kinds and enumerations belong to value definitions (fields, valueKinds, categories), not the schema subset.
  assert.deepEqual(checkSchema({ type: 'object', enum: ['x'], properties: {} }, valueInstance({ kind: 'category', value: 'y' })).map(i => `${i.kind}:${i.keyword}`).sort(),
    ['unsupported:enum', 'unsupported:properties', 'unsupported:type']);
});

test('spatial references validate coordinates and keep centroids distinct from observations', () => {
  assert.deepEqual(spatialProblems({ kind: 'geometry', geometry: { type: 'Point', coordinates: [121.5, 25.03] } }), []);
  assert.equal(spatialProblems({ kind: 'geometry', geometry: { type: 'Point', coordinates: [25.03, 191.5] } })[0]?.code, 'coordinates-out-of-range');
  assert.equal(spatialProblems({ kind: 'geometry', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] } })[0]?.code, 'unclosed-ring');
  assert.equal(spatialProblems({ kind: 'geometry', crs: 'EPSG:3826', geometry: { type: 'Point', coordinates: [302000, 2770000] } })[0]?.severity, 'warning');
  assert.equal(isExactObservedPosition({ kind: 'geometry', role: 'centroid', geometry: { type: 'Point', coordinates: [0, 0] } }), false);
});

test('EDTF conversion covers unspecified digits, ranges and precision loss', () => {
  assert.deepEqual(fromEDTF('0000').value, point('0000'));
  assert.deepEqual(fromEDTF('000X').value, point(between('0000', '0009')));
  assert.throws(() => fromEDTF('0001/-0001'), /four-digit years/);
  assert.throws(() => toEDTF(calendar('+010000')), /four-digit years/);
  assert.deepEqual(fromEDTF('19XX').value, { kind: 'point', position: between('1900', '1999') });
  assert.deepEqual(fromEDTF('1950~').value, { kind: 'point', position: { kind: 'approximate', position: calendar('1950') } });
  assert.deepEqual(fromEDTF('[1667..1668]').value, { kind: 'point', position: between('1667', '1668') });
  assert.deepEqual(fromEDTF('/2001').value, { kind: 'interval', start: { kind: 'unknown' }, end: bounded('2001', true) });
  assert.throws(() => fromEDTF('2001-21'), /seasons/);
  assert.throws(() => fromEDTF('{1667,1668}'), /sets/);
  assert.deepEqual(toEDTF(interval('2001-01-01', '2001-02-01')), { value: '2001-01-01/2001-01-31', losses: [] });
  assert.deepEqual(toEDTF(local('2001-01-01T10:30', 'Asia/Taipei')).losses.map(l => l.code), ['precision-increased', 'time-zone-dropped']);
  assert.equal(toEDTF(interval('2001', unknownBoundary)).value, '2001/');
});

test('serialization refuses values JSON would silently alter', () => {
  const dataset = { specificationVersion: '0.0.1', requiredFeatures: [], typeDefinitions: [], metadata: {}, records: [{ id: 'a', kind: 'observation', bad: Number.NaN }] };
  assert.throws(() => writeDataset(dataset as never), /Non-finite/);
  assert.equal(readDataset('{').diagnostics[0]?.code, 'invalid-json');
  assert.equal(readDataset({ specificationVersion: '0.4.0', requiredFeatures: [], records: [] }).diagnostics[0]?.code, 'version-mismatch');
  assert.equal(readDataset({ specificationVersion: '0.0.1', records: [] }).diagnostics[0]?.code, 'invalid-required-features');
});

test('record validation distinguishes structural errors from incomplete information', () => {
  const ok = validateRecord({ id: 'o', kind: 'occurrence', type: { id: 'a.b', version: '1.0.0' }, basis: 'planned', time: { kind: 'unknown' } });
  assert.equal(ok.valid, true);
  const bad = validateRecord({ id: 'o', kind: 'occurrence', type: { id: 'a.b', version: '1.0.0' }, basis: 'maybe',
    time: interval('2001-02-01', '2001-01-01'), recordedAt: '2026-12-07' });
  assert.deepEqual(bad.diagnostics.map(d => d.code).sort(), ['invalid-basis', 'invalid-interval', 'invalid-recording-time']);
});

test('cross-record diagnostics keep the first path for a duplicate ID', () => {
  const type = { id: 'example.status', version: '1.0.0' };
  const state = (id: string, value: string): ObservationRecord => ({
    id, kind: 'observation', type, basis: 'reported', subjectId: 'item',
    time: interval('2020-01-01', '2021-01-01'), value: { kind: 'text', value },
  });
  const active = state('active', 'active');
  const dataset = {
    specificationVersion: '0.0.1', requiredFeatures: [], metadata: {},
    typeDefinitions: [{
      ...type, kind: 'observation' as const,
      semantics: { valueKinds: ['text' as const], seriesType: 'state' as const, concurrentMax: 1 },
    }],
    records: [
      { id: 'item', kind: 'entity' as const, basis: 'reported' as const },
      active,
      state('paused', 'paused'),
      active,
    ],
  };
  const paths = validateDataset(dataset).diagnostics.map(d => [d.code, d.path]);
  assert.deepEqual(paths, [
    ['duplicate-id', '/records/3/id'],
    ['concurrent-states', '/records/1/value'],
  ]);
});

test('definitions are checked and frozen per version', () => {
  assert.deepEqual(definitionProblems({ id: 'nonamespace', version: '1', kind: 'thing' }).map(p => p.code), ['invalid-type-id', 'invalid-version', 'invalid-kind']);
  // Removed members (specialization) are preserved and reported, never given meaning.
  assert.deepEqual(definitionProblems({ id: 'a.child', version: '1.0.0', kind: 'entity', specializes: { id: 'a.parent', version: '1.0.0' } }).map(p => p.code), ['unknown-definition-field']);
  const registry = new TypeRegistry([{ id: 'a.child', version: '1.0.0', kind: 'entity' }]);
  const definition = registry.get({ id: 'a.child', version: '1.0.0' })!;
  definition.labels = { en: 'mutated copy' };
  assert.equal(registry.get({ id: 'a.child', version: '1.0.0' })?.labels, undefined);
  assert.equal(implementation.specificationVersion, '0.0.1');
});
