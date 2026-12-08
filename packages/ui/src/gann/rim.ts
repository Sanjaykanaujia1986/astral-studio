/**
 * Where the degree marks go round the edge of a Square of Nine, and round the
 * ring outside a wheel or a polygon spiral (`placeRingMarks`).
 *
 * A mark's tick is exact: it sits where the ray at that degree meets the edge
 * or the ring. Only its label may move, because planets in conjunction would
 * otherwise print on top of one another; a leader joins each label to its
 * tick, so a moved label never moves the degree. Pure arithmetic, so that can
 * be asserted without a browser.
 */
import { norm360 } from '@astro/engine';
import { directionOfAngle, type SpiralDirection } from '@astro/gann';

export interface RimMark {
  readonly angle: number;
  readonly label: string;
  /** A short name for inside a cell of the square, e.g. Su (0.77). The first two letters of the label when absent. */
  readonly short?: string;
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

export interface PlacedRimMark extends RimMark {
  /** On the square's edge, in SVG units. */
  readonly tick: { readonly x: number; readonly y: number };
  /** The label's anchor point and alignment. */
  readonly text: { readonly x: number; readonly y: number; readonly anchor: 'start' | 'middle' | 'end' };
  readonly side: 'top' | 'right' | 'bottom' | 'left';
}

export interface RimOptions {
  /** The square's top-left corner and side, in SVG units. */
  readonly left: number;
  readonly top: number;
  readonly size: number;
  readonly direction: SpiralDirection;
  readonly fontSize: number;
}

/** Wide enough for Devanagari and Gujarati too; a generous estimate only spaces labels further apart. */
export const rimTextWidth = (label: string, fontSize: number): number => [...label].length * fontSize * 0.62;

/**
 * Spread sorted positions at least `gap` apart inside [from, to], moving each
 * as little as a forward and a backward pass allow.
 */
function spread(wanted: readonly number[], gaps: readonly number[], from: number, to: number): number[] {
  const at = [...wanted];
  for (let i = 0; i < at.length; i += 1) {
    const min = i === 0 ? from : at[i - 1]! + gaps[i - 1]!;
    at[i] = Math.max(at[i]!, min);
  }
  for (let i = at.length - 1; i >= 0; i -= 1) {
    const max = i === at.length - 1 ? to : at[i + 1]! - gaps[i]!;
    at[i] = Math.min(at[i]!, max);
  }
  return at;
}

export function placeRimMarks(marks: readonly RimMark[], o: RimOptions): readonly PlacedRimMark[] {
  const half = o.size / 2;
  const cx = o.left + half;
  const cy = o.top + half;
  const lineHeight = o.fontSize + 3;
  const reach = o.fontSize * 0.9;

  const ticks = marks.map((mark) => {
    const { x, y } = directionOfAngle(mark.angle, o.direction);
    const scale = half / Math.max(Math.abs(x), Math.abs(y));
    const side: PlacedRimMark['side'] = Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'top' : 'bottom');
    return { mark, side, x: cx + x * scale, y: cy - y * scale };
  });

  const out: PlacedRimMark[] = [];
  for (const side of ['left', 'right'] as const) {
    const list = ticks.filter((t) => t.side === side).sort((a, b) => a.y - b.y);
    // The corners belong to the 0°, 90°, 180° and 270° labels.
    const ys = spread(list.map((t) => t.y), list.map(() => lineHeight), o.top + lineHeight, o.top + o.size - lineHeight);
    list.forEach((t, i) => out.push({
      ...t.mark, side, tick: { x: t.x, y: t.y },
      text: { x: side === 'left' ? o.left - reach * 1.4 : o.left + o.size + reach * 1.4, y: ys[i]! + o.fontSize * 0.35, anchor: side === 'left' ? 'end' : 'start' },
    }));
  }
  for (const side of ['top', 'bottom'] as const) {
    // Rows outward from the edge: a label takes the nearest row it fits in.
    const rows: number[] = [];
    for (const t of ticks.filter((q) => q.side === side).sort((a, b) => a.x - b.x)) {
      const width = rimTextWidth(t.mark.label, o.fontSize);
      let row = rows.findIndex((end) => end + o.fontSize * 0.6 <= t.x - width / 2);
      if (row < 0) row = rows.length;
      rows[row] = t.x + width / 2;
      const offset = reach * 1.2 + row * lineHeight;
      out.push({
        ...t.mark, side, tick: { x: t.x, y: t.y },
        text: { x: t.x, y: side === 'top' ? o.top - offset : o.top + o.size + offset + o.fontSize * 0.75, anchor: 'middle' },
      });
    }
  }
  return out;
}

export interface RingMark extends RimMark {
  /** A quarter of the circle rather than a body: drawn without a dot. */
  readonly quarter?: boolean;
}

export interface PlacedRingMark extends RingMark {
  readonly tick: { readonly x: number; readonly y: number };
  readonly text: { readonly x: number; readonly y: number; readonly anchor: 'start' | 'end' };
}

export interface RingOptions {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly fontSize: number;
}

/** 0° at the top, clockwise: the frame the wheel and the polygon spiral are built in. */
export function placeRingMarks(marks: readonly RingMark[], o: RingOptions): readonly PlacedRingMark[] {
  const lineHeight = o.fontSize + 3;
  const outer = o.radius + o.fontSize * 1.3;
  const ticks = marks.map((mark) => {
    const a = (norm360(mark.angle) * Math.PI) / 180;
    return { mark, right: norm360(mark.angle) < 180, x: o.cx + o.radius * Math.sin(a), y: o.cy - o.radius * Math.cos(a) };
  });
  return [true, false].flatMap((right) => {
    const list = ticks.filter((t) => t.right === right).sort((p, q) => p.y - q.y);
    const ys = spread(list.map((t) => t.y), list.map(() => lineHeight), o.cy - outer, o.cy + outer);
    return list.map((t, i): PlacedRingMark => {
      // Clear of the ring at the corner of the text box nearest the centre.
      const dy = Math.max(0, Math.abs(ys[i]! - o.cy) - o.fontSize * 0.6);
      const dx = Math.max(o.fontSize * 0.6, Math.sqrt(Math.max(0, outer * outer - dy * dy)));
      return {
        ...t.mark, tick: { x: t.x, y: t.y },
        text: { x: o.cx + (right ? dx : -dx), y: ys[i]! + o.fontSize * 0.35, anchor: right ? 'start' : 'end' },
      };
    });
  });
}

/** The margins the placed ring labels need round a figure `size` wide, centred on it. */
export function ringMargins(marks: readonly RingMark[], size: number, radius: number, fontSize: number): { readonly x: number; readonly y: number } {
  let x = fontSize;
  let y = fontSize;
  for (const p of placeRingMarks(marks, { cx: size / 2, cy: size / 2, radius, fontSize })) {
    const width = rimTextWidth(p.label, fontSize);
    x = Math.max(x, p.text.anchor === 'end' ? width - p.text.x : p.text.x + width - size);
    y = Math.max(y, fontSize - p.text.y, p.text.y + fontSize * 0.4 - size);
  }
  return { x: Math.ceil(x + 4), y: Math.ceil(y + 4) };
}

/** The margins the placed labels need, so nothing is cut off at any language or conjunction. */
export function rimMargins(marks: readonly RimMark[], size: number, direction: SpiralDirection, fontSize: number): { readonly x: number; readonly y: number } {
  const placed = placeRimMarks(marks, { left: 0, top: 0, size, direction, fontSize });
  let x = fontSize * 3.2;
  let y = fontSize * 2;
  for (const p of placed) {
    const width = rimTextWidth(p.label, fontSize);
    const from = p.text.anchor === 'end' ? p.text.x - width : p.text.anchor === 'middle' ? p.text.x - width / 2 : p.text.x;
    x = Math.max(x, -from, from + width - size);
    y = Math.max(y, fontSize - p.text.y, p.text.y + fontSize * 0.4 - size);
  }
  return { x: Math.ceil(x + 4), y: Math.ceil(y + 4) };
}
