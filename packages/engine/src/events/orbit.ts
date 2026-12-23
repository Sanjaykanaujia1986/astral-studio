/**
 * Latitude, distance and eclipse events (0.99).
 *
 * - Latitude: when a body crosses the ecliptic (latitude 0, going north or
 *   south) and when it is farthest north or south of it.
 * - Distance: perihelion and aphelion (from the Sun), or perigee and apogee
 *   (from the Earth): where the distance stops growing or shrinking.
 * - Eclipses: every solar and lunar eclipse in the window, as Swiss Ephemeris
 *   finds them anywhere on Earth.
 *
 * Turning points are found as zeros of the provider's own rates (latitude
 * speed, distance speed), solved with Brent's method between samples.
 */
import { brentRoot } from '../math/roots.js';
import { isGenuineRoot } from '../aspects/crossing.js';
import { julianDayToIsoUtc } from '../time/julian.js';
import { DEFAULT_STEP_DAYS } from '../transits/types.js';
import type { EphemerisProvider } from '../ephemeris/provider.js';
import type { Body, ZodiacMode } from '../ephemeris/types.js';
import type { DistanceEvent, EclipseEvent, EventSearchOptions, LatitudeEvent } from './types.js';

function scan(
  fromJd: number,
  toJd: number,
  step: number,
  f: (jd: number) => number,
  onRoot: (jd: number) => void,
): void {
  let previousJd = fromJd;
  let previous = f(fromJd);
  for (let jd = fromJd + step; ; jd += step) {
    const clamped = Math.min(jd, toJd);
    const value = f(clamped);
    if (previous * value < 0) {
      const root = brentRoot(f, previousJd, clamped, { tolerance: 1e-8 });
      if (isGenuineRoot(f, root)) onRoot(root);
    }
    previousJd = clamped;
    previous = value;
    if (clamped === toJd) break;
  }
}

function checkRange(fromJd: number, toJd: number, what: string): void {
  if (!(toJd > fromJd)) throw new RangeError(`${what} search requires toJd > fromJd (got ${fromJd}, ${toJd})`);
}

/** Bodies whose latitude means something: not the Sun (always ~0) nor the nodes (always 0). */
const NO_LATITUDE: ReadonlySet<Body> = new Set(['sun', 'trueNode', 'meanNode', 'southNode', 'meanSouthNode']);

export function findLatitudeEvents(
  provider: EphemerisProvider,
  options: EventSearchOptions & { readonly include?: readonly LatitudeEvent['type'][]; readonly zodiac?: ZodiacMode },
): LatitudeEvent[] {
  const { fromJd, toJd } = options;
  checkRange(fromJd, toJd, 'Latitude');
  const wanted = new Set(options.include ?? ['northward', 'southward', 'maximum', 'minimum']);
  const events: LatitudeEvent[] = [];
  for (const body of options.bodies.filter((b) => !NO_LATITUDE.has(b))) {
    const step = options.stepDays ?? DEFAULT_STEP_DAYS[body];
    // Latitude is the same in either zodiac; the longitude reported is in the one asked for.
    const at = (jd: number) => provider.calc(jd, body, options.zodiac ? { zodiac: options.zodiac } : {});
    const push = (jd: number, type: LatitudeEvent['type']) => {
      if (!wanted.has(type)) return;
      const p = at(jd);
      events.push({ kind: 'latitude', type, jd, utcIso: julianDayToIsoUtc(jd), body, latitude: p.latitude, longitude: p.longitude });
    };
    scan(fromJd, toJd, step, (jd) => at(jd).latitude, (jd) => push(jd, at(jd).latitudeSpeed > 0 ? 'northward' : 'southward'));
    // A turning point is a maximum when the latitude falls after it. Its sign
    // says nothing: a slow planet's latitude wobbles yearly with the Earth's
    // motion, so it can dip while still north of the ecliptic (before 0.99.1
    // every turn north of the ecliptic was called a maximum, half of Saturn's wrongly).
    const h = Math.max(step / 20, 0.01);
    scan(fromJd, toJd, step, (jd) => at(jd).latitudeSpeed, (jd) => push(jd, at(jd + h).latitudeSpeed < 0 ? 'maximum' : 'minimum'));
  }
  return events.sort((a, b) => a.jd - b.jd);
}

/**
 * Bodies whose distance extremes are measured from the solar system's centre
 * of mass. Measured from the Sun's centre, Neptune shows false perihelia and
 * aphelia (1965, 1968, 2049, 2050), because the Sun's own wobble (about 0.01 AU,
 * Jupiter's 12 years) outweighs Neptune's real change in distance near its
 * extremes. The inner bodies orbit the Sun, so for them the Sun's centre is right.
 */
const FROM_BARYCENTRE: ReadonlySet<Body> = new Set(['uranus', 'neptune', 'pluto']);

/** Bodies with no heliocentric orbit of their own; asked for perihelia they are skipped. */
const NOT_ORBITING_SUN: ReadonlySet<Body> = new Set(['sun', 'moon', 'trueNode', 'meanNode', 'southNode', 'meanSouthNode', 'lilith', 'trueLilith']);

export function findDistanceEvents(
  provider: EphemerisProvider,
  options: EventSearchOptions & { readonly from: 'sun' | 'earth' },
): DistanceEvent[] {
  const { fromJd, toJd } = options;
  checkRange(fromJd, toJd, 'Distance');
  const helio = options.from === 'sun';
  const events: DistanceEvent[] = [];
  const bodies = options.bodies.filter((b) => (helio ? !NOT_ORBITING_SUN.has(b) : !NO_LATITUDE.has(b) || b === 'sun'));
  for (const body of bodies) {
    // Heliocentric distance changes slowly and smoothly; a coarse grid is enough.
    const step = options.stepDays ?? (helio ? Math.max(DEFAULT_STEP_DAYS[body], 2) : DEFAULT_STEP_DAYS[body]);
    const frame = helio ? (FROM_BARYCENTRE.has(body) ? 'barycentric' as const : 'heliocentric' as const) : undefined;
    const at = (jd: number) => provider.calc(jd, body, frame ? { frame } : {});
    scan(fromJd, toJd, step, (jd) => at(jd).distanceSpeed, (jd) => {
      const p = at(jd);
      const growing = at(jd + step / 10).distanceSpeed > 0;
      const type: DistanceEvent['type'] = helio ? (growing ? 'perihelion' : 'aphelion') : (growing ? 'perigee' : 'apogee');
      events.push({ kind: 'distance', type, jd, utcIso: julianDayToIsoUtc(jd), body, distanceAu: p.distanceAu });
    });
  }
  return events.sort((a, b) => a.jd - b.jd);
}

export function findEclipses(
  provider: EphemerisProvider,
  options: { readonly fromJd: number; readonly toJd: number; readonly kinds?: readonly ('solar' | 'lunar')[]; readonly zodiac?: ZodiacMode },
): EclipseEvent[] {
  const { fromJd, toJd } = options;
  checkRange(fromJd, toJd, 'Eclipse');
  if (typeof provider.nextEclipse !== 'function') throw new RangeError('This ephemeris build cannot search for eclipses');
  const events: EclipseEvent[] = [];
  for (const kind of options.kinds ?? ['solar', 'lunar']) {
    let cursor = fromJd;
    // At most about five eclipses of one kind a year; the guard only stops a runaway.
    for (let guard = 0; guard < 2000; guard += 1) {
      const found = provider.nextEclipse(cursor, kind);
      if (!found || found.maximumJd > toJd) break;
      const longitude = provider.calc(found.maximumJd, kind === 'solar' ? 'sun' : 'moon', options.zodiac ? { zodiac: options.zodiac } : {}).longitude;
      events.push({ kind: 'eclipse', eclipse: kind, type: found.type, jd: found.maximumJd, utcIso: julianDayToIsoUtc(found.maximumJd), longitude });
      // A day past the maximum: the next eclipse of a kind is at least a lunar month away.
      cursor = found.maximumJd + 1;
    }
  }
  return events.sort((a, b) => a.jd - b.jd);
}
