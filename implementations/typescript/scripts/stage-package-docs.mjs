import { cpSync } from 'node:fs';

// Package the root specification and fixtures with the reference implementation.
for (const path of ['SPEC.md', 'DESIGN.md', 'LICENSE', 'NOTICE', 'conformance', 'assets']) {
  cpSync(new URL(`../../../${path}`, import.meta.url), new URL(`../${path}`, import.meta.url), { recursive: true });
}
