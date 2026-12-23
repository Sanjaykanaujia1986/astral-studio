/**
 * A trading day's sky, laid out as a market diary keeps it: the pañcāṅga at
 * sunrise with the times its limbs change, and every exact aspect and
 * declination parallel of the day.
 *
 * The rules follow a handwritten diary the user keeps (checked against its
 * entries for 8, 9, 12 and 13 October 2026; the times agree to a minute or
 * two):
 *
 * - aspects of 0°, 30°, 45°, 60°, 90°, 120°, 135°, 150° and 180°, between
 *   every pair of the Sun to Pluto and Rāhu; quintiles are not kept;
 * - parallels and contra-parallels of declination (krānti-sāmya) between the
 *   same bodies, Rāhu excepted, because a node is a point on the ecliptic
 *   and its declination is not an observed thing;
 * - the civil day, midnight to midnight, on the place's clock;
 * - the nakṣatra, Moon sign, tithi and yoga in force at sunrise, and the time
 *   the next begins when that falls before the next sunrise.
 *
 * Nothing here says what an aspect does to a price. The page shows the day's
 * prices beside the sky and leaves the reading to the reader.
 */
import {
  buildAspectarian, findDeclinationEvents,
  type AspectName, type Body, type EphemerisProvider, type NodeType, type ZodiacMode,
} from '@astro/engine';
import { hinduCalendar, limbSpans } from './particulars.js';

/** The diary's aspects, in degrees: no quintiles. */
export const DIARY_ASPECTS: readonly AspectName[] = [
  'conjunction', 'semisextile', 'semisquare', 'sextile', 'square', 'trine', 'sesquiquadrate', 'quincunx', 'opposition',
];

export const ASPECT_DEGREES: Readonly<Record<AspectName, number>> = {
  conjunction: 0, semisextile: 30, semisquare: 45, sextile: 60, quintile: 72, square: 90, trine: 120,
  sesquiquadrate: 135, biquintile: 144, quincunx: 150, opposition: 180,
  decile: 36, novile: 40, septile: 360 / 7, tridecile: 108, quindecile: 165,
};

const PLANETS: readonly Body[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

export interface DayEvent {
  readonly jd: number;
  readonly a: Body;
  readonly b: Body;
  /** An aspect, or a parallel / contra-parallel of declination. */
  readonly kind: AspectName | 'parallel' | 'contraParallel';
}

export interface LimbNow {
  /** 0-based: nakṣatra 0-26, sign 0-11, tithi 0-29, yoga 0-26. */
  readonly index: number;
  /** When the next one begins, if before the next sunrise. */
  readonly nextAtJd?: number;
  readonly next?: number;
}

export interface MarketDay {
  readonly sunriseJd: number;
  /** Amānta month, 0 = Caitra, at sunrise. */
  readonly masa: number;
  readonly adhika: boolean;
  readonly nakshatra: LimbNow;
  readonly moonSign: LimbNow;
  readonly tithi: LimbNow;
  readonly yoga: LimbNow;
  readonly events: readonly DayEvent[];
}

export interface MarketDayOptions {
  /** UT Julian Days of the civil day's midnights, on the place's clock. */
  readonly fromJd: number;
  readonly toJd: number;
  readonly place: { readonly latitude: number; readonly longitude: number };
  /** Sidereal: the nakṣatra and the month are sidereal divisions. */
  readonly zodiac: ZodiacMode;
  readonly nodeType: NodeType;
  /** The civil date, for the Śaka year. */
  readonly civil: { readonly year: number; readonly month: number };
  readonly aspects?: readonly AspectName[];
}

export function marketDay(provider: EphemerisProvider, o: MarketDayOptions): MarketDay {
  const sunriseJd = provider.riseTransit(o.fromJd, 'sun', { latitude: o.place.latitude, longitude: o.place.longitude }, 'rise') ?? o.fromJd + 0.25;
  const nextSunrise = provider.riseTransit(sunriseJd + 0.5, 'sun', { latitude: o.place.latitude, longitude: o.place.longitude }, 'rise') ?? sunriseJd + 1;
  const spans = limbSpans(provider, sunriseJd, o.zodiac);
  const limb = (k: 'nakshatra' | 'rasi' | 'tithi' | 'yoga'): LimbNow => {
    const [, cur, nxt] = spans[k];
    return cur.endJd < nextSunrise ? { index: cur.index, nextAtJd: cur.endJd, next: nxt.index } : { index: cur.index };
  };
  const calendar = hinduCalendar(provider, sunriseJd, o.zodiac, o.civil);

  const node: Body = o.nodeType === 'true' ? 'trueNode' : 'meanNode';
  const aspects = buildAspectarian(provider, {
    fromJd: o.fromJd, toJd: o.toJd, bodies: [...PLANETS, node], aspects: o.aspects ?? DIARY_ASPECTS,
  }).map((e): DayEvent => ({ jd: e.exactJd, a: e.bodyA, b: e.bodyB, kind: e.aspect }));
  const pairs: [Body, Body][] = [];
  PLANETS.forEach((a, i) => PLANETS.slice(i + 1).forEach((b) => pairs.push([a, b])));
  const parallels = findDeclinationEvents(provider, {
    fromJd: o.fromJd, toJd: o.toJd, bodies: PLANETS, pairs, include: ['parallel', 'contraParallel'],
  }).flatMap((e): DayEvent[] => (e.otherBody && (e.type === 'parallel' || e.type === 'contraParallel')
    ? [{ jd: e.jd, a: e.body, b: e.otherBody, kind: e.type }] : []));

  return {
    sunriseJd,
    masa: calendar.amanta,
    adhika: calendar.adhika,
    nakshatra: limb('nakshatra'),
    moonSign: limb('rasi'),
    tithi: limb('tithi'),
    yoga: limb('yoga'),
    events: [...aspects, ...parallels].filter((e) => e.jd >= o.fromJd && e.jd < o.toJd).sort((x, y) => x.jd - y.jd),
  };
}
