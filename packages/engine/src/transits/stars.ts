/**
 * Fixed stars as transit targets (0.99).
 *
 * The positions come from the catalogue bundled with Swiss Ephemeris
 * (sefstars.txt). A star moves about 50" a year by precession in the tropical
 * zodiac (almost nothing in a sidereal one), so over a search window it is
 * placed once, at the window's middle: over two years the error is under
 * 1', a few hours of a slow planet's transit at most.
 */
import type { EphemerisProvider } from '../ephemeris/provider.js';
import type { ZodiacMode } from '../ephemeris/types.js';
import type { TransitTarget } from './types.js';

/**
 * The stars offered, in zodiac order, names as the catalogue spells them: only
 * stars within 10° of the ecliptic (0.99.1). A conjunction is judged by
 * longitude alone, so for a star far off the ecliptic it is no meeting in the
 * sky at all: Vega is 62° north, Sirius 40° south, both offered before 0.99.1.
 */
export const FIXED_STARS = [
  'Hamal', 'Alcyone', 'Aldebaran', 'Elnath', 'Alhena', 'Pollux', 'Acubens', 'Regulus',
  'Spica', 'Zuben Elgenubi', 'Zuben Eschamali', 'Antares', 'Sabik', 'Nunki', 'Deneb Algedi',
] as const;

/** Largest ecliptic latitude, in degrees, of a star offered as a target. */
export const STAR_LATITUDE_LIMIT = 10;

export type FixedStarName = (typeof FIXED_STARS)[number];

export function fixedStarTargets(
  provider: EphemerisProvider,
  names: readonly string[],
  atJd: number,
  zodiac?: ZodiacMode,
): TransitTarget[] {
  if (typeof provider.fixedStar !== 'function') return [];
  return names.map((name) => ({
    kind: 'star',
    id: name,
    longitude: provider.fixedStar!(atJd, name, zodiac ? { zodiac } : {}).longitude,
  }));
}

/** A chosen zodiac degree as a target, e.g. 0° Aries (SE_Cycles' "transit to degree"). */
export function degreeTarget(longitude: number): TransitTarget {
  if (!Number.isFinite(longitude) || longitude < 0 || longitude >= 360) {
    throw new RangeError(`A degree target must be in [0, 360), received ${longitude}`);
  }
  return { kind: 'degree', id: String(Math.round(longitude * 1e6) / 1e6), longitude };
}
