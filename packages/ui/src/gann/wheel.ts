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
import type { CircleChart, PolygonChart } from '@astro/gann';
import { FIGURE_MAX_SIZE, READABLE_FONT } from './zoom.js';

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
/** Was 960 until 0.80; the page now zooms and scrolls, so the numbers keep their size instead. */
const MAX_SIZE = FIGURE_MAX_SIZE;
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

/**
 * The polygon spiral's size, as the wheel's (0.80): ring r sits at r ring
 * steps from the centre with sides × r values on it, so neighbours on a ring
 * are 2·sin(π/sides) steps apart at the first ring and never closer further
 * out. The step is kept at least one box diagonal both along and across the
 * rings, at reading size until FIGURE_MAX_SIZE, smaller past it.
 */
export function polygonGeometry(chart: PolygonChart, decimals: number, size: number): { readonly size: number; readonly fontSize: number } {
  const { sides, rings } = chart.settings;
  const longest = Math.max(1, ...chart.cells.map((cell) => cell.value.toFixed(decimals).length));
  const w = longest * 0.6 + 0.3;
  const apart = Math.hypot(w, 1.25);
  const step = apart * Math.max(1, 1 / (2 * Math.sin(Math.PI / Math.max(3, sides))));
  // The outermost ring sits at 0.86 of the half-size, as the figure draws it.
  const need = (Math.max(1, rings) * step + w / 2) / 0.86;
  const half = Math.max(size / 2, Math.min(MAX_SIZE / 2, need * READABLE_FONT));
  return { size: half * 2, fontSize: Math.max(5, Math.min(READABLE_FONT, half / need)) };
}
