/**
 * The public API: independently useful semantic operations and the data
 * contracts they act on. Computational machinery (granule axes, occupancies,
 * decimal arithmetic, schema and geometry checking, the date/time boundary) is
 * private and may change without notice.
 */
export { TemporalError, SemanticError, UnsupportedError } from './errors.ts';

// Temporal positions, boundaries and extents
export {
  calendar, local, instant, approximately, between, unknownPosition, parsePosition,
  point, bounded, unknownBoundary, unbounded, interval, window, unknownExtent, wholePeriod,
  precisionOf, positionProblems, boundaryProblems, extentProblems, isTemporalPosition,
} from './time.ts';
export type {
  CalendarPosition, CalendarPrecision, LocalPosition, InstantPosition, DeterminatePosition, ApproximatePosition, BetweenPosition, UnknownPosition, TemporalPosition, Boundary, TemporalExtent, InheritedTime, ObservationTime, TemporalProblem, Tolerance,
} from './types/time.ts';

// Four-valued temporal reasoning
export { not, compare, contains, intersects, overlaps, covers, within, intersection, duration, bounds, holdsAt, involvementAt, holdsDuring, involvementDuring } from './reasoning.ts';
export type {
  Truth, EvaluationContext, PeriodMode, Comparison, IntersectionResult, DurationResult, DurationUnit, Bound,
} from './types/reasoning.ts';
export { prepare, isPrepared } from './prepared.ts';
export { holdsSegments, involvementSegments, appliesSegments, type Segment } from './segments.ts';
export type {
  PreparedExtent,
} from './types/prepared.ts';
export { calendarAge } from './age.ts';
export type {
  CalendarAge, LeapDayRule,
} from './types/age.ts';

// Records, assertions and derived information
export { assertionBases, isAssertionBasis, recordKinds, derive, isDerived } from './records.ts';
export type {
  AssertionBasis, TypeReference, Provenance, RecordKind, Envelope, LineageLink, EntityRecord, Participant, RelationshipRecord, OccurrenceRecord, ObservationRecord, SourceRecord, TemporalRecord, OpaqueRecord, Derivation, Derived,
} from './types/records.ts';

// Assertions: represented and evaluated, never resolved
export { baselineSelection, correctionContexts, assertedIdentity, agreement, evaluateAssertions, existsAt, existsDuring } from './assertions.ts';
export type {
  CorrectionContext, IdentityAssertions, Agreement, AssertionEvaluation,
} from './types/assertions.ts';
export { coreDefinitions, SAME_SUBJECT, DISTINCT_SUBJECT, PRECEDES, EXISTENCE, CLASSIFICATION, WITHDRAWAL, TYPE_SCHEME } from './core.ts';

// Applicability and classification: when information applies, and what kind of thing a record is
export { applicability, appliesAt, appliesDuring, resolvedTime, resolvedValidity, successorOf } from './applicability.ts';
export { exclusions, excludedRecords, isWithdrawal, type Exclusion, type Exclusions } from './exclusion.ts';
export { knownAt, type KnownEvaluation } from './known.ts';
export type { Applicability, ApplicabilityEvaluation } from './types/applicability.ts';
export { classificationsOf, classifiedType } from './classification.ts';

// Values
export { valueKinds, missing, quantity, isMissing, valueProblems, unitsCompatible, compareQuantities, compareDuration } from './values.ts';
export type {
  Value, ValueKind, MissingReason,
} from './types/values.ts';
export { CRS84, isExactObservedPosition } from './spatial.ts';
export type {
  SpatialReference, Geometry, GeometryRole, Position2D,
} from './types/spatial.ts';

// Semantic types
export { TypeRegistry, definitionProblems } from './definitions.ts';
export type {
  TypeDefinition, RoleDefinition, TemporalConstraints, CategoryDefinition, ValueDefinition, FieldDefinition, SubjectConstraint, ObservationSemantics, AggregationName, Cardinality, Labels, Localization, TypePackage, DefinitionProblem,
} from './types/definitions.ts';
export type {
  JsonSchema,
} from './types/schema.ts';

// Validation
export { validateRecord, validateDataset } from './validation.ts';
export type {
  Diagnostic, ValidationResult, ValidationOptions, Category, Severity,
} from './types/validation.ts';

// Series
export { seriesOf, valueAt, aggregate, counterResets } from './series.ts';
export type {
  Series, SeriesType, Interpolation, ValueAtResult, AggregateOptions,
} from './types/series.ts';

// Interchange
export { SPECIFICATION_VERSION, createDataset, readDataset, writeDataset, fromEDTF, toEDTF } from './interchange.ts';
export type {
  Dataset, SemanticLoss, Conversion, ReadDiagnostic, ReadOptions, ReadResult,
} from './types/interchange.ts';
export type {
  CapabilityLevel,
} from './types/features.ts';

export { implementation } from './capabilities.ts';
export type {
  ProfileName, ProfileSupport,
} from './types/capabilities.ts';
