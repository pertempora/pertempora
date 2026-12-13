/**
 * Time series: interpolation and aggregation over compatible observations
 * (SPEC §10). Sampling is not continuity: the default value between
 * observations is unknown, and every computed value is a `Derived` result.
 */

import { SemanticError } from './errors.ts';
import { compare, contains, within, normalize } from './reasoning.ts';
import { derive } from './records.ts';

import { addDecimals, compareDecimals, convertQuantity, decimalScale, numericValue, scaleDecimal, subtractDecimals, unitHasOffset, unitsCompatible } from './values.ts';
import type { AggregationName, ObservationSemantics, TypeDefinition } from './types/definitions.ts';
import type { EvaluationContext } from './types/reasoning.ts';
import type { Derived, ObservationRecord } from './types/records.ts';
import type { AggregateOptions, Series, SeriesType, ValueAtResult } from './types/series.ts';
import type { TemporalExtent, TemporalPosition } from './types/time.ts';
import type { Value } from './types/values.ts';

const defaultAggregations: Record<SeriesType, AggregationName[]> = {
  gauge: ['count', 'minimum', 'maximum', 'mean', 'difference'],
  cumulative: ['count', 'minimum', 'maximum', 'difference'],
  delta: ['count', 'sum', 'minimum', 'maximum', 'mean'],
  state: ['count'],
};

/** Builds a series from observations and the semantics of their type definition. */
export function seriesOf(observations: ObservationRecord[], type: TypeDefinition | ObservationSemantics): Series {
  const semantics = 'id' in type && 'kind' in type ? (type as TypeDefinition).semantics ?? {} : type as ObservationSemantics;
  if (!semantics.seriesType) throw new SemanticError('no-series-type', 'The type does not declare series semantics');
  return {
    observations, seriesType: semantics.seriesType,
    ...(semantics.interpolation && { interpolation: semantics.interpolation }),
    ...(semantics.aggregations && { aggregations: semantics.aggregations }),
  };
}

type Timed = { observation: ObservationRecord; granule: number; axis: string };

function exactTimes(observations: ObservationRecord[], context: EvaluationContext) {
  const timed: Timed[] = [];
  const skipped: string[] = [];
  for (const observation of observations) {
    const n = observation.time.kind === 'point' ? normalize(observation.time, context) : undefined;
    if (n?.kind === 'normalized' && n.start.kind === 'exact') timed.push({ observation, granule: n.start.granule, axis: n.axis });
    else skipped.push(observation.id);
  }
  timed.sort((a, b) => a.granule - b.granule);
  return { timed, skipped };
}

/** Whether an observation's time covers a position: a point at that position, or an interval containing it. */
function applies(observation: ObservationRecord, at: TemporalPosition, context: EvaluationContext) {
  if (observation.time.kind === 'point') return compare(observation.time.position, at, context).equal;
  // A state holds throughout its interval. A window or unknown time does not say when the value held.
  if (observation.time.kind === 'interval') return contains(observation.time, at, context);
  // Inherited time is resolved by `appliesAt`, which needs the subject's records; here it is unknown.
  if (observation.time.kind === 'subject') return 'indeterminate';
  return contains(observation.time, at, context) === 'impossible' ? 'impossible' : 'indeterminate';
}

const numericKinds = new Set(['integer', 'float', 'decimal', 'quantity']);

/**
 * The value of a series at a position: observed when an observation is
 * definitely at that position, interpolated when the series' interpolation
 * allows it, otherwise unknown.
 */
export function valueAt(series: Series, at: TemporalPosition, context: EvaluationContext = {}): ValueAtResult {
  const truths = series.observations.map(o => applies(o, at, context));
  const observed = series.observations.filter((_, i) => truths[i] === 'definite');
  if (observed.length) return { kind: 'observed', observations: observed };
  const possible = series.observations.filter((_, i) => truths[i] === 'possible' || truths[i] === 'indeterminate');
  if (possible.length) return { kind: 'possible', observations: possible };
  const method = series.interpolation ?? 'none';
  if (method === 'none') return { kind: 'unknown', reason: 'No observation at this position, and the series does not interpolate' };
  const target = normalize({ kind: 'point', position: at }, context);
  if (target.kind !== 'normalized' || target.start.kind !== 'exact') return { kind: 'unknown', reason: 'Interpolation needs an exact position' };
  const t = target.start.granule;
  // Interval-timed states describe their own validity; they are not carried beyond it.
  const { timed, skipped } = exactTimes(series.observations.filter(o => o.time.kind === 'point'), context);
  const sameAxis = timed.filter(entry => entry.axis === target.axis);
  const before = sameAxis.filter(entry => entry.granule < t).at(-1);
  const after = sameAxis.find(entry => entry.granule > t);
  const assumptions = skipped.length ? [`${skipped.length} observation(s) without an exact time were not used`] : [];
  const imprecise = skipped.length ? '; observations without exact times cannot anchor interpolation' : '';
  if (!before) return { kind: 'unknown', reason: `No earlier observation with an exact time${imprecise}` };
  const v0 = before.observation.value;
  if (v0.kind === 'missing') return { kind: 'unknown', reason: 'The preceding observation is missing its value' };
  if (method === 'step') {
    return {
      kind: 'interpolated', result: derive(v0, {
        operation: 'interpolate.step', inputs: [before.observation.id],
        assumptions: ['The preceding value remained in effect until the position', ...assumptions],
      }),
    };
  }
  if (!numericKinds.has(v0.kind)) throw new SemanticError('interpolation-not-applicable', `Linear interpolation does not apply to ${v0.kind} values`);
  if (!after) return { kind: 'unknown', reason: `No later observation with an exact time${imprecise}` };
  if (after.observation.basis !== before.observation.basis) {
    return { kind: 'unknown', reason: `Neighbouring observations have different assertion bases (${before.observation.basis}, ${after.observation.basis})` };
  }
  const v1 = after.observation.value;
  if (v1.kind === 'missing') return { kind: 'unknown', reason: 'The following observation is missing its value' };
  if (!numericKinds.has(v1.kind)) throw new SemanticError('interpolation-not-applicable', `Linear interpolation does not apply to ${v1.kind} values`);
  if ((v0.kind === 'quantity') !== (v1.kind === 'quantity')) throw new SemanticError('incompatible-values', 'Cannot interpolate between a quantity and a plain number');
  if (series.seriesType === 'cumulative') {
    const later = v1.kind === 'quantity' && v0.kind === 'quantity' && unitsCompatible(v1.unit, v0.unit)
      ? convertQuantity(numericValue(v1)!, v1.unit, v0.unit) : numericValue(v1)!;
    if (compareDecimals(later, numericValue(v0)!) < 0) {
      return { kind: 'unknown', reason: 'The counter decreases between the neighbouring observations (a reset); interpolating across it would invent values' };
    }
  }
  let a = numericValue(v0)!;
  let b = numericValue(v1)!;
  if (v0.kind === 'quantity' && v1.kind === 'quantity') {
    if (!unitsCompatible(v0.unit, v1.unit)) throw new SemanticError('incompatible-units', `Cannot interpolate between ${v0.unit} and ${v1.unit}`);
    b = convertQuantity(b, v1.unit, v0.unit);
  }
  const scale = Math.max(decimalScale(a), decimalScale(b)) + 3;
  const step = scaleDecimal(subtractDecimals(b, a), BigInt(t - before.granule), BigInt(after.granule - before.granule), scale);
  a = addDecimals(a, step);
  const value: Value = v0.kind === 'quantity' ? { kind: 'quantity', value: a, unit: v0.unit } : { kind: 'decimal', value: a };
  return {
    kind: 'interpolated', result: derive(value, {
      operation: 'interpolate.linear', inputs: [before.observation.id, after.observation.id],
      assumptions: ['Linear change between the neighbouring observations', `Rounded half away from zero to ${scale} decimal places`, ...assumptions],
    }),
  };
}

/** Observations, in time order, whose value is lower than the preceding one in a cumulative series. */
export function counterResets(series: Series, context: EvaluationContext = {}): string[] {
  const { timed } = exactTimes(series.observations.filter(o => o.value.kind !== 'missing'), context);
  const resets: string[] = [];
  for (let i = 1; i < timed.length; i++) {
    const [previous, current] = [timed[i - 1]!.observation.value, timed[i]!.observation.value];
    const a = numericValue(previous);
    let b = numericValue(current);
    if (a === undefined || b === undefined) continue;
    if (previous.kind === 'quantity' && current.kind === 'quantity' && unitsCompatible(current.unit, previous.unit)) b = convertQuantity(b, current.unit, previous.unit);
    if (compareDecimals(b, a) < 0) resets.push(timed[i]!.observation.id);
  }
  return resets;
}

/**
 * Aggregates a series. Refuses operations its semantics do not support
 * (summing a gauge, averaging a cumulative counter, summing Celsius values).
 * Missing values and observations not definitely inside the window are
 * excluded and reported in the derivation.
 */
export function aggregate(series: Series, operation: AggregationName, options: AggregateOptions = {}): Derived<Value> {
  const allowed = series.aggregations ?? defaultAggregations[series.seriesType];
  if (!allowed.includes(operation)) {
    throw new SemanticError('aggregation-not-meaningful', `${operation} is not meaningful for a ${series.seriesType} series`);
  }
  const assumptions: string[] = [];
  let observations = series.observations;
  if (options.window) {
    const window = options.window;
    const timeOf = (o: ObservationRecord): TemporalExtent => o.time.kind === 'subject' ? { kind: 'unknown' } : o.time;
    const inside = observations.filter(o => within(timeOf(o), window, options) === 'definite');
    const uncertain = observations.filter(o => !inside.includes(o) && (o.time.kind === 'point'
      ? contains(window, o.time.position, options) : within(timeOf(o), window, options)) !== 'impossible');
    if (uncertain.length) assumptions.push(`${uncertain.length} observation(s) possibly inside the window were excluded`);
    observations = inside;
  }
  const present = observations.filter(o => o.value.kind !== 'missing');
  const bases = new Set(present.map(o => o.basis));
  if (bases.size > 1) {
    throw new SemanticError('mixed-basis', `Cannot aggregate across assertion bases (${[...bases].join(', ')}); aggregate each basis separately`);
  }
  const missingCount = observations.length - present.length;
  if (missingCount) assumptions.push(`${missingCount} missing value(s) were excluded, not treated as zero`);
  const inputs = present.map(o => o.id);
  const done = (value: Value) => derive(value, { operation: `aggregate.${operation}`, inputs, assumptions });
  if (operation === 'count') return done({ kind: 'integer', value: String(present.length) });
  if (!present.length) return done({ kind: 'missing', reason: 'not-observed' });

  const first = present[0]!.value;
  const unit = first.kind === 'quantity' ? first.unit : undefined;
  const currency = first.kind === 'money' ? first.currency : undefined;
  const numbers = present.map(o => {
    const value = o.value;
    const n = numericValue(value);
    if (n === undefined) throw new SemanticError('not-numeric', `${operation} needs numeric values; ${o.id} holds ${value.kind}`);
    // Currencies are never converted or mixed (SPEC §9.5).
    if ((value.kind === 'money') !== (currency !== undefined)) throw new SemanticError('incompatible-currency', 'Cannot combine monetary amounts with other values');
    if (value.kind === 'money' && value.currency !== currency) throw new SemanticError('incompatible-currency', `Cannot combine ${value.currency} with ${currency}`);
    if ((value.kind === 'quantity') !== (unit !== undefined)) throw new SemanticError('incompatible-values', 'Cannot combine quantities with plain numbers');
    if (value.kind === 'quantity' && unit) {
      if (!unitsCompatible(value.unit, unit)) throw new SemanticError('incompatible-units', `Cannot combine ${value.unit} with ${unit}`);
      return convertQuantity(n, value.unit, unit);
    }
    return n;
  });
  const wrap = (n: string): Value => unit ? { kind: 'quantity', value: n, unit }
    : currency ? { kind: 'money', value: n, currency } : { kind: 'decimal', value: n };
  if (unit && unitHasOffset(unit) && operation === 'sum') {
    throw new SemanticError('aggregation-not-meaningful', `Values in ${unit} are on an offset scale and cannot be summed`);
  }
  switch (operation) {
    case 'sum':
      return done(wrap(numbers.reduce(addDecimals)));
    case 'minimum':
      return done(wrap(numbers.reduce((a, b) => compareDecimals(a, b) <= 0 ? a : b)));
    case 'maximum':
      return done(wrap(numbers.reduce((a, b) => compareDecimals(a, b) >= 0 ? a : b)));
    case 'mean': {
      const scale = Math.max(...numbers.map(decimalScale)) + 3;
      assumptions.push(`Unweighted by time; rounded half away from zero to ${scale} decimal places`);
      return done(wrap(scaleDecimal(numbers.reduce(addDecimals), 1n, BigInt(numbers.length), scale)));
    }
    case 'difference': {
      const { timed, skipped } = exactTimes(present, options);
      if (skipped.length) throw new SemanticError('uncertain-order', 'difference needs observations with exact times');
      const index = (id: string) => present.findIndex(o => o.id === id);
      const ordered = timed.map(entry => numbers[index(entry.observation.id)]!);
      if (series.seriesType === 'cumulative') {
        const resets = counterResets({ ...series, observations: present }, options);
        if (resets.length && (options.onReset ?? 'error') === 'error') {
          throw new SemanticError('counter-reset', `The cumulative series decreases at ${resets.join(', ')}; choose how resets are treated`);
        }
        if (resets.length) {
          let total = '0';
          for (let i = 1; i < ordered.length; i++) {
            const step = subtractDecimals(ordered[i]!, ordered[i - 1]!);
            total = addDecimals(total, step.startsWith('-') ? ordered[i]! : step);
          }
          assumptions.push(`Counter restarted from zero at ${resets.join(', ')}`);
          return done(wrap(total));
        }
      }
      assumptions.push('Last value minus first value by observation time');
      return done(wrap(subtractDecimals(ordered.at(-1)!, ordered[0]!)));
    }
  }
}
