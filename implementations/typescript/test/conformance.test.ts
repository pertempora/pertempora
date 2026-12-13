import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TypeRegistry, aggregate, compareQuantities, involvementAt, overlaps, covers, within, prepare, wholePeriod,
  baselineSelection, correctionContexts, assertedIdentity, evaluateAssertions, agreement, existsAt, valueProblems,
  compareDuration, positionProblems, SAME_SUBJECT, bounds, calendarAge, compare, contains, duration, fromEDTF, holdsAt, intersection, intersects,
  readDataset, toEDTF, validateDataset, valueAt, writeDataset, SPECIFICATION_VERSION, appliesAt, classificationsOf,
  holdsDuring, appliesDuring, existsDuring, involvementDuring, holdsSegments, appliesSegments, type Segment,
  type Dataset, type Localization, type Series, type TemporalExtent, type TemporalPosition, type TypeDefinition, type ValidationResult, knownAt, excludedRecords,
} from '../src/index.ts';

type Case = { id: string; name: string; operation: string; input: any; expected?: any };

const typeKey = (ref: { id: string; version: string }) => `${ref.id}@${ref.version}`;
const position = (value: string) => ({ kind: 'calendar' as const, value, precision: value.length === 4 ? 'year' as const : value.length === 7 ? 'month' as const : 'day' as const });

function load(file: string): Case[] {
  return JSON.parse(readFileSync(new URL(`../../../conformance/${file}`, import.meta.url), 'utf8')).cases;
}

function errorCode(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown-error';
  }
  return 'no-error';
}

function pointer(value: any, path: string) {
  return path.split('/').slice(1).reduce((node, key) => node?.[key], value);
}

/** Matches `code` or `code@recordId` against diagnostics. */
function hasCode(result: ValidationResult, spec: string) {
  const [code, recordId] = spec.split('@');
  return result.diagnostics.some(d => d.code === code && (!recordId || d.recordId === recordId));
}

function checkValidation(result: ValidationResult, expected: any, label: string) {
  const summary = JSON.stringify(result.diagnostics.map(d => `${d.severity}:${d.code}@${d.recordId ?? ''}${d.path}`));
  if (expected.valid !== undefined) assert.equal(result.valid, expected.valid, `${label} valid; ${summary}`);
  if (expected.complete !== undefined) assert.equal(result.complete, expected.complete, `${label} complete; ${summary}`);
  for (const code of expected.codes ?? []) assert.ok(hasCode(result, code), `${label} expected ${code}; ${summary}`);
  for (const code of expected.absentCodes ?? []) assert.ok(!hasCode(result, code), `${label} unexpected ${code}; ${summary}`);
  for (const [code, count] of Object.entries(expected.count ?? {})) {
    assert.equal(result.diagnostics.filter(d => d.code === code).length, count, `${label} count of ${code}; ${summary}`);
  }
}

const registryOf = (definitions: TypeDefinition[] = [], localizations: Localization[] = []) => {
  const registry = new TypeRegistry(definitions);
  localizations.forEach(l => registry.addLocalization(l));
  return registry;
};

const operations: Record<string, (c: Case) => void> = {
  roundTrip({ input, expected }) {
    const text = writeDataset(input.dataset);
    const { dataset, diagnostics } = readDataset(text);
    assert.deepEqual(diagnostics.filter(d => d.severity === 'error'), []);
    assert.deepEqual(dataset, input.dataset);
    assert.equal(writeDataset(dataset as Dataset), text);
    if (expected?.path) assert.deepEqual(pointer(dataset, expected.path), expected.value);
    if (expected?.allRecordsHave) {
      for (const record of dataset!.records) for (const [k, v] of Object.entries(expected.allRecordsHave)) assert.deepEqual((record as any)[k], v, `${record.id}.${k}`);
    }
    if (expected?.recordIds) assert.deepEqual(dataset!.records.map(r => r.id), expected.recordIds);
  },
  bounds({ input, expected }) {
    const result = bounds(input.value as TemporalPosition);
    assert.deepEqual([result.earliest, result.latest].map(b => b.kind === 'known' ? b.position.value : b.kind), [expected.earliest, expected.latest]);
  },
  duration({ input, expected }) {
    const result = duration(input.extent as TemporalExtent);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual((result as any)[key], value, key);
  },
  contains({ input, expected }) {
    const run = () => contains(input.extent, input.position, input.context);
    if (expected?.error) assert.equal(errorCode(run), expected.error);
    else assert.equal(run(), expected);
  },
  containsEach({ input }) {
    for (const [value, truth] of Object.entries(input.positions)) assert.equal(contains(input.extent, position(value)), truth, value);
  },
  holdsAtEach({ input }) {
    for (const [value, truth] of Object.entries(input.positions)) {
      assert.equal(holdsAt(input.validity, position(value)), truth, value);
    }
  },
  intersects({ input, expected }) {
    const run = () => intersects(input.a, input.b, input.context);
    if (expected?.error) assert.equal(errorCode(run), expected.error);
    else {
      assert.equal(run(), expected);
      assert.equal(intersects(input.b, input.a, input.context), expected, 'symmetric');
    }
  },
  intersection({ input, expected }) {
    const result = intersection(input.a, input.b, input.context);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual((result as any)[key], value, key);
  },
  intersectionSymmetric({ input, expected }) {
    const ab = intersection(input.a, input.b);
    const ba = intersection(input.b, input.a);
    assert.deepEqual(ab, ba);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual((ab as any)[key], value, key);
    assert.deepEqual(ab.definite, ab.extent, 'exact intervals have an exact intersection');
  },
  intersectsEach({ input, expected }) {
    for (const [name, extent] of Object.entries(input.against)) assert.equal(intersects(input.extent, extent as TemporalExtent), expected[name], name);
  },
  involvementAtEach({ input }) {
    for (const [entityId, at, truth] of input.queries) assert.equal(involvementAt(input.record, entityId, position(at)), truth, `${entityId} ${at}`);
  },
  compareQuantities({ input, expected }) {
    assert.equal(compareQuantities(input.a, input.b), expected);
  },
  valueAtEach({ input }) {
    for (const [at, expected] of Object.entries(input.queries) as [string, any][]) {
      const result = valueAt(input.series as Series, position(at));
      assert.equal(result.kind, expected.kind, at);
      if (expected.observations) assert.deepEqual('observations' in result ? result.observations.map(o => o.id) : [], expected.observations, at);
    }
  },
  compare({ input, expected }) {
    assert.deepEqual(compare(input.a, input.b, input.context), expected);
  },
  aggregate({ input, expected }) {
    const run = () => aggregate(input.series as Series, input.operation, input.options);
    if (expected.error) return assert.equal(errorCode(run), expected.error);
    const result = run();
    assert.equal(result.derived, true);
    assert.deepEqual(result.value, expected.value);
    if (expected.inputs) assert.deepEqual(result.derivation.inputs, expected.inputs);
  },
  valueAt({ input, expected }) {
    const result = valueAt(input.series as Series, input.at);
    assert.equal(result.kind, expected.kind);
    if (result.kind === 'interpolated') {
      assert.equal(result.result.derived, expected.derived);
      assert.deepEqual(result.result.value, expected.value);
    }
  },
  calendarAge({ input, expected }) {
    const result = calendarAge(input.origin, input.at, { leapDay: input.leapDay });
    assert.equal(result.derived, expected.derived);
    assert.deepEqual(result.value, expected.value);
  },
  toEDTF({ input, expected }) {
    const result = toEDTF(input.value);
    assert.equal(result.value, expected.value);
    assert.deepEqual(result.losses.map(l => l.code), expected.lossCodes);
  },
  fromEDTF({ input, expected }) {
    const result = fromEDTF(input.text);
    assert.deepEqual(result.value, expected.value);
    assert.deepEqual(result.losses.map(l => l.code), expected.lossCodes);
  },
  validateDataset({ input, expected, id }) {
    const registry = registryOf(input.registryDefinitions);
    checkValidation(validateDataset(input.dataset, { registry }), expected, id);
  },
  validateEach({ input, expected, id }) {
    const registry = registryOf(input.definitions);
    for (const [name, record] of Object.entries(input.records)) {
      const dataset = { specificationVersion: SPECIFICATION_VERSION, typeDefinitions: [], metadata: {}, records: [...input.entities, record] };
      checkValidation(validateDataset(dataset, { registry }), expected[name], `${id}/${name}`);
    }
  },
  registerConflict({ input, expected }) {
    const registry = new TypeRegistry();
    registry.register(input.definitions[0]);
    assert.equal(errorCode(() => registry.register(input.definitions[1])), expected.error);
    assert.deepEqual(registry.get(input.definitions[0]), input.definitions[0], 'the original version is unchanged');
  },
  exportPackage({ input, expected }) {
    const registry = registryOf(input.definitions, input.localizations);
    const pkg = registry.exportPackage({ refs: input.refs, specificationVersion: SPECIFICATION_VERSION });
    assert.equal(pkg.kind, 'type-package');
    assert.ok(!('records' in pkg), 'packages carry no records');
    assert.deepEqual(pkg.definitions.map(typeKey).sort(), expected.definitionKeys);
    assert.equal(pkg.localizations?.length ?? 0, expected.localizationCount);
    const copy = new TypeRegistry();
    assert.deepEqual(copy.importPackage(JSON.parse(JSON.stringify(pkg))).filter(p => p.severity === 'error'), []);
  },
  label({ input }) {
    const registry = registryOf(input.definitions, input.localizations);
    for (const query of input.queries) {
      assert.equal(registry.label(query.ref, query.languages, query.role ? { role: query.role } : undefined), query.expected);
    }
  },
};

const query = (extent: TemporalExtent, q: any): string => {
  if (q.operation === 'contains') return contains(extent, q.position);
  if (q.operation === 'overlaps') return overlaps(extent, q.period);
  if (q.operation === 'covers') return covers(extent, q.period);
  if (q.operation === 'within') return within(extent, wholePeriod(q.period));
  throw new Error(`unknown query ${q.operation}`);
};

Object.assign(operations, {
  evaluateEach({ input }: Case) {
    for (const q of input.queries) assert.equal(query(input.extent, q), q.expected, `${q.operation} ${JSON.stringify(q.position ?? q.period)}`);
  },
  validateExtent({ input, expected }: Case) {
    assert.equal(errorCode(() => prepare(input.extent)), expected.error);
  },
  validatePosition({ input, expected }: Case) {
    assert.equal(positionProblems(input.position)[0]?.code, expected.error);
  },
  boundsEach({ input }: Case) {
    for (const { position, expected } of input.positions) {
      const b = bounds(position);
      assert.deepEqual([b.earliest, b.latest].map(x => x.kind === 'known' ? x.position.value : x.kind), [expected.earliest, expected.latest]);
    }
  },
  distinctWithEqualBounds({ input, expected }: Case) {
    const [a, b] = [bounds(input.a), bounds(input.b)];
    assert.deepEqual(a, b);
    assert.deepEqual([(a.earliest as any).position.value, (a.latest as any).position.value], [expected.bounds.earliest, expected.bounds.latest]);
    const roundTripped = (x: unknown) => JSON.parse(writeDataset({ specificationVersion: SPECIFICATION_VERSION, requiredFeatures: [], typeDefinitions: [], metadata: {}, records: [{ id: 'r', kind: 'occurrence', type: { id: 'a.b', version: '1.0.0' }, basis: 'reported', time: { kind: 'point', position: x } } as any] })).records[0].time.position;
    assert.equal(JSON.stringify(roundTripped(input.a)) === JSON.stringify(roundTripped(input.b)), expected.equalRepresentations);
  },
  baselineSelection({ input, expected }: Case) {
    assert.deepEqual(baselineSelection(input.dataset.records).map((r: any) => r.id), expected.selected);
  },
  correctionContexts({ input, expected }: Case) {
    const links = correctionContexts(input.dataset.records);
    assert.deepEqual(links, expected.links);
    for (const id of expected.unaffected ?? []) assert.ok(!links.some(l => l.to === id && !expected.links.some((e: any) => e.to === id)), id);
  },
  involvementEach({ input }: Case) {
    for (const [id, at, truth] of input.queries) assert.equal(involvementAt(input.record, id, position(at)), truth, id);
    if (input.occurrenceContains) assert.equal(contains(input.record.time, input.occurrenceContains.position), input.occurrenceContains.expected);
  },
  recordsUnchanged({ input }: Case) {
    const copy = structuredClone(input.records);
    const ds = (records: unknown[]) => ({ specificationVersion: SPECIFICATION_VERSION, requiredFeatures: ['participant-record-reference'], typeDefinitions: [], metadata: {}, records });
    validateDataset(ds([...input.records, ...input.assertions]));
    assert.deepEqual(input.records, copy);
  },
  recordLevelInvariance({ input }: Case) {
    const ds = (records: unknown[]) => ({ specificationVersion: SPECIFICATION_VERSION, requiredFeatures: ['participant-record-reference'], typeDefinitions: [], metadata: {}, records });
    const ids = new Set(input.records.map((r: any) => r.id));
    const perRecord = (records: unknown[]) => validateDataset(ds(records)).diagnostics.filter(d => d.recordId && ids.has(d.recordId)).map(d => `${d.recordId}:${d.code}`).sort();
    assert.deepEqual(perRecord([...input.records, ...input.assertions]), perRecord(input.records));
    for (const q of input.queries) assert.equal(query(input.records.find((r: any) => r.id === q.recordId).time, q), q.expected, q.recordId);
  },
  assertedIdentity({ input }: Case) {
    for (const [a, b, same] of input.pairs) assert.equal(assertedIdentity(input.assertions, a, b).same.length > 0, same, `${a}=${b}`);
  },
  identityAssertionsOf({ input, expected }: Case) {
    assert.equal(input.dataset.records.filter((r: any) => r.type?.id === SAME_SUBJECT.id).length, expected.count);
  },
  evaluateAssertions({ input, expected }: Case) {
    assert.deepEqual(evaluateAssertions(input.assertions, (r: any) => query(r.time, input.proposition) as any), expected);
  },
  agreementEach({ input }: Case) {
    for (const set of input.sets) assert.equal(agreement(set.assertions.map((r: any) => query(r.time, input.proposition))), set.expected);
  },
  existsAtEach({ input }: Case) {
    for (const [date, results] of Object.entries(input.queries) as [string, string[]][]) {
      const evaluation = existsAt(input.assertions, position(date));
      assert.deepEqual(evaluation.assertions.map(a => a.result), results, date);
      if (input.agreement?.[date]) assert.equal(evaluation.agreement, input.agreement[date], `${date} agreement`);
    }
  },
  existenceAndValidity({ input, expected }: Case) {
    assert.equal(existsAt([input.existence], input.position).assertions[0]!.result, expected.existsAt);
    assert.equal(holdsAt(input.relationship.validity, input.position), expected.relationshipHoldsAt);
    const result = validateDataset({ specificationVersion: SPECIFICATION_VERSION, requiredFeatures: [], typeDefinitions: [], metadata: {}, records: [input.existence, input.relationship] });
    assert.equal(result.valid, expected.valid, JSON.stringify(result.diagnostics));
  },
  validateValueEach({ input }: Case) {
    for (const { value, valid } of input.values) assert.equal(valueProblems(value).length === 0, valid, JSON.stringify(value));
  },
  compareDurationEach({ input }: Case) {
    for (const { quantity, expected } of input.against) assert.deepEqual(compareDuration(input.duration, quantity), expected, quantity.value);
  },
  readWithCapabilities({ input, expected }: Case) {
    const result = readDataset(writeDataset(input.dataset), { features: input.capabilities.features });
    if (expected.preserved) assert.deepEqual(result.dataset, input.dataset);
    for (const code of expected.codes ?? []) assert.ok(result.diagnostics.some(d => d.code === code), code);
    if (expected.interpretable !== undefined) assert.equal(result.interpretable, expected.interpretable);
    if (expected.evaluable !== undefined) assert.equal(result.evaluable, expected.evaluable);
  },
});

/** Evaluation over a period (SPEC §14.7): each query names a period (an extent or a calendar string), a mode and the result. */
type PeriodQuery = { period: any; mode: 'some' | 'every'; result: string };
const label = (q: PeriodQuery) => `${q.mode} of ${typeof q.period === 'string' ? q.period : JSON.stringify(q.period)}`;
const setsOf = (input: any) => (input.sets ?? [input]) as any[];
/** A fixture period `{ "wholePeriod": [from, through] }` is a range of calendar positions taken whole. */
const periodOf = (period: any) => period?.wholePeriod ? wholePeriod(period.wholePeriod[0], period.wholePeriod[1]) : period;
Object.assign(operations, {
  holdsDuringEach({ input }: Case) {
    for (const set of setsOf(input)) for (const q of set.queries as PeriodQuery[]) assert.equal(holdsDuring(set.validity, periodOf(q.period), q.mode, set.context), q.result, label(q));
  },
  appliesDuringEach({ input }: Case) {
    const record = input.records.find((r: any) => r.id === input.recordId);
    for (const q of input.queries as PeriodQuery[]) assert.equal(appliesDuring(record, periodOf(q.period), q.mode, input.records).result, q.result, `${input.recordId}: ${label(q)}`);
  },
  existsDuringEach({ input }: Case) {
    for (const set of setsOf(input)) for (const q of set.queries as PeriodQuery[]) {
      assert.equal(existsDuring(set.assertions, periodOf(q.period), q.mode).assertions[0]!.result, q.result, label(q));
    }
  },
  /** Segments (SPEC §14.8) as [start or null, end or null, result], positions by value. */
  segmentsEach({ input }: Case) {
    const edge = (b: any) => b.kind === 'bounded' ? b.position.value : null;
    const flat = (list: Segment[]) => list.map(s => s.extent.kind === 'interval' ? [edge(s.extent.start), edge(s.extent.end), s.result] : [s.result]);
    for (const set of input.segments) {
      const segments = set.recordId ? appliesSegments(input.records.find((r: any) => r.id === set.recordId), input.records, set.context)
        : holdsSegments(set.validity, set.context);
      assert.deepEqual(flat(segments), set.expected, set.recordId ?? JSON.stringify(set.validity).slice(0, 80));
    }
  },
  wholePeriodEach({ input }: Case) {
    for (const r of input.ranges) {
      if (r.error) assert.equal(errorCode(() => wholePeriod(r.from, r.through)), r.error, `${r.from} through ${r.through}`);
      else assert.deepEqual(wholePeriod(r.from, r.through), r.expected, `${r.from} through ${r.through}`);
    }
  },
  involvementDuringEach({ input }: Case) {
    for (const set of setsOf(input)) for (const q of set.queries as PeriodQuery[]) assert.equal(involvementDuring(set.record, set.recordId, periodOf(q.period), q.mode), q.result, label(q));
  },
});

Object.assign(operations, {
  /** Inherited, explicit and unknown applicability (SPEC §8): summary result per date, optionally agreement. */
  appliesAtEach({ input }: Case) {
    const record = input.records.find((r: any) => r.id === input.recordId);
    for (const [date, expected] of Object.entries(input.queries) as [string, { result: string; form?: string; agreement?: string }][]) {
      const evaluation = appliesAt(record, position(date), input.records);
      assert.equal(evaluation.result, expected.result, `${input.recordId} at ${date}`);
      if (expected.form) assert.equal(evaluation.applicability.form, expected.form, `${input.recordId} form`);
      if (expected.agreement) assert.equal(evaluation.agreement, expected.agreement, `${input.recordId} agreement at ${date}`);
    }
  },
  /** Known at (SPEC §12.4): was a record on record, and not excluded by its party, at each position; optionally, did it apply. */
  knownAtEach({ input }: Case) {
    const record = input.records.find((r: any) => r.id === input.recordId);
    for (const [date, expected] of Object.entries(input.queries) as [string, { known: string; applies?: string }][]) {
      assert.equal(knownAt(record, position(date), input.records).result, expected.known, `${input.recordId} known at ${date}`);
      if (expected.applies) assert.equal(appliesAt(record, position(date), input.records).result, expected.applies, `${input.recordId} applies at ${date}`);
    }
  },
  /** The records their own party no longer asserts (SPEC §12.2). */
  excludedRecords({ input, expected }: Case) {
    assert.deepEqual([...excludedRecords(input.records)].sort(), [...expected.recordIds].sort());
  },
  /** The classifications currently asserted about a record, after same-party corrections. */
  classificationsOf({ input, expected }: Case) {
    assert.deepEqual(classificationsOf(input.subjectId, input.records).map(r => r.id).sort(), [...expected.recordIds].sort());
  },
});

for (const file of ['time.json', 'records.json', 'applicability.json', 'values.json', 'assertions.json', 'definitions.json', 'interchange.json']) {
  for (const c of load(file)) {
    test(`${c.id} ${c.name}`, () => {
      const run = operations[c.operation];
      assert.ok(run, `No runner for operation ${c.operation}`);
      run(c);
    });
  }
}
