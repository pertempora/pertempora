/**
 * Assertion-aware operations (SPEC §7.2, §12).
 *
 * pertempora represents disagreement; it does not resolve it. These operations
 * select, describe and evaluate assertions. None of them decides which
 * assertion is true, treats any party as authoritative, or reconciles
 * identities.
 */
import { DISTINCT_SUBJECT, EXISTENCE, SAME_SUBJECT } from './core.ts';
import { contains, holdsDuring } from './reasoning.ts';
import type { Agreement, AssertionEvaluation, CorrectionContext, IdentityAssertions } from './types/assertions.ts';
import type { EvaluationContext, Operand, PeriodMode, Truth } from './types/reasoning.ts';
import type { ObservationRecord, OpaqueRecord, TemporalRecord } from './types/records.ts';
import type { CalendarPosition, TemporalPosition } from './types/time.ts';

type AnyRecord = TemporalRecord | OpaqueRecord;

/**
 * Baseline selection: records that are neither hypothetical nor associated with
 * a scenario. Results computed over it do not depend on scenario records.
 */
export function baselineSelection<R extends AnyRecord>(records: readonly R[]): R[] {
  return records.filter(record => record.basis !== 'hypothetical' && record.scenarioId === undefined);
}

/**
 * Describes every `corrects` link: whether it lies within a shared assertion
 * context and what authority it claims. Applications decide which corrections
 * to honor; a correction never applies to records it does not reference.
 */
export function correctionContexts(records: readonly AnyRecord[]): CorrectionContext[] {
  const byId = new Map(records.map(record => [record.id, record]));
  const party = (record: AnyRecord | undefined) => {
    const asserted = (record?.provenance as { assertedBy?: unknown } | undefined)?.assertedBy;
    return typeof asserted === 'string' && asserted ? asserted : undefined;
  };
  const out: CorrectionContext[] = [];
  for (const record of records) {
    const links = (record.lineage as { recordId: string; relation: string }[] | undefined) ?? [];
    for (const link of links.filter(l => l.relation === 'corrects')) {
      const a = party(record);
      const b = party(byId.get(link.recordId));
      const authority = (record.provenance as { authority?: unknown } | undefined)?.authority;
      out.push({
        from: record.id, to: link.recordId, sharedContext: a !== undefined && a === b,
        ...(typeof authority === 'string' && { declaredAuthority: authority }),
      });
    }
  }
  return out;
}

/**
 * Identity assertions that directly relate two records. Never transitive: A = B
 * and B = C do not relate A and C. Both lists may be non-empty; that is a
 * disagreement to represent, not to resolve.
 */
export function assertedIdentity(records: readonly AnyRecord[], a: string, b: string): IdentityAssertions {
  const result: IdentityAssertions = { same: [], distinct: [] };
  for (const record of records) {
    if (record.kind !== 'relationship') continue;
    const type = record.type as { id?: string } | undefined;
    const list = type?.id === SAME_SUBJECT.id ? result.same : type?.id === DISTINCT_SUBJECT.id ? result.distinct : undefined;
    if (!list) continue;
    const ids = new Set(((record.participants as { recordId: string }[] | undefined) ?? []).map(p => p.recordId));
    if (ids.has(a) && ids.has(b)) list.push(record.id);
  }
  return result;
}

/**
 * How per-assertion results relate, in order: `none` if there are none;
 * `unresolved` if any is
 * indeterminate; `conflicting` if one is definite and another impossible;
 * `unanimous` if all are equal; otherwise `compatible`. A description, not
 * evidence for any assertion.
 */
export function agreement(results: readonly Truth[]): Agreement {
  if (!results.length) return 'none';
  if (results.includes('indeterminate')) return 'unresolved';
  if (results.includes('definite') && results.includes('impossible')) return 'conflicting';
  if (new Set(results).size <= 1) return 'unanimous';
  return 'compatible';
}

/** Evaluates a proposition separately against each selected assertion. Never combines them into one truth value. */
export function evaluateAssertions<R extends { id: string }>(records: readonly R[], evaluate: (record: R) => Truth): AssertionEvaluation {
  const assertions = records.map(record => ({ recordId: record.id, result: evaluate(record) }));
  return { assertions, agreement: agreement(assertions.map(a => a.result)) };
}

/**
 * Whether a subject existed at a position, per existence assertion:
 * - `existed` (point, window or interval): definite where it definitely
 *   applies, otherwise possible, never impossible, since positive evidence
 *   says nothing about other times;
 * - `lifecycle`: the interval's own result, including impossible before its
 *   start and from its end.
 */
export function existsAt(
  assertions: readonly ObservationRecord[], position: TemporalPosition, context?: EvaluationContext,
): AssertionEvaluation {
  const relevant = assertions.filter(a => a.type.id === EXISTENCE.id);
  return evaluateAssertions(relevant, record => {
    // Existence states its own time; it never inherits (SPEC §8.2).
    if (record.time.kind === 'subject') return 'indeterminate';
    const result = contains(record.time, position, context);
    const lifecycle = record.value.kind === 'category' && record.value.value === 'lifecycle';
    if (lifecycle || result === 'indeterminate') return result;
    return result === 'definite' ? 'definite' : 'possible';
  });
}

/**
 * Existence over a period (SPEC §14.7): each existence assertion evaluated at some moment, or at every
 * moment, of the period, with the same per-assertion rules as `existsAt`. A lifecycle gives its own result;
 * positive existence evidence is definite where it holds and otherwise possible, never impossible. Assertions
 * are evaluated one by one and never combined into a joint existence.
 */
export function existsDuring(
  assertions: readonly ObservationRecord[], period: Operand | CalendarPosition | string, mode: PeriodMode, context?: EvaluationContext,
): AssertionEvaluation {
  const relevant = assertions.filter(a => a.type.id === EXISTENCE.id);
  return evaluateAssertions(relevant, record => {
    if (record.time.kind === 'subject') return 'indeterminate';
    const result = holdsDuring([record.time], period, mode, context);
    const lifecycle = record.value.kind === 'category' && record.value.value === 'lifecycle';
    if (lifecycle || result === 'indeterminate') return result;
    return result === 'definite' ? 'definite' : 'possible';
  });
}
