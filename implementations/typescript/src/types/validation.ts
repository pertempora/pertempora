/**
 * Types: Validation results and options (§15).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../validation.ts`.
 *
 * Public (re-exported by `index.ts`): Category, Severity, Diagnostic, ValidationResult, ValidationOptions.
 *
 * Internal (shared between implementation modules, not part of the package API):
 * DatasetLike.
 */
import type { CapabilityLevel } from './features.ts';
import type { EvaluationContext } from './reasoning.ts';

export type Category = 'structural' | 'semantic' | 'referential' | 'temporal' | 'spatial';

export type Severity = 'error' | 'warning' | 'unsupported';

export type Diagnostic = { category: Category; severity: Severity; code: string; message: string; path: string; recordId?: string };

export type ValidationResult = {
  /** No errors. */
  valid: boolean;
  /** Every declared constraint was evaluated. */
  complete: boolean;
  diagnostics: Diagnostic[];
};

// The registry is a class; this type-only import has no runtime effect.
import type { TypeRegistry } from '../definitions.ts';

export type ValidationOptions = EvaluationContext & {
  registry?: TypeRegistry;
  /** Identifiers known to exist outside the dataset (explicitly unresolved references). */
  externalReferences?: Iterable<string>;
  /** Extension features the validator may treat as interpreted. The core defines none. */
  features?: { [feature: string]: CapabilityLevel | undefined };
};

export type DatasetLike = { specificationVersion?: unknown; requiredFeatures?: unknown; typeDefinitions?: unknown; records?: unknown; metadata?: unknown };
