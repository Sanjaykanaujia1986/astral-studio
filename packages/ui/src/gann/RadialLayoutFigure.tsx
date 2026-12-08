/**
 * The circle and the polygon spiral, drawn.
 *
 * One figure for both because both are radial — a value sits at an angle and
 * a radius — whereas the Square of Nine is a lattice and has its own file.
 * Sharing a renderer with the square would mean one component deciding which
 * geometry it was drawing, which is how the two constructions get conflated.
 *
 * As on the square (0.53): `marks` colour the cell of a value, `degrees` sit at
 * their own angle, 0° at the top and clockwise as both charts are built.
 * Neither stands in for the other.
 *
 * 0.78, as the square in 0.77: the degrees sit INSIDE the figure, each on the
 * outermost ring's value nearest its angle, outlined, with its short name just
 * outside that value; a key under the figure gives each name and degree.
 * Before, they were dots on a ring outside with names round it.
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
import { polygonGeometry, wheelGeometry } from './wheel.js';
import { figureStyle, type FigureZoom } from './zoom.js';
import { placeOnOuterRing, rimTextWidth, type RimMark } from './rim.js';
import { DegreeKey, PlanetTag, layoutDegreeKey, planetTagWidth } from './degreeKey.js';
import { resolveTheme, type ChartTheme } from '../chart-wheel/theme.js';

export interface RadialMark {
  readonly value: number;
  readonly label: string;
}

export interface RadialLayoutFigureProps {
  readonly chart: CircleChart | PolygonChart;
  /** The smallest side to draw at; the figure grows past it so its numbers stay readable. */
  readonly size?: number;
  /** How it is shown on the page: a zoom of its drawn size, or 'fit' to the box's width (0.80). */
  readonly zoom?: FigureZoom;
  readonly theme?: Partial<ChartTheme>;
  readonly marks?: readonly RadialMark[];
  /** Angles to mark on the outermost ring, e.g. each planet's longitude, with a key below. None: no key is drawn. */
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
  zoom,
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
  // The polygon grows with its rings the same way (0.80).
  const poly = isPolygon(chart) ? polygonGeometry(chart, decimals, wanted) : null;
  const size = wheel?.size ?? poly?.size ?? wanted;
  const half = size / 2;
  // Leave room for the outermost labels, which sit ON the outer radius.
  const scale = half * 0.86;
  const radii = wheel ? wheel.radii.map((r) => r / scale) : [];
  const placed = place(chart, radii);

  const ringFont = 11;
  const hasDegrees = degrees.length > 0;
  const fontSize = wheel?.fontSize ?? poly?.fontSize ?? Math.max(7, Math.min(size * 0.026, 12));

  /*
   * Each planet: an outline round its value on the outermost ring, and its
   * symbol and short name just outside that value on the ray from the centre.
   * Worked out from the centre first, so the margins can be made wide enough
   * for every tag and the 0°, 90°, 180° and 270° labels never touch one.
   */
  const shortFont = Math.min(11, Math.max(8.5, fontSize * 1.05));
  const tags = hasDegrees ? placeOnOuterRing(degrees, placed).map(({ index, marks: here }) => {
    const cell = placed[index]!;
    const w = [...cell.value.toFixed(decimals)].length * fontSize * 0.62 + 7;
    const h = fontSize * 1.55;
    const r = Math.hypot(cell.x, cell.y) || 1;
    const maxWidth = Math.max(w * 1.8, shortFont * 6);
    const tagWidth = planetTagWidth(here, maxWidth, shortFont);
    // Far enough out that the tag clears the outline whichever way the ray points: by half the tag's width sideways, half its height up or down.
    const reach = Math.abs(cell.x / r) * (w + tagWidth) / 2 + Math.abs(cell.y / r) * (h / 2 + shortFont * 0.7) + 4;
    const ux = cell.x / r;
    const uy = cell.y / r;
    const dx = cell.x * scale + ux * reach;
    const dy = -cell.y * scale - uy * reach;
    // A short leader from the outline's edge to the tag's, so a tag between two outlined values is never read as the other's.
    const from = Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2 + 1;
    const to = reach - (Math.abs(ux) * tagWidth / 2 + Math.abs(uy) * shortFont * 0.6) - 1;
    const leader = to - from > 2 ? { x1: ux * from, y1: -uy * from, x2: ux * to, y2: -uy * to } : null;
    return { index, marks: here, w, h, dx, dy, maxWidth, tagWidth, leader };
  }) : [];
  const quarterWidth = Math.ceil(rimTextWidth('270°', ringFont)) + 8;
  const reachX = Math.max(half, ...tags.map((g) => Math.abs(g.dx) + g.tagWidth / 2 + 2));
  const reachY = Math.max(half, ...tags.map((g) => Math.abs(g.dy) + shortFont * 0.7 + 2));
  const margin = hasDegrees ? { x: Math.ceil(reachX - half) + quarterWidth, y: Math.ceil(reachY - half) + ringFont + 7 } : { x: 0, y: 0 };
  const width = size + 2 * margin.x;
  const key = layoutDegreeKey(degrees, width, ringFont);
  const keyTop = size + 2 * margin.y + ringFont + 4;
  const height = size + 2 * margin.y + (hasDegrees ? key.height + ringFont : 0);
  const cx = margin.x + half;
  const cy = margin.y + half;
  const tagAt = new Map(tags.map((g) => [g.index, g]));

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

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      role="img"
      aria-label={label}
      // With planets in it the figure stays wide enough on a phone for their short names to be read; the box scrolls.
      style={figureStyle(width, zoom, hasDegrees)}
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

      {placed.map((cell, index) => {
        const marked = markByValue.get(cell.value);
        const tag = tagAt.get(index);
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
            {tag ? (
              <g data-part="planets-on-ring">
                <title>{tag.marks.map((m) => m.label).join(', ')}</title>
                <rect x={px(cell.x) - tag.w / 2} y={py(cell.y) - tag.h / 2} width={tag.w} height={tag.h} rx={3}
                  fill="none" stroke={colours.aspects.hard} strokeWidth={1.6} />
                {tag.leader ? (
                  <line x1={px(cell.x) + tag.leader.x1} y1={py(cell.y) + tag.leader.y1} x2={px(cell.x) + tag.leader.x2} y2={py(cell.y) + tag.leader.y2}
                    stroke={colours.aspects.hard} strokeWidth={1} />
                ) : null}
                {/* Each planet's symbol and short name (0.78). */}
                <PlanetTag marks={tag.marks} x={cx + tag.dx} y={cy + tag.dy} maxWidth={tag.maxWidth} fontSize={shortFont} colours={colours} />
              </g>
            ) : null}
          </g>
        );
      })}

      {hasDegrees ? (
        <g data-part="degrees">
          {/* Where the degrees start and run: 0° at the top, clockwise. */}
          {/* At the outer edge of the margins, beyond every planet's tag. */}
          <text x={cx} y={ringFont + 1} textAnchor="middle" fontSize={ringFont} fill={colours.muted}>0°</text>
          <text x={width - quarterWidth + 4} y={cy + ringFont * 0.35} textAnchor="start" fontSize={ringFont} fill={colours.muted}>90°</text>
          <text x={cx} y={size + 2 * margin.y - 5} textAnchor="middle" fontSize={ringFont} fill={colours.muted}>180°</text>
          <text x={quarterWidth - 4} y={cy + ringFont * 0.35} textAnchor="end" fontSize={ringFont} fill={colours.muted}>270°</text>
          <DegreeKey layout={key} left={4} top={keyTop} fontSize={ringFont} colours={colours} />
        </g>
      ) : null}

      {offChart > 0 ? (
        <text
          x={hasDegrees ? 4 : half}
          y={hasDegrees ? ringFont + 1 : height - 4}
          textAnchor={hasDegrees ? 'start' : 'middle'}
          fontSize={ringFont}
          fill={colours.muted}
        >
          {tr(offChart === 1 ? 'gann.layout.outsideOne' : 'gann.layout.outsideMany', { n: offChart })}
        </text>
      ) : null}
    </svg>
  );
}
