/**
 * Scalar bounds with JSON Schema 2020-12 keyword meanings, for declarative
 * value validation (SPEC §13.5).
 *
 * Keywords outside the subset are reported as unsupported constraints rather
 * than treated as satisfied. `pattern` and `format` are deliberately
 * unsupported: arbitrary regular expressions cannot be evaluated within a
 * guaranteed resource bound.
 */
import { compareDecimals, decimalString, isMultipleOf } from './values.ts';
import type { JsonSchema, SchemaIssue } from './types/schema.ts';
import type { Value } from './types/values.ts';

const annotations = new Set(['$schema', '$id', '$comment', 'title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly']);

/**
 * Scalar bounds only (SPEC §13.5). Structure is described by value
 * definitions (`fields`), enumerations by `categories` and kinds by
 * `valueKinds`, so the structural JSON Schema keywords are not needed.
 */
const supported = new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength']);

/** Exact decimals are compared numerically without passing through floating point. */
type Decimal = { $decimal: string };
type Instance = null | boolean | number | string | Decimal | Instance[] | { [key: string]: Instance };

const isDecimal = (value: unknown): value is Decimal => !!value && typeof value === 'object' && '$decimal' in value;

const isNumeric = (value: Instance) => typeof value === 'number' || isDecimal(value);

const numeric = (value: Instance) => isDecimal(value) ? value.$decimal : decimalString(value as number);

/** The JSON instance a schema sees for a typed value. Numbers keep exact decimal semantics. */
export function valueInstance(value: Value): Instance {
  switch (value.kind) {
    case 'boolean': return value.value;
    case 'float': return value.value;
    case 'integer': case 'decimal': case 'quantity': case 'money': return { $decimal: value.value };
    case 'text': case 'category': return value.value;
    case 'reference': return value.recordId;
    case 'structured': return Object.fromEntries(Object.entries(value.fields).map(([name, field]) => [name, valueInstance(field)]));
    case 'geometry': return JSON.parse(JSON.stringify(value.value)) as Instance;
    case 'temporal': return JSON.parse(JSON.stringify(value.position ?? value.extent)) as Instance;
    case 'duration': return value.value;
    case 'missing': return null;
  }
}

/** Checks a scalar value against the bounds subset. Returns violations and unsupported keywords. */
export function checkSchema(schema: JsonSchema, instance: Instance, path = ''): SchemaIssue[] {
  if (schema === true) return [];
  if (schema === false) return [{ kind: 'violation', keyword: 'false', message: 'No value is permitted', path }];
  const issues: SchemaIssue[] = [];
  const fail = (keyword: string, message: string) => issues.push({ kind: 'violation', keyword, message, path });
  for (const keyword of Object.keys(schema)) {
    if (!supported.has(keyword) && !annotations.has(keyword)) {
      issues.push({ kind: 'unsupported', keyword, message: `Schema keyword "${keyword}" is not supported and was not evaluated`, path });
    }
  }
  const s = schema;
  if (isNumeric(instance)) {
    const n = numeric(instance);
    const bound = (keyword: string, test: (order: number) => boolean) => {
      const limit = s[keyword];
      if (typeof limit === 'number' && !test(compareDecimals(n, decimalString(limit)))) fail(keyword, `Value violates ${keyword} ${limit}`);
    };
    bound('minimum', order => order >= 0);
    bound('maximum', order => order <= 0);
    bound('exclusiveMinimum', order => order > 0);
    bound('exclusiveMaximum', order => order < 0);
    if (typeof s.multipleOf === 'number' && s.multipleOf > 0 && !isMultipleOf(n, decimalString(s.multipleOf))) {
      fail('multipleOf', `Value is not a multiple of ${s.multipleOf}`);
    }
  }
  if (typeof instance === 'string') {
    const length = [...instance].length;
    if (typeof s.minLength === 'number' && length < s.minLength) fail('minLength', `Shorter than ${s.minLength}`);
    if (typeof s.maxLength === 'number' && length > s.maxLength) fail('maxLength', `Longer than ${s.maxLength}`);
  }
  return issues;
}
