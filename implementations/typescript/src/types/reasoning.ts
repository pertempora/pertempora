/**
 * Types: Four-valued temporal reasoning (§14).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../reasoning.ts`.
 *
 * Public (re-exported by `index.ts`): Truth, EvaluationContext, PeriodMode, Comparison, IntersectionResult, DurationUnit, DurationResult, Bound.
 *
 * Internal (shared between implementation modules, not part of the package API):
 * Shape, Operand, NormalizedEdge, Normalized, Occupancy.
 */
import type { PreparedExtent } from './prepared.ts';
import type { Axis, DeterminatePosition, TemporalExtent } from './time.ts';

export type Truth = 'definite' | 'impossible' | 'possible' | 'indeterminate';

/**
 * Explicit evaluation context (SPEC §14.4). Instants and civil positions are
 * only compared when a time zone is supplied, either here or on every local
 * position involved. There is no implicit default zone.
 */
export type EvaluationContext = { timeZone?: string };

/**
 * Evaluation over a period (SPEC §14.7): whether something holds at `some` moment of the period, or at
 * `every` moment of it. Neither is a default: the question is the caller's to choose.
 */
export type PeriodMode = 'some' | 'every';

export type Shape = 'interval' | 'point' | 'window' | 'unknown';

/** An extent as given, or prepared once with `prepare`. */
export type Operand = TemporalExtent | PreparedExtent;

export type Comparison = { before: Truth; equal: Truth; after: Truth };

export type IntersectionResult = {
  /** Whether any moment is shared. */
  truth: Truth;
  /**
   * Where a shared extent can lie, preserving uncertainty. For two intervals,
   * an interval with uncertain boundaries; otherwise a window. `null` when no
   * moment can be shared or the result is indeterminate.
   */
  extent: TemporalExtent | null;
  /** Moments shared in every admissible interpretation, as an exact interval. */
  definite: TemporalExtent | null;
};

export type DurationUnit = 'day' | 'millisecond';

export type DurationResult =
  | { kind: 'duration'; unit: DurationUnit; minimum: number | 'unbounded'; maximum: number | 'unknown' | 'unbounded' }
  | { kind: 'not-a-duration'; reason: string }
  | { kind: 'indeterminate'; reason: string };

export type Bound =
  | { kind: 'known'; position: DeterminatePosition }
  | { kind: 'unknown' }
  | { kind: 'unbounded' }
  | { kind: 'indeterminate'; reason: string };

/** Internal computational form: half-open granule edges on an axis. Not public. */
export type NormalizedEdge =
  | { kind: 'exact'; granule: number }
  | { kind: 'range'; earliest: number; latest: number }
  | { kind: 'unknown' }
  | { kind: 'unbounded' };

export type Normalized =
  | { kind: 'normalized'; shape: Shape; axis: Axis; start: NormalizedEdge; end: NormalizedEdge; exact: boolean }
  | { kind: 'indeterminate'; reason: string };

/** Internal: cores and envelopes on one shared axis, for counting simultaneous involvement. */
export type Occupancy = { core: [number, number] | null; envelope: [number, number] };
