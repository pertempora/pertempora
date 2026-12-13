/**
 * Validation (SPEC §15).
 *
 * Diagnostics carry a category (which concern) and a severity:
 * - `error`: the information contradicts itself or its definitions.
 * - `warning`: conforming, but worth attention: incomplete information (an unmet
 *   role minimum, a missing required field), unknown or disputed
 *   applicability, an unknown type, conflicting states.
 * - `unsupported`: a declared constraint was not evaluated. Validation is then
 *   incomplete, never silently successful.
 *
 * Incomplete information is not invalid information. Missing classification is
 * not evidence of incompatibility. Application workflow requirements (required
 * form fields) are not validation.
 *
 * Constraint scopes for relationships
 * - Whole relationship: role `cardinality`, `temporal.validity`,
 *   `temporal.maxValidityExtents`, `directionality`.
 * - Each moment: role `concurrentMax`, evaluated over participants' periods of
 *   involvement (their own validity, else the relationship's validity).
 * - Each participant: `participantValidity`, `recordKinds`, `types` and
 *   `temporal.participantsWithinValidity`.
 */
import { TypeRegistry, MAX_VALUE_DEPTH, compareVersions, typeKey } from './definitions.ts';
import { CLASSIFICATION, EXISTENCE, TYPE_SCHEME, coreDefinitions, existenceValues } from './core.ts';
import { TemporalError } from './errors.ts';
import { assertConsistent, intersects, maximumOverlap, occupancies, within } from './reasoning.ts';
import { isAssertionBasis, recordKinds } from './records.ts';
import { checkSchema, valueInstance } from './schema.ts';
import { spatialProblems } from './spatial.ts';
import { extentProblems, positionProblems } from './time.ts';
import { compareDecimals, numericValue, unitsCompatible, valueProblems } from './values.ts';
import { applicability, resolvedTime, resolvedValidity, successorOf } from './applicability.ts';
import { excludedRecords, exclusions } from './exclusion.ts';
import { classificationOutcome, type RelevantTime } from './classification.ts';
import type { TypeDefinition, ValueDefinition } from './types/definitions.ts';
import type { EvaluationContext, Truth } from './types/reasoning.ts';
import type { ObservationRecord, Participant, RelationshipRecord, TemporalRecord } from './types/records.ts';
import type { TemporalExtent } from './types/time.ts';
import type { Category, DatasetLike, Diagnostic, Severity, ValidationOptions, ValidationResult } from './types/validation.ts';
import type { Value } from './types/values.ts';

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function result(diagnostics: Diagnostic[]): ValidationResult {
  return {
    valid: !diagnostics.some(d => d.severity === 'error'),
    complete: !diagnostics.some(d => d.severity === 'unsupported'),
    diagnostics,
  };
}

class Collector {
  readonly diagnostics: Diagnostic[] = [];
  readonly recordId: string | undefined;
  readonly base: string;
  constructor(recordId: string | undefined, base: string) {
    this.recordId = recordId;
    this.base = base;
  }
  add(category: Category, severity: Severity, code: string, message: string, path = '') {
    this.diagnostics.push({ category, severity, code, message, path: this.base + path, ...(this.recordId && { recordId: this.recordId }) });
  }
  temporal(problems: { code: string; message: string; path: string }[], at: string) {
    for (const p of problems) {
      const category: Category = /^(invalid-position|invalid-extent|invalid-boundary|unknown-.*-kind)$/.test(p.code) ? 'structural' : 'temporal';
      this.add(category, 'error', p.code, p.message, at + p.path);
    }
  }
}

/** Everything a validation pass shares: definitions by `id@version`, records by id, and the evaluation context. */
type Context = {
  definitions: Map<string, TypeDefinition>;
  versions: Map<string, TypeDefinition[]>;
  records: Map<string, TemporalRecord>;
  /** False for single-record validation: references cannot be checked. */
  dataset: boolean;
  options: ValidationOptions;
};

function checkExtent(c: Collector, extent: unknown, at: string, context: EvaluationContext, supersedable = false) {
  const problems = extentProblems(extent);
  if (problems.length) return c.temporal(problems, at);
  // SPEC §8.5: only an observation's value is superseded by the next value of its series.
  if (!supersedable && isObject(extent) && extent.kind === 'interval' && isObject(extent.end) && extent.end.kind === 'superseded') {
    return c.add('temporal', 'error', 'superseded-not-permitted', 'Only an observation in a state series holds until superseded', `${at}/end/kind`);
  }
  try {
    assertConsistent(extent as TemporalExtent, context);
  } catch (error) {
    if (error instanceof TemporalError) c.add('temporal', 'error', error.code, error.message, at);
    else throw error;
  }
}

function checkValue(c: Collector, value: unknown, at: string) {
  for (const p of valueProblems(value, at)) c.add('structural', 'error', p.code, p.message, p.path);
  if (isObject(value) && value.kind === 'geometry') {
    for (const p of spatialProblems(value.value, `${at}/value`)) c.add('spatial', p.severity ?? 'error', p.code, p.message, p.path);
  }
}

function checkParticipants(c: Collector, participants: unknown, required: boolean, context: EvaluationContext) {
  if (participants === undefined && !required) return;
  if (!Array.isArray(participants) || (required && !participants.length)) {
    return c.add('structural', 'error', 'invalid-participants', 'participants must be a non-empty array', '/participants');
  }
  participants.forEach((participant: unknown, index) => {
    const at = `/participants/${index}`;
    if (!isObject(participant) || typeof participant.recordId !== 'string' || !participant.recordId || typeof participant.role !== 'string' || !participant.role) {
      return c.add('structural', 'error', 'invalid-participant', 'Participants need a recordId and a role identifier', at);
    }
    if (participant.certainty !== undefined && participant.certainty !== 'uncertain') {
      c.add('structural', 'error', 'invalid-certainty', 'certainty is "uncertain" or absent', `${at}/certainty`);
    }
    if (participant.validity !== undefined) {
      if (!Array.isArray(participant.validity)) c.add('structural', 'error', 'invalid-validity', 'validity must be an array', `${at}/validity`);
      else participant.validity.forEach((extent, i) => checkExtent(c, extent, `${at}/validity/${i}`, context));
    }
  });
}

const isTypeReference = (value: unknown) => isObject(value) && typeof value.id === 'string' && typeof value.version === 'string';

/** Structural, temporal and spatial validation of one record, without types or references. */
function structural(record: unknown, c: Collector, context: EvaluationContext): boolean {
  if (!isObject(record)) {
    c.add('structural', 'error', 'invalid-record', 'Record must be an object');
    return false;
  }
  if (typeof record.id !== 'string' || !record.id) c.add('structural', 'error', 'missing-id', 'Records need a stable identifier', '/id');
  if (!recordKinds.some(kind => kind === record.kind)) {
    c.add('structural', 'warning', 'unknown-record-kind', `Unknown record kind "${String(record.kind)}" preserved without interpretation`, '/kind');
    return false;
  }
  // The semantic type: required for observations, optional for relationships and occurrences, absent for entities and sources.
  if (record.kind === 'entity' || record.kind === 'source') {
    if (record.type !== undefined) {
      c.add('structural', 'error', 'type-not-applicable', `A ${record.kind}'s kind is asserted by core.classification observations, not carried by the record`, '/type');
    }
  } else if (record.kind === 'observation' ? !isTypeReference(record.type) : record.type !== undefined && !isTypeReference(record.type)) {
    c.add('structural', 'error', 'invalid-type-reference', 'Records reference a semantic type by id and version', '/type');
  }
  if (record.attributes !== undefined) {
    c.add('structural', 'warning', 'removed-member', 'attributes are not part of this specification; preserved, not interpreted. Descriptive information is observations', '/attributes');
  }
  if (record.kind === 'source' && record.sourceType !== undefined) {
    c.add('structural', 'warning', 'removed-member', 'sourceType is not part of this specification; preserved, not interpreted. Use core.classification', '/sourceType');
  }
  // SPEC §6.4: recording and revision times are temporal positions, possibly inexact.
  for (const field of ['recordedAt', 'revisedAt'] as const) {
    const value = record[field];
    if (value === undefined) continue;
    if (typeof value === 'string') c.add('structural', 'error', 'invalid-recording-time', `${field} is a temporal position, e.g. { "kind": "instant", "value": "${value}" } or { "kind": "calendar", "value": "2026-12-09" }`, `/${field}`);
    else if (isObject(value) && value.kind === 'unknown') c.add('structural', 'error', 'invalid-recording-time', `Omit ${field} when the recording time is unknown`, `/${field}`);
    else c.temporal(positionProblems(value), `/${field}`);
  }
  if (record.provenance !== undefined && !isObject(record.provenance)) c.add('structural', 'error', 'invalid-provenance', 'provenance must be an object', '/provenance');
  else if (isObject(record.provenance) && record.provenance.authority !== undefined && typeof record.provenance.authority !== 'string') {
    c.add('structural', 'error', 'invalid-provenance', 'authority is a text claim', '/provenance/authority');
  }
  if (!isAssertionBasis(record.basis)) c.add('structural', 'error', 'invalid-basis', `Every record states its assertion basis; got ${String(record.basis)}`, '/basis');
  if (record.scenarioId !== undefined && (typeof record.scenarioId !== 'string' || !record.scenarioId)) {
    c.add('structural', 'error', 'invalid-scenario', 'scenarioId must be a non-empty string', '/scenarioId');
  }
  if (record.extensions !== undefined && !isObject(record.extensions)) c.add('structural', 'error', 'invalid-extensions', 'extensions must be an object', '/extensions');
  if (record.lineage !== undefined && !(Array.isArray(record.lineage) && record.lineage.every(link => isObject(link) && typeof link.recordId === 'string' && typeof link.relation === 'string'))) {
    c.add('structural', 'error', 'invalid-lineage', 'lineage links need a recordId and a relation', '/lineage');
  }
  switch (record.kind) {
    case 'entity':
      break;
    case 'relationship':
      checkParticipants(c, record.participants, true, context);
      if (!Array.isArray(record.validity)) c.add('structural', 'error', 'invalid-validity', 'validity must be an array (empty when not recorded)', '/validity');
      else record.validity.forEach((extent, index, all) => {
        checkExtent(c, extent, `/validity/${index}`, context, index === all.length - 1);
        // SPEC §8.3: a relationship's series is identified by the roles its superseded end names.
        if (isObject(extent) && isObject(extent.end) && extent.end.kind === 'superseded' && !(Array.isArray(extent.end.roles) && extent.end.roles.length)) {
          c.add('temporal', 'error', 'superseded-not-permitted', 'A relationship holds until superseded within a series: name the roles that identify it', `/validity/${index}/end/roles`);
        }
      });
      break;
    case 'occurrence':
      checkExtent(c, record.time, '/time', context);
      checkParticipants(c, record.participants, false, context);
      if (record.places !== undefined) {
        if (!Array.isArray(record.places)) c.add('structural', 'error', 'invalid-places', 'places must be an array', '/places');
        else record.places.forEach((place, index) => {
          for (const p of spatialProblems(place, `/places/${index}`)) c.add('spatial', p.severity ?? 'error', p.code, p.message, p.path);
        });
      }
      break;
    case 'observation':
      if (typeof record.subjectId !== 'string' || !record.subjectId) c.add('structural', 'error', 'missing-subject', 'Observations need a subjectId', '/subjectId');
      // `{ kind: 'subject' }`: applies whenever the subject holds. Any other value is an extent.
      if (!(isObject(record.time) && record.time.kind === 'subject' && Object.keys(record.time).length === 1)) checkExtent(c, record.time, '/time', context, true);
      if (isObject(record.time) && isObject(record.time.end) && record.time.end.kind === 'superseded' && record.time.end.roles !== undefined) {
        c.add('temporal', 'error', 'superseded-not-permitted', 'An observation\'s series is its subject and type; roles name a relationship\'s series', '/time/end/roles');
      }
      checkValue(c, record.value, '/value');
      for (const field of ['observedAt', 'resultTime'] as const) {
        if (record[field] !== undefined) c.temporal(positionProblems(record[field]), `/${field}`);
      }
      if (record.place !== undefined) for (const p of spatialProblems(record.place, '/place')) c.add('spatial', p.severity ?? 'error', p.code, p.message, p.path);
      break;
    case 'source':
      if (record.created !== undefined) checkExtent(c, record.created, '/created', context);
      break;
  }
  return true;
}

/** A value against its definition, recursively through structured fields. */
function checkValueDefinition(c: Collector, value: Value, definition: ValueDefinition, at: string, label: string, depth: number) {
  if (depth > MAX_VALUE_DEPTH) return c.add('semantic', 'unsupported', 'nesting-depth', `Values nested deeper than ${MAX_VALUE_DEPTH} levels are not evaluated`, at);
  if (value.kind === 'missing') return;
  if (definition.valueKinds && !definition.valueKinds.includes(value.kind)) {
    return c.add('semantic', 'error', 'value-kind', `${label} accepts ${definition.valueKinds.join(', ')}, not ${value.kind}`, at);
  }
  // SPEC §9.5: for a monetary amount, `unit` is its currency, matched exactly: exchange rates are not facts to apply.
  if (definition.unit && value.kind === 'money' && value.currency !== definition.unit) {
    c.add('semantic', 'error', 'incompatible-currency', `${label} is an amount in ${definition.unit}, not ${value.currency}`, `${at}/currency`);
  }
  if (definition.unit && value.kind === 'quantity' && !unitsCompatible(value.unit, definition.unit)) {
    c.add('semantic', 'error', 'incompatible-unit', `${label} is measured in units compatible with ${definition.unit}, not ${value.unit}`, `${at}/unit`);
  }
  if (value.kind === 'category' && definition.categories?.closed) {
    const listed = value.scheme === undefined && Object.hasOwn(definition.categories.codes ?? {}, value.value);
    if (!listed) c.add('semantic', 'error', 'category-code', `${label} accepts only its listed codes, not ${value.scheme ? `${value.scheme}:` : ''}${value.value}`, `${at}/value`);
  }
  if (definition.schema !== undefined) {
    for (const issue of checkSchema(definition.schema, valueInstance(value))) {
      c.add('semantic', issue.kind === 'unsupported' ? 'unsupported' : 'error', issue.kind === 'unsupported' ? 'unsupported-constraint' : 'schema', `${label}: ${issue.message}`, at + issue.path);
    }
  }
  if (value.kind === 'structured' && definition.fields) {
    for (const [name, field] of Object.entries(definition.fields)) {
      const part = value.fields[name];
      if (part === undefined || part.kind === 'missing') {
        if (field.required) c.add('semantic', 'warning', 'incomplete-value', `${label} is incomplete: "${name}" is not recorded`, `${at}/fields/${name}`);
        continue;
      }
      checkValueDefinition(c, part, field, `${at}/fields/${name}`, `${label} field "${name}"`, depth + 1);
    }
    for (const name of Object.keys(value.fields)) {
      if (!Object.hasOwn(definition.fields, name)) c.add('semantic', 'warning', 'undeclared-field', `${label} declares no field "${name}"; preserved, not interpreted`, `${at}/fields/${name}`);
    }
  }
}

const relevantTimeOf = (record: ObservationRecord): RelevantTime =>
  record.time.kind === 'subject' || record.time.kind === 'unknown' ? 'not-explicit' : [record.time];

/** "The target is one of `types`": four outcomes, of which only inconsistency is an error. */
function checkTypes(c: Collector, ctx: Context, targetId: string, types: readonly string[], relevant: RelevantTime, at: string, code: 'subject-type' | 'participant-type', what: string) {
  const target = ctx.records.get(targetId);
  if (!target) {
    if (!ctx.dataset) c.add('referential', 'warning', 'unchecked-type', `Record ${targetId} is not available, so ${what}'s type was not checked`, at);
    return;
  }
  let outcome: 'satisfied' | 'unknown' | 'inconsistent' | 'disputed';
  if (target.kind === 'entity' || target.kind === 'source') {
    outcome = classificationOutcome(targetId, types, relevant, ctx.records, ctx.options).outcome;
  } else {
    const type = (target as { type?: { id: string } }).type;
    outcome = !type ? 'unknown' : types.includes(type.id) ? 'satisfied' : 'inconsistent';
  }
  if (outcome === 'unknown') c.add('semantic', 'warning', 'applicability-unknown', `Whether ${targetId} is one of ${types.join(', ')} is not known; ${what} is preserved without asserting compatibility`, at);
  else if (outcome === 'disputed') c.add('semantic', 'warning', 'applicability-disputed', `Accounts disagree whether ${targetId} is one of ${types.join(', ')}`, at);
  else if (outcome === 'inconsistent') c.add('semantic', 'error', code, `${targetId} is recorded as a kind ${what} does not accept (${types.join(', ')})`, at);
}

function periodsOf(record: { validity?: TemporalExtent[] }, participant: Participant): TemporalExtent[] {
  return participant.validity ?? record.validity ?? [];
}

function semantic(record: TemporalRecord, definition: TypeDefinition, c: Collector, ctx: Context) {
  const context = ctx.options;
  const definitionPath = `${definition.id}@${definition.version}`;
  if (definition.kind !== record.kind) {
    c.add('semantic', 'error', 'kind-mismatch', `${definitionPath} defines ${definition.kind} records, not ${record.kind}`, '/type');
    return;
  }
  const temporal = definition.temporal ?? {};

  if (record.kind === 'occurrence' || record.kind === 'observation') {
    if (temporal.extentKinds && !temporal.extentKinds.includes(record.time.kind)) {
      c.add('semantic', 'error', 'extent-kind', `${definitionPath} expects ${temporal.extentKinds.join(' or ')} time, not ${record.time.kind}`, '/time');
    }
  }

  if (record.kind === 'observation') {
    const semantics = definition.semantics ?? {};
    if (definition.id === EXISTENCE.id) {
      const value = record.value;
      if (value.kind !== 'category' || !existenceValues.some(v => v === value.value)) {
        c.add('semantic', 'error', 'invalid-existence', `An existence observation's value is "existed" or "lifecycle"`, '/value');
      } else if (value.value === 'lifecycle' && record.time.kind !== 'interval') {
        c.add('semantic', 'error', 'invalid-existence', 'A lifecycle is an interval from the beginning to the end of existence', '/time');
      } else if (value.value === 'existed' && record.time.kind === 'unknown') {
        c.add('semantic', 'error', 'invalid-existence', 'An existence observation states when the subject existed', '/time');
      }
    }
    if (definition.id === CLASSIFICATION.id && record.value.kind === 'category' && record.value.scheme === TYPE_SCHEME) {
      const value = record.value;
      const named = value.version ? [ctx.definitions.get(typeKey({ id: value.value, version: value.version }))].filter(d => !!d) : ctx.versions.get(value.value) ?? [];
      if (named.length && !named.some(d => d.kind === 'entity' || d.kind === 'source')) {
        c.add('semantic', 'error', 'classification-kind', `${value.value} describes ${named[0]!.kind} records; entities and sources are classified by entity or source types`, '/value');
      }
    }
    if (record.time.kind === 'interval' && record.time.end.kind === 'superseded' && semantics.seriesType !== 'state') {
      c.add('semantic', 'error', 'superseded-not-permitted', `Only a state series holds until superseded; ${definitionPath} is ${semantics.seriesType ? `a ${semantics.seriesType} series` : 'not a series'}`, '/time/end');
    }
    if (record.time.kind === 'subject' && semantics.seriesType && semantics.seriesType !== 'state') {
      c.add('semantic', 'error', 'inherited-time-not-permitted', `A ${semantics.seriesType} reading is a sample and states its own time`, '/time');
    }
    checkValueDefinition(c, record.value, semantics, '/value', definitionPath, 0);
    const subject = semantics.subject;
    if (subject) {
      const target = ctx.records.get(record.subjectId);
      if (target && subject.recordKinds && !subject.recordKinds.includes(target.kind)) {
        c.add('semantic', 'error', 'subject-kind', `${definitionPath} describes ${subject.recordKinds.join(', ')} records, not ${target.kind}`, '/subjectId');
      } else if (subject.types) {
        checkTypes(c, ctx, record.subjectId, subject.types, relevantTimeOf(record), '/subjectId', 'subject-type', definitionPath);
      } else if (!target && !ctx.dataset && subject.recordKinds) {
        c.add('referential', 'warning', 'unchecked-type', `Record ${record.subjectId} is not available, so the subject's kind was not checked`, '/subjectId');
      }
    }
    return;
  }

  if (record.kind !== 'relationship' && record.kind !== 'occurrence') return;
  const participants = record.participants ?? [];
  const roles = new Map((definition.roles ?? []).map(role => [role.id, role]));
  const declared = participants.filter(p => roles.has(p.role));

  // Each participant
  participants.forEach((participant, index) => {
    const at = `/participants/${index}`;
    const role = roles.get(participant.role);
    if (!role) {
      c.add('semantic', 'warning', 'undeclared-role', `${definitionPath} declares no role "${participant.role}"; the participant is preserved, not interpreted`, `${at}/role`);
      return;
    }
    if (role.participantValidity === 'required' && !participant.validity) c.add('semantic', 'error', 'participant-validity-required', `Role "${role.id}" records each participant's period`, at);
    if (role.participantValidity === 'forbidden' && participant.validity) c.add('semantic', 'error', 'participant-validity-forbidden', `Role "${role.id}" does not take participant periods`, `${at}/validity`);
    const target = ctx.records.get(participant.recordId);
    const kinds = role.recordKinds ?? ['entity'];
    if (!target) {
      if (!ctx.dataset && (role.types || role.recordKinds)) {
        c.add('referential', 'warning', 'unchecked-participant', `Record ${participant.recordId} is not available, so its kind and type were not checked`, `${at}/recordId`);
      }
    } else if (!kinds.includes(target.kind)) {
      c.add('semantic', 'error', 'record-kind', `Role "${role.id}" accepts ${kinds.join(', ')} records, not ${target.kind}`, `${at}/recordId`);
    } else if (role.types) {
      const periods = record.kind === 'relationship' ? periodsOf(record, participant) : participant.validity ?? [record.time];
      const relevant: RelevantTime = periods.length && periods.every(p => p.kind !== 'unknown') ? periods : 'not-explicit';
      checkTypes(c, ctx, participant.recordId, role.types, relevant, `${at}/recordId`, 'participant-type', `role "${role.id}"`);
    }
  });

  // Whole record: an unmet minimum is incomplete information; exceeding a maximum contradicts the definition.
  for (const role of definition.roles ?? []) {
    const distinct = new Set(declared.filter(p => p.role === role.id).map(p => p.recordId)).size;
    const { min, max } = role.cardinality ?? {};
    if (min !== undefined && distinct < min) c.add('semantic', 'warning', 'incomplete-cardinality', `Role "${role.id}" has ${distinct} of at least ${min} participant(s) recorded`, '/participants');
    if (max !== undefined && distinct > max) c.add('semantic', 'error', 'cardinality', `Role "${role.id}" allows at most ${max} participant(s); found ${distinct}`, '/participants');
  }
  if (definition.directionality === 'symmetric' && new Set(declared.map(p => p.role)).size > 1) {
    c.add('semantic', 'error', 'asymmetric-roles', `${definitionPath} is symmetric: participants share one role`, '/participants');
  }
  if (record.kind !== 'relationship') return;
  if (temporal.validity === 'required' && !record.validity.length) c.add('semantic', 'error', 'validity-required', `${definitionPath} records validity`, '/validity');
  if (temporal.validity === 'forbidden' && record.validity.length) c.add('semantic', 'error', 'validity-forbidden', `${definitionPath} does not take validity`, '/validity');
  const last = record.validity.at(-1);
  if (last?.kind === 'interval' && last.end.kind === 'superseded' && temporal.succession && last.end.roles
    && [...last.end.roles].sort().join('\u0000') !== [...temporal.succession.roles].sort().join('\u0000')) {
    c.add('semantic', 'error', 'succession-mismatch', `${definitionPath} forms series by ${temporal.succession.roles.join(', ')}; this validity names ${last.end.roles.join(', ')}`, `/validity/${record.validity.length - 1}/end/roles`);
  }
  if (temporal.maxValidityExtents !== undefined && record.validity.length > temporal.maxValidityExtents) {
    c.add('semantic', 'error', 'discontinuous-validity', `${definitionPath} allows at most ${temporal.maxValidityExtents} validity extent(s)`, '/validity');
  }

  // Each participant's period within the relationship
  if (temporal.participantsWithinValidity && record.validity.length) {
    participants.forEach((participant, index) => {
      (participant.validity ?? []).forEach((period, i) => {
        const results = resolvedValidity(record, ctx.records).map(extent => within(period, extent, context));
        const at = `/participants/${index}/validity/${i}`;
        if (results.includes('definite')) return;
        if (results.includes('indeterminate')) c.add('temporal', 'unsupported', 'unevaluated-containment', 'Containment could not be established from the information given', at);
        else if (results.every(r => r === 'impossible')) c.add('temporal', 'error', 'outside-validity', 'Participant period falls outside the relationship validity', at);
        else c.add('temporal', 'warning', 'possibly-outside-validity', 'Participant period may fall outside the relationship validity', at);
      });
    });
  }

  // Each moment
  for (const role of definition.roles ?? []) {
    if (role.concurrentMax === undefined) continue;
    const holders = declared.filter(p => p.role === role.id);
    if (holders.length <= role.concurrentMax) continue;
    const periods = holders.map(p => periodsOf(record, p));
    if (periods.some(list => !list.length)) {
      c.add('semantic', 'unsupported', 'unevaluated-concurrency', `Role "${role.id}": some periods of involvement are not recorded, so concurrency was not evaluated`, '/participants');
      continue;
    }
    const flat = periods.flat();
    const occupied = occupancies(flat, context);
    if ('indeterminate' in occupied) {
      c.add('semantic', 'unsupported', 'unevaluated-concurrency', `Role "${role.id}": ${occupied.indeterminate}`, '/participants');
      continue;
    }
    let offset = 0;
    const perHolder = periods.map(list => occupied.slice(offset, offset += list.length));
    const definite = perHolder.flatMap(list => list.flatMap(o => o.core ? [o.core] : []));
    const possible = perHolder.flatMap(list => list.map(o => o.envelope));
    if (maximumOverlap(definite) > role.concurrentMax) {
      c.add('semantic', 'error', 'concurrent-cardinality', `Role "${role.id}" allows at most ${role.concurrentMax} participant(s) at a time`, '/participants');
    } else if (maximumOverlap(possible) > role.concurrentMax) {
      c.add('semantic', 'warning', 'possible-concurrent-cardinality', `Role "${role.id}" may exceed ${role.concurrentMax} participant(s) at a time`, '/participants');
    }
  }
}

function references(record: TemporalRecord): { id: string; path: string }[] {
  const out: { id: string; path: string }[] = [];
  if ('participants' in record && Array.isArray(record.participants)) {
    record.participants.forEach((p, i) => out.push({ id: p.recordId, path: `/participants/${i}/recordId` }));
  }
  if (record.kind === 'observation') out.push({ id: record.subjectId, path: '/subjectId' });
  record.provenance?.sourceIds?.forEach((id, i) => out.push({ id, path: `/provenance/sourceIds/${i}` }));
  record.provenance?.derivedFrom?.forEach((id, i) => out.push({ id, path: `/provenance/derivedFrom/${i}` }));
  record.lineage?.forEach((link, i) => out.push({ id: link.recordId, path: `/lineage/${i}/recordId` }));
  if ('relatedRecordIds' in record) record.relatedRecordIds?.forEach((id, i) => out.push({ id, path: `/relatedRecordIds/${i}` }));
  const visit = (value: unknown, path: string) => {
    if (!isObject(value)) return;
    if (value.kind === 'reference' && typeof value.recordId === 'string') out.push({ id: value.recordId, path: `${path}/recordId` });
    if (value.kind === 'structured' && isObject(value.fields)) for (const [k, v] of Object.entries(value.fields)) visit(v, `${path}/fields/${k}`);
  };
  if (record.kind === 'observation') visit(record.value, '/value');
  return out;
}

function typeChecks(record: TemporalRecord, c: Collector, ctx: Context) {
  const type = (record as { type?: { id: string; version: string } }).type;
  if (!type) return; // Entities, sources, and unclassified relationships and occurrences.
  const definition = ctx.definitions.get(typeKey(type));
  if (!definition) {
    const known = (ctx.versions.get(type.id) ?? []).map(d => d.version);
    c.add('semantic', 'warning', 'unknown-type', known.length
      ? `Type ${type.id}@${type.version} is not available (known versions: ${known.join(', ')}); foundational structure was validated`
      : `Type ${type.id}@${type.version} is not available; foundational structure was validated`, '/type');
    return;
  }
  semantic(record, definition, c, ctx);
}

/** A registry holding the core vocabulary plus the supplied definitions. */
function withCore(registry: TypeRegistry | undefined): TypeRegistry {
  const combined = new TypeRegistry(coreDefinitions);
  for (const definition of registry?.definitions() ?? []) combined.register(definition);
  return combined;
}

function contextOf(registry: TypeRegistry, records: Map<string, TemporalRecord>, dataset: boolean, options: ValidationOptions): Context {
  const definitions = new Map<string, TypeDefinition>();
  const versions = new Map<string, TypeDefinition[]>();
  for (const definition of registry.definitions()) {
    definitions.set(typeKey(definition), definition);
    versions.set(definition.id, [...(versions.get(definition.id) ?? []), definition]);
  }
  return { definitions, versions, records, dataset, options };
}

/** Validates one record. Referential checks and type constraints on other records need `validateDataset`. */
export function validateRecord(record: unknown, options: ValidationOptions = {}): ValidationResult {
  const id = isObject(record) && typeof record.id === 'string' ? record.id : undefined;
  const c = new Collector(id, '');
  if (structural(record, c, options) && !c.diagnostics.some(d => d.severity === 'error')) {
    typeChecks(record as TemporalRecord, c, contextOf(withCore(options.registry), new Map(), false, options));
  }
  return result(c.diagnostics);
}

/** Records whose `corrects` links form a cycle. */
function correctionCycles(records: Map<string, TemporalRecord>): Set<string> {
  const edges = new Map<string, string[]>();
  for (const [id, record] of records) {
    edges.set(id, (record.lineage ?? []).filter(link => link.relation === 'corrects').map(link => link.recordId));
  }
  const inCycle = new Set<string>();
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      for (const member of path.slice(path.indexOf(id))) inCycle.add(member);
      return;
    }
    state.set(id, 'visiting');
    for (const next of edges.get(id) ?? []) if (edges.has(next)) visit(next, [...path, next]);
    state.set(id, 'done');
  };
  for (const id of edges.keys()) visit(id, [id]);
  return inCycle;
}

// ---------------------------------------------------------------------------
// State concurrency (SPEC §10.5): warnings only; evidence is never removed.

type Equivalence = 'equal' | 'different' | 'unknown';

const numberKinds = new Set(['integer', 'decimal', 'float']);

function equivalence(a: Value, b: Value): Equivalence {
  // Numbers compare by value across integer, decimal and float; a float is read in its shortest decimal form (SPEC §9.3).
  if (numberKinds.has(a.kind) && numberKinds.has(b.kind)) return compareDecimals(numericValue(a)!, numericValue(b)!) === 0 ? 'equal' : 'different';
  if (a.kind !== b.kind) return 'different';
  switch (a.kind) {
    case 'text': {
      const t = b as typeof a;
      if (a.value.normalize('NFC') !== t.value.normalize('NFC')) return 'different';
      return (a.language ?? '') === (t.language ?? '') ? 'equal' : 'unknown';
    }
    case 'category': {
      const t = b as typeof a;
      if ((a.scheme ?? '') !== (t.scheme ?? '')) return 'unknown';
      return a.value === t.value ? 'equal' : 'different';
    }
    case 'quantity': {
      const t = b as typeof a;
      if (a.unit === t.unit) return compareDecimals(a.value, t.value) === 0 ? 'equal' : 'different';
      return unitsCompatible(a.unit, t.unit) ? 'unknown' : 'different';
    }
    case 'money': {
      const t = b as typeof a;
      return a.currency === t.currency && compareDecimals(a.value, t.value) === 0 ? 'equal' : 'different';
    }
    case 'boolean': case 'duration': return a.value === (b as typeof a).value ? 'equal' : 'different';
    case 'reference': return a.recordId === (b as typeof a).recordId ? 'equal' : 'different';
    case 'structured': {
      const t = b as typeof a;
      const names = new Set([...Object.keys(a.fields), ...Object.keys(t.fields)]);
      let out: Equivalence = 'equal';
      for (const name of names) {
        const x = a.fields[name];
        const y = t.fields[name];
        if (!x || !y) { out = 'unknown'; continue; }
        const e = equivalence(x, y);
        if (e === 'different') return 'different';
        if (e === 'unknown') out = 'unknown';
      }
      return out;
    }
    default: return JSON.stringify(a) === JSON.stringify(b) ? 'equal' : 'unknown';
  }
}

/** Records withdrawn by their own party's correction. */
/** Records their own party no longer asserts (SPEC §12.2). */
const correctedBySameParty = (records: Map<string, TemporalRecord>): Set<string> => excludedRecords(records);

const MAX_CONCURRENCY_GROUP = 64;

/** Whether `later` is the value that supersedes `earlier` (SPEC §8.3). */
function supersedes(earlier: ObservationRecord, later: ObservationRecord, ctx: Context): boolean {
  return earlier.time.kind === 'interval' && earlier.time.end.kind === 'superseded' && successorOf(earlier, ctx.records)?.id === later.id;
}

const stable = (value: unknown): string => Array.isArray(value) ? `[${value.map(stable).join(',')}]`
  : isObject(value) ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}` : JSON.stringify(value);

/**
 * SPEC §13.10: a restatement re-expresses its party's earlier claim under a later definition. It keeps the
 * subject and time (or participants and validity), is a later version of the same type or of a type that declares
 * it revises it, and, where that declaration maps fields and codes, carries each mapped value as declared.
 */
function restatements(ctx: Context, push: (d: Diagnostic) => void) {
  const mismatch = (record: TemporalRecord, message: string) =>
    push({ category: 'referential', severity: 'error', code: 'restatement-mismatch', recordId: record.id, path: '/lineage', message });
  const loss = (record: TemporalRecord, message: string) =>
    push({ category: 'semantic', severity: 'warning', code: 'restatement-loss', recordId: record.id, path: '/value', message });
  for (const record of ctx.records.values()) {
    for (const link of record.lineage ?? []) {
      if (link.relation !== 'restates') continue;
      const earlier = ctx.records.get(link.recordId);
      if (!earlier) continue;
      if (earlier.kind !== record.kind) { mismatch(record, `${record.id} restates a ${earlier.kind} as a ${record.kind}`); continue; }
      const now = (record as { type?: { id: string; version: string } }).type;
      const then = (earlier as { type?: { id: string; version: string } }).type;
      const definition = now && ctx.definitions.get(typeKey(now));
      const revision = definition?.revises;
      const revisesEarlier = !!(revision && then && (revision.id ?? now!.id) === then.id && revision.version === then.version);
      if (now && then && !(now.id === then.id && compareVersions(now.version, then.version) > 0) && !(revision && (revision.id ?? now.id) === then.id)) {
        mismatch(record, `${record.id} restates ${earlier.id} but ${now.id}@${now.version} is neither a later version of ${then.id} nor declared to revise it`);
        continue;
      }
      // The same claim: the same subject and time, or the same participants and validity.
      if (record.kind === 'observation' && earlier.kind === 'observation') {
        if (record.subjectId !== earlier.subjectId || stable(record.time) !== stable(earlier.time)) { mismatch(record, `${record.id} restates ${earlier.id} about a different subject or time`); continue; }
      } else if ('participants' in record && 'participants' in earlier) {
        const ids = (r: { participants?: { recordId: string }[] }) => stable((r.participants ?? []).map(p => p.recordId).sort());
        const when = (r: TemporalRecord) => stable(r.kind === 'relationship' ? r.validity : r.kind === 'occurrence' ? r.time : null);
        if (ids(record) !== ids(earlier) || when(record) !== when(earlier)) { mismatch(record, `${record.id} restates ${earlier.id} with different participants or time`); continue; }
      }
      if (!revisesEarlier || record.kind !== 'observation' || earlier.kind !== 'observation') continue;
      // Carry the earlier value through the declared mapping and compare.
      const lost: string[] = [];
      const carry = (value: Value, at: string): Value | undefined => {
        if (value.kind === 'category' && revision!.codes && value.value in revision!.codes) {
          const code = revision!.codes[value.value];
          if (code === null) { lost.push(`${at || 'value'} code ${value.value}`); return undefined; }
          return { ...value, value: code! };
        }
        if (value.kind === 'structured') {
          const fields: { [name: string]: Value } = {};
          for (const [name, field] of Object.entries(value.fields)) {
            const renamed = revision!.fields && name in revision!.fields ? revision!.fields[name] : name;
            if (renamed === null) { lost.push(`field ${name}`); continue; }
            const carried = carry(field, `${at}/${name}`);
            if (carried) fields[renamed!] = carried;
          }
          return { kind: 'structured', fields };
        }
        return value;
      };
      const expected = carry(earlier.value, '');
      const agrees = (e: Value | undefined, a: Value | undefined): boolean => {
        if (!e) return true;
        if (!a) return false;
        if (e.kind === 'structured' && a.kind === 'structured') return Object.entries(e.fields).every(([k, v]) => agrees(v, a.fields[k]));
        return equivalence(e, a) === 'equal';
      };
      if (!agrees(expected, record.value)) mismatch(record, `${record.id} does not carry ${earlier.id}'s value as ${now!.id}@${now!.version} declares`);
      else if (lost.length) loss(record, `Not carried from ${earlier.id}: ${lost.join(', ')}`);
    }
  }
}

/**
 * SPEC §8.4: relationships of a type that declares `temporal.succession` hold one at a time per the
 * participants in those roles. A relationship and the one that supersedes it share a boundary and never overlap.
 */
function succession(ctx: Context, push: (d: Diagnostic) => void) {
  const withdrawn = correctedBySameParty(ctx.records);
  const groups = new Map<string, RelationshipRecord[]>();
  for (const record of ctx.records.values()) {
    if (record.kind !== 'relationship' || !record.type || withdrawn.has(record.id)) continue;
    const roles = ctx.definitions.get(typeKey(record.type))?.temporal?.succession?.roles;
    if (!roles?.length) continue;
    const key = JSON.stringify([record.type.id, record.basis, record.scenarioId ?? null,
      [...roles].sort().map(role => [role, record.participants.filter(p => p.role === role).map(p => p.recordId).sort()])]);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  for (const group of groups.values()) {
    if (group.length < 2 || group.length > MAX_CONCURRENCY_GROUP) continue;
    const resolved = new Map(group.map(r => [r.id, resolvedValidity(r, ctx.records)]));
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i]!, b = group[j]!;
      if (successorOf(a, ctx.records)?.id === b.id || successorOf(b, ctx.records)?.id === a.id) continue;
      let worst: Truth = 'impossible';
      for (const x of resolved.get(a.id)!) for (const y of resolved.get(b.id)!) {
        let t: Truth;
        try { t = intersects(x, y, ctx.options); } catch { t = 'indeterminate'; }
        if (t === 'definite' || (t === 'possible' && worst !== 'definite') || (t === 'indeterminate' && worst === 'impossible')) worst = t;
      }
      if (worst === 'impossible') continue;
      const code = worst === 'definite' ? 'concurrent-succession' : worst === 'possible' ? 'concurrent-succession-possible' : 'concurrency-unevaluated';
      push({ category: 'semantic', severity: worst === 'indeterminate' ? 'unsupported' : 'warning', code, recordId: b.id, path: '/validity',
        message: `${a.id} and ${b.id} are of one succession and ${worst === 'definite' ? 'overlap' : worst === 'possible' ? 'may overlap' : 'could not be compared'}` });
    }
  }
}

function concurrency(ctx: Context, push: (d: Diagnostic) => void) {
  const groups = new Map<string, ObservationRecord[]>();
  for (const record of ctx.records.values()) {
    if (record.kind !== 'observation' || !record.type) continue;
    const definition = ctx.definitions.get(typeKey(record.type));
    const semantics = definition?.semantics;
    if (!semantics?.concurrentMax || semantics.seriesType !== 'state' || record.value.kind === 'missing') continue;
    const key = JSON.stringify([record.type.id, record.subjectId, record.basis, record.scenarioId ?? null]);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  if (!groups.size) return;
  const withdrawn = correctedBySameParty(ctx.records);
  const unsupported = (record: ObservationRecord, message: string) =>
    push({ category: 'semantic', severity: 'unsupported', code: 'concurrency-unevaluated', message, path: '/time', recordId: record.id });
  for (const group of groups.values()) {
    const live = group.filter(r => !withdrawn.has(r.id));
    if (live.length < 2) continue;
    // Minor and patch versions of one major are compatible (SPEC §13.9) and are compared; major versions
    // are compared only once records are restated.
    if (new Set(live.map(r => r.type.version.split('.')[0])).size > 1) {
      unsupported(live[0]!, `Observations of ${live[0]!.type.id} under different major versions were not compared: restate them under one version`);
      continue;
    }
    const keySets = new Set(live.map(r => Object.keys(r.dimensions ?? {}).sort().join('\u0000')));
    if (keySets.size > 1) unsupported(live[0]!, `Observations of ${live[0]!.type.id} with different dimension keys were not compared`);
    const bySeries = new Map<string, ObservationRecord[]>();
    for (const r of live) {
      const dims = JSON.stringify(Object.entries(r.dimensions ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      bySeries.set(dims, [...(bySeries.get(dims) ?? []), r]);
    }
    const limit = ctx.definitions.get(typeKey(live[0]!.type))!.semantics!.concurrentMax!;
    for (const series of bySeries.values()) {
      if (series.length <= limit) continue;
      if (series.length > MAX_CONCURRENCY_GROUP) {
        unsupported(series[0]!, `${series.length} comparable states exceed the ${MAX_CONCURRENCY_GROUP} this implementation compares`);
        continue;
      }
      // Pairwise relation: definite or possible concurrency of different values; null when not evaluated.
      const n = series.length;
      const edge: (Truth | null | 'none')[][] = Array.from({ length: n }, () => Array<Truth | null | 'none'>(n).fill('none'));
      let missingPairs = false;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = series[i]!;
        const b = series[j]!;
        const same = equivalence(a.value, b.value);
        if (same === 'equal') continue;
        let overlap: Truth | null;
        if (a.time.kind === 'subject' && b.time.kind === 'subject') overlap = 'definite';
        else if (a.time.kind === 'subject' || b.time.kind === 'subject') overlap = null;
        // A value and the one that supersedes it share one boundary, so they never overlap.
        else if (supersedes(a, b, ctx) || supersedes(b, a, ctx)) overlap = 'impossible';
        else {
          try {
            overlap = intersects(resolvedTime(a, ctx.records), resolvedTime(b, ctx.records), ctx.options);
          } catch {
            overlap = null;
          }
          if (overlap === 'indeterminate') overlap = null;
        }
        if (overlap === null) { missingPairs = true; edge[i]![j] = edge[j]![i] = null; continue; }
        if (overlap === 'impossible') continue;
        const truth: Truth = same === 'unknown' && overlap === 'definite' ? 'possible' : overlap;
        edge[i]![j] = edge[j]![i] = truth;
      }
      // A set of limit + 1 records, pairwise concurrent: exact for single extents (Helly's theorem on the line).
      const find = (accept: (t: Truth | null | 'none') => boolean): number[] | undefined => {
        const pick = (chosen: number[], start: number): number[] | undefined => {
          if (chosen.length === limit + 1) return chosen;
          for (let k = start; k < n; k++) if (chosen.every(x => accept(edge[x]![k]!))) {
            const found = pick([...chosen, k], k + 1);
            if (found) return found;
          }
          return undefined;
        };
        return pick([], 0);
      };
      const definite = find(t => t === 'definite');
      const possible = definite ? undefined : find(t => t === 'definite' || t === 'possible');
      const hit = definite ?? possible;
      if (hit) {
        const ids = hit.map(i => series[i]!.id);
        push({
          category: 'semantic', severity: 'warning', code: definite ? 'concurrent-states' : 'concurrent-states-possible',
          message: `${ids.join(', ')}: more than ${limit} value(s) of ${series[0]!.type.id} ${definite ? 'hold' : 'may hold'} at once for ${series[0]!.subjectId}. All are kept.`,
          path: '/value', recordId: ids[0]!,
        });
      }
      if (missingPairs && !definite) unsupported(series[0]!, `Some states of ${series[0]!.type.id} could not be compared jointly (inherited and explicit times, or uncertain bounds)`);
    }
  }
}

/**
 * Validates a dataset: every record, its references, and its types against the
 * dataset's own definitions plus any supplied registry (for private or
 * locally held definitions).
 */
export function validateDataset(dataset: DatasetLike, options: ValidationOptions = {}): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  const registry = withCore(options.registry);
  if (Array.isArray(dataset.typeDefinitions)) {
    dataset.typeDefinitions.forEach((definition, index) => {
      let problems;
      try {
        problems = registry.register(definition as TypeDefinition);
      } catch (error) {
        problems = [{ severity: 'error' as const, code: 'version-conflict', message: (error as Error).message, path: '' }];
      }
      for (const p of problems) diagnostics.push({ category: 'semantic', severity: p.severity, code: p.code, message: p.message, path: `/typeDefinitions/${index}${p.path}` });
    });
  } else if (dataset.typeDefinitions !== undefined) {
    diagnostics.push({ category: 'structural', severity: 'error', code: 'invalid-dataset', message: 'typeDefinitions must be an array', path: '/typeDefinitions' });
  }
  if (!Array.isArray(dataset.records)) {
    diagnostics.push({ category: 'structural', severity: 'error', code: 'invalid-dataset', message: 'records must be an array', path: '/records' });
    return result(diagnostics);
  }
  const records = dataset.records;
  const byId = new Map<string, TemporalRecord>();
  records.forEach((record, index) => {
    if (isObject(record) && typeof record.id === 'string') {
      if (byId.has(record.id)) diagnostics.push({ category: 'structural', severity: 'error', code: 'duplicate-id', message: `Duplicate record id ${record.id}`, path: `/records/${index}/id`, recordId: record.id });
      byId.set(record.id, record as TemporalRecord);
    }
  });
  const ctx = contextOf(registry, byId, true, options);
  const declared = isObject(dataset.metadata) && Array.isArray(dataset.metadata.unresolvedReferences) ? dataset.metadata.unresolvedReferences : [];
  const external = new Set<string>([...(options.externalReferences ?? []), ...declared.filter((x): x is string => typeof x === 'string')]);
  const valid = new Set<string>();
  records.forEach((record, index) => {
    const id = isObject(record) && typeof record.id === 'string' ? record.id : undefined;
    const c = new Collector(id, `/records/${index}`);
    if (structural(record, c, options) && !c.diagnostics.some(d => d.severity === 'error')) {
      const r = record as TemporalRecord;
      valid.add(r.id);
      for (const ref of references(r)) {
        if (!byId.has(ref.id) && !external.has(ref.id)) {
          c.add('referential', 'warning', 'unresolved-reference', `Reference ${ref.id} does not resolve within the dataset`, ref.path);
        }
      }
      typeChecks(r, c, ctx);
      if (r.kind === 'observation' && r.time.kind === 'subject') {
        const resolved = applicability(r, byId);
        if (resolved.form === 'cycle') c.add('referential', 'error', 'applicability-cycle', `Inherited time returns to itself: ${resolved.path.join(' → ')}`, '/time');
      }
    }
    diagnostics.push(...c.diagnostics);
  });
  // Concurrency is evaluated only over structurally valid records.
  const validOnly = { ...ctx, records: new Map([...byId].filter(([id]) => valid.has(id))) };
  // Index diagnostic paths only when needed. Duplicate IDs still point to their first occurrence.
  let recordIndices: Map<string, number> | undefined;
  const report = (d: Diagnostic) => {
    if (!recordIndices) {
      const firstIndex = new Map<string, number>();
      records.forEach((record, index) => {
        if (isObject(record) && typeof record.id === 'string' && !firstIndex.has(record.id)) {
          firstIndex.set(record.id, index);
        }
      });
      recordIndices = firstIndex;
    }
    const index = d.recordId === undefined ? -1 : (recordIndices.get(d.recordId) ?? -1);
    diagnostics.push({ ...d, path: `/records/${index}${d.path}` });
  };
  concurrency(validOnly, report);
  succession(validOnly, report);
  restatements(validOnly, report);
  // SPEC §12.3: a cycle of withdrawals is invalid and withdraws nothing.
  for (const cycle of exclusions(validOnly.records).cycles) {
    report({ category: 'referential', severity: 'error', code: 'withdrawal-cycle', recordId: cycle[0]!, path: '/subjectId',
      message: `Withdrawals form a cycle: ${cycle.join(' → ')}` });
  }
  // Required features: the core defines none, so a listed feature must be one the caller declares it supports.
  if (dataset.requiredFeatures !== undefined) {
    if (!Array.isArray(dataset.requiredFeatures)) {
      diagnostics.push({ category: 'structural', severity: 'error', code: 'invalid-required-features', message: 'requiredFeatures must be an array', path: '/requiredFeatures' });
    } else {
      dataset.requiredFeatures.forEach((feature, index) => {
        const level = options.features?.[String(feature)];
        if (level === 'interpret') {
          diagnostics.push({ category: 'structural', severity: 'unsupported', code: 'unevaluable-required-feature', message: `Feature ${String(feature)} is interpreted but not evaluated`, path: `/requiredFeatures/${index}` });
        } else if (level !== 'evaluate') {
          diagnostics.push({ category: 'structural', severity: 'error', code: 'unsupported-required-feature', message: `This implementation cannot interpret required feature ${String(feature)}`, path: `/requiredFeatures/${index}` });
        }
      });
    }
  }
  for (const id of correctionCycles(byId)) {
    diagnostics.push({ category: 'referential', severity: 'error', code: 'correction-cycle', message: `Record ${id} is part of a cycle of corrections`, path: '/lineage', recordId: id });
  }
  return result(diagnostics);
}
