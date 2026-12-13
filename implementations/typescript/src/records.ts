/**
 * Foundational record kinds (SPEC §6, §7, §12) and derived information (§14.6).
 */
import type { AssertionBasis, Derivation, Derived, RecordKind } from './types/records.ts';
import type { SpatialReference } from './types/spatial.ts';
import type { TemporalExtent, TemporalPosition } from './types/time.ts';

export const assertionBases = ['reported', 'planned', 'contractual', 'estimated', 'hypothetical'] as const satisfies readonly AssertionBasis[];
// Compile-time check: the list names every basis.
true satisfies ([AssertionBasis] extends [(typeof assertionBases)[number]] ? true : false);

export function isAssertionBasis(value: unknown): value is AssertionBasis {
  return assertionBases.some(basis => basis === value);
}

export const recordKinds = ['entity', 'relationship', 'occurrence', 'observation', 'source'] as const satisfies readonly RecordKind[];
// Compile-time check: the list names every kind.
true satisfies ([RecordKind] extends [(typeof recordKinds)[number]] ? true : false);


export function derive<T>(value: T, derivation: Derivation): Derived<T> {
  return { derived: true, value, derivation };
}

export function isDerived(value: unknown): value is Derived<unknown> {
  return !!value && typeof value === 'object' && (value as { derived?: unknown }).derived === true && 'derivation' in value;
}
