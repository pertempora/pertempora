/**
 * Declared specification version and capability profiles (SPEC §3, §17).
 */
import { SPECIFICATION_VERSION } from './interchange.ts';
import type { ProfileSupport } from './types/capabilities.ts';
import type { CapabilityLevel } from './types/features.ts';

export const implementation = {
  name: 'pertempora',
  version: '0.0.1',
  /** The specification this implementation conforms to, as one document (SPEC.md). */
  specificationVersion: SPECIFICATION_VERSION,
  /** Extension features this implementation interprets or evaluates. The core defines none. */
  features: {} as { [feature: string]: CapabilityLevel },
  profiles: [
    { profile: 'foundation', support: 'full', notes: 'Records, declarative types, asserted classification, localization and type packages' },
    { profile: 'calendar', support: 'partial', notes: 'Proleptic Gregorian years -271820 through +275759, including year zero' },
    { profile: 'intervals', support: 'full' },
    { profile: 'uncertainty', support: 'partial', notes: 'Bounded and unknown positions; approximate positions without bounds are indeterminate' },
    { profile: 'observations', support: 'full' },
    { profile: 'series', support: 'partial', notes: 'count, sum, minimum, maximum, mean, difference; none, step and linear interpolation' },
    { profile: 'spatial', support: 'partial', notes: 'GeoJSON validation and preservation; no geometric computation' },
    { profile: 'provenance', support: 'full' },
    { profile: 'interchange', support: 'partial', notes: 'JSON datasets and type packages; a documented EDTF subset (see GUIDE.md), not complete EDTF compliance' },
  ] satisfies ProfileSupport[] as ProfileSupport[],
} as const;
