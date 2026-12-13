/**
 * Types: Prepared extents (§14.5).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../prepared.ts`.
 *
 * Public (re-exported by `index.ts`): PreparedExtent.
 *
 * Internal (shared between implementation modules, not part of the package API):
 * brand.
 */
import type { EvaluationContext } from './reasoning.ts';
import type { TemporalExtent } from './time.ts';

/** Marks prepared extents. Created in `prepared.ts`; never exported from the package. */
export declare const brand: unique symbol;

export type PreparedExtent = {
  /** The portable extent, deep-frozen. */
  readonly extent: TemporalExtent;
  /** The evaluation context the extent was prepared under, frozen. */
  readonly context: Readonly<EvaluationContext>;
  /** Serializes to the portable extent, never to implementation state. */
  toJSON(): TemporalExtent;
  readonly [brand]: true;
};
