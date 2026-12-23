/**
 * Pass numbers (0.100.1).
 *
 * A "pass" is one crossing of an exact aspect within a retrograde loop: a
 * planet that crosses a point, turns back over it and crosses again makes
 * passes 1, 2 and 3 of one loop. Until 0.100.1 every crossing of the same
 * side in the searched period was numbered as one series, so the 13 new moons
 * of a year read "1 of 13" and nine Mars–Jupiter conjunctions two years apart
 * read "1 of 9" to "9 of 9"; and a loop cut by the end of the period read
 * "1 of 1" although two more passes followed.
 *
 * The rule now: two successive crossings of the same side belong to one loop
 * exactly when the relative motion was reversed between them. Within a loop
 * the error re-crosses zero, so the speeds at successive crossings alternate
 * in sign; from one loop to the next the separation goes all the way round
 * instead, so the next crossing has the same sign as the last. Crossings just
 * outside the period are found too (`passesWithEdges`), so a loop is counted
 * whole however the period cuts it.
 */
import type { Body } from '../ephemeris/types.js';

/**
 * Longest time from the first to the last pass of one loop, in days, with a
 * margin. Measured 1900–2100 as the full retrograde shadow (shadow entry to
 * shadow exit): Mercury 58, Venus 112, Mars 215, Jupiter 301, Saturn 337,
 * Uranus 370, Neptune 385, Pluto 412, Chiron 387, Pholus 423, Ceres 261,
 * Pallas 312, Juno 291, Vesta 252. Bodies that never reverse (Sun, Moon, the
 * mean node, mean Lilith) have none. The true node and true Lilith wobble
 * over days to weeks.
 */
export const LOOP_SPAN_DAYS: Readonly<Partial<Record<Body, number>>> = {
  mercury: 70, venus: 125, mars: 235, jupiter: 320, saturn: 355, uranus: 390, neptune: 400, pluto: 430,
  chiron: 400, pholus: 440, ceres: 280, pallas: 330, juno: 310, vesta: 270,
  trueNode: 40, southNode: 40, trueLilith: 60,
};

/** Bodies that stay near the Sun: the separation of two of them never goes round. */
const BOUND_TO_SUN: ReadonlySet<Body> = new Set(['sun', 'mercury', 'venus']);

/**
 * Whether crossings of one aspect can form a retrograde loop.
 *
 * Not with the Moon, which outruns every body; not seen from the Sun, where
 * nothing goes backwards; and not between two of the Sun, Mercury and Venus
 * (0.100.2): their separation only swings to and fro (Mercury is never more
 * than 28° from the Sun), so every conjunction reverses the last one, and
 * 0.100.1 chained a year of Sun–Mercury conjunctions into "1 of 9" … "9 of 9".
 * Superior and inferior conjunctions are separate events, months and tens of
 * degrees apart.
 */
export function canLoop(bodies: readonly Body[], heliocentric = false): boolean {
  // The Sun never goes back, and every body it could pass (Mars outwards) is always slower.
  if (heliocentric || bodies.length === 0 || bodies.includes('moon') || bodies.includes('sun')) return false;
  return !(bodies.length > 1 && bodies.every((b) => BOUND_TO_SUN.has(b)));
}

/**
 * How far past the period one pair's loops can reach; 0 when they cannot loop.
 * For two moving bodies the loop is the faster one's turning back over the
 * slower, so it lasts about as long as the faster one's own loop: the shorter
 * span, with a fifth more because the slower one moves meanwhile (Jupiter and
 * Saturn's three conjunctions of 1980–81 took 205 days, inside Jupiter's 320).
 */
export function loopSpanDays(bodies: readonly Body[], heliocentric = false): number {
  if (!canLoop(bodies, heliocentric)) return 0;
  const spans = bodies.map((b) => LOOP_SPAN_DAYS[b] ?? 0);
  const positive = spans.filter((x) => x > 0);
  if (positive.length === 0) return 0;
  return bodies.length > 1 ? 1.2 * Math.min(...positive) : positive[0]!;
}

export interface LoopContext {
  /** The moving bodies of the pair (one for a fixed target), geocentric. */
  readonly bodies: readonly Body[];
  readonly heliocentric?: boolean;
  /**
   * No crossing before this counts (0.100.2): a progressed planet's passes
   * before birth are not part of a life, and counting them turned the only
   * pass at age 8 into "3 of 3".
   */
  readonly earliestJd?: number;
}

export interface PassInput {
  readonly jd: number;
  /** Side of the aspect: 0 for conjunction and opposition, else ±1. */
  readonly side: number;
  /** Rate of change of the separation (or of the moving body's longitude). */
  readonly speed: number;
}

export interface PassNumber { readonly passIndex: number; readonly totalPasses: number }

/** Pass numbers for crossings in time order. */
export function numberLoops(items: readonly PassInput[]): PassNumber[] {
  const group: number[] = [];
  const lastOfSide = new Map<number, number>();
  let next = 0;
  items.forEach((item, i) => {
    const previous = lastOfSide.get(item.side);
    const reversed = previous !== undefined
      && Math.sign(item.speed) !== 0
      && Math.sign(items[previous]!.speed) === -Math.sign(item.speed);
    group[i] = reversed ? group[previous!]! : next++;
    lastOfSide.set(item.side, i);
  });
  const total = new Map<number, number>();
  for (const g of group) total.set(g, (total.get(g) ?? 0) + 1);
  const seen = new Map<number, number>();
  return group.map((g) => {
    const index = (seen.get(g) ?? 0) + 1;
    seen.set(g, index);
    return { passIndex: index, totalPasses: total.get(g)! };
  });
}

/**
 * Pass numbers for the crossings inside [fromJd, toJd], counting the members
 * of their loops that fall outside it. `rootsIn(a, b)` finds the crossings in
 * another window, in time order; it is called only when a crossing inside lies
 * within `spanDays` of an end, so most searches pay nothing.
 */
export function passesWithEdges(
  inside: readonly PassInput[],
  fromJd: number,
  toJd: number,
  context: LoopContext,
  rootsIn: (a: number, b: number) => readonly PassInput[],
  /** Rate of the separation; when given, an edge is searched only if it reversed between there and the nearest hit. */
  speedAt?: (jd: number) => number,
): PassNumber[] {
  if (!canLoop(context.bodies, context.heliocentric)) return inside.map(() => ({ passIndex: 1, totalPasses: 1 }));
  const spanDays = loopSpanDays(context.bodies, context.heliocentric);
  const earliest = context.earliestJd ?? Number.NEGATIVE_INFINITY;
  const counted = inside.filter((x) => x.jd >= earliest);
  let before: readonly PassInput[] = [];
  let after: readonly PassInput[] = [];
  if (spanDays > 0 && counted.length > 0) {
    const lo = Math.max(fromJd - spanDays, earliest);
    const first = counted[0]!.jd;
    const last = counted[counted.length - 1]!.jd;
    if (first - fromJd < spanDays && lo < fromJd && (!speedAt || reverses(speedAt, lo, first))) {
      before = rootsIn(lo, fromJd).filter((x) => x.jd < fromJd - 1e-6 && x.jd >= earliest);
    }
    if (toJd - last < spanDays && (!speedAt || reverses(speedAt, last, toJd + spanDays))) {
      after = rootsIn(toJd, toJd + spanDays).filter((x) => x.jd > toJd + 1e-6);
    }
  }
  const numbers = numberLoops([...before, ...counted, ...after]).slice(before.length, before.length + counted.length);
  let k = 0;
  return inside.map((x) => (x.jd >= earliest ? numbers[k++]! : { passIndex: 1, totalPasses: 1 }));
}

/**
 * Whether a rate changes sign anywhere in [a, b], sampled every 4 days. No
 * relative reversal lasts less than about three weeks (Mercury's shortest
 * retrograde), so a 4-day net cannot step over one.
 */
export function reverses(speedAt: (jd: number) => number, a: number, b: number, step = 4): boolean {
  // On a fixed grid (multiples of the step) so that many calls can share cached speeds.
  let previous = Math.sign(speedAt(a));
  for (let jd = (Math.floor(a / step) + 1) * step; ; jd += step) {
    const at = Math.min(jd, b);
    const sign = Math.sign(speedAt(at));
    if (sign !== previous || sign === 0) return true;
    previous = sign;
    if (at === b) return false;
  }
}

/** Remember a function's values by argument. */
export function memo(f: (jd: number) => number): (jd: number) => number {
  const seen = new Map<number, number>();
  return (jd) => {
    let value = seen.get(jd);
    if (value === undefined) {
      value = f(jd);
      seen.set(jd, value);
    }
    return value;
  };
}

/**
 * Memoise one window's samples, so an edge window is computed once per body
 * or pair and shared by every aspect and target (0.100.2: computing it per
 * aspect made a month's aspectarian 3.5 times slower).
 */
export function windowCache<T>(): (key: string, make: () => T) => T {
  const cache = new Map<string, T>();
  return (key, make) => {
    let value = cache.get(key);
    if (value === undefined) {
      value = make();
      cache.set(key, value);
    }
    return value;
  };
}
