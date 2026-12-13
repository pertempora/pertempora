/**
 * Types: Capability profiles (§17).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../capabilities.ts`.
 *
 * Public (re-exported by `index.ts`): ProfileName, ProfileSupport.
 */
export type ProfileName = 'foundation' | 'calendar' | 'intervals' | 'uncertainty' | 'observations' | 'series' | 'spatial' | 'provenance' | 'interchange';

export type ProfileSupport = { profile: ProfileName; support: 'full' | 'partial'; notes?: string };
