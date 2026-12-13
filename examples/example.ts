/**
 * The shape every reference example follows. Examples use only the public API
 * (`src/index.ts`) and define their vocabulary as data. If an example needs
 * something the core does not provide, it records a gap instead of changing
 * the core.
 */
import {
  CLASSIFICATION, TYPE_SCHEME, classificationsOf, classifiedType,
  type Dataset, type ObservationRecord, type TemporalRecord, type TypeDefinition, type TypeReference, type Value,
} from '../implementations/typescript/src/index.ts';

export type Query = {
  /** The question, in plain language. */
  question: string;
  /** Answers it from the dataset as read back from JSON, never from the in-memory originals. */
  run: (dataset: Dataset) => unknown;
  expected: unknown;
};

/**
 * Something the example needed, and how well the core provided it. Grades
 * follow the founder's benchmark criteria (directly, by composition or
 * convention, only by extension):
 * - `direct`: expressed directly by existing structures. Recorded because the
 *   need is one the example was built to test, not because anything is missing.
 * - `workaround`: expressed with existing structures and an application convention.
 * - `extension`: carried in `extensions`; preserved, but not given meaning by pertempora.
 * - `missing`: could not be expressed at all.
 */
export type Gap = {
  need: string;
  handling: 'direct' | 'workaround' | 'extension' | 'missing';
  how: string;
  /** Where the specification meets the need ("SPEC.md §5.4"), or says it is open, not specified or left to applications. */
  addressedBy?: string;
};

export type Example = {
  name: string;
  summary: string;
  definitions: TypeDefinition[];
  records: TemporalRecord[];
  /**
   * Warnings the valid dataset is expected to produce, as `recordId code` strings.
   * Each one documents a limitation recorded in `gaps`; errors are never allowed.
   */
  expectedWarnings?: string[];
  /**
   * Variants that replace or add records and must be reported with a code:
   * an error by default (invalid), or a warning where the information is
   * only incomplete or unknown.
   */
  invalid?: { description: string; records: TemporalRecord[]; code: string; severity?: 'error' | 'warning' }[];
  queries: Query[];
  gaps: Gap[];
};

/** Records of one type id, any version, by their own `type` (relationships, occurrences, observations). */
export function ofType<K extends TemporalRecord['kind']>(dataset: Dataset, kind: K, typeId: string) {
  return dataset.records.filter((r): r is Extract<TemporalRecord, { kind: K }> =>
    r.kind === kind && (r as { type?: TypeReference }).type?.id === typeId);
}

/** Entities and sources some classification asserts are of a type (uncorrected; any time, any party). */
export function classifiedAs(dataset: Dataset, typeId: string): string[] {
  const subjects = dataset.records.filter(r => r.kind === 'entity' || r.kind === 'source').map(r => r.id);
  return subjects.filter(id => classificationsOf(id, dataset.records).some(c => classifiedType(c) === typeId));
}

/**
 * What kind of thing an entity or source is: a `core.classification` with
 * the example's own type identifier, holding whenever the subject holds.
 * Its id is `<subject>.kind`.
 */
export function classify(subjectId: string, type: TypeReference, extra: Partial<ObservationRecord> = {}): ObservationRecord {
  return {
    id: `${subjectId}.kind`, kind: 'observation', type: { ...CLASSIFICATION }, basis: 'reported', subjectId,
    time: { kind: 'subject' }, value: { kind: 'category', scheme: TYPE_SCHEME, value: type.id, version: type.version }, ...extra,
  };
}

/**
 * Descriptive information about a record (formerly an inline attribute): an
 * observation that applies whenever the subject holds unless `extra.time`
 * says otherwise. Its id is `<subject>.<last segment of the type id>`.
 */
export function describe(subjectId: string, type: TypeReference, value: Value, extra: Partial<ObservationRecord> = {}): ObservationRecord {
  return {
    id: `${subjectId}.${type.id.split('.').pop()}`, kind: 'observation', type, basis: 'reported', subjectId,
    time: { kind: 'subject' }, value, ...extra,
  };
}

export function byId(dataset: Dataset, id: string): TemporalRecord {
  const record = dataset.records.find(r => r.id === id);
  if (!record) throw new Error(`No record ${id}`);
  return record as TemporalRecord;
}
