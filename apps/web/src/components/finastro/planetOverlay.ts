/**
 * The planets over the price chart, drawn by hand on the chart's canvas (0.81).
 *
 * Until 0.80 each planet was a line series on a 0°–360° scale squeezed into
 * the candles' band, which read as price levels it was not, broke each line a
 * whole candle short of 0°/360° (the Moon looked to turn back at about 320°)
 * and stepped its scale every 40°, which means nothing in the zodiac. Now:
 *
 * - Degrees: each line runs to the edge and on from the other, clipped to the
 *   0°–360° band; a dotted line at every 30° marks the signs, named inside the
 *   band, and the left scale is labelled at those lines only.
 * - Price lines: Gann's planetary price lines. A longitude times the price per
 *   degree, repeated every 360° of longitude, is a price, drawn on the price
 *   scale itself; a planet passing 0° Aries simply carries on as the next line.
 *
 * Every line ends in the planet's short name, so no line needs its colour to
 * be told apart. The arithmetic is in small pure functions for the tests.
 */
import type {
  IChartApi, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, IPrimitivePaneRenderer, IPrimitivePaneView,
  Logical, SeriesAttachedParameter, SeriesType, Time,
} from 'lightweight-charts';
import type { CanvasRenderingTarget2D } from 'fancy-canvas';

export type DrawAs = 'degrees' | 'prices';

export interface OverlayLine {
  readonly id: string;
  readonly short: string;
  readonly colour: string;
  /** Canvas dash pattern, or empty for a solid line. */
  readonly dash: readonly number[];
  /** Longitude at each candle, 0° to 360°. */
  readonly lon: ArrayLike<number>;
}

export interface OverlayState {
  readonly drawAs: DrawAs;
  readonly lines: readonly OverlayLine[];
  readonly perDegree: number;
  /** The twelve signs' names, Aries first. */
  readonly signs: readonly string[];
  readonly muted: string;
  readonly grid: string;
  readonly surface: string;
}

/** Most price lines drawn for one planet; past it the price per degree is too small for the prices in view. */
export const MAX_HARMONICS = 240;
/**
 * The most a line may move from one candle to the next and still be joined
 * (0.87), as in planetLines' tooFast. Candles are not evenly spaced in time: a
 * weekend or a holiday lets the Moon move 46° to 75° between daily candles
 * (92 times from 2015 to 2026), so the line breaks there rather than draw a
 * jump that looks like a day's motion.
 */
export const MAX_JOIN_DEGREES = 45;

/** Whether two longitudes (0°–360°) are too far apart, the short way round, to join. */
export const tooFarToJoin = (a: number, b: number): boolean => Math.abs((((b - a) % 360) + 540) % 360 - 180) > MAX_JOIN_DEGREES;

/** The planets with at least one break in the candles given (0.87). */
export function linesWithBreaks(lines: readonly { readonly id: string; readonly lon: ArrayLike<number> }[]): string[] {
  return lines.filter((l) => { for (let i = 1; i < l.lon.length; i += 1) if (tooFarToJoin(l.lon[i - 1]!, l.lon[i]!)) return true; return false; }).map((l) => l.id);
}

/** Longitudes made continuous: 359° then 1° becomes 359° then 361°, a retrograde 1° then 359° becomes 1° then −1°. */
export function unwrapDegrees(lon: ArrayLike<number>): Float64Array {
  const out = new Float64Array(lon.length);
  let shift = 0;
  for (let i = 0; i < lon.length; i += 1) {
    if (i > 0) {
      const step = lon[i]! - lon[i - 1]!;
      if (step < -180) shift += 360; else if (step > 180) shift -= 360;
    }
    out[i] = lon[i]! + shift;
  }
  return out;
}

/** The pieces of the move from `a` to `b` (both 0°–360°) to draw on a 0°–360° band: one, or two when it passes 0°/360°. */
export function degreeSegments(a: number, b: number): readonly (readonly [number, number])[] {
  const end = a + ((((b - a) % 360) + 540) % 360) - 180;
  if (end > 360) return [[a, end], [a - 360, end - 360]];
  if (end < 0) return [[a, end], [a + 360, end + 360]];
  return [[a, end]];
}

/** Which repeats n (price = (unwrapped longitude + 360·n) × perDegree) can fall between two prices. */
export function harmonicRange(minLon: number, maxLon: number, low: number, high: number, perDegree: number): readonly [number, number] {
  return [Math.ceil((low / perDegree - maxLon) / 360), Math.floor((high / perDegree - minLon) / 360)];
}

/** The planet's price level nearest a price: (longitude + 360·n) × perDegree. */
export function nearestLevel(lon: number, price: number, perDegree: number): number {
  return (lon + 360 * Math.round((price / perDegree - lon) / 360)) * perDegree;
}

/** Labels at the right end of the lines, top to bottom, any too close to the one above left out. */
function drawLabels(ctx: CanvasRenderingContext2D, labels: { x: number; y: number; text: string; colour: string }[], top: number, bottom: number, surface: string, width: number): void {
  labels.sort((a, b) => a.y - b.y);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  let last = -Infinity;
  for (const l of labels) {
    if (l.y < top + 6 || l.y > bottom - 6 || l.y - last < 12) continue;
    last = l.y;
    const w = ctx.measureText(l.text).width;
    // Never past the plot's right edge, where the price scale would cut it off.
    const x = Math.min(l.x, width - w - 4);
    ctx.fillStyle = surface;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x - 2, l.y - 7, w + 4, 14);
    ctx.globalAlpha = 1;
    ctx.fillStyle = l.colour;
    ctx.fillText(l.text, x, l.y);
  }
}

class Renderer implements IPrimitivePaneRenderer {
  constructor(private readonly overlay: PlanetOverlay) {}

  drawBackground(target: CanvasRenderingTarget2D): void {
    const o = this.overlay; const s = o.state;
    if (!s || s.drawAs !== 'degrees' || s.lines.length === 0) return;
    const band = o.band();
    if (!band) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      ctx.save();
      ctx.strokeStyle = s.muted;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      for (let k = 0; k <= 12; k += 1) {
        const y = Math.round(band.y(30 * k)) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(mediaSize.width, y); ctx.stroke();
      }
      // Each sign's name in its own band, at the left, where the scale's labels are.
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = s.muted;
      ctx.font = '11px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      if (Math.abs(band.y(0) - band.y(30)) >= 13) {
        for (let k = 0; k < 12; k += 1) ctx.fillText(s.signs[k] ?? '', 6, band.y(30 * k + 15));
      }
      ctx.restore();
    });
  }

  draw(target: CanvasRenderingTarget2D): void {
    const o = this.overlay; const s = o.state;
    const chart = o.chart; const series = o.series;
    // Only price lines can be left out as too dense: anything else reports none (0.87).
    if (!s || s.drawAs !== 'prices' || s.lines.length === 0) o.report([]);
    if (!s || !chart || !series || s.lines.length === 0) return;
    const ts = chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    const count = s.lines[0]!.lon.length;
    if (!range || count === 0) return;
    const i0 = Math.max(0, Math.floor(range.from) - 1);
    const i1 = Math.min(count - 1, Math.ceil(range.to) + 1);
    if (i1 < i0) return;
    const xs = new Float64Array(i1 - i0 + 1);
    for (let i = i0; i <= i1; i += 1) xs[i - i0] = ts.logicalToCoordinate(i as Logical) ?? NaN;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const labels: { x: number; y: number; text: string; colour: string }[] = [];
      const labelX = (xs[i1 - i0] ?? 0) + 6;
      ctx.save();
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (s.drawAs === 'degrees') {
        const band = o.band();
        if (!band) { ctx.restore(); return; }
        const top = band.y(360); const bottom = band.y(0);
        ctx.beginPath(); ctx.rect(0, top, mediaSize.width, bottom - top); ctx.clip();
        for (const line of s.lines) {
          ctx.strokeStyle = line.colour;
          ctx.setLineDash(line.dash as number[]);
          ctx.beginPath();
          for (let i = i0; i < i1; i += 1) {
            if (tooFarToJoin(line.lon[i]!, line.lon[i + 1]!)) continue;
            const xa = xs[i - i0]!; const xb = xs[i + 1 - i0]!;
            for (const [a, b] of degreeSegments(line.lon[i]!, line.lon[i + 1]!)) {
              ctx.moveTo(xa, band.y(a)); ctx.lineTo(xb, band.y(b));
            }
          }
          ctx.stroke();
          labels.push({ x: labelX, y: band.y(line.lon[i1]!), text: line.short, colour: line.colour });
        }
        ctx.restore();
        ctx.save();
        drawLabels(ctx, labels, top, bottom, s.surface, mediaSize.width);
        ctx.restore();
        return;
      }

      // Price lines: every repeat of each planet that can cross the prices in view.
      // Thinner than the degree lines: each planet repeats here, so there are many more lines.
      ctx.lineWidth = 1.5;
      const high = series.coordinateToPrice(0); const low = series.coordinateToPrice(mediaSize.height);
      if (high === null || low === null || !(s.perDegree > 0)) { ctx.restore(); return; }
      const skipped: string[] = [];
      for (const line of s.lines) {
        const u = o.unwrapped(line);
        let min = Infinity; let max = -Infinity;
        for (let i = i0; i <= i1; i += 1) { if (u[i]! < min) min = u[i]!; if (u[i]! > max) max = u[i]!; }
        const [from, to] = harmonicRange(min, max, low, high, s.perDegree);
        if (to - from + 1 > MAX_HARMONICS) { skipped.push(line.id); continue; }
        ctx.strokeStyle = line.colour;
        ctx.setLineDash(line.dash as number[]);
        for (let n = from; n <= to; n += 1) {
          ctx.beginPath();
          let started = false;
          for (let i = i0; i <= i1; i += 1) {
            const y = series.priceToCoordinate((u[i]! + 360 * n) * s.perDegree);
            if (y === null) { started = false; continue; }
            if (started && Math.abs(u[i]! - u[i - 1]!) > MAX_JOIN_DEGREES) started = false;
            if (started) ctx.lineTo(xs[i - i0]!, y); else { ctx.moveTo(xs[i - i0]!, y); started = true; }
          }
          ctx.stroke();
          const yEnd = series.priceToCoordinate((u[i1]! + 360 * n) * s.perDegree);
          if (yEnd !== null) labels.push({ x: labelX, y: yEnd, text: line.short, colour: line.colour });
        }
      }
      ctx.restore();
      ctx.save();
      drawLabels(ctx, labels, 0, mediaSize.height, s.surface, mediaSize.width);
      ctx.restore();
      o.report(skipped);
    });
  }
}

class View implements IPrimitivePaneView {
  private readonly r: Renderer;
  constructor(overlay: PlanetOverlay) { this.r = new Renderer(overlay); }
  renderer(): IPrimitivePaneRenderer { return this.r; }
}

/** Attached to the candles: draws the lines, in the candles' price frame or the degree series' 0°–360° frame. */
export class PlanetOverlay implements ISeriesPrimitive<Time> {
  state: OverlayState | null = null;
  chart: IChartApi | null = null;
  series: ISeriesApi<SeriesType> | null = null;
  private request: (() => void) | null = null;
  private readonly views: readonly IPrimitivePaneView[] = [new View(this)];
  private readonly cache = new WeakMap<ArrayLike<number>, Float64Array>();
  private skipped = '';
  /**
   * Told which planets' price lines were left out as too dense for the prices
   * on screen (0.87), whenever that changes. The page used to judge it from the
   * last year's prices, so a zoom could hide lines without a word.
   */
  onSkipped: ((ids: readonly string[]) => void) | null = null;

  /** `degrees` is the series on the left scale that holds 0° to 360°. */
  constructor(private readonly degrees: ISeriesApi<'Line'>) {}

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series;
    this.request = param.requestUpdate;
  }

  detached(): void { this.chart = null; this.series = null; this.request = null; }

  paneViews(): readonly IPrimitivePaneView[] { return this.views; }

  set(state: OverlayState): void { this.state = state; this.request?.(); }

  /** From the renderer: the planets left out on this frame. Passed on after the frame, and only on a change. */
  report(ids: readonly string[]): void {
    const key = ids.join();
    if (key === this.skipped) return;
    this.skipped = key;
    const cb = this.onSkipped;
    if (cb) queueMicrotask(() => cb(ids));
  }

  unwrapped(line: OverlayLine): Float64Array {
    let u = this.cache.get(line.lon);
    if (!u) { u = unwrapDegrees(line.lon); this.cache.set(line.lon, u); }
    return u;
  }

  /** Degrees to y on the left scale, which is linear and holds 0° to 360°. */
  band(): { y: (deg: number) => number } | null {
    const y0 = this.degrees.priceToCoordinate(0); const y360 = this.degrees.priceToCoordinate(360);
    if (y0 === null || y360 === null) return null;
    return { y: (deg: number) => y0 + (y360 - y0) * (deg / 360) };
  }
}

/** The left scale's labels: one at each sign's start, and no others. */
export class SignScaleLabels implements ISeriesPrimitive<Time> {
  private colours = { text: '#6b7280', back: '#ffffff' };
  private series: ISeriesApi<SeriesType> | null = null;
  private request: (() => void) | null = null;
  private readonly views: readonly ISeriesPrimitiveAxisView[] = Array.from({ length: 13 }, (_, k) => ({
    coordinate: () => this.series?.priceToCoordinate(30 * k) ?? -100,
    text: () => `${30 * k}°`,
    textColor: () => this.colours.text,
    backColor: () => this.colours.back,
    visible: () => this.series !== null,
    tickVisible: () => true,
  }));

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void { this.series = param.series; this.request = param.requestUpdate; }
  detached(): void { this.series = null; this.request = null; }
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] { return this.views; }
  setColours(text: string, back: string): void { this.colours = { text, back }; this.request?.(); }
}
