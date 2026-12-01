/**
 * The circle and the polygon spiral, drawn.
 *
 * One figure for both because both are radial — a value sits at an angle and
 * a radius — whereas the Square of Nine is a lattice and has its own file.
 * Sharing a renderer with the square would mean one component deciding which
 * geometry it was drawing, which is how the two constructions get conflated.
 *
 * As on the square (0.53): `marks` colour the cell of a value, `degrees` sit on a
 * ring outside at their own angle, 0° at the top and clockwise as both charts
 * are built. Neither stands in for the other.
 *
 * Colours resolved in JavaScript, as everywhere else here, so the SVG stands
 * up in a print renderer with no cascade.
 */
import type { JSX } from 'react';
import {
  polygonPoint,
  type CircleChart,
  type PolygonChart,
} from '@astro/gann';
import { useTranslator } from '@astro/i18n';
import { wheelGeometry } from './wheel.js';
import { placeRingMarks, ringMargins, type RimMark, type RingMark } from './rim.js';
import { resolveTheme, type ChartTheme } from '../chart-wheel/theme.js';

export interface RadialMark {
  readonly value: number;
  readonly label: string;
}

export interface RadialLayoutFigureProps {
  readonly chart: CircleChart | PolygonChart;
  readonly size?: number;
  readonly theme?: Partial<ChartTheme>;
  readonly marks?: readonly RadialMark[];
  /** Angles to mark on a ring outside, e.g. each planet's longitude. None: no ring is drawn. */
  readonly degrees?: readonly RimMark[];
  readonly className?: string;
  readonly decimals?: number;
}

interface Placed {
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly emphasis: boolean;
  readonly ring: number;
}

function isPolygon(chart: CircleChart | PolygonChart): chart is PolygonChart {
  return 'sides' in chart.settings;
}

/** Unit coordinates, y up, centre at the origin. `radii` are the wheel's turns, as a share of the outermost scale. */
function place(chart: CircleChart | PolygonChart, radii: readonly number[]): readonly Placed[] {
  if (isPolygon(chart)) {
    const maxRing = Math.max(1, chart.settings.rings);
    return chart.cells.map((cell) => {
      const [x, y] = polygonPoint(cell);
      return {
        value: cell.value,
        x: x / maxRing,
        y: y / maxRing,
        emphasis: cell.corner,
        ring: cell.ring,
      };
    });
  }

  return chart.cells.map((cell) => {
    const radians = (cell.angle * Math.PI) / 180;
    const radius = radii[cell.turn] ?? 0;
    return {
      value: cell.value,
      x: radius * Math.sin(radians),
      y: radius * Math.cos(radians),
      emphasis: cell.division === 0,
      ring: cell.turn,
    };
  });
}

export function RadialLayoutFigure({
  chart,
  size: wanted = 420,
  theme,
  marks = [],
  degrees = [],
  className,
  decimals = 0,
}: RadialLayoutFigureProps): JSX.Element {
  const { t: tr } = useTranslator();
  const colours = resolveTheme(theme);
  // The wheel grows past the size asked for when its numbers would otherwise touch (0.54).
  const wheel = isPolygon(chart) ? null : wheelGeometry(chart, decimals, wanted);
  const size = wheel?.size ?? wanted;
  const half = size / 2;
  // Leave room for the outermost labels, which sit ON the outer radius.
  const scale = half * 0.86;
  const radii = wheel ? wheel.radii.map((r) => r / scale) : [];
  const placed = place(chart, radii);

  const ringFont = 11;
  const ringRadius = half * 0.985;
  const ringMarks: readonly RingMark[] = degrees.length
    ? [...[0, 90, 180, 270].map((angle) => ({ angle, label: `${angle}°`, quarter: true })), ...degrees]
    : [];
  const margin = ringMarks.length ? ringMargins(ringMarks, size, ringRadius, ringFont) : { x: 0, y: 0 };
  const width = size + 2 * margin.x;
  const height = size + 2 * margin.y;
  const cx = margin.x + half;
  const cy = margin.y + half;
  const ring = ringMarks.length ? placeRingMarks(ringMarks, { cx, cy, radius: ringRadius, fontSize: ringFont }) : [];

  const px = (x: number) => cx + x * scale;
  const py = (y: number) => cy - y * scale;

  const markByValue = new Map<number, string>();
  let offChart = 0;
  for (const mark of marks) {
    const nearest = placed.reduce<Placed | undefined>(
      (best, cell) => (best === undefined
        || Math.abs(cell.value - mark.value) < Math.abs(best.value - mark.value)
        ? cell
        : best),
      undefined,
    );
    const increment = Math.abs(chart.settings.increment);
    if (!nearest || Math.abs(nearest.value - mark.value) > increment / 2) {
      // Same rule as the square: a value off the chart is a reason to widen
      // the chart, not to draw it at the nearest edge.
      offChart += 1;
      continue;
    }
    const existing = markByValue.get(nearest.value);
    markByValue.set(nearest.value, existing ? `${existing} ${mark.label}` : mark.label);
  }

  const rings = isPolygon(chart) ? chart.settings.rings : chart.settings.turns;
  const label = isPolygon(chart)
    ? tr('gann.layout.polygonAria', { sides: chart.settings.sides, rings })
    : tr('gann.layout.circleAria', { divisions: chart.settings.divisions, turns: rings });
  const fontSize = wheel?.fontSize ?? Math.max(7, Math.min(size * 0.026, 12));

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      role="img"
      aria-label={label}
      // With a ring the figure is wider than a phone: its labels keep a readable size and the box scrolls.
      style={{ maxWidth: `${width}px`, ...(ring.length ? { minWidth: `${Math.round(width * 0.85)}px` } : {}), height: 'auto', display: 'block' }}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>{label}</title>
      <rect x={0} y={0} width={width} height={height} fill={colours.surface} />

      {/* Guide rings, so a reader can see which turn a value is on. */}
      {Array.from({ length: rings }, (_, i) => {
        const radius = isPolygon(chart)
          ? ((i + 1) / Math.max(1, rings)) * scale
          : (radii[i] ?? 0) * scale;
        return (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={colours.faint}
            strokeWidth={0.6}
          />
        );
      })}

      {/* Spokes at the emphasised positions: the wheel's zero degree, or the
          polygon's vertices. */}
      {placed.filter((cell) => cell.emphasis && cell.ring === rings - (isPolygon(chart) ? 0 : 1))
        .map((cell) => (
          <line
            key={`spoke-${cell.value}`}
            x1={cx}
            y1={cy}
            x2={px(cell.x)}
            y2={py(cell.y)}
            stroke={colours.faint}
            strokeWidth={0.6}
          />
        ))}

      {placed.map((cell) => {
        const marked = markByValue.get(cell.value);
        return (
          <g key={`${cell.value}-${cell.ring}`}>
            {marked ? (
              <circle
                cx={px(cell.x)}
                cy={py(cell.y)}
                r={fontSize * 1.1}
                fill={colours.elements.air}
                fillOpacity={0.35}
              />
            ) : null}
            <text
              x={px(cell.x)}
              y={py(cell.y)}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={fontSize}
              fontWeight={cell.emphasis ? 600 : 400}
              fill={cell.emphasis ? colours.ink : colours.muted}
            >
              {cell.value.toFixed(decimals)}
            </text>
            {marked ? (
              <text
                x={px(cell.x)}
                y={py(cell.y) + fontSize * 1.6}
                textAnchor="middle"
                fontSize={fontSize * 0.85}
                fill={colours.ink}
              >
                {marked}
              </text>
            ) : null}
          </g>
        );
      })}

      {ring.length ? (
        <g data-part="degrees">
          <circle cx={cx} cy={cy} r={ringRadius} fill="none" stroke={colours.muted} strokeWidth={1} />
          {ring.map((m) => (
            <g key={m.label}>
              <line
                x1={m.tick.x}
                y1={m.tick.y}
                x2={m.text.x + (m.text.anchor === 'start' ? -2 : 2)}
                y2={m.text.y - ringFont * 0.35}
                stroke={colours.muted}
                strokeWidth={0.7}
              />
              {m.quarter ? null : (
                <circle cx={m.tick.x} cy={m.tick.y} r={3.5} fill={colours.aspects.hard} stroke={colours.surface} strokeWidth={1} />
              )}
              <text x={m.text.x} y={m.text.y} textAnchor={m.text.anchor} fontSize={ringFont} fill={m.quarter ? colours.muted : colours.ink}>{m.label}</text>
            </g>
          ))}
        </g>
      ) : null}

      {offChart > 0 ? (
        <text
          x={ring.length ? 4 : half}
          y={height - 4}
          textAnchor={ring.length ? 'start' : 'middle'}
          fontSize={ringFont}
          fill={colours.muted}
        >
          {tr(offChart === 1 ? 'gann.layout.outsideOne' : 'gann.layout.outsideMany', { n: offChart })}
        </text>
      ) : null}
    </svg>
  );
}
