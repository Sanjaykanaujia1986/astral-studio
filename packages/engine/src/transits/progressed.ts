/**
 * Progressed-to-natal aspects (0.99): when a secondary-progressed body makes
 * an exact aspect to a natal point.
 *
 * Secondary progression maps each real year after birth to one day of the
 * ephemeris: the progressed sky on real date t is the sky at
 *
 *     natalJd + (t - natalJd) / yearLengthDays
 *
 * That map is linear, so the search runs on the ephemeris timeline with the
 * ordinary transit search, and each hit is carried back to real time with the
 * inverse map. Nothing is approximated twice: the root is solved on the
 * ephemeris day and then scaled.
 */
import type { AspectName } from '../aspects/definitions.js';
import type { EphemerisProvider } from '../ephemeris/provider.js';
import type { Body, ZodiacMode } from '../ephemeris/types.js';
import { TROPICAL_YEAR_DAYS } from '../progressions/engine.js';
import { julianDayToIsoUtc } from '../time/julian.js';
import { findTransitHits } from './engine.js';
import type { TransitHit, TransitTarget } from './types.js';

export interface ProgressedSearchOptions {
  readonly natalJd: number;
  /** Real dates to search between. */
  readonly fromJd: number;
  readonly toJd: number;
  readonly bodies: readonly Body[];
  readonly targets: readonly TransitTarget[];
  readonly aspects: readonly AspectName[];
  /** Days per year of life; defaults to the tropical year. */
  readonly yearLengthDays?: number;
  readonly zodiac?: ZodiacMode;
}

export interface ProgressedHit extends TransitHit {
  /** The ephemeris moment whose sky is the progressed sky at `exactJd`. */
  readonly ephemerisJd: number;
  /** Progressed speed in degrees per real year. */
  readonly speedPerYear: number;
}

export function findProgressedHits(
  provider: EphemerisProvider,
  options: ProgressedSearchOptions,
): ProgressedHit[] {
  const year = options.yearLengthDays ?? TROPICAL_YEAR_DAYS;
  if (!(year > 0)) throw new RangeError(`yearLengthDays must be positive, received ${year}`);
  if (!(options.toJd > options.fromJd)) {
    throw new RangeError(`Progressed search requires toJd > fromJd (got ${options.fromJd}, ${options.toJd})`);
  }
  const toEphemeris = (jd: number) => options.natalJd + (jd - options.natalJd) / year;
  const toReal = (jd: number) => options.natalJd + (jd - options.natalJd) * year;

  const hits = findTransitHits(provider, {
    fromJd: toEphemeris(options.fromJd),
    toJd: toEphemeris(options.toJd),
    transitBodies: options.bodies,
    targets: options.targets,
    aspects: options.aspects,
    // One ephemeris day is a year of life; a fine grid costs little here.
    stepDays: 0.05,
    ...(options.zodiac ? { zodiac: options.zodiac } : {}),
  });

  return hits
    // A progressed body sits on its own natal place at birth by definition.
    .filter((hit) => !(hit.target.kind === 'natalBody' && hit.target.id === hit.transitBody && hit.aspect === 'conjunction'))
    .map((hit) => {
      const real = toReal(hit.exactJd);
      return {
        ...hit,
        ephemerisJd: hit.exactJd,
        exactJd: real,
        exactUtcIso: julianDayToIsoUtc(real),
        speedPerYear: hit.speed,
      };
    });
}
