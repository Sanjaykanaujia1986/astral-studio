/**
 * When the fan's scale draws every line flat (0.83).
 *
 * The scale is the reader's choice and stays so: nothing here sets it. A price of 1 per bar on an
 * index near 25,000 makes the 1×1 rise a few hundred points over years of bars, so every line of the
 * fan lies along the bottom of the chart and the figure shows nothing. The page then says so and
 * offers round numbers of the size of the prices' moves, which the reader may pick or ignore.
 */

/** Round numbers of the 1, 2, 2.5, 5 kind, the steps a reader would type. */
const STEPS = [1, 2, 2.5, 5];

export interface FlatScale {
  /** What the 1×1 rises over the whole series at this scale. */
  readonly rise: number;
  /** The series' close-to-close range. */
  readonly range: number;
  /** Round prices per bar to offer, smallest first. */
  readonly offers: readonly number[];
}

/** The round number nearest a value (by proportion), with the one before and after it. */
export function roundNeighbours(value: number): readonly number[] {
  if (!(value > 0) || !Number.isFinite(value)) return [];
  const all: number[] = [];
  const decade = Math.floor(Math.log10(value));
  for (let d = decade - 1; d <= decade + 1; d += 1) for (const s of STEPS) all.push(Number((s * 10 ** d).toPrecision(6)));
  let at = 0;
  for (let i = 1; i < all.length; i += 1) {
    if (Math.abs(Math.log(all[i]! / value)) < Math.abs(Math.log(all[at]! / value))) at = i;
  }
  return all.slice(Math.max(0, at - 1), at + 2);
}

/**
 * Null when the scale is fine; else what the 1×1 rises, the range, and round prices per bar near the one
 * at which the 1×1 would cross the whole range over the series. Flat = the 1×1 rises less than a tenth
 * of the range over every bar loaded.
 */
export function flatScale(closes: readonly number[], pricePerBar: number): FlatScale | null {
  if (closes.length < 2 || !(pricePerBar > 0)) return null;
  let lo = Infinity; let hi = -Infinity;
  for (const c of closes) { if (c < lo) lo = c; if (c > hi) hi = c; }
  const range = hi - lo;
  const rise = pricePerBar * (closes.length - 1);
  if (!(range > 0) || rise >= range / 10) return null;
  return { rise, range, offers: roundNeighbours(range / (closes.length - 1)) };
}
