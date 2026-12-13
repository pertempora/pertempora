/**
 * Typed values, exact decimals and units (SPEC §9).
 *
 * Numbers that must be exact (decimals, quantities, money) are carried as
 * decimal strings so serialization never loses precision or trailing zeros.
 * Missing information is its own value kind, distinct from zero, false and "".
 */
import Big from 'big.js';
import { SemanticError } from './errors.ts';
import { calendarDurationDays, isCalendarDuration } from './civil.ts';
import { extentProblems, positionProblems } from './time.ts';
import type { Truth } from './types/reasoning.ts';
import type { SpatialReference } from './types/spatial.ts';
import type { TemporalExtent, TemporalPosition } from './types/time.ts';
import type { MissingReason, Value, ValueKind } from './types/values.ts';

export const valueKinds: readonly ValueKind[] = [
  'boolean', 'integer', 'float', 'decimal', 'text', 'category', 'quantity', 'money', 'reference', 'geometry', 'structured',
  'temporal', 'duration', 'missing',
];

export const missing = (reason?: MissingReason): Value => reason ? { kind: 'missing', reason } : { kind: 'missing' };

export const quantity = (value: string | number, unit: string): Value => ({ kind: 'quantity', value: decimalString(value), unit });

export const isMissing = (value: Value | undefined): boolean => value === undefined || value.kind === 'missing';

// ---------------------------------------------------------------------------
// Exact decimals

const decimalPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

const integerPattern = /^-?(?:0|[1-9]\d*)$/;

export function isDecimalString(value: unknown): value is string {
  return typeof value === 'string' && decimalPattern.test(value);
}

export function isIntegerString(value: unknown): value is string {
  return typeof value === 'string' && integerPattern.test(value);
}

// Exact decimal arithmetic is delegated to big.js. A private constructor
// carries pertempora's settings: rounding half away from zero, and plain
// (never exponential) notation. Results keep the scale the operation implies.
const Exact = Big();
Exact.RM = 1; // round half away from zero (Big.roundHalfUp)
Exact.NE = -1_000_000;
Exact.PE = 1_000_000;

/** Converts a finite JavaScript number to its shortest exact decimal string. Rejects non-finite values. */
export function decimalString(value: string | number): string {
  if (typeof value === 'string') {
    if (!isDecimalString(value)) throw new SemanticError('invalid-decimal', `Not a decimal: ${JSON.stringify(value)}`);
    return value;
  }
  if (!Number.isFinite(value)) throw new SemanticError('non-finite', `Non-finite numbers need explicit representation: ${value}`);
  return new Exact(value).toFixed();
}

function exact(value: string): InstanceType<typeof Exact> {
  if (!isDecimalString(value)) throw new SemanticError('invalid-decimal', `Not a decimal: ${JSON.stringify(value)}`);
  return new Exact(value);
}

export function decimalScale(value: string): number {
  return exact(value) && (value.split('.')[1] ?? '').length;
}

export function addDecimals(a: string, b: string): string {
  return exact(a).plus(exact(b)).toFixed(Math.max(decimalScale(a), decimalScale(b)));
}

export function subtractDecimals(a: string, b: string): string {
  return exact(a).minus(exact(b)).toFixed(Math.max(decimalScale(a), decimalScale(b)));
}

export function compareDecimals(a: string, b: string): -1 | 0 | 1 {
  return exact(a).cmp(exact(b)) as -1 | 0 | 1;
}

/** Whether `value` is an exact multiple of `step`. */
export function isMultipleOf(value: string, step: string): boolean {
  return exact(value).mod(exact(step)).eq(0);
}

/** `value × numerator / denominator`, rounded once, half away from zero, to `scale` places. */
export function scaleDecimal(value: string, numerator: bigint | string, denominator: bigint | string, scale: number): string {
  const d = new Exact(String(denominator));
  if (d.eq(0)) throw new SemanticError('division-by-zero', 'Division by zero');
  Exact.DP = scale;
  return exact(value).times(String(numerator)).div(d).toFixed(scale);
}

// ---------------------------------------------------------------------------
// Units: a small UCUM-coded table. Unknown codes are compatible only with themselves.

/** base = (value + offset) × factor, with factor an exact decimal or `numerator/denominator`. */
type UnitDefinition = { dimension: string; factor: string; offset?: string };

const unitTable: Record<string, UnitDefinition> = {
  '1': { dimension: 'dimensionless', factor: '1' },
  '%': { dimension: 'dimensionless', factor: '0.01' },
  m: { dimension: 'length', factor: '1' },
  km: { dimension: 'length', factor: '1000' },
  cm: { dimension: 'length', factor: '0.01' },
  mm: { dimension: 'length', factor: '0.001' },
  '[in_i]': { dimension: 'length', factor: '0.0254' },
  '[ft_i]': { dimension: 'length', factor: '0.3048' },
  '[mi_i]': { dimension: 'length', factor: '1609.344' },
  kg: { dimension: 'mass', factor: '1' },
  g: { dimension: 'mass', factor: '0.001' },
  mg: { dimension: 'mass', factor: '0.000001' },
  '[lb_av]': { dimension: 'mass', factor: '0.45359237' },
  s: { dimension: 'time', factor: '1' },
  ms: { dimension: 'time', factor: '0.001' },
  min: { dimension: 'time', factor: '60' },
  h: { dimension: 'time', factor: '3600' },
  d: { dimension: 'time', factor: '86400' },
  wk: { dimension: 'time', factor: '604800' },
  m2: { dimension: 'area', factor: '1' },
  km2: { dimension: 'area', factor: '1000000' },
  m3: { dimension: 'volume', factor: '1' },
  L: { dimension: 'volume', factor: '0.001' },
  mL: { dimension: 'volume', factor: '0.000001' },
  'm/s': { dimension: 'velocity', factor: '1' },
  'km/h': { dimension: 'velocity', factor: '5/18' },
  'm3/s': { dimension: 'flow', factor: '1' },
  'L/s': { dimension: 'flow', factor: '0.001' },
  Pa: { dimension: 'pressure', factor: '1' },
  hPa: { dimension: 'pressure', factor: '100' },
  kPa: { dimension: 'pressure', factor: '1000' },
  K: { dimension: 'temperature', factor: '1' },
  Cel: { dimension: 'temperature', factor: '1', offset: '273.15' },
  '[degF]': { dimension: 'temperature', factor: '5/9', offset: '459.67' },
};

export function knownUnit(unit: string): boolean {
  return Object.hasOwn(unitTable, unit);
}

export function unitDimension(unit: string): string | undefined {
  return Object.hasOwn(unitTable, unit) ? unitTable[unit]!.dimension : undefined;
}

/** Whether a unit is on an interval scale with an offset zero (e.g. Celsius), where sums are not meaningful. */
export function unitHasOffset(unit: string): boolean {
  return Object.hasOwn(unitTable, unit) && unitTable[unit]!.offset !== undefined;
}

/** Whether quantities in these units describe the same dimension. */
export function unitsCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  const x = unitDimension(a);
  return x !== undefined && x === unitDimension(b);
}

function ratio(factor: string): [string, string] {
  const [numerator, denominator = '1'] = factor.split('/') as [string, string?];
  return [numerator, denominator];
}

/**
 * Converts a quantity value between compatible units with one rounding, half
 * away from zero, at `scale` decimal places. By default the result keeps the
 * input's places and adds up to six more only when the conversion needs them.
 */
export function convertQuantity(value: string, from: string, to: string, scale?: number): string {
  if (from === to) return value;
  if (!unitsCompatible(from, to)) throw new SemanticError('incompatible-units', `Cannot convert ${from} to ${to}`);
  const source = unitTable[from]!;
  const target = unitTable[to]!;
  const [sn, sd] = ratio(source.factor);
  const [tn, td] = ratio(target.factor);
  const shifted = source.offset ? addDecimals(value, source.offset) : value;
  const numerator = new Exact(sn).times(td).toFixed();
  const denominator = new Exact(sd).times(tn).toFixed();
  const convert = (places: number) => {
    const scaled = scaleDecimal(shifted, numerator, denominator, places);
    return target.offset ? subtractDecimals(scaled, target.offset) : scaled;
  };
  if (scale !== undefined) return convert(scale);
  const minimum = decimalScale(value);
  const result = convert(minimum + 6);
  // Drop trailing zeros the conversion did not need, keeping the input's scale.
  const [whole, fraction = ''] = result.split('.') as [string, string?];
  const kept = fraction.replace(/0+$/, '').padEnd(minimum, '0');
  return kept ? `${whole}.${kept}` : whole;
}

/** Orders two quantities in compatible units exactly: `100 cm` equals `1 m`. Throws on incompatible units. */
export function compareQuantities(a: { value: string; unit: string }, b: { value: string; unit: string }): -1 | 0 | 1 {
  if (!unitsCompatible(a.unit, b.unit)) throw new SemanticError('incompatible-units', `Cannot compare ${a.unit} with ${b.unit}`);
  const scale = Math.max(decimalScale(a.value), decimalScale(b.value)) + 12;
  return compareDecimals(convertQuantity(a.value, a.unit, b.unit, scale), b.value);
}

/** Problems in a value's structure. */
export function valueProblems(value: unknown, path = ''): { code: string; message: string; path: string }[] {
  const problem = (code: string, message: string, at = path) => [{ code, message, path: at }];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return problem('invalid-value', 'Value must be an object');
  const v = value as Record<string, unknown>;
  switch (v.kind) {
    case 'boolean': return typeof v.value === 'boolean' ? [] : problem('invalid-value', 'Boolean value required', `${path}/value`);
    case 'integer': return isIntegerString(v.value) ? [] : problem('invalid-value', 'Integer values are decimal strings without a fraction', `${path}/value`);
    case 'float': return typeof v.value === 'number' && Number.isFinite(v.value) ? []
      : problem('non-finite', 'Float values must be finite numbers', `${path}/value`);
    case 'decimal': return isDecimalString(v.value) ? [] : problem('invalid-value', 'Decimal values are decimal strings', `${path}/value`);
    case 'text': return typeof v.value === 'string' ? [] : problem('invalid-value', 'Text value required', `${path}/value`);
    case 'category':
      if (typeof v.value !== 'string' || v.value === '') return problem('invalid-value', 'Category code required', `${path}/value`);
      if (v.scheme !== undefined && (typeof v.scheme !== 'string' || !v.scheme)) return problem('invalid-value', 'scheme names a classification', `${path}/scheme`);
      if (v.version !== undefined && (typeof v.version !== 'string' || !v.version)) return problem('invalid-value', 'version names a code definition version', `${path}/version`);
      return [];
    case 'quantity':
      if (!isDecimalString(v.value)) return problem('invalid-value', 'Quantity values are decimal strings', `${path}/value`);
      return typeof v.unit === 'string' && v.unit !== '' ? [] : problem('missing-unit', 'Quantities must retain their unit', `${path}/unit`);
    case 'money':
      if (!isDecimalString(v.value)) return problem('invalid-value', 'Monetary amounts are decimal strings', `${path}/value`);
      return typeof v.currency === 'string' && /^[A-Z]{3}$/.test(v.currency) ? []
        : problem('invalid-currency', 'Currency must be an ISO 4217 code', `${path}/currency`);
    case 'reference': return typeof v.recordId === 'string' && v.recordId !== '' ? [] : problem('invalid-value', 'recordId required', `${path}/recordId`);
    case 'geometry': return v.value && typeof v.value === 'object' ? [] : problem('invalid-value', 'Spatial reference required', `${path}/value`);
    case 'structured': {
      if (!v.fields || typeof v.fields !== 'object' || Array.isArray(v.fields)) return problem('invalid-value', 'fields must be an object', `${path}/fields`);
      return Object.entries(v.fields as Record<string, unknown>).flatMap(([name, field]) => valueProblems(field, `${path}/fields/${name}`));
    }
    case 'temporal': {
      const hasPosition = v.position !== undefined;
      const hasExtent = v.extent !== undefined;
      if (hasPosition === hasExtent) return problem('invalid-value', 'A temporal value has exactly one of position or extent');
      const problems = hasPosition ? positionProblems(v.position, `${path}/position`) : extentProblems(v.extent, `${path}/extent`);
      return problems.map(p => ({ code: p.code, message: p.message, path: p.path }));
    }
    case 'duration':
      return isCalendarDuration(v.value) ? []
        : problem('invalid-value', 'A duration value is an ISO 8601 calendar duration (years, months, weeks, days)', `${path}/value`);
    case 'missing':
      return v.reason === undefined || ['unknown', 'not-observed', 'not-applicable', 'withheld'].includes(String(v.reason)) ? []
        : problem('invalid-value', `Unknown missing reason: ${String(v.reason)}`, `${path}/reason`);
    default:
      return problem('unknown-value-kind', `Unknown value kind: ${String(v.kind)}`, `${path}/kind`);
  }
}

/** Numeric content of a value as a decimal string, if it has one. */
export function numericValue(value: Value): string | undefined {
  switch (value.kind) {
    case 'integer':
    case 'decimal':
    case 'quantity':
    case 'money':
      return value.value;
    case 'float':
      return decimalString(value.value);
    default:
      return undefined;
  }
}

/**
 * Compares a calendar duration with a fixed length of time, four-valued. A
 * month is 28–31 days and a year 365–366, so `P1M` against 30 days is possibly
 * less, equal or greater, while `P1M` against 27 days is definitely greater.
 */
export function compareDuration(duration: string, length: { value: string; unit: string }): { less: Truth; equal: Truth; greater: Truth } {
  if (!isCalendarDuration(duration)) throw new SemanticError('invalid-duration', `Not a calendar duration: ${duration}`);
  if (unitDimension(length.unit) !== 'time') throw new SemanticError('incompatible-units', `${length.unit} is not a unit of time`);
  const days = convertQuantity(length.value, length.unit, 'd', Math.max(decimalScale(length.value), 0) + 12);
  const { min, max } = calendarDurationDays(duration);
  const vsMin = compareDecimals(String(min), days);
  const vsMax = compareDecimals(String(max), days);
  return {
    less: vsMax < 0 ? 'definite' : vsMin >= 0 ? 'impossible' : 'possible',
    equal: vsMin > 0 || vsMax < 0 ? 'impossible' : min === max && vsMin === 0 ? 'definite' : 'possible',
    greater: vsMin > 0 ? 'definite' : vsMax <= 0 ? 'impossible' : 'possible',
  };
}
