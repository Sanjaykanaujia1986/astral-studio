/**
 * How big a wheel must be drawn for no two of its numbers to touch.
 *
 * A wheel's cells share their degrees from turn to turn, so near the centre
 * they crowd: 24 five-digit prices do not fit round a small circle at any
 * readable size. The centre is therefore left open. A turn's radius carries no
 * meaning on this construction (the degree does), so nothing is lost by it.
 *
 * Two boxes `w` wide and `h` high cannot overlap when their centres are at
 * least √(w² + h²) apart, whatever the direction. That distance is kept both
 * between neighbours on the innermost turn and between turns, which covers
 * every other pair. The figure grows to keep the preferred text size; past
 * `maxSize` the text shrinks instead, and the page says so when it gets small.
 */
import type { CircleChart } from '@astro/gann';

export interface WheelGeometry {
  /** Side of the square the wheel is drawn in, in SVG units. */
  readonly size: number;
  readonly fontSize: number;
  /** Radius of each turn, innermost first. */
  readonly radii: readonly number[];
}

/** Below this the numbers are hard to read on screen. */
export const WHEEL_SMALL_FONT = 7;

const PREFERRED_FONT = 11;
const MAX_SIZE = 960;
/** Share of the half-size the outermost numbers may reach; the degree ring is outside it. */
const REACH = 0.95;

export function wheelGeometry(chart: CircleChart, decimals: number, size: number): WheelGeometry {
  const { divisions, turns } = chart.settings;
  const longest = Math.max(1, ...chart.cells.map((cell) => cell.value.toFixed(decimals).length));
  // In units of the font size.
  const w = longest * 0.6 + 0.3;
  const apart = Math.hypot(w, 1.25);
  const inner = divisions > 1 ? apart / (2 * Math.sin(Math.PI / divisions)) : apart / 2;
  const need = (inner + (turns - 1) * apart + w / 2) / REACH;

  const half = Math.max(size / 2, Math.min(MAX_SIZE / 2, need * PREFERRED_FONT));
  const fontSize = Math.min(PREFERRED_FONT, half / need);
  const first = inner * fontSize;
  const outer = half * REACH - (w / 2) * fontSize;
  // Any spare room goes between the turns, or outside a single one.
  const step = turns > 1 ? (outer - first) / (turns - 1) : 0;
  return {
    size: half * 2,
    fontSize,
    radii: Array.from({ length: turns }, (_, i) => (turns > 1 ? first + i * step : Math.max(first, outer * 0.8))),
  };
}
