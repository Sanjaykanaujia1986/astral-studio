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
import { placeInsideMarks, type RimMark } from './rim.js';
import { DegreeKey, PlanetTag, layoutDegreeKey } from './degreeKey.js';
import { FIGURE_MAX_SIZE, READABLE_FONT, figureStyle, type FigureZoom } from './zoom.js';

export interface SquareOfNineFigureProps {
  readonly square: SquareOfNine;
  /** The smallest side to draw at; the square grows past it so its numbers stay readable (0.80). */
  readonly size?: number;
  /** How it is shown on the page: a zoom of its drawn size, or 'fit' to the box's width (0.80). */
  readonly zoom?: FigureZoom;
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

/** At most three labels in a cell; more than that is unreadable at any size. */
function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 3) return labels.join(' ');
  return `${labels.slice(0, 3).join(' ')} +${labels.length - 3}`;
}

export function SquareOfNineFigure({
  square,
  size: wanted = 520,
  zoom,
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
  // Each cell wide enough for its value at reading size, so more rings make a bigger square, not smaller numbers (0.80).
  const longest = Math.max(1, ...square.cells.map((c) => c.value.toFixed(decimals).length));
  const readableCell = longest * 0.6 * READABLE_FONT + 10;
  const size = Math.max(wanted, Math.min(FIGURE_MAX_SIZE, side * readableCell));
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

  // The key: one entry per mark, below the 180° and 90° labels with a gap so its first row never touches them.
  const key = layoutDegreeKey(degrees, width, rimFont);
  const keyTop = margin.y + size + margin.y + rimFont + 4;
  const keyHeight = hasDegrees ? key.height + rimFont : 0;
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
  // A cell with planets in it: their symbols and names in the top half, the value in the bottom half, both bold.
  const tagFont = Math.min(cellSize * 0.3, 12);

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      role="img"
      aria-label={tr('gann.square.aria', { side, origin: square.settings.originValue })}
      // With planets in it the figure stays wide enough on a phone for their short names to be read; the box scrolls.
      style={figureStyle(width, zoom, hasDegrees)}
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
              fill={planets ? colours.aspects.hard : fill}
              fillOpacity={planets ? 0.13 : isFocus || marked ? 0.35 : 1}
              stroke={onCross ? colours.ink : colours.faint}
              strokeWidth={onCross ? 1.2 : 0.6}
            />
            <text
              x={px(cell.x) + cellSize / 2}
              y={planets ? py(cell.y) + cellSize * (marked ? 0.66 : 0.8) : py(cell.y) + cellSize / 2 + fontSize * 0.35}
              textAnchor="middle"
              fontSize={fontSize}
              fill={planets || onCross || isCentre ? colours.ink : colours.muted}
              fontWeight={planets ? 700 : isCentre ? 600 : 400}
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
                  x={px(cell.x) + 1}
                  y={py(cell.y) + 1}
                  width={cellSize - 2}
                  height={cellSize - 2}
                  rx={3}
                  fill="none"
                  stroke={colours.aspects.hard}
                  strokeWidth={2}
                />
                {/* Each planet's symbol and short name in the top half of the cell, clear of the value (0.79). */}
                <PlanetTag marks={planets} x={px(cell.x) + cellSize / 2} y={py(cell.y) + cellSize * (marked ? 0.27 : 0.34)}
                  maxWidth={cellSize - 4} fontSize={tagFont} colours={colours} />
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
          <DegreeKey layout={key} left={0} top={keyTop} fontSize={rimFont} colours={colours} />
        </g>
      ) : null}
    </svg>
  );
}
