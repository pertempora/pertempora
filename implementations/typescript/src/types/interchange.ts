/**
 * Types: Datasets and interchange (§16).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../interchange.ts`.
 *
 * Public (re-exported by `index.ts`): Dataset, SemanticLoss, Conversion, ReadDiagnostic, ReadOptions, ReadResult.
 */
import type { TypeDefinition } from './definitions.ts';
import type { CapabilityLevel } from './features.ts';
import type { OpaqueRecord, TemporalRecord } from './records.ts';

export type Dataset = {
  specificationVersion: string;
  typeDefinitions: TypeDefinition[];
  records: (TemporalRecord | OpaqueRecord)[];
  /** Features the dataset uses whose disregard could overstate a conclusion (§16.2). Always present. */
  requiredFeatures: string[];
  metadata: { [key: string]: unknown };
  [extension: string]: unknown;
};

/** Information a conversion could not represent faithfully. */
export type SemanticLoss = { code: string; message: string; path?: string };

export type Conversion<T> = { value: T; losses: SemanticLoss[] };

export type ReadDiagnostic = { severity: 'error' | 'warning'; code: string; message: string; path: string };

export type ReadOptions = {
  /**
   * The reader's capability per extension feature. The core defines no
   * features, so a listed feature absent here cannot be interpreted.
   */
  features?: { [feature: string]: CapabilityLevel | undefined };
};

export type ReadResult = {
  /** The dataset, preserved exactly, whenever its structure is readable. */
  dataset: Dataset | undefined;
  diagnostics: ReadDiagnostic[];
  /** Every required feature can be interpreted. */
  interpretable: boolean;
  /** Every required feature can be evaluated. */
  evaluable: boolean;
};
