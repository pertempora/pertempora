/**
 * One benchmark run at one size, in its own process (see run-all.mjs).
 * Usage: node --expose-gc --experimental-strip-types bench/scale/run.ts <records> [seed]
 * Prints one JSON object. Every timing is wall-clock milliseconds.
 */
import { gzipSync } from 'node:zlib';
import {
  TypeRegistry, appliesAt, calendar, classificationsOf, contains, createDataset, intersects, prepare, readDataset,
  validateDataset, validateRecord, wholePeriod, writeDataset,
  type ObservationRecord, type PreparedExtent, type TemporalExtent, type TemporalRecord, type Truth,
} from '../../implementations/typescript/src/index.ts';
import { definitions, generate, rng } from './generate.ts';

const size = Number(process.argv[2] ?? 1000);
const seed = Number(process.argv[3] ?? 20261208);
const gc = (globalThis as { gc?: () => void }).gc ?? (() => {});
const heapMB = () => { gc(); return +(process.memoryUsage().heapUsed / 1048576).toFixed(1); };
const result: Record<string, unknown> = { records: size, seed };
const ops: Record<string, unknown> = {};
const checks: Record<string, unknown> = {};
const unsupported: string[] = [];

function percentiles(samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  const q = (p: number) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(4);
  return { n: s.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +(s.at(-1) ?? 0).toFixed(4) };
}
function timed<T>(fn: () => T): [T, number] {
  const t = performance.now();
  const out = fn();
  return [out, +(performance.now() - t).toFixed(2)];
}
function sampled(n: number, fn: (i: number) => void) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); fn(i); out.push(performance.now() - t); }
  return percentiles(out);
}

// 1. Generation
const baseline = heapMB();
const [records, generationMs] = timed(() => generate(size, seed));
ops.generation = { ms: generationMs, perSecond: Math.round(size / (generationMs / 1000)) };
result.heapRetainedRecordsMB = +(heapMB() - baseline).toFixed(1);

const registry = new TypeRegistry(definitions);
const dataset = { specificationVersion: '0.0.1', requiredFeatures: [], typeDefinitions: definitions, records, metadata: {} };

// 2. Validation
const [validation, validationMs] = timed(() => validateDataset(dataset));
ops.validation = { ms: validationMs, perSecond: Math.round(size / (validationMs / 1000)), valid: validation.valid, errors: validation.diagnostics.filter(d => d.severity === 'error').length, warnings: validation.diagnostics.filter(d => d.severity === 'warning').length, unsupported: validation.diagnostics.filter(d => d.severity === 'unsupported').length };

// Extents the views query: explicit observation and occurrence times, and relationship validity.
const extents: { record: TemporalRecord; extent: TemporalExtent }[] = [];
for (const r of records) {
  if ((r.kind === 'observation' || r.kind === 'occurrence') && r.time.kind !== 'subject') extents.push({ record: r, extent: r.time });
  if (r.kind === 'relationship') for (const v of r.validity) extents.push({ record: r, extent: v });
}
result.extents = extents.length;

// 3. Temporal preparation
const beforePrepare = heapMB();
const [prepared, prepareMs] = timed(() => extents.map(e => prepare(e.extent)));
ops.preparation = { ms: prepareMs, perExtentMicroseconds: +((1000 * prepareMs) / extents.length).toFixed(3) };
result.heapPreparedMB = +(heapMB() - beforePrepare).toFixed(1);

// 4–5. Cold (unprepared) and repeated prepared queries: one full scan per query period.
const r = rng(seed + 1);
// Full scans are linear in size; at 1M+ records fewer scans are sampled (recorded in the results).
const big = size >= 1_000_000;
result.sampling = big ? { queryScans: 5, navigationYears: 11 } : { queryScans: 30, navigationYears: 101 };
const years = Array.from({ length: big ? 5 : 30 }, () => String(1926 + Math.floor(r() * 101)));
const periods = years.map(y => wholePeriod(y));
const preparedPeriods = periods.map(p => prepare(p));
const tally = (values: Truth[]) => values.reduce((m, v) => (m[v] = (m[v] ?? 0) + 1, m), {} as Record<string, number>);
const coldResults: Record<string, number>[] = [];
const coldQueries = sampled(periods.length, i => { coldResults.push(tally(extents.map(e => intersects(e.extent, periods[i]!)))); });
const preparedResults: Record<string, number>[] = [];
const preparedQueries = sampled(preparedPeriods.length, i => { preparedResults.push(tally(prepared.map(p => intersects(p, preparedPeriods[i]!)))); });
ops.coldQuery = { ...coldQueries, unit: 'ms per full scan', extents: extents.length };
ops.preparedQuery = { ...preparedQueries, unit: 'ms per full scan', extents: extents.length };
checks.preparedEqualsUnprepared = JSON.stringify(coldResults) === JSON.stringify(preparedResults);

// Unknown information stays unknown: an unknown extent is never definitely in or out of a period.
const unknown = extents.filter(e => e.extent.kind === 'unknown');
checks.unknownStaysPossible = unknown.every(e => periods.every(p => intersects(e.extent, p) === 'possible'));
checks.unknownExtents = unknown.length;

// Indexes an application builds once.
const byId = new Map(records.map(x => [x.id, x]));
const [bySubject, indexMs] = timed(() => {
  const m = new Map<string, ObservationRecord[]>();
  for (const x of records) if (x.kind === 'observation') { const l = m.get(x.subjectId); if (l) l.push(x); else m.set(x.subjectId, [x]); }
  return m;
});
const [byParticipant, participantIndexMs] = timed(() => {
  const m = new Map<string, TemporalRecord[]>();
  for (const x of records) if (x.kind === 'relationship' || x.kind === 'occurrence') for (const p of x.participants ?? []) { const l = m.get(p.recordId); if (l) l.push(x); else m.set(p.recordId, [x]); }
  return m;
});
ops.indexing = { subjectIndexMs: indexMs, participantIndexMs };
const entities = records.filter(x => x.kind === 'entity').map(x => x.id);
const sample = Array.from({ length: Math.min(1000, entities.length) }, () => entities[Math.floor(r() * entities.length)]!);
const focus = calendar('2026-12-01');

// 6. Entity profile: every fact about one entity, current at the focus.
ops.profile = sampled(sample.length, i => {
  const facts = bySubject.get(sample[i]!) ?? [];
  for (const o of facts) {
    if (o.time.kind === 'subject') appliesAt(o, focus, byId);
    else if (o.time.kind !== 'point') contains(o.time, focus);
  }
});
// 7. Classification resolution (the first call builds pertempora's index over the records)
const [, classificationIndexMs] = timed(() => classificationsOf(sample[0]!, byId));
ops.classification = { firstCallMs: classificationIndexMs, ...sampled(sample.length, i => { classificationsOf(sample[i]!, byId); }) };
// 8. Observation history of one type, in time order
ops.history = sampled(sample.length, i => {
  const facts = (bySubject.get(sample[i]!) ?? []).filter(o => o.type.id === 'bench.condition' || o.type.id === 'bench.reading');
  facts.sort((a, b) => JSON.stringify(a.time).localeCompare(JSON.stringify(b.time)));
});
// 9. Relationship traversal: two hops through relationships and occurrences
ops.traversal = sampled(sample.length, i => {
  const seen = new Set<string>([sample[i]!]);
  let frontier = [sample[i]!];
  for (let hop = 0; hop < 2; hop++) {
    const next: string[] = [];
    for (const id of frontier) for (const x of byParticipant.get(id) ?? []) for (const p of (x as { participants?: { recordId: string }[] }).participants ?? []) if (!seen.has(p.recordId)) { seen.add(p.recordId); next.push(p.recordId); }
    frontier = next;
  }
});
// 10. Temporal overlap between one entity's relationships and its states
ops.overlap = sampled(sample.length, i => {
  const rels = (byParticipant.get(sample[i]!) ?? []).filter(x => x.kind === 'relationship') as { validity: TemporalExtent[] }[];
  const states = (bySubject.get(sample[i]!) ?? []).filter(o => o.type.id === 'bench.condition' && o.time.kind !== 'subject');
  for (const rel of rels) for (const v of rel.validity) for (const s of states) intersects(v, s.time as TemporalExtent);
});

// 11. Adding a record; 12. correcting one (identity unchanged, original kept)
const adds = sample.slice(0, 200);
ops.addRecord = sampled(adds.length, i => {
  const rec = { id: `added-${i}`, kind: 'observation', type: { id: 'bench.condition', version: '1.0.0' }, basis: 'reported', subjectId: adds[i]!, time: { kind: 'point', position: { kind: 'calendar', value: '2026-11-30' } }, value: { kind: 'category', value: 'good' }, provenance: { assertedBy: 'bench' } } as TemporalRecord;
  validateRecord(rec, { registry });
  records.push(rec); byId.set(rec.id, rec);
});
const originals = records.filter(x => x.kind === 'observation' && x.type.id === 'bench.condition').slice(0, 200) as ObservationRecord[];
let identityKept = true;
ops.correctRecord = sampled(originals.length, i => {
  const o = originals[i]!;
  const fix = { ...o, id: `fix-${i}`, value: { kind: 'category', value: 'fair' }, lineage: [{ recordId: o.id, relation: 'corrects' }] } as TemporalRecord;
  validateRecord(fix, { registry });
  records.push(fix); byId.set(fix.id, fix);
  identityKept &&= (fix as ObservationRecord).subjectId === o.subjectId && byId.get(o.id) === o;
});
checks.correctionsKeepIdentity = identityKept;
// 13. Adding a definition
ops.addDefinition = sampled(100, i => { registry.register({ id: `journey.bench.added-${i}`, version: '1.0.0', kind: 'observation', semantics: { valueKinds: ['decimal'] } }); });

// 14–16. Serialization, deserialization, export and import
try {
  const [text, writeMs] = timed(() => writeDataset(dataset as never));
  const bytes = Buffer.byteLength(text);
  const [gz, gzipMs] = timed(() => gzipSync(text));
  ops.serialization = { ms: writeMs, bytes, bytesPerRecord: Math.round(bytes / records.length), gzipBytes: gz.length, gzipMs };
  const [read, readMs] = timed(() => readDataset(text));
  ops.deserialization = { ms: readMs, ok: !!read.dataset };
  checks.semanticRoundTrip = writeDataset(read.dataset!) === text;
  const [, exportMs] = timed(() => writeDataset(createDataset(records, { registry })));
  const [, importMs] = timed(() => { const d = readDataset(text).dataset!; validateDataset(d); });
  ops.exportImport = { exportMs, importMs, note: 'export = createDataset + write; import = read + full validation' };
} catch (error) {
  unsupported.push(`serialization: ${(error as Error).message}`);
}

// Temporal navigation across 100 years: what holds in each year, prepared and unprepared.
const navigationYears = Array.from({ length: big ? 11 : 101 }, (_, i) => wholePeriod(String(1926 + i * (big ? 10 : 1))));
const states = extents.filter(e => e.record.kind === 'relationship' || (e.record.kind === 'observation' && e.extent.kind !== 'point'));
const statePrepared: PreparedExtent[] = states.map(e => prepare(e.extent));
const navPeriodsPrepared = navigationYears.map(p => prepare(p));
const navUnprepared = sampled(navigationYears.length, i => { for (const e of states) intersects(e.extent, navigationYears[i]!); });
const navPrepared = sampled(navigationYears.length, i => { for (const p of statePrepared) intersects(p, navPeriodsPrepared[i]!); });
result.navigation = { years: navigationYears.length, span: '1926–2026', extents: states.length, unpreparedPerYear: navUnprepared, preparedPerYear: navPrepared };

result.operations = ops;
result.checks = checks;
result.unsupported = unsupported;
result.peakRssMB = +(process.resourceUsage().maxRSS / 1024).toFixed(1);
result.heapEndMB = heapMB();
console.log(JSON.stringify(result));
