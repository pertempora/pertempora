/**
 * Prepared extents: validate and normalize once, evaluate many times.
 *
 * `prepare` returns an immutable handle holding a deep-frozen copy of the
 * portable extent and the evaluation context it was prepared under. It keeps
 * no reference to the caller's objects, so later mutation of the source record
 * cannot change results. Normalized forms (axes, granules) are cached privately
 * by the reasoning module and are not reachable from the handle.
 *
 * Every operation that accepts an extent accepts a prepared extent and returns
 * the same result it would for the original. A prepared extent is not an
 * interchange representation: serializing it yields its portable extent.
 */
import { isTimeZone } from './civil.ts';
import { TemporalError } from './errors.ts';
import { assertConsistent } from './reasoning.ts';
import { extentProblems, positionProblems } from './time.ts';
import type { PreparedExtent, brand as preparedBrand } from './types/prepared.ts';
import type { EvaluationContext } from './types/reasoning.ts';
import type { TemporalExtent, TemporalPosition } from './types/time.ts';

const brand: typeof preparedBrand = Symbol('pertempora.prepared') as typeof preparedBrand;

export function isPrepared(value: unknown): value is PreparedExtent {
  return !!value && typeof value === 'object' && (value as { [brand]?: unknown })[brand] === true;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const isExtent = (value: TemporalExtent | TemporalPosition): value is TemporalExtent =>
  value.kind === 'point' || value.kind === 'interval' || value.kind === 'window' || value.kind === 'unknown';

/**
 * Validates an extent (or a position, taken as a point) once and returns an
 * immutable prepared handle. Invalid or inconsistent input throws a
 * `TemporalError`, exactly as an operation on the original would.
 */
export function prepare(value: TemporalExtent | TemporalPosition, context: EvaluationContext = {}): PreparedExtent {
  if (isPrepared(value)) throw new TemporalError('already-prepared', 'The extent is already prepared');
  const problem = (isExtent(value) ? extentProblems(value) : positionProblems(value))[0];
  if (problem) throw new TemporalError(problem.code, problem.message, problem.path);
  if (context.timeZone !== undefined && !isTimeZone(context.timeZone)) {
    throw new TemporalError('invalid-time-zone', `Unknown time zone: ${context.timeZone}`);
  }
  const extent = deepFreeze(structuredClone(isExtent(value) ? value : { kind: 'point', position: value } as TemporalExtent));
  assertConsistent(extent, context);
  const captured = deepFreeze(context.timeZone === undefined ? {} : { timeZone: context.timeZone });
  return Object.freeze({
    extent,
    context: captured,
    toJSON: () => extent,
    [brand]: true as const,
  });
}
