/**
 * Types: Values and units (§9).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../values.ts`.
 *
 * Public (re-exported by `index.ts`): MissingReason, Value, ValueKind.
 */
import type { SpatialReference } from './spatial.ts';
import type { TemporalExtent, TemporalPosition } from './time.ts';

export type MissingReason = 'unknown' | 'not-observed' | 'not-applicable' | 'withheld';

export type Value =
  | { kind: 'boolean'; value: boolean }
  | { kind: 'integer'; value: string }
  | { kind: 'float'; value: number }
  | { kind: 'decimal'; value: string }
  | { kind: 'text'; value: string; language?: string }
  /** A code. `scheme` names the classification it comes from; `version` the version of the code's definition. Equal codes share scheme and value. */
  | { kind: 'category'; value: string; scheme?: string; version?: string }
  | { kind: 'quantity'; value: string; unit: string }
  | { kind: 'money'; value: string; currency: string }
  | { kind: 'reference'; recordId: string }
  | { kind: 'geometry'; value: SpatialReference }
  | { kind: 'structured'; fields: { [name: string]: Value } }
  /** A claim about time: exactly one of a position or an extent. */
  | { kind: 'temporal'; position: TemporalPosition; extent?: never }
  | { kind: 'temporal'; extent: TemporalExtent; position?: never }
  /** A calendar-relative amount: an ISO 8601 calendar duration such as `P3M`. Fixed lengths are quantities. */
  | { kind: 'duration'; value: string }
  | { kind: 'missing'; reason?: MissingReason };

export type ValueKind = Value['kind'];
