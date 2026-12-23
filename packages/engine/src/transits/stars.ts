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

/** The stars offered, in zodiac order. Names as the catalogue spells them. */
export const FIXED_STARS = [
  'Algol', 'Alcyone', 'Aldebaran', 'Betelgeuse', 'Sirius', 'Pollux', 'Regulus',
  'Spica', 'Arcturus', 'Antares', 'Vega', 'Altair', 'Fomalhaut',
] as const;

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
