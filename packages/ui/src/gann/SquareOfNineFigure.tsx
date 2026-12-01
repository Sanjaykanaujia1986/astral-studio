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
 * on the EDGE at their own angle. A planet's price cell is not at the planet's
 * degree in general, so each is drawn in its own place and neither stands in
 * for the other.
 */
import type { JSX } from 'react';
import { useTranslator } from '@astro/i18n';
import type { SquareOfNine, SquareCell } from '@astro/gann';
import { resolveTheme, type ChartTheme } from '../chart-wheel/theme.js';
import { placeRimMarks, rimMargins, type RimMark } from './rim.js';

export interface SquareOfNineFigureProps {
  readonly square: SquareOfNine;
  readonly size?: number;
  readonly theme?: Partial<ChartTheme>;
  /** Values to mark, e.g. prices projected from planetary longitudes. */
  readonly marks?: readonly { readonly value: number; readonly label: string }[];
  /** Angles to mark round the edge, e.g. each planet's longitude. None: no edge is drawn. */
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
  const margin = degrees.length ? rimMargins(degrees, size, direction, rimFont) : { x: 0, y: 0 };
  const rim = degrees.length
    ? placeRimMarks(degrees, { left: margin.x, top: margin.y, size, direction, fontSize: rimFont })
    : [];
  const width = size + 2 * margin.x;
  const height = size + 2 * margin.y;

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
      // With an edge the figure is wider than a phone: its labels keep a readable size and the box scrolls.
      style={{ maxWidth: `${width}px`, ...(degrees.length ? { minWidth: `${Math.round(width * 0.85)}px` } : {}), height: 'auto', display: 'block' }}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>{tr('gann.square.title', { origin: square.settings.originValue, step: square.settings.increment })}</title>
      <rect x={0} y={0} width={width} height={height} fill={colours.surface} />

      {offSquare > 0 ? (
        <text
          x={width / 2}
          y={margin.y ? height - 4 : 12}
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
          </g>
        );
      })}

      {rim.length ? (
        <g data-part="degrees">
          <rect x={margin.x} y={margin.y} width={size} height={size} fill="none" stroke={colours.muted} strokeWidth={1} />
          {corners.map((c) => (
            <text
              key={c.label}
              x={margin.x + (c.x > 0 ? size + 4 : -4)}
              y={margin.y + (c.y > 0 ? -4 : size + rimFont)}
              textAnchor={c.x > 0 ? 'start' : 'end'}
              fontSize={rimFont}
              fill={colours.muted}
            >
              {c.label}
            </text>
          ))}
          {rim.map((m) => (
            <g key={m.label}>
              <line
                x1={m.tick.x}
                y1={m.tick.y}
                x2={m.side === 'left' ? m.text.x + 2 : m.side === 'right' ? m.text.x - 2 : m.text.x}
                y2={m.side === 'top' ? m.text.y + 2 : m.side === 'bottom' ? m.text.y - rimFont * 0.8 : m.text.y - rimFont * 0.35}
                stroke={colours.muted}
                strokeWidth={0.7}
              />
              <circle cx={m.tick.x} cy={m.tick.y} r={3.5} fill={colours.aspects.hard} stroke={colours.surface} strokeWidth={1} />
              <text x={m.text.x} y={m.text.y} textAnchor={m.text.anchor} fontSize={rimFont} fill={colours.ink}>{m.label}</text>
            </g>
          ))}
        </g>
      ) : null}
    </svg>
  );
}
