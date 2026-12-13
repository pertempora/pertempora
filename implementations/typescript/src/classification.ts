/**
 * Classification as asserted information (SPEC §7.3, §13.3).
 *
 * Entities and sources carry no type. What kind of thing they are is stated by
 * `core.classification` observations: timed, attributed, correctable and
 * disputable. A type constraint is therefore evaluated against assertions, and
 * its outcome can be unknown or disputed as well as satisfied or inconsistent.
 * Missing classification is never evidence of incompatibility.
 */
import { excludedRecords } from './exclusion.ts';
import { CLASSIFICATION, TYPE_SCHEME } from './core.ts';
import { covers, intersects } from './reasoning.ts';
import type { EvaluationContext, Truth } from './types/reasoning.ts';
import type { ObservationRecord, OpaqueRecord, TemporalRecord } from './types/records.ts';
import type { TemporalExtent } from './types/time.ts';

type AnyRecord = TemporalRecord | OpaqueRecord;
type Lookup = ReadonlyMap<string, AnyRecord> | readonly AnyRecord[];

const party = (record: AnyRecord | undefined): string | undefined => {
  const asserted = (record?.provenance as { assertedBy?: unknown } | undefined)?.assertedBy;
  return typeof asserted === 'string' && asserted ? asserted : undefined;
};

type Index = { bySubject: Map<string, ObservationRecord[]>; corrected: Set<string> };
const indexes = new WeakMap<object, Index>();

function index(records: Lookup): Index {
  const key = records as object;
  const cached = indexes.get(key);
  if (cached) return cached;
  const list = records instanceof Map ? [...records.values()] : records as readonly AnyRecord[];
  const bySubject = new Map<string, ObservationRecord[]>();
  const corrected = new Set<string>();
  for (const record of list) {
    if (record.kind === 'observation' && (record as ObservationRecord).type?.id === CLASSIFICATION.id) {
      const o = record as ObservationRecord;
      bySubject.set(o.subjectId, [...(bySubject.get(o.subjectId) ?? []), o]);
    }
  }
  // A party's own correction, restatement or withdrawal excludes its earlier claim (SPEC §12.2); another party's is a disagreement.
  for (const id of excludedRecords(list)) corrected.add(id);
  const built = { bySubject, corrected };
  indexes.set(key, built);
  return built;
}

/**
 * The classifications currently asserted about a record: every
 * `core.classification` observation about it, except those its own party has
 * corrected. Corrections by other parties leave both claims in place.
 */
export function classificationsOf(subjectId: string, records: Lookup): ObservationRecord[] {
  const { bySubject, corrected } = index(records);
  return (bySubject.get(subjectId) ?? []).filter(o => !corrected.has(o.id));
}

/** A classification's pertempora type identifier, or undefined for codes from other schemes. */
export function classifiedType(classification: ObservationRecord): string | undefined {
  const value = classification.value;
  return value.kind === 'category' && value.scheme === TYPE_SCHEME ? value.value : undefined;
}

/** The time a constraint is evaluated at: explicit extents, or not explicit (inherited, unknown or unrecorded). */
export type RelevantTime = readonly TemporalExtent[] | 'not-explicit';

function holds(classification: ObservationRecord, relevant: RelevantTime, context?: EvaluationContext): Truth {
  const time = classification.time;
  if (time.kind === 'subject') return 'definite';
  if (time.kind === 'unknown' || relevant === 'not-explicit' || !relevant.length) return 'possible';
  try {
    if (relevant.every(extent => covers(time, extent, context) === 'definite')) return 'definite';
    if (relevant.some(extent => intersects(time, extent, context) !== 'impossible')) return 'possible';
    return 'impossible';
  } catch {
    return 'possible';
  }
}

export type TypeOutcome = 'satisfied' | 'unknown' | 'inconsistent' | 'disputed';

/**
 * Evaluates "the target is one of `types`" for an entity or source, per party.
 * A party is satisfied when one of its definitely holding classifications is
 * listed; inconsistent when some definitely hold and none that may hold is
 * listed; otherwise unknown. Codes from other schemes neither satisfy nor
 * contradict.
 */
export function classificationOutcome(
  targetId: string, types: readonly string[], relevant: RelevantTime, records: Lookup, context?: EvaluationContext,
): { outcome: TypeOutcome; parties: { party: string | null; outcome: TypeOutcome }[] } {
  const byParty = new Map<string | null, { type: string; holds: Truth }[]>();
  for (const c of classificationsOf(targetId, records)) {
    const type = classifiedType(c);
    if (type === undefined) continue;
    const key = party(c) ?? null;
    byParty.set(key, [...(byParty.get(key) ?? []), { type, holds: holds(c, relevant, context) }]);
  }
  const parties = [...byParty].map(([p, list]) => {
    const definite = list.filter(x => x.holds === 'definite');
    const maybe = list.filter(x => x.holds !== 'impossible');
    const outcome: TypeOutcome = definite.some(x => types.includes(x.type)) ? 'satisfied'
      : definite.length && !maybe.some(x => types.includes(x.type)) ? 'inconsistent' : 'unknown';
    return { party: p, outcome };
  });
  const decided = parties.filter(p => p.outcome !== 'unknown');
  const outcome: TypeOutcome = !decided.length ? 'unknown'
    : decided.every(p => p.outcome === 'satisfied') ? 'satisfied'
      : decided.every(p => p.outcome === 'inconsistent') ? 'inconsistent' : 'disputed';
  return { outcome, parties };
}
