/**
 * The Square of Nine as a drawn grid.
 *
 * Like the chart wheel and the Vedic figures, colours are resolved in
 * JavaScript rather than through CSS custom properties, so the SVG survives a
 * print renderer with no cascade.
 *
 * The two crosses are drawn from the cells' own geometry, so they stay correct
 * under a shifted origin or a non-unit increment — settings under which the
 * usual "highlight the perfect squares" shortcut quietly highlights nothing.
 *
 * Two kinds of mark, kept apart (0.52). `marks` colour the CELL of a value,
 * and where that cell lies depends on the centre and the step. `degrees` sit
 * at their own angle. A planet's price cell is not at the planet's degree in
 * general, so each is drawn in its own place and neither stands in for the
 * other.
 *
 * 0.77: the degrees sit INSIDE the square, in the outer ring's cell at their
 * angle, outlined, with a short name at the top of the cell; a key under the
 * square gives each short name's planet and degree. Before, they were dots on
 * the edge with their names outside it.
 */
import type { JSX } from 'react';
import { useTranslator } from '@astro/i18n';
import type { SquareOfNine, SquareCell } from '@astro/gann';
import { resolveTheme, type ChartTheme } from '../chart-wheel/theme.js';
import { placeInsideMarks, rimTextWidth, type RimMark } from './rim.js';

export interface SquareOfNineFigureProps {
  readonly square: SquareOfNine;
  readonly size?: number;
  readonly theme?: Partial<ChartTheme>;
  /** Values to mark, e.g. prices projected from planetary longitudes. */
  readonly marks?: readonly { readonly value: number; readonly label: string }[];
  /** Angles to mark inside the outer ring, e.g. each planet's longitude, with a key below. None: no edge or key is drawn. */
  readonly degrees?: readonly RimMark[];
  /** Highlight the cell nearest this value, for "where am I" on a big square. */
  readonly focusValue?: number;
  readonly className?: string;
  /** Rounding for the printed values. Prices are rarely integers. */
  readonly decimals?: number;
}

/**
 * Nearest cell by value, for a price that falls between two cells.
 *
 * Returns undefined for a value OUTSIDE the square rather than clamping it to
 * the nearest edge. Clamping looked harmless and was not: with a square of
 * 121 cells and planets projected into the hundreds, every body was marked on
 * the same outermost cell, which reads as a cluster of planets at one price.
 * A value off the square is a reason to widen the square, not to draw it
 * somewhere it is not.
 */
function nearestCell(square: SquareOfNine, value: number): SquareCell | undefined {
  const { increment } = square.settings;
  const tolerance = Math.abs(increment) / 2;
  let best: SquareCell | undefined;
  let smallest = Infinity;
  for (const cell of square.cells) {
    const distance = Math.abs(cell.value - value);
    if (distance < smallest) { smallest = distance; best = cell; }
  }
  return smallest <= tolerance ? best : undefined;
}

const shortOf = (m: RimMark): string => m.short ?? [...m.label].slice(0, 2).join('');

/** Two short names fit across a cell; past that, the first and how many more. */
function cellShorts(marks: readonly RimMark[]): string {
  const names = marks.map(shortOf);
  return names.length <= 2 ? names.join(' ') : `${names[0]} +${names.length - 1}`;
}

/** At most three labels in a cell; more than that is unreadable at any size. */
function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 3) return labels.join(' ');
  return `${labels.slice(0, 3).join(' ')} +${labels.length - 3}`;
}

export function SquareOfNineFigure({
  square,
  size = 520,
  theme,
  marks = [],
  degrees = [],
  focusValue,
  className,
  decimals = 0,
}: SquareOfNineFigureProps): JSX.Element {
  const { t: tr } = useTranslator();
  const colours = resolveTheme(theme);
  const { side } = square;
  const cellSize = size / side;
  const half = (side - 1) / 2;

  // Lattice (x right, y up, centre 0,0) to SVG (y down, origin top-left).
  const { direction } = square.settings;
  const rimFont = 11;
  const hasDegrees = degrees.length > 0;
  // Room above and below for the quarter labels at the corners; the planets themselves are inside.
  const margin = hasDegrees ? { x: 0, y: rimFont + 7 } : { x: 0, y: 0 };
  const inside = hasDegrees ? placeInsideMarks(degrees, half, direction) : [];
  const insideByCell = new Map(inside.map((c) => [`${c.x},${c.y}`, c.marks]));
  const width = size;

  // The key: one entry per mark, in columns as wide as the longest.
  const keyRow = rimFont + 8;
  const keyItems = [...degrees].sort((a, b) => a.angle - b.angle);
  const keyCol = Math.max(...keyItems.map((m) => rimTextWidth(`${shortOf(m)}  ${m.label}`, rimFont)), 0) + 26;
  const keyCols = Math.max(1, Math.floor(width / keyCol));
  // Below the 180° and 90° labels, with a gap so the first row never touches them.
  const keyTop = margin.y + size + margin.y + rimFont + 4;
  const keyHeight = hasDegrees ? Math.ceil(keyItems.length / keyCols) * keyRow + rimFont + 6 : 0;
  const height = size + 2 * margin.y + keyHeight;

  const px = (x: number) => margin.x + (x + half) * cellSize;
  const py = (y: number) => margin.y + (half - y) * cellSize;
  // Where each quarter falls: 0° on the odd-square diagonal, in the spiral's own direction.
  const up = direction === 'clockwise';
  const corners = [
    { label: '0°', x: 1, y: up ? 1 : -1 }, { label: '90°', x: 1, y: up ? -1 : 1 },
    { label: '180°', x: -1, y: up ? -1 : 1 }, { label: '270°', x: -1, y: up ? 1 : -1 },
  ];

  const labelsByValue = new Map<number, string[]>();
  let offSquare = 0;
  for (const mark of marks) {
    const cell = nearestCell(square, mark.value);
    if (!cell) { offSquare += 1; continue; }
    const list = labelsByValue.get(cell.value) ?? [];
    list.push(mark.label);
    labelsByValue.set(cell.value, list);
  }
  const markByValue = new Map(
    [...labelsByValue].map(([value, labels]) => [value, joinLabels(labels)]),
  );

  const focusCell = focusValue === undefined ? undefined : nearestCell(square, focusValue);
  const fontSize = Math.min(cellSize * 0.3, 13);

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      role="img"
      aria-label={tr('gann.square.aria', { side, origin: square.settings.originValue })}
      // With planets in it the figure stays wide enough on a phone for their short names to be read; the box scrolls.
      style={{ maxWidth: `${width}px`, ...(hasDegrees ? { minWidth: `${Math.round(width * 0.85)}px` } : {}), height: 'auto', display: 'block' }}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>{tr('gann.square.title', { origin: square.settings.originValue, step: square.settings.increment })}</title>
      <rect x={0} y={0} width={width} height={height} fill={colours.surface} />

      {offSquare > 0 ? (
        <text
          x={width / 2}
          y={hasDegrees ? margin.y - 6 : 12}
          textAnchor="middle"
          fontSize={11}
          fill={colours.muted}
        >
          {tr(offSquare === 1 ? 'gann.square.outsideOne' : 'gann.square.outsideMany', { n: offSquare })}
        </text>
      ) : null}

      {square.cells.map((cell) => {
        const onCross = cell.onCardinalCross || cell.onDiagonalCross;
        const isCentre = cell.ring === 0;
        const marked = markByValue.get(cell.value);
        const isFocus = focusCell !== undefined && cell.value === focusCell.value;
        const planets = insideByCell.get(`${cell.x},${cell.y}`);

        const fill = isFocus
          ? colours.aspects.soft
          : marked
            ? colours.elements.air
            : isCentre
              ? colours.faint
              : cell.onDiagonalCross
                ? colours.faint
                : onCross
                  ? colours.surface
                  : 'none';

        return (
          <g key={`${cell.x},${cell.y}`}>
            <rect
              x={px(cell.x)}
              y={py(cell.y)}
              width={cellSize}
              height={cellSize}
              fill={fill}
              fillOpacity={isFocus || marked ? 0.35 : 1}
              stroke={onCross ? colours.ink : colours.faint}
              strokeWidth={onCross ? 1.2 : 0.6}
            />
            <text
              x={px(cell.x) + cellSize / 2}
              y={py(cell.y) + cellSize / 2 + fontSize * 0.35}
              textAnchor="middle"
              fontSize={fontSize}
              fill={onCross || isCentre ? colours.ink : colours.muted}
              fontWeight={isCentre ? 600 : 400}
            >
              {cell.value.toFixed(decimals)}
            </text>
            {marked ? (
              <text
                x={px(cell.x) + cellSize / 2}
                y={py(cell.y) + cellSize - 2}
                textAnchor="middle"
                fontSize={Math.min(cellSize * 0.24, 10)}
                fill={colours.ink}
              >
                {marked}
              </text>
            ) : null}
            {planets ? (
              <g data-part="planets-in-cell">
                <title>{planets.map((m) => m.label).join(', ')}</title>
                <rect
                  x={px(cell.x) + 1.5}
                  y={py(cell.y) + 1.5}
                  width={cellSize - 3}
                  height={cellSize - 3}
                  rx={3}
                  fill="none"
                  stroke={colours.aspects.hard}
                  strokeWidth={1.6}
                />
                <text
                  x={px(cell.x) + cellSize / 2}
                  y={py(cell.y) + Math.min(cellSize * 0.22, 10.5) + 3}
                  textAnchor="middle"
                  fontSize={Math.min(cellSize * 0.22, 10.5)}
                  fontWeight={700}
                  fill={colours.ink}
                >
                  {cellShorts(planets)}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {hasDegrees ? (
        <g data-part="degrees">
          <rect x={margin.x} y={margin.y} width={size} height={size} fill="none" stroke={colours.muted} strokeWidth={1} />
          {corners.map((c) => (
            <text
              key={c.label}
              x={margin.x + (c.x > 0 ? size : 0)}
              y={c.y > 0 ? margin.y - 6 : margin.y + size + rimFont + 3}
              textAnchor={c.x > 0 ? 'end' : 'start'}
              fontSize={rimFont}
              fill={colours.muted}
            >
              {c.label}
            </text>
          ))}
          {keyItems.map((m, i) => {
            const x = (i % keyCols) * keyCol;
            const y = keyTop + Math.floor(i / keyCols) * keyRow;
            return (
              <g key={`${m.label}-${i}`}>
                <rect x={x + 1} y={y - rimFont + 0.5} width={rimFont + 1} height={rimFont + 1} rx={2.5} fill="none" stroke={colours.aspects.hard} strokeWidth={1.6} />
                <text x={x + rimFont + 8} y={y + 1} fontSize={rimFont} fill={colours.ink}>
                  <tspan fontWeight={700}>{shortOf(m)}</tspan>
                  <tspan dx={6} fill={colours.muted}>{m.label}</tspan>
                </text>
              </g>
            );
          })}
        </g>
      ) : null}
    </svg>
  );
}
