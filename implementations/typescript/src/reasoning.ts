/**
 * Temporal operations with four-valued results (SPEC §14).
 *
 * Admissible interpretations
 * --------------------------
 * Every determinate position denotes one granule (a day for calendar dates, a
 * millisecond for date-times) from an inclusive range. `1986` may be any day of
 * 1986; `1986-09-15` is exactly that day. A `between` position ranges from the
 * first granule of `earliest` to the last granule of `latest`. An `unknown`
 * position may be any finite granule. An `approximate` position has no
 * established bounds, so results that depend on it are `indeterminate`.
 *
 * An interval occupies `[X, Y)` for a start granule X and an exclusive end
 * granule Y chosen from their boundaries' ranges, with X < Y. An unknown start
 * is finite and before Y; an unknown end is finite and after X. An unbounded
 * boundary is −∞ or +∞. A point occupies `[P, P+1)`. A window's occurrence
 * occupies some non-empty sub-range of `[start, end)`.
 *
 * A proposition is `definite` when it holds in every admissible interpretation,
 * `impossible` when it holds in none, `possible` otherwise, and
 * `indeterminate` when the information or supported semantics cannot classify
 * it. These are logical possibilities, not probabilities. Invalid input throws
 * a `TemporalError` instead of producing a result.
 */
import { FIRST_MILLISECOND, LAST_DAY, LAST_MILLISECOND, MS_PER_DAY, shiftCivilMilliseconds, shiftEpochDay, civilMillisecondsInZone, formatCivilMilliseconds, formatEpochDay, formatInstant, isTimeZone } from './civil.ts';
import { TemporalError } from './errors.ts';

import { isPrepared } from './prepared.ts';
import { granuleRange, onAxis, positionProblems, extentProblems, wholePeriod } from './time.ts';
import type { PreparedExtent } from './types/prepared.ts';
import type { Bound, Comparison, DurationResult, DurationUnit, EvaluationContext, IntersectionResult, Normalized, NormalizedEdge, Occupancy, Operand, PeriodMode, Shape, Truth } from './types/reasoning.ts';
import type { Participant } from './types/records.ts';
import type { Axis, Boundary, CalendarPosition, DeterminatePosition, TemporalExtent, TemporalPosition } from './types/time.ts';

export function not(truth: Truth): Truth {
  return truth === 'definite' ? 'impossible' : truth === 'impossible' ? 'definite' : truth;
}

type Tag = 'unknown' | 'unbounded' | undefined;
type Family = { shape: Shape; xlo: number; xhi: number; ylo: number; yhi: number; startTag: Tag; endTag: Tag };
type Frame = { axis: Axis; timeZone?: string };
type Indeterminate = { indeterminate: string };

const isIndeterminate = (value: unknown): value is Indeterminate =>
  !!value && typeof value === 'object' && 'indeterminate' in value;

function positionsOf(extent: TemporalExtent): TemporalPosition[] {
  if (extent.kind === 'point') return [extent.position];
  if (extent.kind === 'unknown') return [];
  return [extent.start, extent.end].flatMap(boundary => boundary.kind === 'bounded' ? [boundary.position]
    : boundary.kind === 'unknown' && boundary.includes ? [boundary.includes] : []);
}

function leaves(position: TemporalPosition): DeterminatePosition[] {
  if (position.kind === 'between') return [position.earliest, position.latest];
  if (position.kind === 'approximate') return [position.position];
  if (position.kind === 'unknown') return [];
  return [position];
}

function chooseFrame(positions: TemporalPosition[], context: EvaluationContext): Frame | Indeterminate {
  if (positions.some(position => position.kind === 'approximate' && !position.tolerance)) {
    return { indeterminate: 'An approximate position without a stated tolerance has no established bounds' };
  }
  const all = positions.flatMap(leaves);
  const hasInstant = all.some(position => position.kind === 'instant');
  const civil = all.filter(position => position.kind !== 'instant');
  if (hasInstant && civil.length) {
    if (context.timeZone !== undefined && !isTimeZone(context.timeZone)) {
      throw new TemporalError('invalid-time-zone', `Unknown time zone: ${context.timeZone}`);
    }
    const zones = new Set(civil.map(position => position.kind === 'local' ? position.timeZone : undefined));
    const shared = zones.size === 1 ? [...zones][0] : undefined;
    const timeZone = context.timeZone ?? shared;
    if (!timeZone) return { indeterminate: 'Comparing an instant with a civil date or local time requires a time zone' };
    for (const position of all) {
      if (position.kind !== 'instant' || !/^[+-]/.test(position.value)) continue;
      const { lo, hi } = granuleRange(position);
      if ((lo < FIRST_MILLISECOND + MS_PER_DAY && civilMillisecondsInZone(lo, timeZone) < FIRST_MILLISECOND)
        || (hi > LAST_MILLISECOND - MS_PER_DAY && civilMillisecondsInZone(hi, timeZone) > LAST_MILLISECOND)) {
        return { indeterminate: 'The time zone places the instant outside the calendar profile' };
      }
    }
    return { axis: 'civil-ms', timeZone };
  }
  if (civil.some(position => position.kind === 'local')) return { axis: 'civil-ms' };
  if (hasInstant) return { axis: 'absolute-ms' };
  return { axis: 'day' };
}

function leafRange(position: DeterminatePosition, frame: Frame): { lo: number; hi: number } {
  if (position.kind === 'instant' && frame.axis === 'civil-ms') {
    const { lo, hi } = granuleRange(position);
    const a = civilMillisecondsInZone(lo, frame.timeZone!);
    const b = civilMillisecondsInZone(hi, frame.timeZone!);
    return { lo: Math.min(a, b), hi: Math.max(a, b) };
  }
  return onAxis(position, frame.axis);
}

function requireValid(problems: { code: string; message: string; path: string }[]) {
  const first = problems[0];
  if (first) throw new TemporalError(first.code, first.message, first.path);
}

function positionRange(position: TemporalPosition, frame: Frame): { lo: number; hi: number } {
  if (position.kind === 'unknown') return { lo: -Infinity, hi: Infinity };
  if (position.kind === 'approximate') {
    // Only reached with a stated tolerance (chooseFrame rules out the rest): widen by it, calendar-relatively.
    const amount = position.tolerance!.amount;
    const inner = position.position;
    if (inner.kind === 'calendar') {
      const days = positionRange(inner, { axis: 'day' });
      const lo = shiftEpochDay(days.lo, amount, -1);
      const hi = shiftEpochDay(days.hi, amount, 1);
      return frame.axis === 'day' ? { lo, hi } : { lo: lo * MS_PER_DAY, hi: hi * MS_PER_DAY + MS_PER_DAY - 1 };
    }
    const range = leafRange(inner, frame);
    return { lo: shiftCivilMilliseconds(range.lo, amount, -1), hi: shiftCivilMilliseconds(range.hi, amount, 1) };
  }
  if (position.kind === 'between') {
    const lo = leafRange(position.earliest, frame).lo;
    const hi = leafRange(position.latest, frame).hi;
    if (lo > hi) throw new TemporalError('between-reversed', 'earliest is after latest');
    return { lo, hi };
  }
  return leafRange(position, frame);
}

function boundaryRange(boundary: Boundary, frame: Frame, role: 'start' | 'end') {
  if (boundary.kind !== 'bounded') return undefined;
  const position = boundary.position;
  const inclusive = boundary.inclusive ?? role === 'start';
  // Start X is the first occupied granule; end Y is the first granule after the extent.
  const shift = role === 'start' ? (inclusive ? 0 : 1) : (inclusive ? 1 : 0);
  // A calendar boundary includes or excludes whole days, even on a millisecond axis.
  if (frame.axis !== 'day' && leaves(position).every(leaf => leaf.kind === 'calendar')) {
    const { lo, hi } = positionRange(position, { axis: 'day' });
    return { lo: (lo + shift) * MS_PER_DAY, hi: (hi + shift) * MS_PER_DAY };
  }
  const { lo, hi } = positionRange(position, frame);
  return { lo: lo + shift, hi: hi + shift };
}

function family(extent: TemporalExtent, frame: Frame): Family {
  if (extent.kind === 'unknown') {
    return { shape: 'unknown', xlo: -Infinity, xhi: Infinity, ylo: -Infinity, yhi: Infinity, startTag: 'unknown', endTag: 'unknown' };
  }
  if (extent.kind === 'point') {
    const position = extent.position;
    const { lo, hi } = positionRange(position, frame);
    const tag: Tag = position.kind === 'unknown' ? 'unknown' : undefined;
    return { shape: 'point', xlo: lo, xhi: hi, ylo: lo + 1, yhi: hi + 1, startTag: tag, endTag: tag };
  }
  const start = boundaryRange(extent.start, frame, 'start');
  const end = boundaryRange(extent.end, frame, 'end');
  // An unresolved superseded end (no records to resolve it against) is an unknown end.
  const tagOf = (b: Boundary): Tag => b.kind === 'bounded' ? undefined : b.kind === 'unbounded' ? 'unbounded' : 'unknown';
  const startTag: Tag = tagOf(extent.start);
  const endTag: Tag = tagOf(extent.end);
  let [xlo, xhi] = start ? [start.lo, start.hi] : startTag === 'unbounded' ? [-Infinity, -Infinity] : [-Infinity, NaN];
  let [ylo, yhi] = end ? [end.lo, end.hi] : endTag === 'unbounded' ? [Infinity, Infinity] : [NaN, Infinity];
  if (Number.isNaN(xhi)) xhi = yhi - 1;
  if (Number.isNaN(ylo)) ylo = xlo + 1;
  // A position the extent is known to include (on an unknown boundary): X ≤ P < Y.
  for (const boundary of [extent.start, extent.end]) {
    if (boundary.kind !== 'unknown' || !boundary.includes) continue;
    const included = positionRange(boundary.includes, frame);
    xhi = Math.min(xhi, included.hi);
    ylo = Math.max(ylo, included.lo + 1);
  }
  // Admissible interpretations satisfy X < Y.
  xhi = Math.min(xhi, yhi - 1);
  ylo = Math.max(ylo, xlo + 1);
  if (!(xlo <= xhi && ylo <= yhi && xlo < yhi)) {
    // SPEC §14.3: an extent whose end can at most meet its start is empty (zero length), not reversed.
    if (yhi === xlo) throw emptyExtentError(extent.kind);
    throw new TemporalError('invalid-interval', `The ${extent.kind} ends before it starts`);
  }
  return { shape: extent.kind, xlo, xhi, ylo, yhi, startTag, endTag };
}

type Minimal = { solid: [number, number] } | { granules: [number, number] };

/** Smallest admissible occupancies: every interpretation contains one of them. */
function minimal(f: Family): Minimal {
  let g: [number, number];
  if (f.shape === 'interval') {
    if (f.xhi < f.ylo) return { solid: [f.xhi, f.ylo] };
    g = [Math.max(f.xlo, f.ylo - 1), Math.min(f.xhi, f.yhi - 1)];
  } else if (f.shape === 'point') g = [f.xlo, f.xhi];
  else g = [f.xlo, f.yhi - 1];
  return g[0] === g[1] ? { solid: [g[0], g[0] + 1] } : { granules: g };
}

function intersectsFamilies(a: Family, b: Family): Truth {
  if (Math.max(a.xlo, b.xlo) >= Math.min(a.yhi, b.yhi)) return 'impossible';
  const ma = minimal(a);
  const mb = minimal(b);
  let definite = false;
  if ('solid' in ma && 'solid' in mb) definite = Math.max(ma.solid[0], mb.solid[0]) < Math.min(ma.solid[1], mb.solid[1]);
  else if ('solid' in ma && 'granules' in mb) definite = ma.solid[0] <= mb.granules[0] && mb.granules[1] + 1 <= ma.solid[1];
  else if ('granules' in ma && 'solid' in mb) definite = mb.solid[0] <= ma.granules[0] && ma.granules[1] + 1 <= mb.solid[1];
  return definite ? 'definite' : 'possible';
}

// Normalized forms of prepared extents, per frame. Private: never reachable from the handle.
const preparedFamilies = new WeakMap<PreparedExtent, Map<string, Family>>();

const sameContext = (a: EvaluationContext, b: EvaluationContext) => (a.timeZone ?? undefined) === (b.timeZone ?? undefined);

/**
 * The context an operation evaluates in: the explicit argument when given,
 * otherwise the context captured by prepared operands. Contexts that disagree
 * are reported, never reconciled.
 */
function effectiveContext(inputs: readonly Operand[], context: EvaluationContext | undefined): EvaluationContext {
  let effective = context;
  for (const input of inputs) {
    if (!isPrepared(input)) continue;
    if (effective === undefined) effective = input.context;
    else if (!sameContext(effective, input.context)) {
      throw new TemporalError('context-mismatch', 'Operands were prepared under a different evaluation context');
    }
  }
  return effective ?? {};
}

type Analysis = { frame: Frame; families: Family[]; extents: TemporalExtent[] };

/** Validates unprepared operands, chooses a shared frame and normalizes each operand on it. */
function analyze(inputs: readonly Operand[], context: EvaluationContext | undefined): Analysis | Indeterminate {
  const effective = effectiveContext(inputs, context);
  const extents = inputs.map(input => isPrepared(input) ? input.extent : input);
  inputs.forEach((input, index) => {
    if (!isPrepared(input)) requireValid(extentProblems(input, `/${index}`));
  });
  const frame = chooseFrame(extents.flatMap(positionsOf), effective);
  if (isIndeterminate(frame)) return frame;
  const key = `${frame.axis}|${frame.timeZone ?? ''}`;
  const families = inputs.map((input, index) => {
    if (!isPrepared(input)) return family(extents[index]!, frame);
    let byFrame = preparedFamilies.get(input);
    if (!byFrame) preparedFamilies.set(input, byFrame = new Map());
    let cached = byFrame.get(key);
    if (!cached) byFrame.set(key, cached = family(input.extent, frame));
    return cached;
  });
  return { frame, families, extents };
}

// An unknown position and an unknown extent have the same bounds.
const asOperand = (value: Operand | TemporalPosition): Operand =>
  isPrepared(value) || value.kind === 'point' || value.kind === 'interval' || value.kind === 'window' || value.kind === 'unknown'
    ? value as Operand : { kind: 'point', position: value };

/** A zero-length extent: invalid as data (`invalid-interval`), but marked so comparisons can treat it as empty. */
const EMPTY = Symbol('empty extent');
function emptyExtentError(kind: string): TemporalError {
  return Object.assign(new TemporalError('invalid-interval', `The ${kind} is empty: it ends where it starts`), { [EMPTY]: true });
}

/**
 * SPEC §14.3: whether an operand is definitely empty (zero length: its end at most meets its start). Such an
 * extent is invalid as data, but comparisons treat it as the empty set. A reversed extent (ending before it
 * starts) is a data error and still throws.
 */
function definitelyEmpty(operand: Operand, context: EvaluationContext | undefined): boolean {
  if (isPrepared(operand) || (operand.kind !== 'interval' && operand.kind !== 'window')) return false;
  try {
    analyze([operand], context);
    return false;
  } catch (error) {
    return error instanceof TemporalError && (error as unknown as Record<symbol, unknown>)[EMPTY] === true;
  }
}

/** Whether two extents share at least one moment. Symmetric. The empty extent shares none. */
export function intersects(a: Operand, b: Operand, context?: EvaluationContext): Truth {
  let analysis: ReturnType<typeof analyze>;
  try {
    analysis = analyze([a, b], context);
  } catch (error) {
    if (definitelyEmpty(a, context) || definitelyEmpty(b, context)) return 'impossible';
    throw error;
  }
  if (isIndeterminate(analysis)) return 'indeterminate';
  return intersectsFamilies(analysis.families[0]!, analysis.families[1]!);
}

/**
 * Whether `extent` includes the moment denoted by `position`. For a window,
 * whether the occurrence took place at that moment.
 */
export function contains(extent: Operand, position: TemporalPosition | PreparedExtent, context?: EvaluationContext): Truth {
  return intersects(extent, asOperand(position), context);
}

const asPeriod = (period: Operand | CalendarPosition | string): Operand =>
  typeof period === 'string' || (!isPrepared(period) && period.kind === 'calendar') ? wholePeriod(period as CalendarPosition | string) : period as Operand;

/**
 * Overlaps: whether the extent includes some moment of a period. A calendar
 * position or string is taken as its whole period (`2006` → the year 2006).
 */
export function overlaps(extent: Operand, period: Operand | CalendarPosition | string, context?: EvaluationContext): Truth {
  return intersects(extent, asPeriod(period), context);
}

/**
 * Covers: whether the extent includes every moment of a period. A calendar
 * position or string is taken as its whole period.
 */
export function covers(extent: Operand, period: Operand | CalendarPosition | string, context?: EvaluationContext): Truth {
  return within(asPeriod(period), extent, context);
}

/** Compares two positions at their common granule. `before` means `a` precedes `b`. */
export function compare(a: TemporalPosition, b: TemporalPosition, context: EvaluationContext = {}): Comparison {
  requireValid(positionProblems(a, '/0'));
  requireValid(positionProblems(b, '/1'));
  const frame = chooseFrame([a, b], context);
  if (isIndeterminate(frame)) return { before: 'indeterminate', equal: 'indeterminate', after: 'indeterminate' };
  const x = positionRange(a, frame);
  const y = positionRange(b, frame);
  const precedes = (p: typeof x, q: typeof x): Truth => p.hi < q.lo ? 'definite' : p.lo >= q.hi ? 'impossible' : 'possible';
  const disjoint = x.hi < y.lo || y.hi < x.lo;
  const same = x.lo === x.hi && y.lo === y.hi && x.lo === y.lo && Number.isFinite(x.lo);
  return { before: precedes(x, y), equal: disjoint ? 'impossible' : same ? 'definite' : 'possible', after: precedes(y, x) };
}

// ---------------------------------------------------------------------------
// Results expressed as positions and extents

function positionAt(granule: number, axis: Axis): DeterminatePosition {
  if (axis === 'day') return { kind: 'calendar', value: formatEpochDay(granule) };
  if (axis === 'absolute-ms') return { kind: 'instant', value: formatInstant(granule) };
  return { kind: 'local', value: formatCivilMilliseconds(granule) };
}

function positionFor(lo: number, hi: number, axis: Axis): TemporalPosition {
  return lo === hi ? positionAt(lo, axis) : { kind: 'between', earliest: positionAt(lo, axis), latest: positionAt(hi, axis) };
}

/** Boundary whose granule lies in [lo, hi]. An infinite range stays unbounded only if both ends are infinite. */
function boundaryFor(lo: number, hi: number, axis: Axis, role: 'start' | 'end'): Boundary {
  if (role === 'start' && lo === -Infinity) return { kind: hi === -Infinity ? 'unbounded' : 'unknown' };
  if (role === 'end' && hi === Infinity) return { kind: lo === Infinity ? 'unbounded' : 'unknown' };
  if (role === 'end' && hi === lastGranule(axis) + 1) {
    return { kind: 'bounded', position: positionFor(lo - 1, hi - 1, axis), inclusive: true };
  }
  return { kind: 'bounded', position: positionFor(lo, hi, axis), inclusive: role === 'start' };
}

const lastGranule = (axis: Axis) => axis === 'day' ? LAST_DAY : LAST_MILLISECOND;

function exactBoundary(granule: number, axis: Axis, role: 'start' | 'end', tag: Tag): Boundary {
  if (!Number.isFinite(granule)) return { kind: tag ?? 'unknown' };
  if (role === 'end' && granule === lastGranule(axis) + 1) {
    return { kind: 'bounded', position: positionAt(granule - 1, axis), inclusive: true };
  }
  return { kind: 'bounded', position: positionAt(granule, axis), inclusive: role === 'start' };
}

/** Shared temporal extent of two extents. Symmetric. */
export function intersection(a: Operand, b: Operand, context?: EvaluationContext): IntersectionResult {
  const analysis = analyze([a, b], context);
  if (isIndeterminate(analysis)) return { truth: 'indeterminate', extent: null, definite: null };
  const [fa, fb] = analysis.families as [Family, Family];
  const truth = intersectsFamilies(fa, fb);
  if (truth === 'impossible') return { truth, extent: null, definite: null };
  const axis = analysis.frame.axis;
  const startTag: Tag = fa.startTag === 'unbounded' && fb.startTag === 'unbounded' ? 'unbounded' : 'unknown';
  const endTag: Tag = fa.endTag === 'unbounded' && fb.endTag === 'unbounded' ? 'unbounded' : 'unknown';
  if (fa.shape !== 'interval' || fb.shape !== 'interval') {
    // Something shared, if anything, lies within the overlap of the envelopes.
    return {
      truth, definite: null, extent: {
        kind: 'window',
        start: exactBoundary(Math.max(fa.xlo, fb.xlo), axis, 'start', startTag),
        end: exactBoundary(Math.min(fa.yhi, fb.yhi), axis, 'end', endTag),
      },
    };
  }
  const extent: TemporalExtent = {
    kind: 'interval',
    start: boundaryFor(Math.max(fa.xlo, fb.xlo), Math.max(fa.xhi, fb.xhi), axis, 'start'),
    end: boundaryFor(Math.min(fa.ylo, fb.ylo), Math.min(fa.yhi, fb.yhi), axis, 'end'),
  };
  // Interval cores [xhi, ylo) are occupied in every interpretation; only unbounded edges are infinite.
  const lo = Math.max(fa.xhi, fb.xhi);
  const hi = Math.min(fa.ylo, fb.ylo);
  const definite: TemporalExtent | null = lo < hi
    ? { kind: 'interval', start: exactBoundary(lo, axis, 'start', 'unbounded'), end: exactBoundary(hi, axis, 'end', 'unbounded') }
    : null;
  // An unknown edge of the shared extent still includes every moment shared in all interpretations.
  if (lo < hi && extent.kind === 'interval') {
    if (extent.start.kind === 'unknown' && Number.isFinite(lo)) extent.start = { kind: 'unknown', includes: positionAt(lo, axis) };
    if (extent.end.kind === 'unknown' && Number.isFinite(hi)) extent.end = { kind: 'unknown', includes: positionAt(hi - 1, axis) };
  }
  return { truth, extent, definite };
}

/**
 * Duration bounds of an interval in whole granules. A point, a possible
 * occurrence window and an unknown extent do not establish a duration.
 */
export function duration(value: Operand, context?: EvaluationContext): DurationResult {
  const extent = isPrepared(value) ? value.extent : value;
  if (!isPrepared(value)) requireValid(extentProblems(extent));
  if (extent.kind === 'window') return { kind: 'not-a-duration', reason: 'A possible occurrence window is not a duration' };
  if (extent.kind === 'point') return { kind: 'not-a-duration', reason: 'A point does not establish a duration' };
  if (extent.kind === 'unknown') return { kind: 'not-a-duration', reason: 'The temporal extent is unknown' };
  const analysis = analyze([value], context);
  if (isIndeterminate(analysis)) return { kind: 'indeterminate', reason: analysis.indeterminate };
  const f = analysis.families[0]!;
  const unit: DurationUnit = analysis.frame.axis === 'day' ? 'day' : 'millisecond';
  if (f.startTag === 'unbounded' || f.endTag === 'unbounded') return { kind: 'duration', unit, minimum: 'unbounded', maximum: 'unbounded' };
  const rawMinimum = f.ylo - f.xhi;
  const minimum = Number.isFinite(rawMinimum) && rawMinimum > 1 ? rawMinimum : 1;
  const rawMaximum = f.yhi - f.xlo;
  if (!Number.isSafeInteger(minimum) || (Number.isFinite(rawMaximum) && !Number.isSafeInteger(rawMaximum))) {
    return { kind: 'indeterminate', reason: 'The duration exceeds the supported range of exact millisecond counts' };
  }
  return { kind: 'duration', unit, minimum, maximum: Number.isFinite(rawMaximum) ? rawMaximum : 'unknown' };
}

/**
 * Known temporal bounds: the earliest and latest granule a position or extent
 * can occupy. `1986` → 1986-01-01 … 1986-12-31.
 */
export function bounds(value: TemporalPosition | Operand, context?: EvaluationContext): { earliest: Bound; latest: Bound } {
  const analysis = analyze([asOperand(value)], context);
  if (isIndeterminate(analysis)) {
    const bound: Bound = { kind: 'indeterminate', reason: analysis.indeterminate };
    return { earliest: bound, latest: bound };
  }
  const f = analysis.families[0]!;
  const edge = (granule: number, tag: Tag): Bound => Number.isFinite(granule)
    ? { kind: 'known', position: positionAt(granule, analysis.frame.axis) } : { kind: tag ?? 'unknown' };
  return { earliest: edge(f.xlo, f.startTag), latest: edge(f.yhi - 1, f.endTag) };
}

/** Internal: the computational form of an extent (used by series evaluation). */
export function normalize(value: Operand | TemporalPosition, context?: EvaluationContext): Normalized {
  const analysis = analyze([asOperand(value)], context);
  if (isIndeterminate(analysis)) return { kind: 'indeterminate', reason: analysis.indeterminate };
  const f = analysis.families[0]!;
  const edge = (lo: number, hi: number, tag: Tag): NormalizedEdge => tag ? { kind: tag }
    : lo === hi ? { kind: 'exact', granule: lo } : { kind: 'range', earliest: lo, latest: hi };
  const start = edge(f.xlo, f.xhi, f.startTag);
  const end = edge(f.ylo, f.yhi, f.endTag);
  const exact = [start, end].every(e => e.kind === 'exact' || e.kind === 'unbounded') && f.shape !== 'window';
  return { kind: 'normalized', shape: f.shape, axis: analysis.frame.axis, start, end, exact };
}

/**
 * Whether every moment of `inner` lies within `outer` (Allen's during, starts,
 * finishes or equals). For a window `outer`, only its envelope is known, so
 * containment is at most possible unless the window is a single granule.
 */
export function within(inner: Operand, outer: Operand, context?: EvaluationContext): Truth {
  let analysis: ReturnType<typeof analyze>;
  try {
    analysis = analyze([inner, outer], context);
  } catch (error) {
    // The empty extent lies within anything; nothing non-empty lies within it.
    if (definitelyEmpty(inner, context)) return 'definite';
    if (definitelyEmpty(outer, context)) return 'impossible';
    throw error;
  }
  if (isIndeterminate(analysis)) return 'indeterminate';
  const [a, b] = analysis.families as [Family, Family];
  const ma = minimal(a);
  const mb = minimal(b);
  if ('solid' in mb && mb.solid[0] <= a.xlo && a.yhi <= mb.solid[1]) return 'definite';
  const [lo, hi] = [b.xlo, b.yhi];
  let feasible: boolean;
  if (b.shape === 'point') {
    // A point occupies a single granule: only a single-granule inner extent can fit.
    feasible = 'solid' in ma ? ma.solid[1] - ma.solid[0] === 1 && b.xlo <= ma.solid[0] && ma.solid[0] <= b.xhi
      : ma.granules[0] <= b.xhi && b.xlo <= ma.granules[1];
  } else {
    feasible = 'solid' in ma ? lo <= ma.solid[0] && ma.solid[1] <= hi : ma.granules[0] < hi && lo <= ma.granules[1];
  }
  return feasible ? 'possible' : 'impossible';
}

type Span = [number, number];

function mergeSpans(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const [lo, hi] of spans.sort(([a], [b]) => a - b)) {
    const last = merged.at(-1);
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else merged.push([lo, hi]);
  }
  return merged;
}

function canCoverSolid([start, end]: Span, families: Family[]): boolean {
  const spans = mergeSpans(families.filter(family => family.shape !== 'point').map(family => [family.xlo, family.yhi]));
  const points = families.filter(family => family.shape === 'point').sort((a, b) => a.xhi - b.xhi);
  let next = start;
  for (const [lo, hi] of [...spans, [end, end] as Span]) {
    if (hi <= next && lo < end) continue;
    const gapEnd = Math.min(lo, end);
    if (gapEnd - next > points.length) return false;
    while (next < gapEnd) {
      // Assign the point whose possible range expires first. Swapping it with any
      // other eligible point leaves at least as many options for later granules.
      const match = points.findIndex(point => point.xlo <= next && next <= point.xhi);
      if (match < 0) return false;
      points.splice(match, 1);
      next++;
    }
    next = Math.max(next, hi);
    if (next >= end) return true;
  }
  return false;
}

/**
 * Whether something with the given validity holds at `position`, across one
 * or more (possibly discontinuous) extents. An empty validity list means
 * validity was not recorded, so the result is `indeterminate`: absence of
 * recorded information is not evidence of absence.
 *
 * Each extent is evaluated separately. A moment covered only jointly by two
 * extents with uncertain shared boundaries is reported `possible`, never a
 * false `definite`.
 */
export function holdsAt(validity: readonly Operand[], position: TemporalPosition | PreparedExtent, context?: EvaluationContext): Truth {
  if (!validity.length) return 'indeterminate';
  const results = validity.map(extent => contains(extent, position, context));
  if (results.includes('definite')) return 'definite';
  if (results.includes('indeterminate')) return 'indeterminate';
  return results.includes('possible') ? 'possible' : 'impossible';
}

/**
 * Whether something with the given validity holds at some moment, or at every moment, of a period
 * (SPEC §14.7), across one or more extents. A calendar position or string is taken as its whole period.
 * An empty validity list is `indeterminate`, as for `holdsAt`.
 *
 * - `some`: holds at some moment of the period in at least one extent (as `overlaps`, joined by or).
 * - `every`: the union must certainly cover the whole possible period for a definite result.
 *   For possibility it must be able to cover one minimal occupancy of the period.
 */
export function holdsDuring(
  validity: readonly Operand[], period: Operand | CalendarPosition | string, mode: PeriodMode, context?: EvaluationContext,
): Truth {
  if (!validity.length) return 'indeterminate';
  const p = asPeriod(period);
  const rank = (results: Truth[]): Truth => results.includes('definite') ? 'definite' : results.includes('indeterminate') ? 'indeterminate'
    : results.includes('possible') ? 'possible' : 'impossible';
  if (mode === 'some') return rank(validity.map(extent => intersects(extent, p, context)));
  const single = validity.map(extent => within(p, extent, context));
  if (single.includes('definite') || validity.length === 1) return rank(single);
  if (single.includes('indeterminate')) return 'indeterminate';

  const analysis = analyze([p, ...validity], context);
  if (isIndeterminate(analysis)) return 'indeterminate';
  const [target, ...parts] = analysis.families as [Family, ...Family[]];
  const certain = mergeSpans(parts.flatMap(part => {
    const occupancy = minimal(part);
    return 'solid' in occupancy ? [occupancy.solid] : [];
  }));
  if (certain.some(([from, to]) => from <= target.xlo && target.yhi <= to)) return 'definite';

  const smallest = minimal(target);
  const feasible = 'solid' in smallest ? canCoverSolid(smallest.solid, parts)
    : parts.some(part => part.xlo <= smallest.granules[1] && smallest.granules[0] < part.yhi);
  return feasible ? 'possible' : 'impossible';
}

export function occupancies(extents: Operand[], context?: EvaluationContext): Occupancy[] | { indeterminate: string } {
  const analysis = analyze(extents, context);
  if (isIndeterminate(analysis)) return analysis;
  return analysis.families.map(f => ({
    core: f.shape === 'interval' && f.xhi < f.ylo ? [f.xhi, f.ylo] : f.shape === 'point' && f.xlo === f.xhi ? [f.xlo, f.xlo + 1] : null,
    envelope: [f.xlo, f.yhi],
  }));
}

/** Internal (SPEC §14.8): pick the query axis and locate each extent's change points on it. */
export function changePoints(extents: Operand[], context?: EvaluationContext): { axis: Axis; points: number[] } {
  const effective = effectiveContext(extents, context);
  const positions = extents.flatMap(input => positionsOf(isPrepared(input) ? input.extent : input));
  const leavesInExtents = positions.flatMap(leaves);
  const hasInstant = leavesInExtents.some(position => position.kind === 'instant');
  const hasCivil = leavesInExtents.some(position => position.kind !== 'instant');
  const hasLocal = leavesInExtents.some(position => position.kind === 'local');
  const axis: Axis = hasLocal || (hasInstant && hasCivil && effective.timeZone !== undefined) ? 'civil-ms'
    : hasInstant && !hasCivil ? 'absolute-ms' : 'day';
  const probe: TemporalExtent = { kind: 'point', position: positionAt(0, axis) };
  const points = new Set<number>();
  for (const extent of extents) {
    // Match the point operation's pairwise evaluation. An incomparable extent
    // contributes a constant indeterminate result and has no change points.
    const analysis = analyze([extent, probe], effective);
    if (isIndeterminate(analysis)) continue;
    const f = analysis.families[0]!;
    for (const edge of [f.xlo, f.xhi, f.ylo, f.yhi]) {
      if (!Number.isFinite(edge)) continue;
      for (const d of [-1, 0, 1]) points.add(edge + d);
    }
  }
  return { axis, points: [...points].sort((a, b) => a - b) };
}

/** Internal: the position naming a granule on an axis. */
export function granulePosition(granule: number, axis: Axis): DeterminatePosition {
  return positionAt(granule, axis);
}

/** Internal: most half-open ranges sharing a granule. */
export function maximumOverlap(ranges: readonly [number, number][]): number {
  const events = ranges.flatMap(([lo, hi]) => [[lo, 1], [hi, -1]] as [number, number][]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let current = 0;
  let maximum = 0;
  for (const [, delta] of events) maximum = Math.max(maximum, current += delta);
  return maximum;
}

/** Internal: throws a `TemporalError` when an extent admits no interpretation. */
export function assertConsistent(extent: TemporalExtent, context?: EvaluationContext): void {
  analyze([extent], context);
}

/**
 * Whether a record (usually an entity) is involved in a relationship or occurrence at a position.
 * Each of its participant entries counts for its own validity, or the
 * record's validity when it has none. An entity that is not a participant is
 * not involved; unrecorded validity is indeterminate, not absent.
 */
export function involvementAt(
  record: { participants?: Participant[]; validity?: TemporalExtent[]; time?: TemporalExtent },
  recordId: string, position: TemporalPosition, context?: EvaluationContext,
): Truth {
  const entries = (record.participants ?? []).filter(participant => participant.recordId === recordId);
  if (!entries.length) return 'impossible';
  // A participant's own period, else the relationship's validity, else the occurrence's time.
  const fallback = record.validity ?? (record.time ? [record.time] : []);
  // Uncertain participation caps the result at possible; the record's own time is unaffected.
  const results = entries.map(entry => {
    const truth = holdsAt(entry.validity ?? fallback, position, context);
    return entry.certainty === 'uncertain' && truth === 'definite' ? 'possible' : truth;
  });
  if (results.includes('definite')) return 'definite';
  if (results.includes('indeterminate')) return 'indeterminate';
  return results.includes('possible') ? 'possible' : 'impossible';
}

/**
 * Whether a record is involved in a relationship or occurrence at some moment, or at every moment, of a
 * period (SPEC §14.7). Its participant entries together make up its involvement, as for `involvementAt`.
 * Involvement that every moment needs an uncertain entry for is at most possible.
 */
export function involvementDuring(
  record: { participants?: Participant[]; validity?: TemporalExtent[]; time?: TemporalExtent },
  recordId: string, period: Operand | CalendarPosition | string, mode: PeriodMode, context?: EvaluationContext,
): Truth {
  const entries = (record.participants ?? []).filter(participant => participant.recordId === recordId);
  if (!entries.length) return 'impossible';
  const fallback = record.validity ?? (record.time ? [record.time] : []);
  const extentsOf = (list: Participant[]) => list.flatMap(entry => entry.validity ?? fallback);
  const all = holdsDuring(extentsOf(entries), period, mode, context);
  if (all !== 'definite') return all;
  const certain = entries.filter(entry => entry.certainty !== 'uncertain');
  return certain.length && holdsDuring(extentsOf(certain), period, mode, context) === 'definite' ? 'definite' : 'possible';
}
