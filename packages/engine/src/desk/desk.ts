/**
 * Cycles desk (0.100): one search engine behind a page laid out for cycle
 * work in the way SE_Cycles is, implemented independently.
 *
 * Two lists of points, P1 and P2. Each moving point is a body seen from the
 * Earth or from the Sun, so a heliocentric P1 can be measured against a
 * geocentric P2; a P2 can also be a fixed point (a natal body, or a chosen
 * zodiac degree). From those:
 *
 *   aspects     exact moments of each chosen angle (any angle, not only the
 *               named aspects), with the pair's relative speed and, if asked,
 *               the moment the orb is entered and left
 *   parallels   declination (or ecliptic latitude) parallels and contra-parallels
 *   ingresses   sign changes of P1 bodies
 *   stations    changes of direction in longitude
 *   zeroCross   crossings of the equator (or the ecliptic, by latitude)
 *   extremes    turning points of declination (or latitude)
 *
 * Roots are solved, not sampled: the samples only bracket them (see
 * aspects/crossing.ts), and Brent's method finds each to about a second.
 */
import { aspectError } from '../aspects/engine.js';
import { findCrossings } from '../aspects/crossing.js';
import { ASPECT_DEFINITIONS, type AspectName } from '../aspects/definitions.js';
import type { EphemerisProvider } from '../ephemeris/provider.js';
import type { Body, ZodiacMode } from '../ephemeris/types.js';
import { brentRoot } from '../math/roots.js';
import { norm180, norm360, signedDelta } from '../math/angles.js';
import { julianDayToIsoUtc } from '../time/julian.js';
import { DEFAULT_STEP_DAYS } from '../transits/types.js';

/** A body, or the Earth, which has a place only as seen from the Sun. */
export type DeskBody = Body | 'earth';
export type DeskFrame = 'geocentric' | 'heliocentric';
export type DeskCoordinate = 'declination' | 'latitude';

export interface DeskMover {
  readonly kind: 'moving';
  readonly body: DeskBody;
  readonly frame: DeskFrame;
}

/** A point that does not move: a natal body or a chosen zodiac degree. */
export interface DeskFixed {
  readonly kind: 'fixed';
  /** 'degree' for a chosen degree; a natal point names its body. */
  readonly id: string;
  readonly body?: DeskBody;
  readonly frame?: DeskFrame;
  readonly longitude: number;
  readonly declination: number;
  readonly latitude: number;
}

export type DeskPoint = DeskMover | DeskFixed;

/** An angle to search for. `code` is how it is shown, e.g. "060" or "051.43". */
export interface DeskAspect {
  readonly code: string;
  readonly angle: number;
  /** Degrees either side of exact that count as "in orb", for start and end of influence. */
  readonly orb: number;
  readonly name?: AspectName;
}

export type DeskAction =
  | 'aspects' | 'influence' | 'parallels' | 'aspectsAndParallels'
  | 'ingresses' | 'stations' | 'zeroCross' | 'extremes';

export interface DeskRequest {
  readonly action: DeskAction;
  readonly fromJd: number;
  readonly toJd: number;
  readonly p1: readonly DeskMover[];
  readonly p2: readonly DeskPoint[];
  readonly aspects: readonly DeskAspect[];
  /** Orbs for parallels and contra-parallels; a missing one is not searched. */
  readonly parallel?: number;
  readonly contraParallel?: number;
  readonly zodiac?: ZodiacMode;
  /** Declination, or ecliptic latitude ("use latitudes"), for the declination searches. */
  readonly coordinate?: DeskCoordinate;
  /** List a pair once when both bodies are in P1 and P2 (A–B, not also B–A). */
  readonly ignoreDuplicates?: boolean;
  /** Mark Sun–Moon conjunctions and oppositions that are eclipses. */
  readonly checkEclipses?: boolean;
}

export type DeskEventKind = 'aspect' | 'parallel' | 'ingress' | 'station' | 'zeroCross' | 'extreme';

export interface DeskEvent {
  readonly kind: DeskEventKind;
  readonly jd: number;
  readonly utcIso: string;
  readonly a: DeskPoint;
  readonly b?: DeskPoint;
  /** "060", "par", "c.p"; absent for single-body events. */
  readonly code?: string;
  readonly aspect?: AspectName;
  readonly angle?: number;
  /**
   * Degrees a day: for a pair, how fast their separation (or declination
   * difference) changes; for one body, its own speed.
   */
  readonly speed: number;
  readonly passIndex?: number;
  readonly totalPasses?: number;
  /** Orb entered and left; null when that happens outside the searched range. */
  readonly startJd?: number | null;
  readonly endJd?: number | null;
  /** Ingress: the sign entered (0 = Aries). Station: longitude. Declination events: the value. */
  readonly value?: number;
  readonly direction?: 'direct' | 'retrograde' | 'north' | 'south' | 'maximum' | 'minimum';
  readonly eclipse?: 'total' | 'annular' | 'hybrid' | 'partial' | 'penumbral';
}

interface Sample {
  readonly lon: number;
  readonly lat: number;
  readonly dec: number;
  readonly speed: number;
}

const NO_HELIOCENTRIC: ReadonlySet<DeskBody> = new Set([
  'sun', 'moon', 'trueNode', 'meanNode', 'southNode', 'meanSouthNode', 'lilith', 'trueLilith',
]);

/** Throws for a point that has no place in its frame, so the page can say which. */
export function assertDeskPoint(point: DeskMover): void {
  if (point.body === 'earth' && point.frame === 'geocentric') {
    throw new RangeError('The Earth has a place only as seen from the Sun.');
  }
  if (point.frame === 'heliocentric' && NO_HELIOCENTRIC.has(point.body)) {
    throw new RangeError(`${point.body} has no heliocentric place.`);
  }
}

function sampler(provider: EphemerisProvider, point: DeskMover, zodiac: ZodiacMode | undefined): (jd: number) => Sample {
  assertDeskPoint(point);
  const zodiacOption = zodiac ? { zodiac } : {};
  if (point.body === 'earth') {
    // The Earth from the Sun is the Sun from the Earth turned round.
    return (jd) => {
      const sun = provider.calc(jd, 'sun', { ...zodiacOption, includeEquatorial: true });
      return {
        lon: norm360(sun.longitude + 180), lat: -sun.latitude,
        dec: -(sun.equatorial?.declination ?? 0), speed: sun.longitudeSpeed,
      };
    };
  }
  const body = point.body;
  const frame = point.frame === 'heliocentric' ? { frame: 'heliocentric' as const } : {};
  return (jd) => {
    const p = provider.calc(jd, body, { ...zodiacOption, ...frame, includeEquatorial: true });
    return { lon: p.longitude, lat: p.latitude, dec: p.equatorial?.declination ?? 0, speed: p.longitudeSpeed };
  };
}

const stepOf = (point: DeskPoint): number => (point.kind === 'fixed'
  ? Number.POSITIVE_INFINITY
  : DEFAULT_STEP_DAYS[point.body === 'earth' ? 'sun' : point.body]);

function grid(fromJd: number, toJd: number, step: number): number[] {
  const jds: number[] = [];
  for (let jd = fromJd; ; jd += step) {
    const clamped = Math.min(jd, toJd);
    jds.push(clamped);
    if (clamped === toJd) break;
  }
  return jds;
}

/** A point's samples on a grid, memoised per grid so each body is computed once. */
class Tracks {
  readonly #cache = new Map<string, Sample[]>();
  constructor(
    private readonly provider: EphemerisProvider,
    private readonly zodiac: ZodiacMode | undefined,
  ) {}

  fn(point: DeskPoint): (jd: number) => Sample {
    if (point.kind === 'fixed') {
      const s: Sample = { lon: point.longitude, lat: point.latitude, dec: point.declination, speed: 0 };
      return () => s;
    }
    return sampler(this.provider, point, this.zodiac);
  }

  on(point: DeskPoint, jds: readonly number[], step: number): Sample[] {
    const key = `${pointKey(point)}@${step}`;
    let samples = this.#cache.get(key);
    if (!samples) {
      const f = this.fn(point);
      samples = jds.map((jd) => f(jd));
      this.#cache.set(key, samples);
    }
    return samples;
  }
}

export function pointKey(point: DeskPoint): string {
  return point.kind === 'fixed' ? `fixed:${point.id}:${point.body ?? ''}:${point.frame ?? ''}` : `${point.body}:${point.frame}`;
}

function samePoint(a: DeskPoint, b: DeskPoint): boolean {
  return pointKey(a) === pointKey(b);
}

/** The pairs to search, A from P1 against B from P2, each once if asked. */
function pairsOf(request: DeskRequest): [DeskMover, DeskPoint][] {
  const out: [DeskMover, DeskPoint][] = [];
  const seen = new Set<string>();
  for (const a of request.p1) {
    for (const b of request.p2) {
      if (samePoint(a, b)) continue;
      const forward = `${pointKey(a)}|${pointKey(b)}`;
      const backward = `${pointKey(b)}|${pointKey(a)}`;
      if (request.ignoreDuplicates && seen.has(backward)) continue;
      seen.add(forward);
      out.push([a, b]);
    }
  }
  return out;
}

function passesBySide(sides: readonly number[]): { passIndex: number; totalPasses: number }[] {
  return sides.map((side, i) => ({
    passIndex: sides.slice(0, i + 1).filter((s) => s === side).length,
    totalPasses: sides.filter((s) => s === side).length,
  }));
}

/**
 * Where the orb is entered before a root and left after it: the zeros of
 * |error| − orb on either side, or null if the range ends first.
 */
function orbEdges(
  jds: readonly number[],
  error: (jd: number) => number,
  root: number,
  orb: number,
): { startJd: number | null; endJd: number | null } {
  const g = (jd: number) => Math.abs(error(jd)) - orb;
  let startJd: number | null = null;
  let hi = root;
  let last = -1;
  for (let k = 0; k < jds.length; k += 1) if (jds[k]! <= root) last = k;
  for (let k = last; k >= 0; k -= 1) {
    const jd = jds[k]!;
    if (jd < root && g(jd) >= 0) { startJd = brentRoot(g, jd, hi, { tolerance: 1e-7 }); break; }
    if (jd < root) hi = jd;
  }
  let endJd: number | null = null;
  let lo = root;
  const first = jds.findIndex((jd) => jd >= root);
  for (let k = first < 0 ? jds.length : first; k < jds.length; k += 1) {
    const jd = jds[k]!;
    if (jd > root && g(jd) >= 0) { endJd = brentRoot(g, lo, jd, { tolerance: 1e-7 }); break; }
    if (jd > root) lo = jd;
  }
  return { startJd, endJd };
}

function aspectEvents(provider: EphemerisProvider, request: DeskRequest, tracks: Tracks, influence: boolean): DeskEvent[] {
  const events: DeskEvent[] = [];
  for (const [a, b] of pairsOf(request)) {
    const step = Math.min(stepOf(a), stepOf(b));
    const jds = grid(request.fromJd, request.toJd, step);
    const sa = tracks.on(a, jds, step);
    const sb = tracks.on(b, jds, step);
    const fa = tracks.fn(a);
    const fb = tracks.fn(b);
    for (const aspect of request.aspects) {
      const values = sa.map((s, i) => aspectError(s.lon, sb[i]!.lon, aspect.angle));
      const error = (jd: number) => aspectError(fa(jd).lon, fb(jd).lon, aspect.angle);
      const roots = findCrossings(jds, values, error);
      if (roots.length === 0) continue;
      const symmetric = aspect.angle === 0 || aspect.angle === 180;
      const at = roots.map((jd) => [fa(jd), fb(jd)] as const);
      const passes = passesBySide(at.map(([x, y]) => (symmetric ? 0 : signedDelta(x.lon, y.lon) >= 0 ? 1 : -1)));
      roots.forEach((jd, i) => {
        const [x, y] = at[i]!;
        events.push({
          kind: 'aspect', jd, utcIso: julianDayToIsoUtc(jd), a, b,
          code: aspect.code, angle: aspect.angle, ...(aspect.name ? { aspect: aspect.name } : {}),
          speed: x.speed - y.speed,
          ...passes[i]!,
          ...(influence ? orbEdges(jds, error, jd, aspect.orb) : {}),
        });
      });
    }
  }
  return events;
}

function coordinateOf(s: Sample, coordinate: DeskCoordinate): number {
  return coordinate === 'latitude' ? s.lat : s.dec;
}

function parallelEvents(request: DeskRequest, tracks: Tracks, influence: boolean): DeskEvent[] {
  const coordinate = request.coordinate ?? 'declination';
  const kinds: { code: 'par' | 'c.p'; orb: number; sign: 1 | -1 }[] = [];
  if (request.parallel !== undefined) kinds.push({ code: 'par', orb: request.parallel, sign: -1 });
  if (request.contraParallel !== undefined) kinds.push({ code: 'c.p', orb: request.contraParallel, sign: 1 });
  const events: DeskEvent[] = [];
  for (const [a, b] of pairsOf(request)) {
    const step = Math.min(stepOf(a), stepOf(b));
    const jds = grid(request.fromJd, request.toJd, step);
    const sa = tracks.on(a, jds, step);
    const sb = tracks.on(b, jds, step);
    const fa = tracks.fn(a);
    const fb = tracks.fn(b);
    for (const kind of kinds) {
      // Parallel: equal values (a − b = 0). Contra-parallel: equal and opposite (a + b = 0).
      const error = (jd: number) => coordinateOf(fa(jd), coordinate) + kind.sign * coordinateOf(fb(jd), coordinate);
      const values = sa.map((s, i) => coordinateOf(s, coordinate) + kind.sign * coordinateOf(sb[i]!, coordinate));
      const roots = findCrossings(jds, values, error);
      const passes = passesBySide(roots.map(() => 0));
      roots.forEach((jd, i) => {
        const h = 0.01;
        events.push({
          kind: 'parallel', jd, utcIso: julianDayToIsoUtc(jd), a, b, code: kind.code,
          speed: (error(jd + h) - error(jd - h)) / (2 * h),
          value: coordinateOf(fa(jd), coordinate),
          ...passes[i]!,
          ...(influence ? orbEdges(jds, error, jd, kind.orb) : {}),
        });
      });
    }
  }
  return events;
}

/** Zeros of f between samples, solved. */
function zeros(jds: readonly number[], f: (jd: number) => number): number[] {
  const out: number[] = [];
  let previous = f(jds[0]!);
  for (let i = 1; i < jds.length; i += 1) {
    const value = f(jds[i]!);
    if (previous * value < 0) out.push(brentRoot(f, jds[i - 1]!, jds[i]!, { tolerance: 1e-8 }));
    previous = value;
  }
  return out;
}

function singleBodyEvents(request: DeskRequest, tracks: Tracks): DeskEvent[] {
  const coordinate = request.coordinate ?? 'declination';
  const events: DeskEvent[] = [];
  for (const a of request.p1) {
    const step = stepOf(a);
    const jds = grid(request.fromJd, request.toJd, step);
    const f = tracks.fn(a);
    const samples = tracks.on(a, jds, step);
    const push = (jd: number, extra: Partial<DeskEvent> & { kind: DeskEventKind; speed: number }) =>
      events.push({ jd, utcIso: julianDayToIsoUtc(jd), a, ...extra });

    if (request.action === 'ingresses') {
      for (let i = 1; i < jds.length; i += 1) {
        const before = samples[i - 1]!.lon;
        const after = samples[i]!.lon;
        if (Math.floor(before / 30) === Math.floor(after / 30)) continue;
        const forward = signedDelta(after, before) > 0;
        const boundary = forward ? Math.floor(after / 30) * 30 : Math.floor(before / 30) * 30;
        const g = (jd: number) => norm180(f(jd).lon - boundary);
        const jd = brentRoot(g, jds[i - 1]!, jds[i]!, { tolerance: 1e-8 });
        const s = f(jd);
        push(jd, {
          kind: 'ingress', speed: s.speed,
          value: forward ? Math.floor(after / 30) % 12 : (Math.floor(before / 30) + 11) % 12,
          direction: s.speed < 0 ? 'retrograde' : 'direct',
        });
      }
    } else if (request.action === 'stations') {
      for (const jd of zeros(jds, (x) => f(x).speed)) {
        const turning = f(jd + Math.max(step / 10, 0.01)).speed < 0 ? 'retrograde' : 'direct';
        push(jd, { kind: 'station', speed: 0, value: f(jd).lon, direction: turning });
      }
    } else if (request.action === 'zeroCross') {
      const g = (jd: number) => coordinateOf(f(jd), coordinate);
      for (const jd of zeros(jds, g)) {
        const h = 0.01;
        const rate = (g(jd + h) - g(jd - h)) / (2 * h);
        push(jd, { kind: 'zeroCross', speed: rate, value: 0, direction: rate > 0 ? 'north' : 'south' });
      }
    } else if (request.action === 'extremes') {
      const g = (jd: number) => coordinateOf(f(jd), coordinate);
      const h = Math.max(step / 20, 1e-3);
      const rate = (jd: number) => (g(jd + h) - g(jd - h)) / (2 * h);
      for (const jd of zeros(jds, rate)) {
        push(jd, { kind: 'extreme', speed: 0, value: g(jd), direction: rate(jd + h) < 0 ? 'maximum' : 'minimum' });
      }
    }
  }
  return events;
}

/** Sun–Moon conjunctions and oppositions (from the Earth) that are eclipses. */
function markEclipses(provider: EphemerisProvider, events: DeskEvent[]): DeskEvent[] {
  if (typeof provider.nextEclipse !== 'function') return events;
  const isLight = (p: DeskPoint | undefined, body: Body) => p?.kind === 'moving' && p.body === body && p.frame === 'geocentric';
  return events.map((e) => {
    if (e.kind !== 'aspect' || (e.angle !== 0 && e.angle !== 180)) return e;
    const lights = (isLight(e.a, 'sun') && isLight(e.b, 'moon')) || (isLight(e.a, 'moon') && isLight(e.b, 'sun'));
    if (!lights) return e;
    const found = provider.nextEclipse!(e.jd - 1, e.angle === 0 ? 'solar' : 'lunar');
    return found && Math.abs(found.maximumJd - e.jd) < 0.75 ? { ...e, eclipse: found.type } : e;
  });
}

export function runDesk(provider: EphemerisProvider, request: DeskRequest): DeskEvent[] {
  if (!(request.toJd > request.fromJd)) {
    throw new RangeError(`The end date must be after the start date (got ${request.fromJd}, ${request.toJd})`);
  }
  for (const point of request.p1) assertDeskPoint(point);
  for (const point of request.p2) if (point.kind === 'moving') assertDeskPoint(point);
  const tracks = new Tracks(provider, request.zodiac);
  let events: DeskEvent[];
  switch (request.action) {
    case 'aspects': events = aspectEvents(provider, request, tracks, false); break;
    case 'influence': events = aspectEvents(provider, request, tracks, true); break;
    case 'parallels': events = parallelEvents(request, tracks, false); break;
    case 'aspectsAndParallels':
      events = [...aspectEvents(provider, request, tracks, false), ...parallelEvents(request, tracks, false)];
      break;
    default: events = singleBodyEvents(request, tracks);
  }
  if (request.checkEclipses) events = markEclipses(provider, events);
  return events.sort((x, y) => x.jd - y.jd);
}

/** Natal points for P2: each body's place at birth, in its frame and the chosen zodiac. */
export function natalDeskPoints(
  provider: EphemerisProvider,
  natalJd: number,
  movers: readonly DeskMover[],
  zodiac?: ZodiacMode,
): DeskFixed[] {
  return movers.map((m) => {
    const s = sampler(provider, m, zodiac)(natalJd);
    return { kind: 'fixed', id: 'natal', body: m.body, frame: m.frame, longitude: s.lon, declination: s.dec, latitude: s.lat };
  });
}

/** A chosen zodiac degree as a P2 point ("transit to a zodiac degree, longitude only"). */
export function degreeDeskPoint(longitude: number): DeskFixed {
  if (!Number.isFinite(longitude) || longitude < 0 || longitude >= 360) {
    throw new RangeError(`A degree must be in [0, 360), received ${longitude}`);
  }
  return { kind: 'fixed', id: 'degree', longitude, declination: 0, latitude: 0 };
}

/**
 * The aspect angles offered, as three-digit codes, with their names where
 * they have one. 360/7 is shown to two places.
 */
export const DESK_ANGLES: readonly { readonly code: string; readonly angle: number; readonly name?: AspectName }[] = [
  ...([0, 30, 36, 40, 45, 60, 72, 90, 108, 120, 135, 144, 150, 165, 180] as const).map((angle) => {
    const name = (Object.keys(ASPECT_DEFINITIONS) as AspectName[]).find((n) => ASPECT_DEFINITIONS[n].angle === angle);
    return { code: String(angle).padStart(3, '0'), angle, ...(name ? { name } : {}) };
  }),
  { code: '051.43', angle: 360 / 7, name: 'septile' },
];

/**
 * Days for a full cycle of a pair at this relative speed: the time for their
 * separation to change by 360°, which is about when the aspect comes round
 * again. SE_Cycles prints a figure of this kind beside each hit.
 */
export function cycleDays(speed: number): number {
  return Math.abs(speed) > 1e-9 ? 360 / Math.abs(speed) : Number.POSITIVE_INFINITY;
}
