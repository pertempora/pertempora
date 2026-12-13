/**
 * Temporal applicability of observations (SPEC §8).
 *
 * An observation states when it applies in one of three forms: an explicit
 * extent, `{ kind: 'unknown' }`, or `{ kind: 'subject' }`, meaning whenever its
 * subject holds. A subject holds:
 * - an occurrence: during its time;
 * - a relationship: during its validity (a union of extents);
 * - an entity or source: while it exists, per existence assertion;
 * - an observation: whenever that observation applies (recursively).
 *
 * Nothing here chooses between disagreeing existence assertions: results are
 * reported per assertion, and the summary is definite or impossible only when
 * every informative assertion agrees.
 */
import { EXISTENCE } from './core.ts';
import { agreement, existsAt, existsDuring } from './assertions.ts';
import { bounds, holdsAt, holdsDuring } from './reasoning.ts';
import { excludedRecords, exclusions } from './exclusion.ts';
import type { Applicability, ApplicabilityEvaluation } from './types/applicability.ts';
import type { EvaluationContext, Operand, PeriodMode, Truth } from './types/reasoning.ts';
import type { ObservationRecord, OpaqueRecord, RelationshipRecord, TemporalRecord } from './types/records.ts';
import type { Boundary, CalendarPosition, TemporalExtent, TemporalPosition } from './types/time.ts';

type AnyRecord = TemporalRecord | OpaqueRecord;
export type RecordLookup = ReadonlyMap<string, AnyRecord> | readonly AnyRecord[];

const asMap = (records: RecordLookup): ReadonlyMap<string, AnyRecord> =>
  records instanceof Map ? records : new Map((records as readonly AnyRecord[]).map(r => [r.id, r]));

/** Existence assertions about each subject, indexed once per lookup. */
const existenceIndex = new WeakMap<object, Map<string, ObservationRecord[]>>();

function existenceOf(map: ReadonlyMap<string, AnyRecord>, subjectId: string): ObservationRecord[] {
  let index = existenceIndex.get(map);
  if (!index) {
    index = new Map();
    for (const record of map.values()) {
      if (record.kind !== 'observation') continue;
      const o = record as ObservationRecord;
      if (o.type?.id !== EXISTENCE.id) continue;
      index.set(o.subjectId, [...(index.get(o.subjectId) ?? []), o]);
    }
    existenceIndex.set(map, index);
  }
  return index.get(subjectId) ?? [];
}

const isUnknownExtent = (extent: TemporalExtent) => extent.kind === 'unknown';

// ---------------------------------------------------------------- values that hold until superseded (SPEC §8.3)

/** The series an observation belongs to: same type, subject, basis, scenario and dimensions. */
const seriesKey = (o: ObservationRecord) => JSON.stringify([o.type?.id, o.subjectId, o.basis, o.scenarioId ?? null,
  Object.entries(o.dimensions ?? {}).sort(([a], [b]) => a.localeCompare(b))]);

/** Where a value begins: its interval start, or its point. */
function startOf(o: ObservationRecord): Boundary | undefined {
  const time = o.time;
  if (time.kind === 'interval') return time.start;
  if (time.kind === 'point') return { kind: 'bounded', position: time.position };
  return undefined;
}

/** A sortable key for where a value may begin at the earliest; unknown and unbounded starts sort first. */
function startKey(o: ObservationRecord): string {
  const start = startOf(o);
  if (start?.kind !== 'bounded') return '';
  try {
    const earliest = bounds(start.position).earliest;
    if (earliest.kind !== 'known' || !('value' in earliest.position)) return '';
    // The sign and variable width of the ISO year prevent ordinary string ordering.
    // Make the year an unsigned, fixed-width offset and keep the month, day, and clock order.
    return earliest.position.value.replace(/^(?:[+-]\d{6}|\d{4})/, year =>
      String(Number(year) + 1_000_000).padStart(7, '0'));
  } catch {
    return '';
  }
}

/** Records their own party no longer asserts (corrected, restated or withdrawn): they take no part in a series. */
const withdrawnIn = (map: ReadonlyMap<string, AnyRecord>): Set<string> => excludedRecords(map);

/** Each series' live values, in order of where they may begin. */
const seriesIndex = new WeakMap<object, Map<string, ObservationRecord[]>>();

function seriesOf(map: ReadonlyMap<string, AnyRecord>, record: ObservationRecord): ObservationRecord[] {
  let index = seriesIndex.get(map);
  if (!index) {
    index = new Map();
    const withdrawn = withdrawnIn(map);
    for (const r of map.values()) {
      if (r.kind !== 'observation' || withdrawn.has(r.id)) continue;
      const o = r as ObservationRecord;
      index.set(seriesKey(o), [...(index.get(seriesKey(o)) ?? []), o]);
    }
    for (const list of index.values()) list.sort((a, b) => startKey(a).localeCompare(startKey(b)));
    seriesIndex.set(map, index);
  }
  return index.get(seriesKey(record)) ?? [];
}

/** What supersedes a record: the next in its series to begin. Undefined when none has been recorded (or for other records). */
export function successorOf(record: AnyRecord, records: RecordLookup): ObservationRecord | RelationshipRecord | undefined {
  const map = asMap(records);
  if (record.kind === 'relationship') return relationshipSuccessor(record as RelationshipRecord, map);
  if (record.kind !== 'observation') return undefined;
  const key = startKey(record as ObservationRecord);
  return seriesOf(map, record as ObservationRecord).find(o => o.id !== record.id && startKey(o) > key);
}

// Relationships: a series is the same type, basis and scenario, with the same participants in the roles the
// superseded boundary names.

const extentStartKey = (extent: TemporalExtent): string =>
  extent.kind === 'interval' ? startKey({ time: extent } as ObservationRecord) : extent.kind === 'point' ? startKey({ time: extent } as ObservationRecord) : '';

/** Where a relationship may begin at the earliest: its earliest validity extent. */
const firstStartKey = (r: RelationshipRecord) => r.validity.map(extentStartKey).sort()[0] ?? '';

const supersededRoles = (r: RelationshipRecord): string[] | undefined => {
  const last = r.validity.at(-1);
  return last?.kind === 'interval' && last.end.kind === 'superseded' && last.end.roles?.length ? last.end.roles : undefined;
};

const relationshipKey = (r: RelationshipRecord, roles: string[]) => JSON.stringify([r.type?.id ?? null, r.basis, r.scenarioId ?? null,
  [...roles].sort().map(role => [role, r.participants.filter(p => p.role === role).map(p => p.recordId).sort()])]);

function relationshipSuccessor(record: RelationshipRecord, map: ReadonlyMap<string, AnyRecord>): RelationshipRecord | undefined {
  const roles = supersededRoles(record);
  const last = record.validity.at(-1);
  if (!roles || !last) return undefined;
  const key = relationshipKey(record, roles);
  const from = extentStartKey(last);
  const withdrawn = withdrawnIn(map);
  let next: RelationshipRecord | undefined;
  for (const r of map.values()) {
    if (r.kind !== 'relationship' || r.id === record.id || withdrawn.has(r.id)) continue;
    const other = r as RelationshipRecord;
    if (relationshipKey(other, roles) !== key || firstStartKey(other) <= from) continue;
    if (!next || firstStartKey(other) < firstStartKey(next)) next = other;
  }
  return next;
}

/**
 * A relationship's validity with a superseded last end resolved: the start of the next relationship in its series,
 * as one shared boundary, or else the end of the participant the series is about.
 */
export function resolvedValidity(record: RelationshipRecord, records: RecordLookup, path: string[] = []): TemporalExtent[] {
  const validity = (record.validity ?? []) as TemporalExtent[];
  const last = validity.at(-1);
  if (last?.kind !== 'interval' || last.end.kind !== 'superseded') return validity;
  const map = asMap(records);
  const roles = supersededRoles(record);
  const next = roles && relationshipSuccessor(record, map);
  const nextFirst = next && [...next.validity].sort((a, b) => extentStartKey(a).localeCompare(extentStartKey(b)))[0];
  const nextStart: Boundary | undefined = nextFirst?.kind === 'interval' ? nextFirst.start : nextFirst?.kind === 'point' ? { kind: 'bounded', position: nextFirst.position } : undefined;
  let end: Boundary;
  if (nextStart?.kind === 'bounded') end = { kind: 'bounded', position: nextStart.position, inclusive: !(nextStart.inclusive ?? true) };
  else if (next || !roles) end = { kind: 'unknown' };
  else {
    const about = [...new Set(record.participants.filter(p => roles.includes(p.role)).map(p => p.recordId))];
    end = about.length === 1 ? subjectEnd(map, about[0]!, [...path, record.id]) : { kind: 'unknown' };
  }
  return [...validity.slice(0, -1), { ...last, end }];
}

/** Where a subject ends: its single lifecycle, its validity or its time. Unknown when that is not one interval. */
function subjectEnd(map: ReadonlyMap<string, AnyRecord>, subjectId: string, path: string[]): Boundary {
  const subject = map.get(subjectId);
  if (!subject || path.includes(subjectId)) return { kind: 'unknown' };
  if (subject.kind === 'entity' || subject.kind === 'source') {
    const lifecycles = existenceOf(map, subjectId).filter(a => a.value.kind === 'category' && a.value.value === 'lifecycle');
    const life = lifecycles.length === 1 ? lifecycles[0]!.time : undefined;
    return life?.kind === 'interval' ? (life.end.kind === 'superseded' ? { kind: 'unknown' } : life.end) : { kind: 'unknown' };
  }
  if (subject.kind === 'relationship') {
    const validity = resolvedValidity(subject as RelationshipRecord, map, [...path, subjectId]);
    return validity.length === 1 && validity[0]!.kind === 'interval' ? validity[0]!.end : { kind: 'unknown' };
  }
  if (subject.kind === 'occurrence') {
    const time = subject.time as TemporalExtent;
    return time.kind === 'interval' ? time.end : { kind: 'unknown' };
  }
  if (subject.kind === 'observation') {
    const time = resolvedTime(subject as ObservationRecord, map, [...path, subjectId]);
    return time.kind === 'interval' ? time.end : { kind: 'unknown' };
  }
  return { kind: 'unknown' };
}

/**
 * An observation's time with a superseded end resolved: the start of the next value in its series, as one
 * shared boundary (exclusive where the next value's start is inclusive), or else its subject's end.
 */
export function resolvedTime(record: ObservationRecord, records: RecordLookup, path: string[] = []): TemporalExtent {
  const time = record.time;
  if (time.kind !== 'interval' || time.end.kind !== 'superseded') return time as TemporalExtent;
  const map = asMap(records);
  const key = startKey(record);
  const next = seriesOf(map, record).find(o => o.id !== record.id && startKey(o) > key);
  const nextStart = next && startOf(next);
  const end: Boundary = nextStart?.kind === 'bounded'
    ? { kind: 'bounded', position: nextStart.position, inclusive: !(nextStart.inclusive ?? true) }
    : next ? { kind: 'unknown' } : subjectEnd(map, record.subjectId, [...path, record.id]);
  return { ...time, end };
}

/** Resolves when a record applies, following inherited time through its subjects. */
export function applicability(record: AnyRecord, records: RecordLookup): Applicability {
  const map = asMap(records);
  const path: string[] = [];
  let current: AnyRecord | undefined = record;
  while (current) {
    if (path.includes(current.id)) return { form: 'cycle', path: [...path, current.id] };
    path.push(current.id);
    switch (current.kind) {
      case 'observation': {
        const time = (current as ObservationRecord).time;
        if (time.kind === 'subject') {
          const subjectId = (current as ObservationRecord).subjectId;
          const next = map.get(subjectId);
          if (!next) return { form: 'unknown', reason: 'unresolved-subject', recordId: subjectId };
          // A subject its own party no longer asserts gives no time to inherit.
          if (exclusions(map).excluded.has(subjectId)) return { form: 'unknown', reason: 'withdrawn-subject', recordId: subjectId };
          current = next;
          continue;
        }
        return isUnknownExtent(time) ? { form: 'unknown', reason: 'unknown-time', recordId: current.id }
          : { form: 'explicit', recordId: current.id, extents: [resolvedTime(current as ObservationRecord, map)] };
      }
      case 'occurrence': {
        const time = current.time as TemporalExtent;
        return isUnknownExtent(time) ? { form: 'unknown', reason: 'unknown-time', recordId: current.id }
          : { form: 'explicit', recordId: current.id, extents: [time] };
      }
      case 'relationship': {
        const validity = resolvedValidity(current as RelationshipRecord, map).filter(extent => !isUnknownExtent(extent));
        return validity.length ? { form: 'explicit', recordId: current.id, extents: validity }
          : { form: 'unknown', reason: 'unrecorded-validity', recordId: current.id };
      }
      case 'entity':
      case 'source': {
        const assertions = existenceOf(map, current.id);
        return assertions.length ? { form: 'existence', recordId: current.id, assertions }
          : { form: 'unknown', reason: 'no-existence', recordId: current.id };
      }
      default:
        return { form: 'unknown', reason: 'unresolved-subject', recordId: current.id };
    }
  }
  return { form: 'unknown', reason: 'unresolved-subject', recordId: record.id };
}

/**
 * Summarizes per-assertion existence results without choosing between them.
 * A positive existence observation that only *possibly* applies carries no
 * information about the position, so it does not dilute a lifecycle's answer.
 */
function existenceSummary(results: { result: Truth; informative: boolean }[]): Truth {
  if (results.every(r => r.result === 'indeterminate')) return 'indeterminate';
  const informative = results.filter(r => r.informative && r.result !== 'indeterminate').map(r => r.result);
  if (!informative.length) return 'possible';
  if (informative.every(r => r === 'definite')) return 'definite';
  if (informative.every(r => r === 'impossible')) return 'impossible';
  return 'possible';
}

/** Whether a record applies at a position. */
export function appliesAt(record: AnyRecord, position: TemporalPosition, records: RecordLookup, context?: EvaluationContext): ApplicabilityEvaluation {
  const resolved = applicability(record, records);
  switch (resolved.form) {
    case 'explicit': {
      const result = holdsAt(resolved.extents, position, context);
      const assertions = [{ recordId: resolved.recordId, result }];
      return { assertions, agreement: agreement([result]), result, applicability: resolved };
    }
    case 'existence': {
      const evaluation = existsAt(resolved.assertions, position, context);
      const lifecycle = new Set(resolved.assertions.filter(a => a.value.kind === 'category' && a.value.value === 'lifecycle').map(a => a.id));
      const result = existenceSummary(evaluation.assertions.map(a => ({ result: a.result, informative: lifecycle.has(a.recordId) || a.result === 'definite' })));
      return { ...evaluation, result, applicability: resolved };
    }
    case 'unknown':
      return { assertions: [], agreement: 'none', result: 'possible', applicability: resolved };
    case 'cycle':
      return { assertions: [], agreement: 'none', result: 'indeterminate', applicability: resolved };
  }
}

/**
 * Whether a record applies at some moment, or at every moment, of a period (SPEC §14.7). Its time is resolved
 * as for `appliesAt` (§8): explicit and superseded extents as one validity, existence per assertion, unknown
 * time possible, a cycle indeterminate.
 */
export function appliesDuring(
  record: AnyRecord, period: Operand | CalendarPosition | string, mode: PeriodMode, records: RecordLookup, context?: EvaluationContext,
): ApplicabilityEvaluation {
  const resolved = applicability(record, records);
  switch (resolved.form) {
    case 'explicit': {
      const result = holdsDuring(resolved.extents, period, mode, context);
      return { assertions: [{ recordId: resolved.recordId, result }], agreement: agreement([result]), result, applicability: resolved };
    }
    case 'existence': {
      const evaluation = existsDuring(resolved.assertions, period, mode, context);
      const lifecycle = new Set(resolved.assertions.filter(a => a.value.kind === 'category' && a.value.value === 'lifecycle').map(a => a.id));
      const result = existenceSummary(evaluation.assertions.map(a => ({ result: a.result, informative: lifecycle.has(a.recordId) || a.result === 'definite' })));
      return { ...evaluation, result, applicability: resolved };
    }
    case 'unknown':
      return { assertions: [], agreement: 'none', result: 'possible', applicability: resolved };
    case 'cycle':
      return { assertions: [], agreement: 'none', result: 'indeterminate', applicability: resolved };
  }
}
