/**
 * Small rules of the Square of Nine section (0.91), kept apart so they can be tested without the page.
 */

/**
 * The centre "Centre the square on the close" sets: the close cut to a whole number (two decimals under 100)
 * toward the side the square grows from, so the close sits on the centre cell or just beyond it. Until 0.91 it
 * was rounded, so a close of 25,900.6 got a centre of 25,901: the close was then below the square it was
 * centred on, not marked on it, and the button stayed.
 */
export function centreFor(close: number, step: number): number {
  const scale = close >= 100 ? 1 : 100;
  // A hair of tolerance, so 45.67 (stored as 45.669999…) stays 45.67 and is not cut to 45.66.
  const cut = step < 0 ? Math.ceil(close * scale - 1e-9) : Math.floor(close * scale + 1e-9);
  return Number((cut / scale).toFixed(scale === 1 ? 0 : 2));
}

/**
 * Whether a price is on a drawn square whose values run from `min` to `max`, by the rule the square marks every
 * value with (0.91): within half a step of a cell. Before, only prices between the first and last values
 * counted, so a close a little below the centre was refused though its cell was right there.
 */
export function onSquare(price: number, min: number, max: number, step: number): boolean {
  const half = Math.abs(step) / 2;
  return price >= min - half && price <= max + half;
}

/** Decimals a number is written with, up to `cap`: 0.005 → 3, 25900.6 → 1, 1e-7 → cap. */
export function decimalsOf(value: number, cap = 6): number {
  if (!Number.isFinite(value)) return 0;
  for (let d = 0; d < cap; d += 1) {
    if (Math.abs(Number(value.toFixed(d)) - value) <= 1e-9 * Math.abs(value)) return d;
  }
  return cap;
}

/**
 * Decimals to print the square's values with (0.91): as many as the centre or the step is written with, so
 * every value prints as itself. It was 0 or 2, so a step of 0.005 from 1.1 printed 1.10, 1.10, 1.11, 1.11.
 */
export function figureDecimals(centre: number, step: number): number {
  return Math.max(decimalsOf(centre), decimalsOf(step));
}
