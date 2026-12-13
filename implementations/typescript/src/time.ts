/**
 * Temporal positions, boundaries and extents (SPEC §5).
 *
 * Positions keep their original representation and precision. Nothing here
 * converts a partial date into a more precise one, a local date-time into an
 * instant, or an approximate date into a range with an invented tolerance.
 */
import { CALENDAR_RANGE, FIRST_DAY, FIRST_MILLISECOND, LAST_DAY, LAST_MILLISECOND, MAX_YEAR, MIN_YEAR, MS_PER_DAY, daysInMonth, epochDay, formatEpochDay, isTimeZone, isValidDate, parseInstant, parseLocalDateTime, shiftEpochDay } from './civil.ts';
import { TemporalError } from './errors.ts';

import { isCalendarDuration } from './civil.ts';
import type { Provenance } from './types/records.ts';
import type { ApproximatePosition, Axis, BetweenPosition, Boundary, CalendarPosition, CalendarPrecision, DeterminatePosition, InstantPosition, LocalPosition, TemporalExtent, TemporalPosition, TemporalProblem, Tolerance, UnknownPosition } from './types/time.ts';

/** The precision a calendar position's value expresses. */
export function precisionOf(position: CalendarPosition): CalendarPrecision {
  const length = position.value.length - (/^[+-]/.test(position.value) ? 3 : 0);
  return length === 4 ? 'year' : length === 7 ? 'month' : 'day';
}

// ---------------------------------------------------------------------------
// Constructors

const yearPart = String.raw`(\d{4}|-\d{6}|\+\d{6})`;
const datePart = String.raw`${yearPart}-(\d{2})-(\d{2})`;
const timePart = String.raw`T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?`;
const calendarPattern = new RegExp(String.raw`^${yearPart}(?:-(\d{2})(?:-(\d{2}))?)?$`);
const clockPattern = new RegExp(`^${datePart}${timePart}$`);
const instantPattern = new RegExp(String.raw`^${datePart}${timePart}(Z|[+-]\d{2}:\d{2})$`);

function yearProblem(text: string): Omit<TemporalProblem, 'path'> | undefined {
  const year = Number(text);
  if (text.length !== 4 && year >= 0 && year <= 9999) {
    return { code: 'invalid-calendar-date', message: `Use four digits for years 0000 through 9999: ${text}` };
  }
  if (year < MIN_YEAR || year > MAX_YEAR) {
    return { code: 'out-of-range', message: `Year ${text} is outside the supported range (${CALENDAR_RANGE})` };
  }
  return undefined;
}

/** A calendar position: `1986`, `1986-09` or `1986-09-15`. */
export function calendar(value: string): CalendarPosition {
  const position: CalendarPosition = { kind: 'calendar', value };
  const problem = calendarProblem(position);
  if (problem) throw new TemporalError(problem.code, problem.message);
  return position;
}

export function local(value: string, timeZone?: string): LocalPosition {
  const position: LocalPosition = timeZone === undefined ? { kind: 'local', value } : { kind: 'local', value, timeZone };
  const problem = positionProblems(position)[0];
  if (problem) throw new TemporalError(problem.code, problem.message);
  return position;
}

export function instant(value: string): InstantPosition {
  const position: InstantPosition = { kind: 'instant', value };
  const problem = positionProblems(position)[0];
  if (problem) throw new TemporalError(problem.code, problem.message);
  return position;
}

export function approximately(position: DeterminatePosition | string, tolerance?: string | Tolerance): ApproximatePosition {
  const inner = typeof position === 'string' ? parsePosition(position) as DeterminatePosition : position;
  const value: ApproximatePosition = tolerance === undefined ? { kind: 'approximate', position: inner }
    : { kind: 'approximate', position: inner, tolerance: typeof tolerance === 'string' ? { amount: tolerance } : tolerance };
  const problem = positionProblems(value)[0];
  if (problem) throw new TemporalError(problem.code, problem.message, problem.path);
  return value;
}

export function between(earliest: DeterminatePosition | string, latest: DeterminatePosition | string): BetweenPosition {
  const position: BetweenPosition = {
    kind: 'between',
    earliest: typeof earliest === 'string' ? determinate(earliest) : earliest,
    latest: typeof latest === 'string' ? determinate(latest) : latest,
  };
  const problem = positionProblems(position)[0];
  if (problem) throw new TemporalError(problem.code, problem.message);
  return position;
}

export const unknownPosition: UnknownPosition = Object.freeze({ kind: 'unknown' }) as UnknownPosition;

function determinate(value: string): DeterminatePosition {
  const position = parsePosition(value);
  if (position.kind !== 'calendar' && position.kind !== 'local' && position.kind !== 'instant') {
    throw new TemporalError('invalid-position', `Expected a determinate position: ${JSON.stringify(value)}`);
  }
  return position;
}

/**
 * Parses a compact textual position: `1986`, `1986-09`, `1986-09-15`,
 * `1986-09-15T10:30` (local), `2026-12-07T12:00:00Z` (instant). Throws on
 * anything else; see `fromEDTF` for qualifiers and intervals.
 */
export function parsePosition(value: string): TemporalPosition {
  if (calendarPattern.test(value)) return calendar(value);
  if (clockPattern.test(value)) return local(value);
  if (instantPattern.test(value)) return instant(value);
  throw new TemporalError('invalid-position', `Unrecognized temporal position: ${JSON.stringify(value)}`);
}

export function point(position: TemporalPosition | string): TemporalExtent {
  return { kind: 'point', position: typeof position === 'string' ? parsePosition(position) : position };
}

export function bounded(position: TemporalPosition | string, inclusive?: boolean): Boundary {
  const value = typeof position === 'string' ? parsePosition(position) : position;
  return inclusive === undefined ? { kind: 'bounded', position: value } : { kind: 'bounded', position: value, inclusive };
}

export const unknownBoundary: Boundary = Object.freeze({ kind: 'unknown' }) as Boundary;

export const unbounded: Boundary = Object.freeze({ kind: 'unbounded' }) as Boundary;

type BoundaryInput = Boundary | TemporalPosition | string;
// An unknown boundary and an unknown position share a kind; an unknown boundary keeps its `includes`.
const toBoundary = (value: BoundaryInput): Boundary => typeof value === 'string' ? bounded(value)
  : value.kind === 'bounded' || value.kind === 'unbounded' || value.kind === 'superseded' ? value
  : value.kind === 'unknown' ? ('includes' in value && value.includes ? value as Boundary : unknownBoundary) : bounded(value);

/** Interval with default half-open semantics. Strings and positions become bounded boundaries. */
export function interval(start: BoundaryInput, end: BoundaryInput): TemporalExtent {
  return { kind: 'interval', start: toBoundary(start), end: toBoundary(end) };
}

/** Possible occurrence window: the occurrence lies somewhere between start and end. */
export function window(start: BoundaryInput, end: BoundaryInput): TemporalExtent {
  return { kind: 'window', start: toBoundary(start), end: toBoundary(end) };
}

export const unknownExtent: TemporalExtent = Object.freeze({ kind: 'unknown' }) as TemporalExtent;

function calendarProblem(position: CalendarPosition): Omit<TemporalProblem, 'path'> | undefined {
  if (typeof position.value !== 'string') return { code: 'invalid-calendar-date', message: 'Calendar value must be a string' };
  if (position.calendar !== undefined && position.calendar !== 'iso8601') {
    return { code: 'unsupported-calendar', message: `Unsupported calendar: ${String(position.calendar)}` };
  }
  const match = calendarPattern.exec(position.value);
  if (!match) return { code: 'invalid-calendar-date', message: `Not a calendar date: ${JSON.stringify(position.value)}` };
  const outOfRange = yearProblem(match[1]!);
  if (outOfRange) return outOfRange;
  if (!isValidDate(Number(match[1]), Number(match[2] ?? 1), Number(match[3] ?? 1))) {
    return { code: 'invalid-calendar-date', message: `No such date: ${position.value}` };
  }
  return undefined;
}

/** Milliseconds of a valid local or instant value, or a problem message. */
function parseClock(value: unknown, pattern: RegExp): number | string {
  if (typeof value !== 'string') return 'Value must be a string';
  const match = pattern.exec(value);
  if (!match) return `Malformed value: ${JSON.stringify(value)}`;
  const invalidYear = yearProblem(match[1]!);
  if (invalidYear) return invalidYear.message;
  // The patterns fix the serialized profile; the date/time implementation validates date, time and offset.
  const ms = pattern === instantPattern ? parseInstant(value) : parseLocalDateTime(value);
  if (ms === undefined) return `No such date, time or offset: ${value}`;
  if (ms < FIRST_MILLISECOND || ms + clockGranule(value) - 1 > LAST_MILLISECOND) {
    return `Value falls outside the supported range (${CALENDAR_RANGE}): ${value}`;
  }
  return ms;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Structural and temporal problems in a position. An empty array means valid. */
export function positionProblems(value: unknown, path = ''): TemporalProblem[] {
  if (!isPlainObject(value)) return [{ code: 'invalid-position', message: 'Position must be an object', path }];
  switch (value.kind) {
    case 'calendar': {
      const problem = calendarProblem(value as CalendarPosition);
      return problem ? [{ ...problem, path }] : [];
    }
    case 'local': {
      const parsed = parseClock(value.value, clockPattern);
      if (typeof parsed === 'string') return [{ code: 'invalid-local-date-time', message: parsed, path }];
      if (value.timeZone !== undefined && !isTimeZone(value.timeZone)) {
        return [{ code: 'invalid-time-zone', message: `Unknown time zone: ${String(value.timeZone)}`, path: `${path}/timeZone` }];
      }
      return [];
    }
    case 'instant': {
      const parsed = parseClock(value.value, instantPattern);
      return typeof parsed === 'string' ? [{ code: 'invalid-instant', message: parsed, path }] : [];
    }
    case 'approximate': {
      const inner = value.position;
      if (!isPlainObject(inner) || !['calendar', 'local', 'instant'].includes(String(inner.kind))) {
        return [{ code: 'invalid-position', message: 'An approximate position wraps a calendar, local or instant position', path: `${path}/position` }];
      }
      const problems = positionProblems(inner, `${path}/position`);
      if (value.tolerance !== undefined) {
        const tolerancePath = `${path}/tolerance`;
        problems.push(...toleranceProblems(value.tolerance, inner.kind as string, tolerancePath));
        if (!problems.length) {
          const { lo, hi } = granuleRange(inner as DeterminatePosition);
          const first = inner.kind === 'calendar' ? lo : Math.floor(lo / MS_PER_DAY);
          const last = inner.kind === 'calendar' ? hi : Math.floor(hi / MS_PER_DAY);
          const { amount } = value.tolerance as Tolerance;
          try {
            if (shiftEpochDay(first, amount, -1) >= FIRST_DAY && shiftEpochDay(last, amount, 1) <= LAST_DAY) return [];
          } catch (error) {
            if (!(error instanceof RangeError)) throw error;
          }
          problems.push({ code: 'out-of-range', message: `Tolerance extends beyond the supported range (${CALENDAR_RANGE})`, path: tolerancePath });
        }
      }
      return problems;
    }
    case 'between': {
      const problems: TemporalProblem[] = [];
      for (const key of ['earliest', 'latest'] as const) {
        const inner = value[key];
        if (!isPlainObject(inner) || !['calendar', 'local', 'instant'].includes(String(inner.kind))) {
          problems.push({ code: 'invalid-position', message: `${key} must be a calendar, local or instant position`, path: `${path}/${key}` });
        } else problems.push(...positionProblems(inner, `${path}/${key}`));
      }
      if (problems.length) return problems;
      const earliest = value.earliest as DeterminatePosition;
      const latest = value.latest as DeterminatePosition;
      // An instant and a civil position cannot be ordered without a time zone.
      if ((earliest.kind === 'instant') !== (latest.kind === 'instant')) return [];
      const axis: Axis = earliest.kind === 'calendar' && latest.kind === 'calendar' ? 'day'
        : earliest.kind === 'instant' ? 'absolute-ms' : 'civil-ms';
      if (onAxis(earliest, axis).lo > onAxis(latest, axis).hi) {
        return [{ code: 'between-reversed', message: 'earliest is after latest', path }];
      }
      return [];
    }
    case 'unknown':
      return [];
    default:
      return [{ code: 'unknown-position-kind', message: `Unknown position kind: ${String(value.kind)}`, path: `${path}/kind` }];
  }
}

/** A tolerance is a source-stated bound: an amount and optional provenance, never a distribution. */
function toleranceProblems(value: unknown, innerKind: string, path: string): TemporalProblem[] {
  if (!isPlainObject(value)) return [{ code: 'invalid-tolerance', message: 'A tolerance is an object with an amount', path }];
  const extra = Object.keys(value).filter(key => key !== 'amount' && key !== 'provenance');
  if (extra.length) {
    return [{ code: 'invalid-tolerance', message: `A tolerance is a bound, not a distribution; unexpected ${extra.join(', ')}`, path: `${path}/${extra[0]}` }];
  }
  if (!isCalendarDuration(value.amount)) {
    return [{ code: 'invalid-tolerance', message: 'amount must be an ISO 8601 calendar duration (years, months, weeks, days)', path: `${path}/amount` }];
  }
  if (value.provenance !== undefined && !isPlainObject(value.provenance)) {
    return [{ code: 'invalid-tolerance', message: 'provenance must be an object', path: `${path}/provenance` }];
  }
  if (innerKind === 'instant') {
    return [{ code: 'unsupported-tolerance', message: 'Calendar tolerances need a calendar or local position; an instant has no calendar', path }];
  }
  return [];
}

export function boundaryProblems(value: unknown, path = ''): TemporalProblem[] {
  if (!isPlainObject(value)) return [{ code: 'invalid-boundary', message: 'Boundary must be an object', path }];
  if (value.kind === 'unbounded') return [];
  if (value.kind === 'superseded') {
    if (!path.endsWith('/end')) return [{ code: 'superseded-not-permitted', message: 'Only an interval end can be superseded', path: `${path}/kind` }];
    if (value.roles !== undefined && !(Array.isArray(value.roles) && value.roles.length && value.roles.every(r => typeof r === 'string' && r))) {
      return [{ code: 'invalid-boundary', message: 'roles names the roles whose participants identify the series', path: `${path}/roles` }];
    }
    return [];
  }
  if (value.kind === 'unknown') {
    if (value.includes === undefined) return [];
    if (isPlainObject(value.includes) && value.includes.kind === 'unknown') {
      return [{ code: 'invalid-boundary', message: 'includes must be a known or bounded position', path: `${path}/includes` }];
    }
    return positionProblems(value.includes, `${path}/includes`);
  }
  if (value.kind !== 'bounded') return [{ code: 'invalid-boundary', message: `Unknown boundary kind: ${String(value.kind)}`, path: `${path}/kind` }];
  if (value.inclusive !== undefined && typeof value.inclusive !== 'boolean') {
    return [{ code: 'invalid-boundary', message: 'inclusive must be a boolean', path: `${path}/inclusive` }];
  }
  if (isPlainObject(value.position) && value.position.kind === 'unknown') {
    return [{ code: 'unknown-bounded-position', message: 'Use an unknown boundary rather than a bounded unknown position', path: `${path}/position` }];
  }
  return positionProblems(value.position, `${path}/position`);
}

export function extentProblems(value: unknown, path = ''): TemporalProblem[] {
  if (!isPlainObject(value)) return [{ code: 'invalid-extent', message: 'Temporal extent must be an object', path }];
  switch (value.kind) {
    case 'point':
      return positionProblems(value.position, `${path}/position`);
    case 'interval':
      return [...boundaryProblems(value.start, `${path}/start`), ...boundaryProblems(value.end, `${path}/end`)];
    case 'window': {
      const problems = [...boundaryProblems(value.start, `${path}/start`), ...boundaryProblems(value.end, `${path}/end`)];
      for (const role of ['start', 'end'] as const) {
        const boundary = value[role];
        if (isPlainObject(boundary) && boundary.kind === 'superseded') {
          problems.push({ code: 'superseded-not-permitted', message: 'A window states where an occurrence may lie; it is not superseded', path: `${path}/${role}/kind` });
        }
        if (isPlainObject(boundary) && boundary.kind === 'unknown' && boundary.includes !== undefined) {
          problems.push({ code: 'includes-not-applicable', message: 'A window states where an occurrence may lie, not what it covers', path: `${path}/${role}/includes` });
        }
      }
      return problems;
    }
    case 'unknown':
      return [];
    default:
      return [{ code: 'invalid-extent', message: `Unknown extent kind: ${String(value.kind)}`, path: `${path}/kind` }];
  }
}

export function isTemporalPosition(value: unknown): value is TemporalPosition {
  return positionProblems(value).length === 0;
}

export function nativeAxis(position: DeterminatePosition): Axis {
  return position.kind === 'calendar' ? 'day' : position.kind === 'local' ? 'civil-ms' : 'absolute-ms';
}

/** Granule size implied by a date-time's written precision: minute, second or fraction. */
function clockGranule(value: string): number {
  const fraction = /\.(\d{1,3})/.exec(value)?.[1];
  if (fraction) return 10 ** (3 - fraction.length);
  return /T\d{2}:\d{2}:\d{2}/.test(value) ? 1000 : 60_000;
}

/** Inclusive range of granules (days or milliseconds) a determinate position may denote. */
export function granuleRange(position: DeterminatePosition): { lo: number; hi: number } {
  if (position.kind === 'calendar') {
    const [, yearText, monthText, dayText] = calendarPattern.exec(position.value)!;
    const year = Number(yearText);
    const month = monthText === undefined ? undefined : Number(monthText);
    const day = dayText === undefined ? undefined : Number(dayText);
    if (day !== undefined) {
      const n = epochDay(year, month!, day);
      return { lo: n, hi: n };
    }
    if (month === undefined) return { lo: epochDay(year, 1, 1), hi: epochDay(year, 12, 31) };
    return { lo: epochDay(year, month, 1), hi: epochDay(year, month, daysInMonth(year, month)) };
  }
  const granule = clockGranule(position.value);
  const ms = (position.kind === 'instant' ? parseInstant(position.value) : parseLocalDateTime(position.value))!;
  return { lo: ms, hi: ms + granule - 1 };
}

/**
 * Granule range of a determinate position on `axis`. A calendar day on a
 * millisecond axis covers the whole day. Instants are not converted here.
 */
export function onAxis(position: DeterminatePosition, axis: Axis): { lo: number; hi: number } {
  const range = granuleRange(position);
  if (position.kind === 'calendar' && axis !== 'day') return { lo: range.lo * MS_PER_DAY, hi: range.hi * MS_PER_DAY + MS_PER_DAY - 1 };
  return range;
}

/**
 * The whole of a calendar period as an exact half-open interval: `2006` →
 * [2006-01-01, 2007-01-01). With `through`, the whole of a range of periods, both
 * included: `wholePeriod('2012', '2015')` → [2012-01-01, 2016-01-01), and
 * `wholePeriod('2012-03', '2012-05')` → [2012-03-01, 2012-06-01). Use it when a
 * period itself is meant (a selected year, a question about "2012 through 2015"),
 * not "some unknown day within it". It asserts alignment to the periods' edges, so
 * it is an explicit choice by the caller, never applied implicitly (SPEC §14.7).
 */
export function wholePeriod(value: CalendarPosition | string, through?: CalendarPosition | string): TemporalExtent {
  const granules = (v: CalendarPosition | string) => {
    const position = typeof v === 'string' ? calendar(v) : v;
    const problem = positionProblems(position)[0];
    if (problem) throw new TemporalError(problem.code, problem.message);
    return granuleRange(position);
  };
  const { lo } = granules(value);
  const { hi } = through === undefined ? granules(value) : granules(through);
  if (hi < lo) throw new TemporalError('invalid-interval', 'A whole period runs from its first calendar position through its last, not backwards');
  const day = (n: number): CalendarPosition => ({ kind: 'calendar', value: formatEpochDay(n) });
  return {
    kind: 'interval',
    start: { kind: 'bounded', position: day(lo), inclusive: true },
    end: hi + 1 > LAST_DAY ? { kind: 'bounded', position: day(hi), inclusive: true } : { kind: 'bounded', position: day(hi + 1), inclusive: false },
  };
}
