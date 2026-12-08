/**
 * Where the planets' degree marks go in a Gann figure: inside a Square of
 * Nine, in the outer ring's cell on the ray at that degree (0.77), and on a
 * wheel or polygon spiral, at the outermost ring's value nearest that degree
 * (0.78). Before, they were ticks round the outside with labels beside them.
 * Pure arithmetic, so it can be asserted without a browser.
 */
import { norm360 } from '@astro/engine';
import { directionOfAngle, type SpiralDirection } from '@astro/gann';

export interface RimMark {
  readonly angle: number;
  readonly label: string;
  /** A short name for inside a cell of the square, e.g. Su (0.77). The first two letters of the label when absent. */
  readonly short?: string;
  /** The body, for its drawn symbol beside the short name (0.78). Points with no drawing (As, MC) show the name only. */
  readonly body?: string;
}

/** The marks in one cell of a Square of Nine, on lattice (x right, y up, centre 0,0). */
export interface CellMarks {
  readonly x: number;
  readonly y: number;
  readonly marks: readonly RimMark[];
}

/**
 * 0.77: each degree inside the square, in the cell of the outer ring that the
 * ray at that degree passes through on its way to the edge: the same ray as
 * the edge tick, one cell in. Marks sharing a cell are listed by degree.
 */
/**
 * 0.78: each degree on the wheel or the polygon, at the outermost ring's value
 * nearest its angle (0° at the top, clockwise, as both are built). `cells` are
 * in unit coordinates, y up; the result holds each chosen cell's index.
 */
export function placeOnOuterRing(
  marks: readonly RimMark[],
  cells: readonly { readonly x: number; readonly y: number; readonly ring: number }[],
): readonly { readonly index: number; readonly marks: readonly RimMark[] }[] {
  const outer = Math.max(...cells.map((c) => c.ring));
  const candidates = cells
    .map((c, index) => ({ index, angle: norm360((Math.atan2(c.x, c.y) * 180) / Math.PI), on: c.ring === outer && (c.x !== 0 || c.y !== 0) }))
    .filter((c) => c.on);
  if (candidates.length === 0) return [];
  const gap = (a: number, b: number): number => { const d = Math.abs(norm360(a) - b); return Math.min(d, 360 - d); };
  const chosen = new Map<number, RimMark[]>();
  for (const mark of marks) {
    let best = candidates[0]!;
    for (const c of candidates) if (gap(mark.angle, c.angle) < gap(mark.angle, best.angle)) best = c;
    const list = chosen.get(best.index) ?? [];
    list.push(mark);
    chosen.set(best.index, list);
  }
  return [...chosen].map(([index, list]) => ({ index, marks: list.sort((a, b) => norm360(a.angle) - norm360(b.angle)) }));
}

export function placeInsideMarks(marks: readonly RimMark[], half: number, direction: SpiralDirection): readonly CellMarks[] {
  const cells = new Map<string, { x: number; y: number; marks: RimMark[] }>();
  for (const mark of marks) {
    const { x, y } = directionOfAngle(mark.angle, direction);
    const scale = half / Math.max(Math.abs(x), Math.abs(y));
    // `+ 0` turns a rounded −0 into 0, so a key never splits one cell in two.
    const cx = Math.max(-half, Math.min(half, Math.round(x * scale))) + 0;
    const cy = Math.max(-half, Math.min(half, Math.round(y * scale))) + 0;
    const key = `${cx},${cy}`;
    const cell = cells.get(key) ?? { x: cx, y: cy, marks: [] };
    cell.marks.push(mark);
    cells.set(key, cell);
  }
  for (const cell of cells.values()) cell.marks.sort((a, b) => norm360(a.angle) - norm360(b.angle));
  return [...cells.values()];
}

/** Wide enough for Devanagari and Gujarati too; a generous estimate only spaces labels further apart. */
export const rimTextWidth = (label: string, fontSize: number): number => [...label].length * fontSize * 0.62;
