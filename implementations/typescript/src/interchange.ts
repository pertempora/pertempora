/**
 * Portable interchange (SPEC §16) and conversion-loss reporting.
 *
 * A dataset is plain JSON. Reading and writing never discards content: unknown
 * record kinds, unknown types and unknown fields pass through unchanged.
 */

import { TypeRegistry, isVersion } from './definitions.ts';
import { TemporalError, UnsupportedError } from './errors.ts';

import { calendar, extentProblems, granuleRange, instant, local, positionProblems } from './time.ts';
import { FIRST_DAY, formatEpochDay } from './civil.ts';
import { isPrepared } from './prepared.ts';
import { CLASSIFICATION, TYPE_SCHEME } from './core.ts';
import { precisionOf } from './time.ts';
import type { TypeDefinition } from './types/definitions.ts';
import type { CapabilityLevel } from './types/features.ts';
import type { Conversion, Dataset, ReadDiagnostic, ReadOptions, ReadResult, SemanticLoss } from './types/interchange.ts';
import type { OpaqueRecord, TemporalRecord } from './types/records.ts';
import type { Boundary, DeterminatePosition, TemporalExtent, TemporalPosition } from './types/time.ts';

export const SPECIFICATION_VERSION = '0.0.1';

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Builds a portable dataset. Definitions for the records' types, and for the
 * types their classifications name, are bundled from `registry` so the dataset
 * can be interpreted on its own. `requiredFeatures` lists extension features a
 * reader must interpret; the core defines none.
 */
export function createDataset(
  records: (TemporalRecord | OpaqueRecord)[],
  options: { registry?: TypeRegistry; metadata?: { [key: string]: unknown }; requiredFeatures?: string[] } = {},
): Dataset {
  const refs = records.flatMap(input => {
    const record = input as { type?: unknown; value?: unknown };
    const own = isObject(record.type) && typeof record.type.id === 'string' && typeof record.type.version === 'string'
      ? [{ id: record.type.id, version: record.type.version }] : [];
    const value = record.value;
    if (!isObject(record.type) || record.type.id !== CLASSIFICATION.id || !isObject(value) || value.scheme !== TYPE_SCHEME || typeof value.value !== 'string') return own;
    const id = value.value;
    const versions = typeof value.version === 'string' ? [value.version] : options.registry?.versions(id) ?? [];
    return [...own, ...versions.map(version => ({ id, version }))];
  });
  return {
    specificationVersion: SPECIFICATION_VERSION,
    requiredFeatures: [...(options.requiredFeatures ?? [])],
    typeDefinitions: options.registry?.closure(refs) ?? [],
    records: structuredClone(records),
    metadata: structuredClone(options.metadata ?? {}),
  };
}

function versionParts(version: string) {
  return isVersion(version) ? version.split('.').slice(0, 2).map(Number) : undefined;
}

/**
 * Parses a dataset from JSON text or a value. Content is preserved exactly.
 * Required features the reader cannot interpret are reported, and the content
 * is still returned for preservation; it must not be presented as interpreted.
 * The core defines no features: `options.features` declares the extension
 * features a reader supports.
 */
export function readDataset(input: string | unknown, options: ReadOptions = {}): ReadResult {
  const failed = (diagnostics: ReadDiagnostic[]): ReadResult => ({ dataset: undefined, diagnostics, interpretable: false, evaluable: false });
  const diagnostics: ReadDiagnostic[] = [];
  let value: unknown;
  try {
    value = typeof input === 'string' ? JSON.parse(input) : structuredClone(input);
  } catch (error) {
    return failed([{ severity: 'error', code: 'invalid-json', message: (error as Error).message, path: '' }]);
  }
  if (!isObject(value)) return failed([{ severity: 'error', code: 'invalid-dataset', message: 'A dataset is a JSON object', path: '' }]);
  if (typeof value.specificationVersion !== 'string') {
    diagnostics.push({ severity: 'error', code: 'missing-version', message: 'Datasets declare their specificationVersion', path: '/specificationVersion' });
  } else {
    const ours = versionParts(SPECIFICATION_VERSION)!;
    const theirs = versionParts(value.specificationVersion);
    if (!theirs) diagnostics.push({ severity: 'error', code: 'invalid-version', message: 'specificationVersion is not a version', path: '/specificationVersion' });
    else if (theirs[0] !== ours[0] || theirs[1] !== ours[1]) {
      diagnostics.push({ severity: 'warning', code: 'version-mismatch', message: `Dataset uses specification ${value.specificationVersion}; this implementation supports ${SPECIFICATION_VERSION}`, path: '/specificationVersion' });
    }
  }
  if (!Array.isArray(value.records)) diagnostics.push({ severity: 'error', code: 'invalid-dataset', message: 'records must be an array', path: '/records' });
  if (value.typeDefinitions !== undefined && !Array.isArray(value.typeDefinitions)) {
    diagnostics.push({ severity: 'error', code: 'invalid-dataset', message: 'typeDefinitions must be an array', path: '/typeDefinitions' });
  }
  if (value.metadata !== undefined && !isObject(value.metadata)) {
    diagnostics.push({ severity: 'error', code: 'invalid-dataset', message: 'metadata must be an object', path: '/metadata' });
  }
  if (!Array.isArray(value.requiredFeatures) || !value.requiredFeatures.every(f => typeof f === 'string')) {
    diagnostics.push({ severity: 'error', code: 'invalid-required-features', message: 'requiredFeatures must be an array of feature identifiers', path: '/requiredFeatures' });
  }
  if (diagnostics.some(d => d.severity === 'error')) return failed(diagnostics);
  const levels: { [feature: string]: CapabilityLevel | undefined } = options.features ?? {};
  let interpretable = true;
  let evaluable = true;
  (value.requiredFeatures as string[]).forEach((feature, index) => {
    const level = levels[feature];
    if (level === 'evaluate') return;
    evaluable = false;
    if (level === 'interpret') {
      diagnostics.push({ severity: 'warning', code: 'unevaluable-required-feature', message: `Feature ${feature} can be interpreted but not evaluated; operations depending on it are unsupported`, path: `/requiredFeatures/${index}` });
    } else {
      interpretable = false;
      diagnostics.push({ severity: 'error', code: 'unsupported-required-feature', message: `Feature ${feature} cannot be interpreted; the content is preserved but must not be presented as interpreted`, path: `/requiredFeatures/${index}` });
    }
  });
  const dataset = { ...value, typeDefinitions: value.typeDefinitions ?? [], metadata: value.metadata ?? {} } as Dataset;
  return { dataset, diagnostics, interpretable, evaluable };
}

function assertSerializable(value: unknown, path: string, seen: Set<unknown>): void {
  if (isPrepared(value)) {
    throw new TemporalError('prepared-extent', `A prepared extent at ${path} is an evaluation handle, not interchange data; store its portable extent`, path);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TemporalError('non-finite', `Non-finite number at ${path || '/'} cannot be represented in JSON`, path);
  }
  if (typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') {
    throw new TemporalError('unserializable', `Unsupported ${typeof value} at ${path || '/'}`, path);
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) throw new TemporalError('unserializable', `Circular reference at ${path}`, path);
    seen.add(value);
    for (const [key, child] of Object.entries(value)) assertSerializable(child, `${path}/${key}`, seen);
    seen.delete(value);
  }
}

/** Serializes a dataset as JSON. Rejects values JSON would silently alter (NaN, Infinity, undefined in arrays). */
export function writeDataset(dataset: Dataset, space: number | undefined = 2): string {
  assertSerializable(dataset, '', new Set());
  return JSON.stringify(dataset, null, space);
}

// ---------------------------------------------------------------------------
// EDTF (Library of Congress Extended Date/Time Format) subset

const edtfDate = /^(\d{4}|\d{2}XX|\d{3}X)(?:-(\d{2}|XX)(?:-(\d{2}|XX))?)?$/;

function parseEdtfPosition(text: string, losses: SemanticLoss[], path: string): TemporalPosition {
  if (/^[+\-Y]/.test(text)) {
    throw new UnsupportedError('edtf-out-of-range', `The supported EDTF subset uses four-digit years: ${text}`);
  }
  let body = text;
  let approximate = false;
  let uncertain = false;
  const qualifier = /[~?%]$/.exec(body)?.[0];
  if (qualifier) {
    body = body.slice(0, -1);
    approximate = qualifier === '~' || qualifier === '%';
    uncertain = qualifier === '?' || qualifier === '%';
  }
  if (/[~?%]/.test(body)) throw new UnsupportedError('edtf-component-qualifier', `Component-level qualifiers are not supported: ${text}`);
  if (uncertain) {
    losses.push({ code: 'uncertain-qualifier', message: `"${text}" is marked uncertain (?); the model has no doubt qualifier, so the mark is not represented`, path });
  }
  let position: TemporalPosition;
  if (/T/.test(body)) {
    position = /(Z|[+-]\d{2}:\d{2})$/.test(body) ? instant(body) : local(body);
  } else {
    const match = edtfDate.exec(body);
    if (!match) throw new UnsupportedError('edtf-unsupported', `Unsupported EDTF expression: ${text}`);
    const [, year, month, day] = match as unknown as [string, string, string?, string?];
    if (year.includes('X')) {
      if (month !== undefined) throw new UnsupportedError('edtf-unsupported', `Unspecified years with months are not supported: ${text}`);
      const digits = year.indexOf('X');
      const base = year.slice(0, digits);
      const first = `${base}${'0'.repeat(4 - digits)}`;
      const last = `${base}${'9'.repeat(4 - digits)}`;
      position = { kind: 'between', earliest: calendar(first), latest: calendar(last) };
    } else if (month === 'XX') {
      if (day !== undefined && day !== 'XX') throw new UnsupportedError('edtf-unsupported', `Unsupported EDTF expression: ${text}`);
      position = calendar(year);
      losses.push({ code: 'unspecified-month', message: `"${text}" states the month is unspecified; represented as year precision`, path });
    } else if (day === 'XX') {
      position = calendar(`${year}-${month}`);
      losses.push({ code: 'unspecified-day', message: `"${text}" states the day is unspecified; represented as month precision`, path });
    } else if (month !== undefined && Number(month) > 12) {
      throw new UnsupportedError('edtf-season', `EDTF seasons and sub-year groupings are not supported: ${text}`);
    } else {
      position = calendar([year, month, day].filter(Boolean).join('-'));
    }
  }
  if (approximate) {
    if (position.kind === 'between') {
      losses.push({ code: 'approximate-range', message: `"${text}" is approximate; the range is kept without the approximation`, path });
      return position;
    }
    return { kind: 'approximate', position: position as DeterminatePosition };
  }
  return position;
}

function edtfBoundary(text: string, role: 'start' | 'end', losses: SemanticLoss[]): Boundary {
  if (text === '') return { kind: 'unknown' };
  if (text === '..') return { kind: 'unbounded' };
  const position = parseEdtfPosition(text, losses, `/${role}`);
  // EDTF interval endpoints are inclusive.
  return { kind: 'bounded', position, inclusive: true };
}

/**
 * Converts an EDTF string (levels 0–1 and the `[a..b]` range of level 2) to a
 * temporal extent. `1985/` has an unknown end; `1985/..` an open (unbounded)
 * end. Unsupported expressions throw an `UnsupportedError`; partial support
 * is reported as losses.
 */
export function fromEDTF(text: string): Conversion<TemporalExtent> {
  const losses: SemanticLoss[] = [];
  const trimmed = text.trim();
  if (trimmed.includes('/')) {
    const [start = '', end = '', extra] = trimmed.split('/');
    if (extra !== undefined) throw new UnsupportedError('edtf-unsupported', `Malformed interval: ${text}`);
    return { value: { kind: 'interval', start: edtfBoundary(start, 'start', losses), end: edtfBoundary(end, 'end', losses) }, losses };
  }
  const range = /^\[([^\],]+)\.\.([^\],]+)\]$/.exec(trimmed);
  if (range) {
    const earliest = parseEdtfPosition(range[1]!, losses, '/earliest');
    const latest = parseEdtfPosition(range[2]!, losses, '/latest');
    if (!['calendar', 'local', 'instant'].includes(earliest.kind) || !['calendar', 'local', 'instant'].includes(latest.kind)) {
      throw new UnsupportedError('edtf-unsupported', `Qualified range endpoints are not supported: ${text}`);
    }
    const position: TemporalPosition = { kind: 'between', earliest: earliest as DeterminatePosition, latest: latest as DeterminatePosition };
    const problem = positionProblems(position)[0];
    if (problem) throw new TemporalError(problem.code, problem.message);
    return { value: { kind: 'point', position }, losses };
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) throw new UnsupportedError('edtf-set', `EDTF sets are not supported: ${text}`);
  return { value: { kind: 'point', position: parseEdtfPosition(trimmed, losses, '') }, losses };
}

function edtfDeterminate(position: DeterminatePosition, losses: SemanticLoss[], path: string): string {
  if (/^[+-]/.test(position.value)) {
    throw new UnsupportedError('edtf-out-of-range', `The supported EDTF subset uses four-digit years: ${position.value}`);
  }
  if (position.kind === 'calendar') return position.value;
  let value = position.value;
  if (/T\d{2}:\d{2}(?=$|Z|[+-])/.test(value)) {
    value = value.replace(/(T\d{2}:\d{2})(?=$|Z|[+-])/, '$1:00');
    losses.push({ code: 'precision-increased', message: `EDTF requires seconds; ${position.value} was written with :00, which states second precision`, path });
  }
  if (/\.\d+/.test(value)) {
    value = value.replace(/\.\d+/, '');
    losses.push({ code: 'precision-reduced', message: `EDTF has no fractional seconds; ${position.value} was truncated`, path });
  }
  if (position.kind === 'local' && position.timeZone) {
    losses.push({ code: 'time-zone-dropped', message: `EDTF cannot carry the IANA zone ${position.timeZone}`, path });
  }
  return value;
}

function edtfPosition(position: TemporalPosition, losses: SemanticLoss[], path: string): string {
  switch (position.kind) {
    case 'unknown':
      losses.push({ code: 'unknown-position', message: 'EDTF has no unknown point; written as XXXX (unspecified year)', path });
      return 'XXXX';
    case 'approximate':
      if (position.tolerance) {
        losses.push({ code: 'tolerance-dropped', message: `EDTF has no stated tolerance; ±${position.tolerance.amount} was written as plain approximation (~)`, path });
      }
      return `${edtfDeterminate(position.position, losses, path)}~`;
    case 'between':
      return `[${edtfDeterminate(position.earliest, losses, path)}..${edtfDeterminate(position.latest, losses, path)}]`;
    default:
      return edtfDeterminate(position, losses, path);
  }
}

function edtfEnd(boundary: Boundary, losses: SemanticLoss[]): string {
  if (boundary.kind === 'superseded') {
    losses.push({ code: 'superseded-end-unresolved', message: 'EDTF cannot say that a value holds until superseded; written as an unknown end', path: '/end' });
    return '';
  }
  if (boundary.kind === 'unknown') {
    if (boundary.includes) losses.push({ code: 'boundary-includes-dropped', message: 'EDTF cannot express a position an unknown end is known to include', path: '/end' });
    return '';
  }
  if (boundary.kind === 'unbounded') return '..';
  const position = boundary.position;
  if (boundary.inclusive) return edtfPosition(position, losses, '/end');
  if (position.kind === 'calendar' && precisionOf(position) === 'day') {
    const previous = granuleRange(position).lo - 1;
    if (previous < FIRST_DAY) throw new UnsupportedError('edtf-out-of-range', 'The inclusive end would be outside the calendar profile');
    const previousDay = formatEpochDay(previous);
    return edtfDeterminate({ kind: 'calendar', value: previousDay }, losses, '/end');
  }
  losses.push({ code: 'exclusive-end', message: 'EDTF interval ends are inclusive; an exclusive end at this precision cannot be expressed and was written as inclusive', path: '/end' });
  return edtfPosition(position, losses, '/end');
}

/** Converts a position or extent to EDTF, reporting everything EDTF cannot express. */
export function toEDTF(value: TemporalExtent | TemporalPosition): Conversion<string> {
  const losses: SemanticLoss[] = [];
  const problems = 'start' in value || value.kind === 'point' ? extentProblems(value) : positionProblems(value);
  if (problems.length) throw new TemporalError(problems[0]!.code, problems[0]!.message, problems[0]!.path);
  if (value.kind === 'point') return { value: edtfPosition(value.position, losses, ''), losses };
  if (value.kind === 'interval' || value.kind === 'window') {
    if (value.kind === 'window') {
      losses.push({ code: 'window-as-interval', message: 'EDTF has no possible-occurrence window; written as an interval, which reads as a duration' });
    }
    if (value.start.kind === 'unknown' && value.start.includes) {
      losses.push({ code: 'boundary-includes-dropped', message: 'EDTF cannot express a position an unknown start is known to include', path: '/start' });
    }
    // A superseded start is invalid (rejected above); it never reaches here.
    const start = value.start.kind === 'unknown' || value.start.kind === 'superseded' ? '' : value.start.kind === 'unbounded' ? '..'
      : value.start.inclusive === false
        ? (losses.push({ code: 'exclusive-start', message: 'EDTF interval starts are inclusive; written as inclusive', path: '/start' }), edtfPosition(value.start.position, losses, '/start'))
        : edtfPosition(value.start.position, losses, '/start');
    return { value: `${start}/${edtfEnd(value.end, losses)}`, losses };
  }
  return { value: edtfPosition(value as TemporalPosition, losses, ''), losses };
}
