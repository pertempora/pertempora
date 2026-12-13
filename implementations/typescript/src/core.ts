/**
 * Core vocabulary: semantic types the specification itself defines
 * (SPEC §13.1). They are ordinary declarative definitions, available
 * to every validation without registration. Redefining one of them under the
 * same version is rejected like any other version conflict.
 */
import type { TypeDefinition } from './types/definitions.ts';
import type { RecordKind, TypeReference } from './types/records.ts';

const anyRecord: RecordKind[] = ['entity', 'relationship', 'occurrence', 'observation', 'source'];

export const SAME_SUBJECT: TypeReference = { id: 'core.identity.same-subject', version: '1.0.0' };

export const DISTINCT_SUBJECT: TypeReference = { id: 'core.identity.distinct-subject', version: '1.0.0' };

export const PRECEDES: TypeReference = { id: 'core.time.precedes', version: '1.0.0' };

export const EXISTENCE: TypeReference = { id: 'core.entity.existence', version: '1.0.0' };

/**
 * What kind of thing an entity or source is: asserted, timed, attributed,
 * correctable and disputable information, never part of the record's identity.
 */
export const CLASSIFICATION: TypeReference = { id: 'core.classification', version: '1.0.0' };

/**
 * SPEC §12.3: a party no longer asserts the subject record. Its time is unknown (a withdrawal has no
 * applicability of its own); when it took effect is its recording time. Reasons are an open category.
 */
export const WITHDRAWAL: TypeReference = { id: 'core.withdrawal', version: '1.0.0' };

/** The category scheme naming pertempora type identifiers. */
export const TYPE_SCHEME = 'pertempora';

export const coreDefinitions: readonly TypeDefinition[] = Object.freeze([
  {
    ...SAME_SUBJECT, kind: 'relationship', directionality: 'symmetric',
    labels: { en: 'Same subject' },
    descriptions: { en: 'An attributed assertion that the participant records describe the same subject. Never a merge; never transitive.' },
    roles: [{ id: 'record', cardinality: { min: 2 }, recordKinds: anyRecord }],
  },
  {
    ...DISTINCT_SUBJECT, kind: 'relationship', directionality: 'symmetric',
    labels: { en: 'Distinct subjects' },
    descriptions: { en: 'An attributed assertion that the participant records describe different subjects.' },
    roles: [{ id: 'record', cardinality: { min: 2 }, recordKinds: anyRecord }],
  },
  {
    ...PRECEDES, kind: 'relationship', directionality: 'directed',
    labels: { en: 'Precedes' },
    descriptions: { en: 'The earlier occurrence happened before the later one. Represented and validated; not yet used to narrow results.' },
    roles: [
      { id: 'earlier', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence'] },
      { id: 'later', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence'] },
    ],
  },
  {
    ...EXISTENCE, kind: 'observation',
    labels: { en: 'Existence' },
    descriptions: {
      en: '`existed` with a point or window: existence at that moment. `existed` with an interval: existence throughout it. `lifecycle` with an interval: existence throughout, and not before its start or from its end.',
    },
    semantics: { valueKinds: ['category'], subject: { recordKinds: ['entity', 'source'] }, seriesType: 'state' },
    temporal: { extentKinds: ['point', 'interval', 'window', 'unknown'] },
  },
  {
    ...CLASSIFICATION, kind: 'observation',
    labels: { en: 'Classification' },
    descriptions: {
      en: 'What kind of thing the subject is. A category: scheme "pertempora" with a type identifier as the value, or a code from another classification. Several may hold at once. A correction is a new classification that corrects the earlier one; a change of kind is a classification with an explicit time.',
    },
    semantics: { valueKinds: ['category'], subject: { recordKinds: ['entity', 'source'] }, seriesType: 'state' },
  },
  {
    ...WITHDRAWAL, kind: 'observation',
    labels: { en: 'Withdrawal' },
    descriptions: {
      en: 'The subject record is no longer asserted. A withdrawal by the record\'s own party excludes it from evaluation from the withdrawal\'s recording time; another party\'s is a disagreement. Withdrawing a withdrawal reinstates the record. Suggested reasons: mistaken, duplicate, obsolete, private.',
    },
    semantics: { valueKinds: ['category'], subject: { recordKinds: anyRecord } },
    temporal: { extentKinds: ['unknown'] },
  },
] satisfies TypeDefinition[]);

export const existenceValues = ['existed', 'lifecycle'] as const;
