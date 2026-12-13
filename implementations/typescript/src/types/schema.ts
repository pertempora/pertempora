/**
 * Types: Attribute schemas (§13.5).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../schema.ts`.
 *
 * Public (re-exported by `index.ts`): JsonSchema.
 *
 * Internal (shared between implementation modules, not part of the package API):
 * SchemaIssue.
 */
export type JsonSchema = { [keyword: string]: unknown } | boolean;

export type SchemaIssue = { kind: 'violation' | 'unsupported'; keyword: string; message: string; path: string };
