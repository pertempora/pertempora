/**
 * Types: Semantic type definitions, localization and packages (§13).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../definitions.ts`.
 *
 * Public (re-exported by `index.ts`): Labels, Cardinality, RoleDefinition, TemporalConstraints, CategoryDefinition, ValueDefinition, FieldDefinition, SubjectConstraint, ObservationSemantics, AggregationName, TypeDefinition, Localization, TypePackage, DefinitionProblem.
 */
import type { RecordKind } from './records.ts';
import type { JsonSchema } from './schema.ts';
import type { ValueKind } from './values.ts';

/** BCP 47 language tag → text. */
export type Labels = { [language: string]: string };

export type Cardinality = { min?: number; max?: number };

/**
 * A participant role. `id` is stable and language-independent; `labels`
 * localize it for display.
 */
export type RoleDefinition = {
  id: string;
  labels?: Labels;
  descriptions?: Labels;
  /**
   * Distinct participants holding this role across the record's lifetime. An
   * unmet `min` is incomplete information (a warning); exceeding `max` is an error.
   */
  cardinality?: Cardinality;
  /** Constraint at each moment: the most participants holding this role simultaneously. */
  concurrentMax?: number;
  /** Record kinds a participant in this role may reference. Default: entities only. */
  recordKinds?: RecordKind[];
  /**
   * Permitted types (any version). For entities and sources: their asserted
   * classifications (`core.classification`); for relationships and
   * occurrences: their envelope type. Omitted means any.
   */
  types?: string[];
  /** Whether participants in this role may (`allowed`), must or must not record their own period of involvement. */
  participantValidity?: 'allowed' | 'required' | 'forbidden';
};

export type TemporalConstraints = {
  /** Whether a relationship must record validity, may, or must not. */
  validity?: 'required' | 'optional' | 'forbidden';
  /** Most validity extents; `1` forbids discontinuous validity. */
  maxValidityExtents?: number;
  /** Participant periods must fall within the relationship's validity. */
  participantsWithinValidity?: boolean;
  /**
   * SPEC §8.4. Relationships of this type that share the participants in these roles form a series and hold
   * one at a time (a resident lives at one home at a time). Overlaps are reported; superseded validity must name these roles.
   */
  succession?: { roles: string[] };
  /** Permitted forms of an occurrence's or observation's time. `subject`: inherited from the observation's subject. */
  extentKinds?: ('point' | 'interval' | 'window' | 'unknown' | 'subject')[];
};

/**
 * Category codes. Open by default: any code is accepted, and listed codes are
 * the ones the definition describes. `closed: true` rejects unlisted codes.
 */
export type CategoryDefinition = {
  closed?: boolean;
  /** Stable codes. Labels describe them; records carry only the code. */
  codes?: { [code: string]: { labels?: Labels; descriptions?: Labels } };
  /** Identifiers of external classifications whose codes are accepted. */
  schemes?: string[];
};

/** What a value means. One shape for a whole value and, recursively, for its fields. */
export type ValueDefinition = {
  /** Permitted value kinds. Omitted: any kind. */
  valueKinds?: ValueKind[];
  /** For quantities: values are in a unit compatible with this one. For monetary amounts: their currency (ISO 4217), matched exactly, never converted (SPEC §9.5). */
  unit?: string;
  /** Named parts of a structured value. */
  fields?: { [name: string]: FieldDefinition };
  categories?: CategoryDefinition;
  /** Scalar bounds, with JSON Schema 2020-12 meanings: minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, minLength, maxLength. */
  schema?: JsonSchema;
};

export type FieldDefinition = ValueDefinition & {
  /** A complete value has this part. Its absence is incomplete information (a warning), never invalid. */
  required?: boolean;
  labels?: Labels;
  descriptions?: Labels;
};

/** What an observation may be about. */
export type SubjectConstraint = {
  /** Permitted subject record kinds. Default: any. */
  recordKinds?: RecordKind[];
  /** Permitted types (any version), evaluated like role `types`. */
  types?: string[];
};

export type ObservationSemantics = ValueDefinition & {
  subject?: SubjectConstraint;
  seriesType?: 'gauge' | 'cumulative' | 'delta' | 'state';
  interpolation?: 'none' | 'step' | 'linear';
  /** Aggregations that are meaningful. Omitted means the series type's defaults. */
  aggregations?: AggregationName[];
  /**
   * For state series: the most distinct values that may hold at once for one
   * subject. Exceeding it is reported as a warning; no evidence is removed.
   */
  concurrentMax?: number;
};

export type AggregationName = 'count' | 'sum' | 'minimum' | 'maximum' | 'mean' | 'difference';

export type TypeDefinition = {
  id: string;
  version: string;
  /**
   * The record kind the type describes. Entity and source types are
   * classification targets (labels and descriptions); they are referenced by
   * `core.classification` observations, never carried by the records themselves.
   */
  kind: RecordKind;
  labels?: Labels;
  descriptions?: Labels;
  roles?: RoleDefinition[];
  /**
   * `directed`: roles are distinct positions (mentor → mentee).
   * `symmetric`: participants hold one interchangeable role (collaborators).
   */
  directionality?: 'directed' | 'symmetric';
  /** Inverse reading of a directed relationship. An interpretation of the same record, never another record. */
  inverse?: { labels?: Labels };
  temporal?: TemporalConstraints;
  semantics?: ObservationSemantics;
  /**
   * SPEC §13.10. How this version revises an earlier one, so records can be restated under it
   * (`lineage: restates`). `id` names the earlier type when the identifier changed; `fields` maps structured-field
   * names and `codes` maps category codes, `null` meaning no longer carried. A claim by the publisher, checked
   * for consistency, never applied by itself.
   */
  revises?: Revision;
  extensions?: { [namespace: string]: unknown };
};

export type Revision = {
  id?: string;
  version: string;
  fields?: { [earlier: string]: string | null };
  codes?: { [earlier: string]: string | null };
};

/** Localized labels for a definition, exchangeable separately. Never changes the definition's meaning. */
export type Localization = {
  typeId: string;
  version: string;
  language: string;
  label?: string;
  description?: string;
  roles?: { [roleId: string]: { label?: string; description?: string } };
  /** Category codes of the definition's value. */
  codes?: { [code: string]: { label?: string; description?: string } };
  /** Structured value fields, by dotted path (`position`, `address.city`). */
  fields?: { [path: string]: { label?: string; description?: string } };
};

/** Definitions exchanged without any records that use them. */
export type TypePackage = {
  kind: 'type-package';
  specificationVersion: string;
  name?: string;
  version?: string;
  definitions: TypeDefinition[];
  localizations?: Localization[];
};

export type DefinitionProblem = { severity: 'error' | 'warning' | 'unsupported'; code: string; message: string; path: string };
