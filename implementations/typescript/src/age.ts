/**
 * Calendar age (SPEC §14.6).
 */
import { completedYears } from './civil.ts';

import { derive } from './records.ts';
import { granuleRange, positionProblems } from './time.ts';
import { bounds } from './reasoning.ts';
import { TemporalError } from './errors.ts';
import type { CalendarAge, LeapDayRule } from './types/age.ts';
import type { Truth } from './types/reasoning.ts';
import type { Derived } from './types/records.ts';
import type { CalendarPosition, TemporalPosition } from './types/time.ts';

function dayRange(position: TemporalPosition): { lo: number; hi: number } | undefined {
  if (position.kind === 'calendar') return granuleRange(position);
  if (position.kind === 'approximate' && position.tolerance && position.position.kind === 'calendar') {
    const { earliest, latest } = bounds(position);
    if (earliest.kind !== 'known' || latest.kind !== 'known') return undefined;
    return { lo: granuleRange(earliest.position as CalendarPosition).lo, hi: granuleRange(latest.position as CalendarPosition).hi };
  }
  if (position.kind === 'between' && position.earliest.kind === 'calendar' && position.latest.kind === 'calendar') {
    return { lo: granuleRange(position.earliest).lo, hi: granuleRange(position.latest).hi };
  }
  return undefined;
}

/**
 * Completed calendar years from `origin` to `at`, as bounds over every
 * admissible interpretation of two calendar positions. The origin's own day
 * counts as begun. Requires an explicit leap-day rule because conventions differ.
 *
 * A computed age is derived information: a future age does not establish
 * survival, and nothing here is stored as an observation.
 */
export function calendarAge(origin: TemporalPosition, at: TemporalPosition, options: { leapDay: LeapDayRule }): Derived<CalendarAge> {
  for (const [position, path] of [[origin, '/origin'], [at, '/at']] as const) {
    const problem = positionProblems(position, path)[0];
    if (problem) throw new TemporalError(problem.code, problem.message, problem.path);
  }
  const assumptions = [`February 29 anniversaries fall on ${options.leapDay === 'march-1' ? 'March 1' : 'February 28'} in common years`];
  const b = dayRange(origin);
  const a = dayRange(at);
  if (!b || !a) {
    return derive({ begun: 'indeterminate' }, { operation: 'calendar-age', inputs: [], assumptions: [...assumptions, 'Calendar age needs calendar dates with established bounds'] });
  }
  const begun: Truth = a.lo >= b.hi ? 'definite' : a.hi < b.lo ? 'impossible' : 'possible';
  const value: CalendarAge = { begun };
  if (begun !== 'impossible') {
    value.minimum = a.lo >= b.hi ? completedYears(b.hi, a.lo, options.leapDay) : 0;
    value.maximum = completedYears(b.lo, a.hi, options.leapDay);
  }
  return derive(value, { operation: 'calendar-age', inputs: [], assumptions: [...assumptions, 'Does not establish that the subject still existed at the reference date'], context: { leapDay: options.leapDay } });
}
