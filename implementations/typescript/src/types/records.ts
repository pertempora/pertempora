/**
 * Types: Foundational records, assertion basis, provenance and derived information (§6, §7, §12, §14.6).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../records.ts`.
 *
 * Public (re-exported by `index.ts`): AssertionBasis, TypeReference, Provenance, RecordKind, Envelope, LineageLink, EntityRecord, Participant, RelationshipRecord, OccurrenceRecord, ObservationRecord, SourceRecord, TemporalRecord, OpaqueRecord, Derivation, Derived.
 */
import type { SpatialReference } from './spatial.ts';
import type { ObservationTime, TemporalExtent, TemporalPosition } from './time.ts';
import type { Value } from './values.ts';

// ---------------------------------------------------------------------------
// Assertion basis (§6.5)

/**
 * A record's relationship to reality (§6.5): asserted to be so, intended, agreed,
 * computed, or contemplated. Mental states (hopes, beliefs, fears) are
 * representable as information, attributed to whoever holds them; they are not
 * bases.
 */
export type AssertionBasis = 'reported' | 'planned' | 'contractual' | 'estimated' | 'hypothetical';

// ---------------------------------------------------------------------------
// Common envelope (§6.3)

export type TypeReference = { id: string; version: string };

/** Provenance: how information became known, recorded or derived. Context, not a guarantee of truth. */
export type Provenance = {
  /** e.g. measured, reported, recollected, documented, calculated, imported. Open vocabulary. */
  method?: string;
  assertedBy?: string;
  sourceIds?: string[];
  procedure?: string;
  /** Where an imported record came from, and its identifier there. */
  importedFrom?: { system: string; id?: string };
  /** Original representation, e.g. a source's date wording or an EDTF string. */
  original?: { format?: string; value: string };
  derivedFrom?: string[];
  /**
   * Authority the asserting party claims beyond its own assertions (for
   * example an archive's custodian). An attributed claim, preserved and
   * reported, never acted on by pertempora.
   */
  authority?: string;
  [extension: string]: unknown;
};

export type RecordKind = 'entity' | 'relationship' | 'occurrence' | 'observation' | 'source';

/**
 * The common envelope. The semantic type is required on observations (it is
 * what the value means), optional on relationships and occurrences
 * (unclassified when absent), and absent on entities and sources, whose
 * classification is asserted information (`core.classification`).
 */
export type Envelope<K extends string> = {
  id: string;
  kind: K;
  /** What kind of information the record is: reported, planned, hypothetical… Required on every record. */
  basis: AssertionBasis;
  /** Scenario the record belongs to. Orthogonal to basis: a reported record may be used by scenarios. */
  scenarioId?: string;
  /**
   * Recording time: when the record entered a system. Never when its information applies. A temporal position
   * (§6.4): an instant, or a day, month or range when only that is known ("logged on Wednesday").
   */
  recordedAt?: TemporalPosition;
  /** Revision time: when the recorded information last changed. A temporal position, like `recordedAt`. */
  revisedAt?: TemporalPosition;
  provenance?: Provenance;
  /** Continuity, succession or derivation links to other records (e.g. an organization that split, a fork). */
  lineage?: LineageLink[];
  /** Namespaced extension information, preserved through interchange. */
  extensions?: { [namespace: string]: unknown };
};

/**
 * A link from this record to another. `relation` is open vocabulary. Defined relations:
 * - `continues`: the same subject recorded anew; `succeeds`: a successor replacing a predecessor;
 *   `derives-from`: a branch, fork or division. None asserts identity.
 * - `corrects`: this record's party revises a claim it considers incorrect (scoped to its assertion context).
 * - `fulfils`: asserts that this occurrence realized the referenced plan.
 * - `cancels`: asserts that the referenced plan was cancelled; not that it cannot happen.
 */
export type LineageLink = {
  recordId: string;
  relation: 'continues' | 'succeeds' | 'derives-from' | 'corrects' | 'restates' | 'results-from' | 'fulfils' | 'cancels' | (string & {});
  provenance?: Provenance;
};

/** Identity only. Everything known about an entity, including what kind of thing it is, is an observation. */
export type EntityRecord = Envelope<'entity'> & {
  /** The author's non-temporal handle for the record ("the thing in the garden"). Names over time are observations. */
  label?: string;
};

/**
 * A participant in a relationship or occurrence. `role` is a stable role
 * identifier from the type definition, never a localized label. `validity`
 * records this participant's own period of involvement; when omitted, the
 * participant is involved for the record's whole validity.
 */
export type Participant = {
  /** The participating record: an entity unless the role's definition permits other record kinds. */
  recordId: string;
  role: string;
  validity?: TemporalExtent[];
  /** `uncertain`: participation itself is in doubt. Involvement is then at most possible. */
  certainty?: 'uncertain';
  provenance?: Provenance;
};

export type RelationshipRecord = Envelope<'relationship'> & {
  /** Defines roles and directionality. Absent: an unclassified relationship whose roles are free identifiers. */
  type?: TypeReference;
  participants: Participant[];
  /**
   * Temporal validity: the extents during which the association holds. Several
   * extents express discontinuous validity. An empty list means validity has
   * not been recorded, not that the relationship never held.
   */
  validity: TemporalExtent[];
  /** Occurrences and observations associated with this relationship. */
  relatedRecordIds?: string[];
};

export type OccurrenceRecord = Envelope<'occurrence'> & {
  /** Defines roles. Absent: an unclassified occurrence whose roles are free identifiers. */
  type?: TypeReference;
  /** Occurrence time. */
  time: TemporalExtent;
  label?: string;
  participants?: Participant[];
  places?: SpatialReference[];
  relatedRecordIds?: string[];
  /** Free expression: a note, memory, or account in the author's own words. */
  expression?: { text: string; language?: string };
};

export type ObservationRecord = Envelope<'observation'> & {
  /** What the value means. */
  type: TypeReference;
  subjectId: string;
  /**
   * When the observed value applies: an extent; `{ kind: 'unknown' }`; or
   * `{ kind: 'subject' }`, whenever the subject holds (its existence, validity,
   * occurrence time or own applicability).
   */
  time: ObservationTime;
  value: Value;
  /** Observation time, when it differs from `time` (e.g. a later recollection). */
  observedAt?: TemporalPosition;
  /** Result time: when the result became available. */
  resultTime?: TemporalPosition;
  dimensions?: { [name: string]: string };
  seriesId?: string;
  place?: SpatialReference;
};

/** A source of information (a document, photograph, recollection, device). Classified like an entity. */
export type SourceRecord = Envelope<'source'> & {
  label?: string;
  citation?: string;
  /** When the source was created, if known. */
  created?: TemporalExtent;
};

export type TemporalRecord = EntityRecord | RelationshipRecord | OccurrenceRecord | ObservationRecord | SourceRecord;

/** A record of a kind this implementation does not know. Preserved, never discarded. */
export type OpaqueRecord = { id: string; kind: string; [field: string]: unknown };

// ---------------------------------------------------------------------------
// Derived information (§14.6)

export type Derivation = {
  operation: string;
  /** Identifiers of the records the result depends on. */
  inputs: string[];
  /** Assumptions the result relies on, in plain language. */
  assumptions: string[];
  /** Evaluation context, such as a reference date or leap-day rule. */
  context?: { [name: string]: unknown };
};

/** A computed result. Distinguishable from authoritative records by construction. */
export type Derived<T> = { derived: true; value: T; derivation: Derivation };
