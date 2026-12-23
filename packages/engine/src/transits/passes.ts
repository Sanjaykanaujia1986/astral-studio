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

/**
 * How far past the period one pair's loops can reach. The Moon outruns every
 * other body, so a pair with it never reverses; nor does a heliocentric pair.
 */
export function loopSpanDays(bodies: readonly (Body | undefined)[], heliocentric = false): number {
  if (heliocentric || bodies.includes('moon')) return 0;
  return Math.max(0, ...bodies.map((b) => (b ? LOOP_SPAN_DAYS[b] ?? 0 : 0)));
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
  spanDays: number,
  rootsIn: (a: number, b: number) => readonly PassInput[],
): PassNumber[] {
  let before: readonly PassInput[] = [];
  let after: readonly PassInput[] = [];
  if (spanDays > 0 && inside.length > 0) {
    if (inside[0]!.jd - fromJd < spanDays) before = rootsIn(fromJd - spanDays, fromJd).filter((x) => x.jd < fromJd - 1e-6);
    if (toJd - inside[inside.length - 1]!.jd < spanDays) after = rootsIn(toJd, toJd + spanDays).filter((x) => x.jd > toJd + 1e-6);
  }
  return numberLoops([...before, ...inside, ...after]).slice(before.length, before.length + inside.length);
}
