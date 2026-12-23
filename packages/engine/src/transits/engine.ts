/**
 * Transit and aspectarian search.
 *
 * Exact times are SOLVED, not scanned: the search brackets a sign change in the
 * signed aspect error and converges with Brent's method. A calendar scan could
 * never resolve an event to better than its own step, and would misreport the
 * time by hours.
 *
 * ## Retrograde passes
 *
 * A slow planet typically crosses a natal point three times — direct, then
 * retrograde, then direct again — over months. Every crossing is found and
 * numbered, because reporting only the first would misdate the other two
 * badly, and the second and third are the ones people plan around.
 *
 * ## Cost
 *
 * Each body's longitude is sampled ONCE onto a shared grid and reused across
 * every target and aspect. A year of transits for 10 bodies against 12 targets
 * and 5 aspects is 600 combinations; evaluating the ephemeris per combination
 * would be ~220,000 calls, against ~3,600 with the grid. Only Brent refinement
 * touches the ephemeris again, and only near an actual root.
 */
import { aspectError } from '../aspects/engine.js';
import { findCrossings } from '../aspects/crossing.js';
import { ASPECT_DEFINITIONS, type AspectName } from '../aspects/definitions.js';
import type { CalcOptions, EphemerisProvider } from '../ephemeris/provider.js';
import type { Body, ZodiacMode } from '../ephemeris/types.js';
import { julianDayToIsoUtc } from '../time/julian.js';
import { signedDelta } from '../math/angles.js';
import { meanGeocentricSpeed } from '../cycles/engine.js';

/**
 * Pass numbers counted per side of an aspect (0.99.1). A sextile 60° ahead and
 * one 60° behind are two different aspects, not two passes of one; numbering
 * them "1 of 2", "2 of 2" read as a retrograde loop that never happened.
 * Conjunction and opposition have one side.
 */
function passesBySide(sides: readonly number[]): { passIndex: number; totalPasses: number }[] {
  return sides.map((side, i) => ({
    passIndex: sides.slice(0, i + 1).filter((s) => s === side).length,
    totalPasses: sides.filter((s) => s === side).length,
  }));
}

function sideOf(lonA: number, lonB: number, aspect: AspectName): number {
  return ASPECT_DEFINITIONS[aspect].symmetric ? 0 : signedDelta(lonA, lonB) >= 0 ? 1 : -1;
}

/**
 * True when a body moves under a tenth of its mean geocentric speed: close
 * enough to a station that "1° takes" would only extrapolate a pause.
 */
export function isNearStation(body: Body, speed: number): boolean {
  return Math.abs(speed) < 0.1 * meanGeocentricSpeed(body);
}
import {
  DEFAULT_STEP_DAYS,
  type AspectEvent,
  type CrossingDirection,
  type TransitHit,
  type TransitSearchOptions,
  type TransitTarget,
} from './types.js';

/** Longitude and speed of one body across a uniform time grid. */
interface BodyTrack {
  readonly jds: readonly number[];
  readonly longitudes: readonly number[];
  readonly speeds: readonly number[];
}

function sampleTrack(
  provider: EphemerisProvider,
  body: Body,
  fromJd: number,
  toJd: number,
  stepDays: number,
  calcOptions: CalcOptions,
): BodyTrack {
  const jds: number[] = [];
  const longitudes: number[] = [];
  const speeds: number[] = [];

  for (let jd = fromJd; jd <= toJd + stepDays * 0.5; jd += stepDays) {
    const clamped = Math.min(jd, toJd);
    const position = provider.calc(clamped, body, calcOptions);
    jds.push(clamped);
    longitudes.push(position.longitude);
    speeds.push(position.longitudeSpeed);
    if (clamped === toJd) break;
  }

  return { jds, longitudes, speeds };
}


export interface TransitOptions extends TransitSearchOptions {
  readonly zodiac?: ZodiacMode;
}

/**
 * Every exact transit hit in a date range.
 *
 * Results are ordered by time, which is how a reader consumes them.
 */
export function findTransitHits(
  provider: EphemerisProvider,
  options: TransitOptions,
): TransitHit[] {
  const { fromJd, toJd, transitBodies, targets, aspects } = options;
  if (!(toJd > fromJd)) {
    throw new RangeError(`Transit search requires toJd > fromJd (got ${fromJd}, ${toJd})`);
  }

  const detectTangencies = options.detectTangencies ?? true;
  const hits: TransitHit[] = [];

  for (const body of transitBodies) {
    const step = options.stepDays ?? DEFAULT_STEP_DAYS[body];
    const track = sampleTrack(provider, body, fromJd, toJd, step, options.zodiac ? { zodiac: options.zodiac } : {});

    for (const target of targets) {
      for (const aspect of aspects) {
        const angle = ASPECT_DEFINITIONS[aspect].angle;

        const values = track.longitudes.map((lon) => aspectError(lon, target.longitude, angle));
        const f = (jd: number) =>
          aspectError(
            provider.calc(jd, body, options.zodiac ? { zodiac: options.zodiac } : {}).longitude,
            target.longitude,
            angle,
          );

        const roots = findCrossings(track.jds, values, f, { detectTangencies });

        const positions = roots.map((jd) => provider.calc(jd, body, options.zodiac ? { zodiac: options.zodiac } : {}));
        const passes = passesBySide(positions.map((position) => sideOf(position.longitude, target.longitude, aspect)));
        roots.forEach((jd, index) => {
          const position = positions[index]!;
          const direction: CrossingDirection =
            position.longitudeSpeed < 0 ? 'retrograde' : 'direct';
          hits.push({
            transitBody: body,
            target,
            aspect,
            exactJd: jd,
            exactUtcIso: julianDayToIsoUtc(jd),
            direction,
            ...passes[index]!,
            speed: position.longitudeSpeed,
            nearStation: isNearStation(body, position.longitudeSpeed),
          });
        });
      }
    }
  }

  return hits.sort((a, b) => a.exactJd - b.exactJd);
}

export interface AspectarianOptions {
  readonly fromJd: number;
  readonly toJd: number;
  readonly bodies: readonly Body[];
  readonly aspects: readonly AspectName[];
  readonly stepDays?: number;
  readonly detectTangencies?: boolean;
  readonly zodiac?: ZodiacMode;
  /**
   * Seen from the Sun instead of the Earth (0.99). The Sun, Moon, nodes and
   * Black Moons have no heliocentric place and are refused by the provider.
   */
  readonly frame?: 'geocentric' | 'heliocentric';
  /** Pairs to skip; defaults to the node axis, which is a definition. */
  readonly excludePairs?: readonly (readonly [Body, Body])[];
}

const DEFAULT_EXCLUDED_PAIRS: readonly (readonly [Body, Body])[] = [
  ['trueNode', 'southNode'],
  ['meanNode', 'southNode'],
];

/**
 * Exact aspects between transiting bodies over a date range — the aspectarian.
 *
 * Both sides move here, so the scan step is taken from the FASTER body of each
 * pair: the Moon squaring Pluto moves at the Moon's pace, and a step sized for
 * Pluto would step straight over it.
 */
export function buildAspectarian(
  provider: EphemerisProvider,
  options: AspectarianOptions,
): AspectEvent[] {
  const { fromJd, toJd, bodies, aspects } = options;
  if (!(toJd > fromJd)) {
    throw new RangeError(`Aspectarian requires toJd > fromJd (got ${fromJd}, ${toJd})`);
  }

  const excluded = options.excludePairs ?? DEFAULT_EXCLUDED_PAIRS;
  const isExcluded = (a: Body, b: Body) =>
    excluded.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

  const events: AspectEvent[] = [];
  const trackCache = new Map<string, BodyTrack>();
  const calcOptions: CalcOptions = {
    ...(options.zodiac ? { zodiac: options.zodiac } : {}),
    ...(options.frame === 'heliocentric' ? { frame: 'heliocentric' as const } : {}),
  };

  const trackFor = (body: Body, step: number): BodyTrack => {
    const key = `${body}@${step}`;
    let track = trackCache.get(key);
    if (!track) {
      track = sampleTrack(provider, body, fromJd, toJd, step, calcOptions);
      trackCache.set(key, track);
    }
    return track;
  };

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!;
      const b = bodies[j]!;
      if (isExcluded(a, b)) continue;

      // The faster body dictates the grid.
      const step = options.stepDays ?? Math.min(DEFAULT_STEP_DAYS[a], DEFAULT_STEP_DAYS[b]);
      const trackA = trackFor(a, step);
      const trackB = trackFor(b, step);

      for (const aspect of aspects) {
        const angle = ASPECT_DEFINITIONS[aspect].angle;
        const values = trackA.longitudes.map((lonA, index) =>
          aspectError(lonA, trackB.longitudes[index]!, angle),
        );
        const zodiacOption = calcOptions;
        const f = (jd: number) =>
          aspectError(
            provider.calc(jd, a, zodiacOption).longitude,
            provider.calc(jd, b, zodiacOption).longitude,
            angle,
          );

        const roots = findCrossings(trackA.jds, values, f, {
          detectTangencies: options.detectTangencies ?? true,
        });

        const pairs = roots.map((jd) => [provider.calc(jd, a, zodiacOption), provider.calc(jd, b, zodiacOption)] as const);
        const passes = passesBySide(pairs.map(([pa, pb]) => sideOf(pa.longitude, pb.longitude, aspect)));
        roots.forEach((jd, index) => {
          const [posA, posB] = pairs[index]!;
          events.push({
            bodyA: a,
            bodyB: b,
            aspect,
            exactJd: jd,
            exactUtcIso: julianDayToIsoUtc(jd),
            relativeSpeed: posA.longitudeSpeed - posB.longitudeSpeed,
            retrogradeA: posA.retrograde,
            retrogradeB: posB.retrograde,
            ...passes[index]!,
          });
        });
      }
    }
  }

  return events.sort((x, y) => x.exactJd - y.exactJd);
}

/**
 * Build the target list for a natal chart: planets, angles and house cusps.
 *
 * Extracted so the transit engine never has to know what a NatalChart looks
 * like — it works on longitudes.
 */
export function targetsFromChart(chart: {
  readonly bodies: readonly { readonly position: { readonly body: Body; readonly longitude: number } }[];
  readonly houses?: {
    readonly ascendant: number;
    readonly midheaven: number;
    readonly descendant: number;
    readonly imumCoeli: number;
    readonly cusps: readonly number[];
  };
}): TransitTarget[] {
  const targets: TransitTarget[] = chart.bodies.map((placed) => ({
    kind: 'natalBody',
    id: placed.position.body,
    longitude: placed.position.longitude,
  }));

  if (chart.houses) {
    targets.push(
      { kind: 'angle', id: 'asc', longitude: chart.houses.ascendant },
      { kind: 'angle', id: 'mc', longitude: chart.houses.midheaven },
      { kind: 'angle', id: 'dsc', longitude: chart.houses.descendant },
      { kind: 'angle', id: 'ic', longitude: chart.houses.imumCoeli },
    );
  }

  return targets;
}
