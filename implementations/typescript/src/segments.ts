/**
 * Segments (SPEC §14.8): where an answer changes along the whole time axis. A timeline that is drawn at any
 * scale, from centuries to minutes, asks once for the stretches over which a record's answer is constant,
 * instead of asking at every column.
 *
 * Each segment's result is the per-position operation's result at every position inside it, by construction:
 * the operation itself is evaluated once per stretch between change points, at a position within it.
 */
import { applicability, appliesAt, type RecordLookup } from './applicability.ts';
import { FIRST_DAY, FIRST_MILLISECOND, LAST_DAY, LAST_MILLISECOND } from './civil.ts';
import { changePoints, granulePosition, holdsAt, involvementAt } from './reasoning.ts';
import { prepare } from './prepared.ts';
import type { EvaluationContext, Operand, Truth } from './types/reasoning.ts';
import type { Participant, TemporalRecord, OpaqueRecord } from './types/records.ts';
import type { Axis, TemporalExtent, TemporalPosition } from './types/time.ts';

/** A stretch of time and the answer that holds throughout it. */
export type Segment = { extent: TemporalExtent; result: Truth };

const whole = (result: Truth): Segment[] => [{ extent: { kind: 'interval', start: { kind: 'unbounded' }, end: { kind: 'unbounded' } }, result }];

/** The granules the calendar profile covers on each axis. */
function domain(axis: Axis): [number, number] {
  return axis === 'day' ? [FIRST_DAY, LAST_DAY] : [FIRST_MILLISECOND, LAST_MILLISECOND];
}

function segmentsOf(extents: Operand[], context: EvaluationContext | undefined, evaluate: (position: TemporalPosition) => Truth, empty: Truth): Segment[] {
  if (!extents.length) return whole(empty);
  const change = changePoints(extents, context);
  const [lo, hi] = domain(change.axis);
  // Stretches start at the profile's first granule and at each change point inside the profile.
  const starts = [lo, ...change.points.filter(p => p > lo && p <= hi)];
  const out: { from: number; result: Truth }[] = [];
  for (const from of starts) {
    const result = evaluate(granulePosition(from, change.axis));
    if (!out.length || out[out.length - 1]!.result !== result) out.push({ from, result });
  }
  return out.map(({ from, result }, i) => {
    const next = out[i + 1]?.from;
    return {
      result,
      extent: {
        kind: 'interval',
        start: i === 0 ? { kind: 'unbounded' } : { kind: 'bounded', position: granulePosition(from, change.axis), inclusive: true },
        end: next === undefined ? { kind: 'unbounded' } : { kind: 'bounded', position: granulePosition(next, change.axis), inclusive: false },
      },
    };
  });
}

/** Prepared forms of extents, or undefined if any will not prepare (the operation then reports its own error). */
function safePrepare(extents: readonly TemporalExtent[], context: EvaluationContext | undefined) {
  try { return extents.map(extent => prepare(extent, context)); } catch { return undefined; }
}

/** Where `holdsAt(validity, ·)` changes. An empty validity is indeterminate everywhere, as for `holdsAt`. */
export function holdsSegments(validity: readonly Operand[], context?: EvaluationContext): Segment[] {
  return segmentsOf([...validity], context, position => holdsAt(validity, position, context), 'indeterminate');
}

/** Where `involvementAt(record, recordId, ·)` changes. */
export function involvementSegments(
  record: { participants?: Participant[]; validity?: TemporalExtent[]; time?: TemporalExtent }, recordId: string, context?: EvaluationContext,
): Segment[] {
  const entries = (record.participants ?? []).filter(participant => participant.recordId === recordId);
  if (!entries.length) return whole('impossible');
  const fallback = record.validity ?? (record.time ? [record.time] : []);
  return segmentsOf(entries.flatMap(entry => entry.validity ?? fallback), context, position => involvementAt(record, recordId, position, context), 'indeterminate');
}

/** Where `appliesAt(record, ·, records)` changes: the record's time is resolved as for applies at (§8). */
export function appliesSegments(record: TemporalRecord | OpaqueRecord, records: RecordLookup, context?: EvaluationContext): Segment[] {
  const resolved = applicability(record, records);
  const evaluate = (position: TemporalPosition) => appliesAt(record, position, records, context).result;
  switch (resolved.form) {
    case 'explicit': {
      // Applies at on an explicit time is holds at over the resolved extents (§8): resolve and prepare once.
      const ready = safePrepare(resolved.extents, context);
      return segmentsOf(resolved.extents, context, ready ? position => holdsAt(ready, position, context) : evaluate, 'possible');
    }
    case 'existence': return segmentsOf(resolved.assertions.flatMap(a => a.time.kind === 'subject' ? [] : [a.time as TemporalExtent]), context, evaluate, 'indeterminate');
    case 'unknown': return whole('possible');
    case 'cycle': return whole('indeterminate');
  }
}
