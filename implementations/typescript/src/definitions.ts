/**
 * Declarative semantic type definitions (SPEC §13).
 *
 * A definition gives meaning to a foundational record kind without changing
 * its structure. Definitions are data: no executable code, no network access,
 * no central registry. A registry is a local, in-memory collection; private
 * definitions need no publication or approval.
 */
import { SemanticError } from './errors.ts';

import { recordKinds } from './records.ts';
import { checkSchema } from './schema.ts';
import { valueKinds } from './values.ts';
import type { DefinitionProblem, FieldDefinition, Localization, ObservationSemantics, TypeDefinition, TypePackage } from './types/definitions.ts';
import type { RecordKind, TypeReference } from './types/records.ts';
import type { JsonSchema } from './types/schema.ts';
import type { ValueKind } from './types/values.ts';

const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9][A-Za-z0-9_-]*)+$/;

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const roleIdPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const definitionFields = new Set([
  'id', 'version', 'kind', 'labels', 'descriptions', 'roles', 'directionality', 'inverse', 'temporal', 'semantics', 'extensions',
  'revises',
]);

const roleFields = new Set(['id', 'labels', 'descriptions', 'cardinality', 'concurrentMax', 'recordKinds', 'types', 'participantValidity']);

/** Nesting this implementation evaluates. The specification requires at least 8; deeper content is unsupported, never invalid. */
export const MAX_VALUE_DEPTH = 32;

/** A namespaced identifier: two or more dot-separated segments, e.g. `org.example.mentorship`. */
export const isTypeId = (value: unknown): value is string => typeof value === 'string' && idPattern.test(value);

export const isVersion = (value: unknown): value is string => typeof value === 'string' && versionPattern.test(value);

export const typeKey = (ref: TypeReference) => `${ref.id}@${ref.version}`;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

type Add = (severity: DefinitionProblem['severity'], code: string, message: string, at: string) => void;

const isKindList = (value: unknown) => Array.isArray(value) && value.length > 0 && value.every(kind => recordKinds.some(known => known === kind));

/** Checks a value definition and, recursively, its fields. */
function valueDefinitionProblems(d: Record<string, unknown>, at: string, add: Add, depth: number) {
  if (depth > MAX_VALUE_DEPTH) return add('unsupported', 'nesting-depth', `Value definitions nested deeper than ${MAX_VALUE_DEPTH} levels are not evaluated`, at);
  if (d.valueKinds !== undefined && !(Array.isArray(d.valueKinds) && d.valueKinds.length && d.valueKinds.every(kind => valueKinds.includes(kind as ValueKind)))) {
    add('error', 'invalid-value-kinds', 'valueKinds lists one or more value kinds', `${at}/valueKinds`);
  }
  if (d.unit !== undefined && typeof d.unit !== 'string') add('error', 'invalid-unit', 'unit is a unit code', `${at}/unit`);
  if (d.fields !== undefined) {
    if (!isObject(d.fields)) add('error', 'invalid-fields', 'fields maps names to value definitions', `${at}/fields`);
    else {
      if (Array.isArray(d.valueKinds) && !d.valueKinds.includes('structured')) add('error', 'fields-not-applicable', 'Only structured values have fields', `${at}/fields`);
      for (const [name, field] of Object.entries(d.fields)) {
        if (!isObject(field)) { add('error', 'invalid-field', `Field "${name}" must be a value definition`, `${at}/fields/${name}`); continue; }
        if (field.required !== undefined && typeof field.required !== 'boolean') add('error', 'invalid-field', 'required is true or false', `${at}/fields/${name}/required`);
        valueDefinitionProblems(field, `${at}/fields/${name}`, add, depth + 1);
      }
    }
  }
  if (d.categories !== undefined) {
    const c = d.categories;
    if (!isObject(c)) add('error', 'invalid-categories', 'categories is an object', `${at}/categories`);
    else {
      if (c.closed !== undefined && typeof c.closed !== 'boolean') add('error', 'invalid-categories', 'closed is true or false', `${at}/categories/closed`);
      if (c.codes !== undefined && !(isObject(c.codes) && Object.values(c.codes).every(isObject))) add('error', 'invalid-categories', 'codes maps each code to its labels and descriptions', `${at}/categories/codes`);
      if (c.schemes !== undefined && !(Array.isArray(c.schemes) && c.schemes.every(x => typeof x === 'string' && x))) add('error', 'invalid-categories', 'schemes lists classification identifiers', `${at}/categories/schemes`);
      if (c.closed === true && !isObject(c.codes)) add('error', 'invalid-categories', 'A closed set lists its codes', `${at}/categories`);
    }
  }
  if (d.schema !== undefined) {
    for (const issue of checkSchema(d.schema as JsonSchema, null).filter(i => i.kind === 'unsupported')) {
      add('unsupported', 'unsupported-constraint', issue.message, `${at}/schema${issue.path}`);
    }
  }
}

/** Structural problems in a definition. Unknown fields are preserved and reported as warnings. */
/** Orders semantic versions: negative when a precedes b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

export function definitionProblems(value: unknown, path = ''): DefinitionProblem[] {
  const problems: DefinitionProblem[] = [];
  const add: Add = (severity, code, message, at) => problems.push({ severity, code, message, path: at });
  if (!isObject(value)) return [{ severity: 'error', code: 'invalid-definition', message: 'Definition must be an object', path }];
  const d = value;
  if (!isTypeId(d.id)) add('error', 'invalid-type-id', 'Type identifiers are namespaced: two or more dot-separated segments', `${path}/id`);
  if (!isVersion(d.version)) add('error', 'invalid-version', 'Versions use semantic versioning (MAJOR.MINOR.PATCH)', `${path}/version`);
  if (!recordKinds.some(kind => kind === d.kind)) add('error', 'invalid-kind', `Unknown foundational kind: ${String(d.kind)}`, `${path}/kind`);
  for (const key of Object.keys(d)) if (!definitionFields.has(key)) add('warning', 'unknown-definition-field', `Unknown field "${key}" preserved without interpretation`, `${path}/${key}`);
  if (d.roles !== undefined) {
    if (d.kind !== 'relationship' && d.kind !== 'occurrence') add('error', 'roles-not-applicable', 'Only relationships and occurrences have participant roles', `${path}/roles`);
    if (!Array.isArray(d.roles)) add('error', 'invalid-roles', 'roles must be an array', `${path}/roles`);
    else {
      const ids = new Set<string>();
      d.roles.forEach((role: unknown, index) => {
        const at = `${path}/roles/${index}`;
        if (!isObject(role) || typeof role.id !== 'string' || !roleIdPattern.test(role.id)) return add('error', 'invalid-role', 'Roles need a stable identifier', at);
        if (ids.has(role.id)) add('error', 'duplicate-role', `Duplicate role "${role.id}"`, at);
        ids.add(role.id);
        for (const key of Object.keys(role)) if (!roleFields.has(key)) add('warning', 'unknown-definition-field', `Unknown role field "${key}" preserved without interpretation`, `${at}/${key}`);
        const c = role.cardinality;
        if (c !== undefined) {
          const ok = isObject(c) && (c.min === undefined || (Number.isInteger(c.min) && (c.min as number) >= 0))
            && (c.max === undefined || (Number.isInteger(c.max) && (c.max as number) >= 1))
            && !(typeof c.min === 'number' && typeof c.max === 'number' && c.min > c.max);
          if (!ok) add('error', 'invalid-cardinality', 'Cardinality needs integers with 0 ≤ min ≤ max, max ≥ 1', `${at}/cardinality`);
        }
        if (role.concurrentMax !== undefined && !(Number.isInteger(role.concurrentMax) && (role.concurrentMax as number) >= 1)) {
          add('error', 'invalid-cardinality', 'concurrentMax must be a positive integer', `${at}/concurrentMax`);
        }
        if (role.recordKinds !== undefined && !isKindList(role.recordKinds)) add('error', 'invalid-record-kinds', 'recordKinds lists foundational record kinds', `${at}/recordKinds`);
        if (role.types !== undefined && !(Array.isArray(role.types) && role.types.every(isTypeId))) add('error', 'invalid-types', 'types lists type identifiers', `${at}/types`);
        if (role.participantValidity !== undefined && !['allowed', 'required', 'forbidden'].includes(String(role.participantValidity))) {
          add('error', 'invalid-role', 'participantValidity is allowed, required or forbidden', `${at}/participantValidity`);
        }
      });
    }
  }
  if (d.directionality !== undefined) {
    if (d.kind !== 'relationship') add('error', 'not-applicable', 'Directionality applies to relationships', `${path}/directionality`);
    if (d.directionality !== 'directed' && d.directionality !== 'symmetric') add('error', 'invalid-directionality', 'directionality is directed or symmetric', `${path}/directionality`);
  }
  if (d.inverse !== undefined) {
    if (!isObject(d.inverse)) add('error', 'invalid-inverse', 'inverse carries labels', `${path}/inverse`);
    else for (const key of Object.keys(d.inverse)) if (key !== 'labels') add('warning', 'unknown-definition-field', `Unknown inverse field "${key}" preserved without interpretation`, `${path}/inverse/${key}`);
  }
  if (d.semantics !== undefined) {
    const s = d.semantics;
    if (!isObject(s)) add('error', 'invalid-semantics', 'semantics is an object', `${path}/semantics`);
    else {
      if (d.kind !== 'observation') add('error', 'not-applicable', 'Value semantics apply to observation types', `${path}/semantics`);
      valueDefinitionProblems(s, `${path}/semantics`, add, 0);
      if (s.subject !== undefined) {
        if (!isObject(s.subject)) add('error', 'invalid-subject', 'subject constrains recordKinds and types', `${path}/semantics/subject`);
        else {
          if (s.subject.recordKinds !== undefined && !isKindList(s.subject.recordKinds)) add('error', 'invalid-record-kinds', 'recordKinds lists foundational record kinds', `${path}/semantics/subject/recordKinds`);
          if (s.subject.types !== undefined && !(Array.isArray(s.subject.types) && s.subject.types.every(isTypeId))) add('error', 'invalid-types', 'types lists type identifiers', `${path}/semantics/subject/types`);
        }
      }
      if (s.concurrentMax !== undefined) {
        if (!(Number.isInteger(s.concurrentMax) && (s.concurrentMax as number) >= 1)) add('error', 'invalid-cardinality', 'concurrentMax must be a positive integer', `${path}/semantics/concurrentMax`);
        if (s.seriesType !== 'state') add('error', 'not-applicable', 'concurrentMax applies to state series', `${path}/semantics/concurrentMax`);
      }
    }
  }
  if (d.revises !== undefined) {
    const r = d.revises;
    const mapping = (value: unknown) => value === undefined || (isObject(value) && Object.values(value).every(v => v === null || typeof v === 'string'));
    if (!isObject(r) || !isVersion(r.version) || (r.id !== undefined && !isTypeId(r.id)) || !mapping(r.fields) || !mapping(r.codes)) {
      add('error', 'invalid-revision', 'revises names an earlier version (and id, when it changed), with optional field and code mappings to names or null', `${path}/revises`);
    } else if ((r.id === undefined || r.id === d.id) && isVersion(d.version) && compareVersions(r.version as string, d.version as string) >= 0) {
      add('error', 'invalid-revision', 'A revision revises an earlier version', `${path}/revises/version`);
    }
  }
  const temporal = d.temporal;
  if (isObject(temporal)) {
    for (const key of Object.keys(temporal)) {
      if (!['validity', 'maxValidityExtents', 'participantsWithinValidity', 'extentKinds', 'succession'].includes(key)) {
        add('unsupported', 'unsupported-constraint', `Temporal constraint "${key}" is not supported and is not evaluated`, `${path}/temporal/${key}`);
      }
    }
    if (temporal.succession !== undefined) {
      const succession = temporal.succession as { roles?: unknown };
      const declared = new Set(Array.isArray(d.roles) ? d.roles.map(r => (r as { id?: unknown }).id) : []);
      if (d.kind !== 'relationship') add('error', 'not-applicable', 'succession applies to relationship types', `${path}/temporal/succession`);
      else if (!isObject(succession) || !Array.isArray(succession.roles) || !succession.roles.length || !succession.roles.every(r => typeof r === 'string' && declared.has(r))) {
        add('error', 'invalid-succession', 'succession names one or more of the type\'s roles', `${path}/temporal/succession`);
      }
    }
    if (temporal.extentKinds !== undefined && !(Array.isArray(temporal.extentKinds)
      && temporal.extentKinds.every(k => ['point', 'interval', 'window', 'unknown', 'subject'].includes(String(k))))) {
      add('error', 'invalid-extent-kinds', 'extentKinds lists point, interval, window, unknown or subject', `${path}/temporal/extentKinds`);
    }
  }
  return problems;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

/**
 * A local collection of definitions. Each `id@version` is immutable once
 * registered: registering different content under the same version is
 * rejected, so earlier versions keep their original meaning.
 */
export class TypeRegistry {
  #definitions = new Map<string, TypeDefinition>();
  #localizations = new Map<string, Localization[]>();

  constructor(definitions: Iterable<TypeDefinition> = []) {
    for (const definition of definitions) this.register(definition);
  }

  /** Registers a definition. Returns problems; throws `SemanticError` on a conflicting redefinition. */
  register(definition: TypeDefinition): DefinitionProblem[] {
    const problems = definitionProblems(definition);
    if (problems.some(problem => problem.severity === 'error')) return problems;
    const key = typeKey(definition);
    const existing = this.#definitions.get(key);
    if (existing && canonical(existing) !== canonical(definition)) {
      throw new SemanticError('version-conflict', `${key} is already registered with different content; publish a new version instead`);
    }
    this.#definitions.set(key, structuredClone(definition));
    return problems;
  }

  has(ref: TypeReference): boolean {
    return this.#definitions.has(typeKey(ref));
  }

  get(ref: TypeReference): TypeDefinition | undefined {
    const definition = this.#definitions.get(typeKey(ref));
    return definition && structuredClone(definition);
  }

  /** Registered versions of a type, in registration order. */
  versions(id: string): string[] {
    return [...this.#definitions.values()].filter(definition => definition.id === id).map(definition => definition.version);
  }

  definitions(): TypeDefinition[] {
    return [...this.#definitions.values()].map(definition => structuredClone(definition));
  }

  addLocalization(localization: Localization): void {
    const key = typeKey({ id: localization.typeId, version: localization.version });
    const list = (this.#localizations.get(key) ?? []).filter(entry => entry.language !== localization.language);
    this.#localizations.set(key, [...list, structuredClone(localization)]);
  }

  /**
   * Display label for a type, one of its roles, a category code or a structured
   * field (dotted path) in the first available language. Falls back to the
   * definition's own labels, then the identifier.
   */
  label(ref: TypeReference, languages: readonly string[], part?: { role?: string; code?: string; field?: string }): string {
    const localizations = this.#localizations.get(typeKey(ref)) ?? [];
    const definition = this.#definitions.get(typeKey(ref));
    const field = part?.field ? part.field.split('.').reduce<FieldDefinition | ObservationSemantics | undefined>(
      (node, name) => node?.fields?.[name], definition?.semantics) as FieldDefinition | undefined : undefined;
    for (const language of languages) {
      const localization = localizations.find(entry => entry.language === language);
      const text = part?.role ? localization?.roles?.[part.role]?.label
        : part?.code ? localization?.codes?.[part.code]?.label
          : part?.field ? localization?.fields?.[part.field]?.label : localization?.label;
      if (text) return text;
      const own = part?.role ? definition?.roles?.find(role => role.id === part.role)?.labels?.[language]
        : part?.code ? definition?.semantics?.categories?.codes?.[part.code]?.labels?.[language]
          : part?.field ? field?.labels?.[language] : definition?.labels?.[language];
      if (own) return own;
    }
    return part?.role ?? part?.code ?? part?.field ?? ref.id;
  }

  /** Definitions referenced by `refs` that are registered, for a portable dataset or package. */
  closure(refs: Iterable<TypeReference>): TypeDefinition[] {
    const out = new Map<string, TypeDefinition>();
    for (const ref of refs) {
      const definition = this.#definitions.get(typeKey(ref));
      if (definition) out.set(typeKey(ref), structuredClone(definition));
    }
    return [...out.values()];
  }

  /**
   * Exports definitions as a package. Contains
   * no records, so sharing a vocabulary discloses nothing about its use.
   */
  exportPackage(options: { refs?: TypeReference[]; namespace?: string; name?: string; version?: string; specificationVersion: string }): TypePackage {
    const chosen = options.refs ?? [...this.#definitions.values()].filter(definition =>
      !options.namespace || definition.id === options.namespace || definition.id.startsWith(`${options.namespace}.`));
    const definitions = this.closure(chosen);
    const keys = new Set(definitions.map(typeKey));
    const localizations = [...this.#localizations.entries()].filter(([key]) => keys.has(key)).flatMap(([, list]) => list);
    return {
      kind: 'type-package', specificationVersion: options.specificationVersion,
      ...(options.name && { name: options.name }), ...(options.version && { version: options.version }),
      definitions, ...(localizations.length && { localizations: structuredClone(localizations) }),
    };
  }

  /** Imports a package. Conflicting redefinitions are reported, not applied. */
  importPackage(value: unknown): DefinitionProblem[] {
    if (!isObject(value) || value.kind !== 'type-package' || !Array.isArray(value.definitions)) {
      return [{ severity: 'error', code: 'invalid-package', message: 'Not a type package', path: '' }];
    }
    const problems: DefinitionProblem[] = [];
    value.definitions.forEach((definition, index) => {
      try {
        problems.push(...this.register(definition as TypeDefinition).map(problem => ({ ...problem, path: `/definitions/${index}${problem.path}` })));
      } catch (error) {
        problems.push({ severity: 'error', code: (error as SemanticError).code ?? 'invalid-definition', message: (error as Error).message, path: `/definitions/${index}` });
      }
    });
    if (Array.isArray(value.localizations)) for (const localization of value.localizations) this.addLocalization(localization as Localization);
    return problems;
  }
}
