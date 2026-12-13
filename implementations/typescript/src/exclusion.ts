/**
 * What a party no longer asserts (SPEC §12.2). A record is excluded from evaluation when its
 * own party (the same `provenance.assertedBy`) has
 * - corrected it (`lineage: corrects`),
 * - restated it under a newer definition (`lineage: restates`), or
 * - withdrawn it (a `core.withdrawal` observation about it) and not reinstated it by withdrawing that withdrawal.
 * Another party's correction, restatement or withdrawal is a disagreement and excludes nothing.
 * This is the one place exclusion is decided; every evaluation uses it.
 */
import { WITHDRAWAL } from './core.ts';
import type { ObservationRecord, OpaqueRecord, TemporalRecord } from './types/records.ts';

type AnyRecord = TemporalRecord | OpaqueRecord;
type Lookup = ReadonlyMap<string, AnyRecord> | readonly AnyRecord[];

/** How a record came to be excluded: by which record, through which relation. */
export type Exclusion = { by: string; relation: 'corrects' | 'restates' | 'withdraws' };

export type Exclusions = {
  /** Records excluded now, with every same-party exclusion that applies to each. */
  excluded: Map<string, Exclusion[]>;
  /** Records on a cycle of withdrawals: invalid, and excluding nothing. */
  cycles: string[][];
};

const party = (record: AnyRecord | undefined) => {
  const asserted = (record?.provenance as { assertedBy?: unknown } | undefined)?.assertedBy;
  return typeof asserted === 'string' && asserted ? asserted : undefined;
};
const sameParty = (a: AnyRecord | undefined, b: AnyRecord | undefined) => party(a) !== undefined && party(a) === party(b);
export const isWithdrawal = (record: AnyRecord): record is ObservationRecord =>
  record.kind === 'observation' && (record as ObservationRecord).type?.id === WITHDRAWAL.id;

const cache = new WeakMap<object, Exclusions>();

/** Every record its own party no longer asserts, and why. */
export function exclusions(records: Lookup): Exclusions {
  const cached = cache.get(records as object);
  if (cached) return cached;
  const list = records instanceof Map ? [...records.values()] : records as readonly AnyRecord[];
  const byId = new Map(list.map(r => [r.id, r]));
  const excluded = new Map<string, Exclusion[]>();
  const add = (target: string, exclusion: Exclusion) => excluded.set(target, [...(excluded.get(target) ?? []), exclusion]);
  // Corrections and restatements exclude their targets whatever happens to the excluding record later.
  const withdrawalsOf = new Map<string, ObservationRecord[]>();
  for (const record of list) {
    for (const link of (record.lineage as { recordId: string; relation: string }[] | undefined) ?? []) {
      if ((link.relation === 'corrects' || link.relation === 'restates') && sameParty(record, byId.get(link.recordId))) {
        add(link.recordId, { by: record.id, relation: link.relation });
      }
    }
    if (isWithdrawal(record) && sameParty(record, byId.get(record.subjectId))) {
      withdrawalsOf.set(record.subjectId, [...(withdrawalsOf.get(record.subjectId) ?? []), record]);
    }
  }
  // A withdrawal counts while it is not itself excluded: withdrawing a withdrawal reinstates its subject.
  const state = new Map<string, 'visiting' | boolean>();
  const cycles: string[][] = [];
  const stack: string[] = [];
  const withdrawn = (id: string): boolean => {
    const known = state.get(id);
    if (known === 'visiting') { cycles.push([...stack.slice(stack.indexOf(id)), id]); return false; }
    if (known !== undefined) return known;
    state.set(id, 'visiting');
    stack.push(id);
    const result = (withdrawalsOf.get(id) ?? []).some(w => !excluded.has(w.id) && !withdrawn(w.id));
    stack.pop();
    state.set(id, result);
    return result;
  };
  for (const [subject, list] of withdrawalsOf) {
    if (withdrawn(subject)) for (const w of list) if (!excluded.has(w.id) && state.get(w.id) === false) add(subject, { by: w.id, relation: 'withdraws' });
  }
  const result = { excluded, cycles };
  cache.set(records as object, result);
  return result;
}

/** The identifiers of records their own party no longer asserts. */
export function excludedRecords(records: Lookup): Set<string> {
  return new Set(exclusions(records).excluded.keys());
}
