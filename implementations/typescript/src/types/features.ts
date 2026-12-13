/**
 * Types: Capability levels for required features (§16.2, §17).
 *
 * Type declarations only: no runtime code. The core defines no features of its
 * own: `requiredFeatures` is the mechanism by which extensions declare
 * semantics a reader must interpret.
 *
 * Public (re-exported by `index.ts`): CapabilityLevel.
 */
export type CapabilityLevel = 'preserve' | 'interpret' | 'evaluate';
