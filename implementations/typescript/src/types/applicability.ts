/**
 * Types: Temporal applicability of observations (§8).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../applicability.ts`.
 *
 * Public (re-exported by `index.ts`): Applicability, ApplicabilityEvaluation.
 */
import type { AssertionEvaluation } from './assertions.ts';
import type { Truth } from './reasoning.ts';
import type { ObservationRecord } from './records.ts';
import type { TemporalExtent } from './time.ts';

/**
 * When a record applies, resolved through any chain of inherited time.
 * - `explicit`: the extents of the record that supplies the time (an
 *   observation's time, an occurrence's time, a relationship's validity).
 * - `existence`: an entity's or source's existence assertions, evaluated per assertion.
 * - `unknown`: the time is not recorded; applicability is possible everywhere.
 * - `cycle`: inherited time returns to a record already on the chain.
 */
export type Applicability =
  | { form: 'explicit'; recordId: string; extents: TemporalExtent[] }
  | { form: 'existence'; recordId: string; assertions: ObservationRecord[] }
  | { form: 'unknown'; reason: 'unknown-time' | 'unrecorded-validity' | 'no-existence' | 'unresolved-subject' | 'withdrawn-subject'; recordId: string }
  | { form: 'cycle'; path: string[] };

/**
 * Per-assertion results plus a single summary. The summary represents
 * disagreement without resolving it: definite or impossible only when every
 * informative assertion agrees, possible otherwise.
 */
export type ApplicabilityEvaluation = AssertionEvaluation & { result: Truth; applicability: Applicability };
