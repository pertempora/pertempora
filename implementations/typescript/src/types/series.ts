/**
 * Types: Time series (§10).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../series.ts`.
 *
 * Public (re-exported by `index.ts`): SeriesType, Interpolation, Series, ValueAtResult, AggregateOptions.
 */
import type { AggregationName, ObservationSemantics } from './definitions.ts';
import type { EvaluationContext } from './reasoning.ts';
import type { Derived, ObservationRecord } from './records.ts';
import type { TemporalExtent } from './time.ts';
import type { Value } from './values.ts';

export type SeriesType = NonNullable<ObservationSemantics['seriesType']>;

export type Interpolation = NonNullable<ObservationSemantics['interpolation']>;

export type Series = {
  observations: ObservationRecord[];
  seriesType: SeriesType;
  interpolation?: Interpolation;
  /** Meaningful aggregations; omitted means the series type's defaults. */
  aggregations?: AggregationName[];
};

export type ValueAtResult =
  /** Observations that apply at the position in every admissible interpretation. */
  | { kind: 'observed'; observations: ObservationRecord[] }
  /** Observations that may apply, depending on uncertain times. */
  | { kind: 'possible'; observations: ObservationRecord[] }
  | { kind: 'interpolated'; result: Derived<Value> }
  | { kind: 'unknown'; reason: string };

export type AggregateOptions = EvaluationContext & {
  window?: TemporalExtent;
  /**
   * How a cumulative series' `difference` treats a decrease. By default a
   * decrease is reported as an error. `restart` treats each decrease as a
   * counter restarting from zero (the OpenMetrics convention).
   */
  onReset?: 'error' | 'restart';
};
