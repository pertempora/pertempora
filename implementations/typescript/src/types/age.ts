/**
 * Types: Ages under explicit conventions (§14.6).
 *
 * Type declarations only: no runtime code. Implementation is in
 * `../age.ts`.
 *
 * Public (re-exported by `index.ts`): LeapDayRule, CalendarAge.
 */
import type { Truth } from './reasoning.ts';

/** How a February 29 anniversary falls in a common year. An age convention, defined by pertempora. */
export type LeapDayRule = 'february-28' | 'march-1';

export type CalendarAge = {
  /** Whether the origin had been reached at the reference position. */
  begun: Truth;
  /** Fewest completed years over interpretations in which the origin had been reached. */
  minimum?: number;
  /** Most completed years over interpretations in which the origin had been reached. */
  maximum?: number;
};
