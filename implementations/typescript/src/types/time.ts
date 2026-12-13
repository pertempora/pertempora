/**
 * Types: Temporal positions, boundaries and extents (§5).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../time.ts`.
 *
 * Public (re-exported by `index.ts`): CalendarPrecision, CalendarPosition, LocalPosition, InstantPosition, DeterminatePosition, Tolerance, ApproximatePosition, BetweenPosition, UnknownPosition, TemporalPosition, Boundary, TemporalExtent, InheritedTime, ObservationTime, TemporalProblem.
 *
 * Internal (shared between implementation modules, not part of the package API):
 * ClockPrecision, Axis.
 */
import type { Provenance } from './records.ts';

export type CalendarPrecision = 'year' | 'month' | 'day';

export type ClockPrecision = 'minute' | 'second' | 'millisecond';

/**
 * A calendar date in ISO 8601 form at year, month or day precision: `1986`,
 * `1986-09`, `1986-09-15`. The value's form is its precision.
 */
export type CalendarPosition = {
  kind: 'calendar';
  value: string;
  /** Calendar identifier (BCP 47 / RFC 9557). Only `iso8601` (proleptic Gregorian) is supported. */
  calendar?: 'iso8601';
};

/** A local (wall-clock) date-time: `1986-09-15T10:30`. Never silently an instant. */
export type LocalPosition = {
  kind: 'local';
  value: string;
  /**
   * IANA zone the wall-clock time was recorded in, when known. The value stays
   * a local date-time. When an evaluation compares local positions with
   * instants and no evaluation context gives a zone, a zone shared by every
   * local position involved is used; otherwise the result is indeterminate.
   */
  timeZone?: string;
};

/** An absolute instant with an explicit offset: `2026-12-07T12:00:00Z`. */
export type InstantPosition = { kind: 'instant'; value: string };

export type DeterminatePosition = CalendarPosition | LocalPosition | InstantPosition;

/**
 * A tolerance stated by a source: a bound, not a probability. `amount` is an
 * ISO 8601 calendar duration (`P5Y`, `P2M`, `P10D`), kept in its stated units.
 */
export type Tolerance = { amount: string; provenance?: Provenance };

/**
 * "Approximately …". Without a tolerance it has no established bounds and is
 * never assigned one, so evaluations are indeterminate. With a source-stated
 * tolerance, it admits every granule within the tolerance of its position.
 */
export type ApproximatePosition = { kind: 'approximate'; position: DeterminatePosition; tolerance?: Tolerance };

/** Bounded uncertainty: somewhere between `earliest` and `latest`, both inclusive. */
export type BetweenPosition = { kind: 'between'; earliest: DeterminatePosition; latest: DeterminatePosition };

/** No established temporal position. Not zero, not infinite. */
export type UnknownPosition = { kind: 'unknown' };

export type TemporalPosition =
  | DeterminatePosition
  | ApproximatePosition
  | BetweenPosition
  | UnknownPosition;

/**
 * Boundary of an interval or window (SPEC §5.4).
 * - `bounded`: known position. When the position is imprecise or `between`, the boundary is uncertain.
 * - `unknown`: insufficient knowledge. Finite, but not known.
 * - `unbounded`: the representation imposes no constraint. Does not assert indefinite continuation.
 *
 * `inclusive` applies at the computation granule (a day for calendar dates).
 * Defaults: a start boundary is inclusive and an end boundary exclusive, giving
 * half-open `[start, end)` semantics (SPEC §5.6).
 */
export type Boundary =
  | { kind: 'bounded'; position: TemporalPosition; inclusive?: boolean }
  /** Unknown, but the extent is known to include `includes` (an interval boundary only). */
  | { kind: 'unknown'; includes?: TemporalPosition }
  | { kind: 'unbounded' }
  /**
   * SPEC §8.3. An interval end only: it holds until superseded, that is until the next member of its series
   * begins, or, when there is none, until what the series is about ends. Resolved from the records
   * (`applicability`); without them it is an unknown end.
   * - An observation's series: the same type, subject, basis, scenario and dimensions. No `roles`.
   * - A relationship's series: the same type, basis and scenario, and the same participants in `roles`
   *   (a resident's homes: `roles: ['resident']`). Only the last validity extent may be superseded.
   */
  | { kind: 'superseded'; roles?: string[] };

/**
 * Temporal extents (SPEC §5.3).
 * - `point`: something at a (possibly uncertain) position.
 * - `interval`: a duration. Holds throughout from start to end.
 * - `window`: a possible occurrence window. Something happened somewhere within; not a duration.
 * - `unknown`: no established temporal extent.
 */
export type TemporalExtent =
  | { kind: 'point'; position: TemporalPosition }
  | { kind: 'interval'; start: Boundary; end: Boundary }
  | { kind: 'window'; start: Boundary; end: Boundary }
  | { kind: 'unknown' };

// ---------------------------------------------------------------------------
// Validation

/** An observation applies whenever its subject holds (§8). Valid only as an observation's `time`. */
export type InheritedTime = { kind: 'subject' };

/** When an observation applies: explicit, inherited from its subject, or unknown (`{ kind: 'unknown' }`). */
export type ObservationTime = TemporalExtent | InheritedTime;

export type TemporalProblem = { code: string; message: string; path: string };

// ---------------------------------------------------------------------------
// Granules: the possible values of a determinate position on its native axis.

/** Native axis: `day` for calendar dates, `civil-ms` for local date-times, `absolute-ms` for instants. */
export type Axis = 'day' | 'civil-ms' | 'absolute-ms';
