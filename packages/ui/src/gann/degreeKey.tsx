/**
 * The key under a Gann figure (0.77 square, 0.78 wheel and polygon): one entry
 * per planet drawn inside the figure, its short name in bold and its full name
 * and degree, beside the same outlined box the figure draws round its cell.
 * In columns as wide as the longest entry, in order of degree.
 */
import type { JSX } from 'react';
import type { Body } from '@astro/engine';
import type { ChartTheme } from '../chart-wheel/theme.js';
import { BODY_PATHS } from '../glyphs/paths.js';
import { svgGlyph } from '../glyphs/Glyph.js';
import { rimTextWidth, type RimMark } from './rim.js';

/** The drawn symbol of a mark's body, or undefined for a point with none (As, MC). 0.78. */
const pathOf = (m: RimMark) => (m.body ? BODY_PATHS[m.body as Body] : undefined);

/**
 * A planet's symbol and short name on one line, centred on `x` with `y` the
 * text's middle (0.78). Several planets share the line; when their names do
 * not fit in `maxWidth`, only the symbols are drawn (the key and the hover
 * title give the names), and past three, the first two and how many more.
 */
function tagShape(marks: readonly RimMark[], maxWidth: number, fontSize: number) {
  const glyph = fontSize * 1.05;
  const gap = fontSize * 0.55;
  const shown = marks.length > 3 ? marks.slice(0, 2) : marks;
  const more = marks.length - shown.length;
  const moreText = more > 0 ? `+${more}` : '';
  const widthOf = (withNames: boolean): number =>
    shown.reduce((sum, m) => sum + (pathOf(m) ? glyph : 0) + (withNames || !pathOf(m) ? rimTextWidth(shortOf(m), fontSize) + (pathOf(m) ? 1.5 : 0) : 0), 0)
    + gap * (shown.length - 1) + (moreText ? gap + rimTextWidth(moreText, fontSize) : 0);
  const withNames = widthOf(true) <= maxWidth;
  return { glyph, gap, shown, moreText, withNames, width: widthOf(withNames) };
}

/** How wide a `PlanetTag` with these marks is drawn, so a figure can leave room for it. */
export const planetTagWidth = (marks: readonly RimMark[], maxWidth: number, fontSize: number): number =>
  tagShape(marks, maxWidth, fontSize).width;

export function PlanetTag({ marks, x, y, maxWidth, fontSize, colours }: {
  marks: readonly RimMark[]; x: number; y: number; maxWidth: number; fontSize: number; colours: ChartTheme;
}): JSX.Element {
  const { glyph, gap, shown, moreText, withNames, width } = tagShape(marks, maxWidth, fontSize);
  let at = x - width / 2;
  const parts: JSX.Element[] = [];
  shown.forEach((m, i) => {
    const g = pathOf(m);
    if (g) { parts.push(<g key={`g${i}`}>{svgGlyph(g, at + glyph / 2, y, glyph, colours.ink, 2.2)}</g>); at += glyph; }
    if (withNames || !g) {
      if (g) at += 1.5;
      parts.push(<text key={`t${i}`} x={at} y={y} dominantBaseline="middle" fontSize={fontSize} fontWeight={700} fill={colours.ink}>{shortOf(m)}</text>);
      at += rimTextWidth(shortOf(m), fontSize);
    }
    at += gap;
  });
  if (moreText) parts.push(<text key="more" x={at} y={y} dominantBaseline="middle" fontSize={fontSize} fontWeight={700} fill={colours.ink}>{moreText}</text>);
  return <g data-part="planet-tag">{parts}</g>;
}

export const shortOf = (m: RimMark): string => m.short ?? [...m.label].slice(0, 2).join('');


export interface DegreeKeyLayout {
  readonly items: readonly RimMark[];
  readonly cols: number;
  readonly colWidth: number;
  readonly rowHeight: number;
  /** The height the key takes, its own top gap included. */
  readonly height: number;
}

export function layoutDegreeKey(degrees: readonly RimMark[], width: number, fontSize: number): DegreeKeyLayout {
  const items = [...degrees].sort((a, b) => a.angle - b.angle);
  const rowHeight = fontSize + 10;
  const colWidth = Math.max(...items.map((m) => rimTextWidth(`${shortOf(m)}  ${m.label}`, fontSize)), 0) + 30;
  const cols = Math.max(1, Math.floor(width / colWidth));
  const height = items.length ? Math.ceil(items.length / cols) * rowHeight + 6 : 0;
  return { items, cols, colWidth, rowHeight, height };
}

/** `top` is the first row's baseline. */
export function DegreeKey({ layout, left, top, fontSize, colours }: {
  layout: DegreeKeyLayout; left: number; top: number; fontSize: number; colours: ChartTheme;
}): JSX.Element {
  return (
    <g data-part="degree-key">
      {layout.items.map((m, i) => {
        const x = left + (i % layout.cols) * layout.colWidth;
        const y = top + Math.floor(i / layout.cols) * layout.rowHeight;
        return (
          <g key={`${m.label}-${i}`}>
            {/* The outlined box the figure draws round a planet's cell, with the planet's symbol in it. */}
            <rect x={x + 0.5} y={y - fontSize - 1.5} width={fontSize + 5} height={fontSize + 5} rx={2.5} fill="none" stroke={colours.aspects.hard} strokeWidth={1.6} />
            {pathOf(m) ? svgGlyph(pathOf(m)!, x + 3 + fontSize / 2, y - fontSize / 2 + 1, fontSize * 0.95, colours.ink, 2.2) : null}
            <text x={x + fontSize + 11} y={y + 1} fontSize={fontSize} fill={colours.ink}>
              <tspan fontWeight={700}>{shortOf(m)}</tspan>
              <tspan dx={6} fill={colours.muted}>{m.label}</tspan>
            </text>
          </g>
        );
      })}
    </g>
  );
}
