/**
 * Types: Assertions: corrections, identity and agreement (§12).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../assertions.ts`.
 *
 * Public (re-exported by `index.ts`): CorrectionContext, IdentityAssertions, Agreement, AssertionEvaluation.
 */
import type { Truth } from './reasoning.ts';

export type CorrectionContext = {
  /** The correcting record. */
  from: string;
  /** The corrected record. */
  to: string;
  /**
   * Both records identify their asserting party, and it is the same party.
   * A missing party never matches, not even another missing party.
   */
  sharedContext: boolean;
  /** Authority the correcting party claims, reported as stated; never acted on. */
  declaredAuthority?: string;
};

export type IdentityAssertions = {
  /** Same-subject assertions that directly include both records. */
  same: string[];
  /** Distinct-subject assertions that directly include both records. */
  distinct: string[];
};

/** `none`: there were no assertions to agree or disagree. */
export type Agreement = 'none' | 'unanimous' | 'compatible' | 'conflicting' | 'unresolved';

export type AssertionEvaluation = { assertions: { recordId: string; result: Truth }[]; agreement: Agreement };
