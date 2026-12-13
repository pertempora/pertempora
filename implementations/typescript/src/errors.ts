/** Reported for invalid or contradictory input, separately from reasoning results (SPEC §14.2). */
export class TemporalError extends Error {
  readonly code: string;
  readonly path: string | undefined;
  constructor(code: string, message: string, path?: string) {
    super(message);
    this.name = 'TemporalError';
    this.code = code;
    this.path = path;
  }
}

/** Raised when an operation is not meaningful for the supplied semantics (e.g. summing a gauge). */
export class SemanticError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SemanticError';
    this.code = code;
  }
}

/** Raised when a requested capability is outside this implementation's supported profiles. */
export class UnsupportedError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'UnsupportedError';
    this.code = code;
  }
}
