/**
 * The internal date/time implementation boundary. Not part of the public API.
 *
 * pertempora is not a date/time library. Calendar validation, month lengths,
 * leap years, date-time parsing, time zones and formatting are delegated to the
 * Temporal API. Everything that crosses this boundary is a number or a string:
 * no Temporal object leaves this module. Switching to native Temporal (or any
 * other conforming implementation) changes this file only, after the
 * conformance suite passes against it.
 *
 * One implementation everywhere: the polyfill is imported through its
 * unconditional entry. No global is installed and no native fallback is
 * loaded, so Node.js, browsers and WebViews run the same tested code.
 *
 * pertempora's reasoning works on integer granules (epoch days, epoch or civil
 * milliseconds): Temporal normalizes at the edges, and comparisons are
 * numeric. The epoch-day formula below is the one computation kept local,
 * because it sits on the reasoning hot path.
 */
import { Temporal } from 'temporal-polyfill/implementation';
import type { LeapDayRule } from './types/age.ts';

export const MS_PER_DAY = 86_400_000;

/** The calendar profile supported by this implementation (SPEC §5.5). */
export const MIN_YEAR = -271_820;

export const MAX_YEAR = 275_759;

/** Days since 1970-01-01 for a valid ISO calendar date (H. Hinnant's days-from-civil). */
export function epochDay(year: number, month: number, day: number): number {
  const y = year - Number(month <= 2);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  return era * 146_097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719_468;
}

export const FIRST_DAY = epochDay(MIN_YEAR, 1, 1);

export const LAST_DAY = epochDay(MAX_YEAR, 12, 31);
export const FIRST_MILLISECOND = FIRST_DAY * MS_PER_DAY;
export const LAST_MILLISECOND = (LAST_DAY + 1) * MS_PER_DAY - 1;
export const CALENDAR_RANGE = '-271820 through +275759';

const epoch = Temporal.PlainDate.from({ year: 1970, month: 1, day: 1 });

/**
 * Results of pure calendar functions, kept so the same date is not rebuilt through Temporal on every
 * evaluation. Each key always gives the same value, so a cached result is exactly the computed one.
 * Bounded: a cache that grows past its limit is cleared.
 */
function memo<K, V>(limit: number, compute: (key: K) => V): (key: K) => V {
  const cache = new Map<K, V>();
  return key => {
    let value = cache.get(key);
    if (value === undefined && !cache.has(key)) {
      if (cache.size >= limit) cache.clear();
      cache.set(key, value = compute(key));
    }
    return value as V;
  };
}

const validDate = memo(100_000, (key: number) => {
  const year = Math.floor(key / 10_000), month = Math.floor(key / 100) % 100, day = key % 100;
  try {
    Temporal.PlainDate.from({ year, month, day }, { overflow: 'reject' });
    return true;
  } catch {
    return false;
  }
});
const monthLength = memo(200_000, (key: number) => Temporal.PlainYearMonth.from({ year: Math.floor(key / 100), month: key % 100 }).daysInMonth);
const dayText = memo(100_000, (day: number) => epoch.add({ days: day }).toString());
const dayParts = memo(100_000, (day: number) => { const d = epoch.add({ days: day }); return { year: d.year, month: d.month, day: d.day }; });

const dateOf = (day: number) => epoch.add({ days: day });

export function isValidDate(year: number, month: number, day: number): boolean {
  // Only integer components fit the key; anything else is checked directly.
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || year < 0 || month < 0 || month > 99 || day < 0 || day > 99) {
    try {
      Temporal.PlainDate.from({ year, month, day }, { overflow: 'reject' });
      return true;
    } catch {
      return false;
    }
  }
  return validDate(year * 10_000 + month * 100 + day);
}

export function daysInMonth(year: number, month: number): number {
  return Number.isInteger(year) && Number.isInteger(month) && year >= 0 && month >= 1 && month <= 12
    ? monthLength(year * 100 + month) : Temporal.PlainYearMonth.from({ year, month }).daysInMonth;
}

/** `YYYY-MM-DD` for an epoch day within the calendar profile. */
export function formatEpochDay(day: number): string {
  if (day < FIRST_DAY || day > LAST_DAY) throw new RangeError(`Day ${day} is outside the calendar profile (${CALENDAR_RANGE})`);
  return Number.isInteger(day) ? dayText(day) : dateOf(day).toString();
}

/** Civil (zone-free) milliseconds of a local date-time string, or undefined when it names no such date-time. */
export function parseLocalDateTime(value: string): number | undefined {
  try {
    const t = Temporal.PlainDateTime.from(value, { overflow: 'reject' });
    return epochDay(t.year, t.month, t.day) * MS_PER_DAY + ((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond;
  } catch {
    return undefined;
  }
}

/** Epoch milliseconds of an instant string with an offset, or undefined when invalid. */
export function parseInstant(value: string): number | undefined {
  try {
    return Temporal.Instant.from(value).epochMilliseconds;
  } catch {
    return undefined;
  }
}

/** ISO instant with millisecond precision and an expanded year when needed. */
export function formatInstant(epochMilliseconds: number): string {
  return Temporal.Instant.fromEpochMilliseconds(epochMilliseconds).toString({ fractionalSecondDigits: 3 });
}

/** `YYYY-MM-DDTHH:MM:SS.sss` for a millisecond on the civil axis. */
export function formatCivilMilliseconds(ms: number): string {
  const day = Math.floor(ms / MS_PER_DAY);
  const time = Temporal.PlainTime.from({ hour: 0 }).add({ milliseconds: ms - day * MS_PER_DAY });
  return dateOf(day).toPlainDateTime(time).toString({ fractionalSecondDigits: 3 });
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  try {
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(value);
    return true;
  } catch {
    return false;
  }
}

/** Civil milliseconds at which an instant is observed in an IANA time zone. */
export function civilMillisecondsInZone(epochMilliseconds: number, timeZone: string): number {
  const t = Temporal.Instant.fromEpochMilliseconds(epochMilliseconds).toZonedDateTimeISO(timeZone);
  return epochDay(t.year, t.month, t.day) * MS_PER_DAY + ((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond;
}

/**
 * Completed years from one epoch day to a later one: the number of
 * anniversaries reached, under an explicit leap-day convention. The convention
 * is pertempora's (an age convention), not inferred from a date-difference
 * algorithm whose February 29 behavior has differed between implementations.
 */
export function completedYears(fromDay: number, toDay: number, leapDay: LeapDayRule): number {
  const from = Number.isInteger(fromDay) ? dayParts(fromDay) : dateOf(fromDay);
  const to = Number.isInteger(toDay) ? dayParts(toDay) : dateOf(toDay);
  let anniversary: number;
  if (from.month === 2 && from.day === 29 && daysInMonth(to.year, 2) !== 29) {
    anniversary = leapDay === 'march-1' ? epochDay(to.year, 3, 1) : epochDay(to.year, 2, 28);
  } else anniversary = epochDay(to.year, from.month, from.day);
  return to.year - from.year - Number(anniversary > toDay);
}

const calendarDurationPattern = /^P(?=\d)(?:\d+Y)?(?:\d+M)?(?:\d+W)?(?:\d+D)?$/;

/** Whether a string is an ISO 8601 calendar duration: non-negative integer years, months, weeks and days only. */
export function isCalendarDuration(value: unknown): value is string {
  if (typeof value !== 'string' || !calendarDurationPattern.test(value)) return false;
  try {
    Temporal.Duration.from(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Epoch day `day` moved by a calendar duration (sign +1 adds, −1 subtracts),
 * using ISO 8601 calendar arithmetic. A day missing from the target month
 * resolves to that month's last day (Temporal's "constrain").
 */
export function shiftEpochDay(day: number, duration: string, sign: 1 | -1): number {
  const date = dateOf(day);
  const moved = sign === 1 ? date.add(duration) : date.subtract(duration);
  return epochDay(moved.year, moved.month, moved.day);
}

/** Civil milliseconds moved by a calendar duration, with the same month-end rule. */
export function shiftCivilMilliseconds(ms: number, duration: string, sign: 1 | -1): number {
  const day = Math.floor(ms / MS_PER_DAY);
  return shiftEpochDay(day, duration, sign) * MS_PER_DAY + (ms - day * MS_PER_DAY);
}

/**
 * Shortest and longest length in days of a calendar duration over every
 * possible start date. Months are 28–31 days and years 365–366, so the range
 * is exact only over all anchors; the Gregorian cycle repeats every 400 years.
 * Days 1–28 of a month give identical lengths, so only days 1 and 29–31 need
 * to be tried as anchors.
 */
const durationRanges = new Map<string, { min: number; max: number }>();

export function calendarDurationDays(duration: string): { min: number; max: number } {
  const cached = durationRanges.get(duration);
  if (cached) return cached;
  let min = Infinity;
  let max = -Infinity;
  for (let year = 2000; year < 2400; year++) {
    for (let month = 1; month <= 12; month++) {
      for (const day of [1, 29, 30, 31]) {
        if (day > 28 && day > daysInMonth(year, month)) continue;
        const start = Temporal.PlainDate.from({ year, month, day });
        const length = start.until(start.add(duration), { largestUnit: 'days' }).days;
        if (length < min) min = length;
        if (length > max) max = length;
      }
    }
  }
  const range = { min, max };
  durationRanges.set(duration, range);
  return range;
}
