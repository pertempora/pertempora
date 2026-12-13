/**
 * "Known at" (SPEC §12.4): was a record on record, and not yet corrected, restated or withdrawn by its own
 * party, at a position? The recording-time counterpart of `appliesAt`: it evaluates, four-valued, and never chooses
 * between disagreeing parties. A record without `recordedAt` may or may not have been on record: *possible*.
 */
import { isWithdrawal } from './exclusion.ts';
import { compare, not } from './reasoning.ts';
import type { EvaluationContext, Truth } from './types/reasoning.ts';
import type { OpaqueRecord, TemporalRecord } from './types/records.ts';
import type { TemporalPosition } from './types/time.ts';

type AnyRecord = TemporalRecord | OpaqueRecord;
type Lookup = ReadonlyMap<string, AnyRecord> | readonly AnyRecord[];

export type KnownEvaluation = {
  result: Truth;
  /** Whether the record itself had been recorded by the position. */
  recorded: Truth;
  /** Each same-party correction, restatement or withdrawal of it, and whether it had taken effect by the position. */
  removals: { recordId: string; relation: 'corrects' | 'restates' | 'withdraws'; inEffect: Truth }[];
};

const and = (a: Truth, b: Truth): Truth => a === 'impossible' || b === 'impossible' ? 'impossible'
  : a === 'indeterminate' || b === 'indeterminate' ? 'indeterminate' : a === 'definite' && b === 'definite' ? 'definite' : 'possible';
const or = (a: Truth, b: Truth): Truth => a === 'definite' || b === 'definite' ? 'definite'
  : a === 'indeterminate' || b === 'indeterminate' ? 'indeterminate' : a === 'possible' || b === 'possible' ? 'possible' : 'impossible';

const party = (record: AnyRecord | undefined) => {
  const asserted = (record?.provenance as { assertedBy?: unknown } | undefined)?.assertedBy;
  return typeof asserted === 'string' && asserted ? asserted : undefined;
};

/** Whether a record had been recorded by a position. Without a recording time: possible. */
function recordedBy(record: AnyRecord, position: TemporalPosition, context: EvaluationContext): Truth {
  const at = record.recordedAt as TemporalPosition | undefined;
  if (!at || typeof at !== 'object') return 'possible';
  return not(compare(at, position, context).after);
}

const index = new WeakMap<object, Map<string, { record: AnyRecord; relation: 'corrects' | 'restates' | 'withdraws' }[]>>();

/** Every same-party removal of each record, whether or not it is in effect now. */
function removalsIndex(list: readonly AnyRecord[], key: object) {
  const cached = index.get(key);
  if (cached) return cached;
  const byId = new Map(list.map(r => [r.id, r]));
  const out = new Map<string, { record: AnyRecord; relation: 'corrects' | 'restates' | 'withdraws' }[]>();
  const add = (target: string, record: AnyRecord, relation: 'corrects' | 'restates' | 'withdraws') => {
    const p = party(record);
    if (p === undefined || p !== party(byId.get(target))) return;
    out.set(target, [...(out.get(target) ?? []), { record, relation }]);
  };
  for (const record of list) {
    for (const link of (record.lineage as { recordId: string; relation: string }[] | undefined) ?? []) {
      if (link.relation === 'corrects' || link.relation === 'restates') add(link.recordId, record, link.relation);
    }
    if (isWithdrawal(record)) add(record.subjectId, record, 'withdraws');
  }
  index.set(key, out);
  return out;
}

/** Whether a record was on record, and not yet corrected, restated or withdrawn by its own party, at a position. */
export function knownAt(record: AnyRecord, position: TemporalPosition, records: Lookup, context: EvaluationContext = {}): KnownEvaluation {
  const list = records instanceof Map ? [...records.values()] : records as readonly AnyRecord[];
  const removalsOf = removalsIndex(list, records as object);
  const visiting = new Set<string>();
  const evaluate = (r: AnyRecord): KnownEvaluation => {
    const recorded = recordedBy(r, position, context);
    if (visiting.has(r.id)) return { result: 'indeterminate', recorded, removals: [] };
    visiting.add(r.id);
    // A correction or restatement takes effect once recorded; a withdrawal only while it is itself known (reinstatement).
    const removals = (removalsOf.get(r.id) ?? []).map(({ record: by, relation }) => ({
      recordId: by.id, relation, inEffect: relation === 'withdraws' ? evaluate(by).result : recordedBy(by, position, context),
    }));
    visiting.delete(r.id);
    const removed = removals.reduce<Truth>((acc, x) => or(acc, x.inEffect), 'impossible');
    return { result: and(recorded, not(removed)), recorded, removals };
  };
  return evaluate(record);
}
