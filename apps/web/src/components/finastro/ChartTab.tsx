/**
 * A price chart in the style of TradingView (0.69), drawn with TradingView's
 * open-source Lightweight Charts library (Apache-2.0, bundled: no request
 * leaves this site) on this app's own prices: candles and volume for any
 * index or stock in the picker, in 5-minute, 15-minute, hourly, daily, weekly
 * and monthly candles. Drag to scroll, wheel or pinch to zoom, point to read.
 *
 * The prices are Yahoo's, fetched by /api/prices: unofficial, and delayed.
 */
import { useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';
import {
  createChart, CandlestickSeries, HistogramSeries, LineSeries, ColorType, CrosshairMode,
  type IChartApi, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { instrumentById } from '@astro/research';
import { NODE_BODIES, type Body } from '@astro/engine';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { usePageMode } from '../../lib/chart-theme.js';
import { getProvider } from '../../lib/engine.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { useMoment } from '../../state/moment.js';
import { useSticky } from '../../state/sticky.js';
import { usePriceSource } from '../../state/priceSource.js';
import { daysInView, useChartLink } from '../../state/chartLink.js';
import { candleJd, candlesFor, clockSeconds, dailyCandles, keptRange, nseTrading, SOURCE, STEP_HOURS, TIMEFRAMES, useCandles, type Candle, type Timeframe } from '../../state/candles.js';
import { useJy } from '../vedic/shared.js';
import { GRAHAS, LINE, PLANET_IDS, SLOW, tooFast, type PlanetId } from './planetLines.js';
import { PlanetOverlay, SignScaleLabels, linesWithBreaks, nearestLevel, type DrawAs } from './planetOverlay.js';
import { InstrumentPicker, pickerCode } from './InstrumentPicker.js';
import { BUTTON, CARD, TD, TH } from './shared.js';

/** Candles in view when a chart opens: about two sessions of 5-minute candles, a year of days. */
const IN_VIEW: Readonly<Record<Timeframe, number>> = { '5m': 150, '15m': 130, '1h': 140, '1D': 250, '1W': 160, '1M': 240 };
/** How old intraday prices may get while NSE is trading before they are fetched again (0.87). */
const REFRESH_MS = 5 * 60_000;

/** A CSS colour (a theme variable's value) as the rgb() or hex form the chart library reads. */
/** No planets: the overlay switched off. */
const NO_PLANETS: readonly PlanetId[] = [];

function cssColour(name: string, fallback: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return fallback;
  ctx.fillStyle = fallback;
  ctx.fillStyle = raw;
  return String(ctx.fillStyle);
}

const chartTime = (c: Candle, intraday: boolean): Time => (intraday ? (clockSeconds(c.time) as UTCTimestamp) : (c.time as Time));

/** A dash pattern from the planet colours' SVG form ('7 4') for the canvas. */
const dashOf = (dash: string | undefined): number[] => (dash ? dash.split(' ').map(Number) : []);
/** Only a sign's start is labelled on the degrees scale (0.81); the scale's own steps of 40° meant nothing. */
const signTick = (v: number): string => (Math.abs(v / 30 - Math.round(v / 30)) < 1e-6 && v > -0.5 && v < 360.5 ? `${Math.round(v)}°` : '');
/** Each planet's longitude and speed at every candle, for one set of candles and one zodiac. */
interface Positions { readonly key: string; readonly lon: Readonly<Record<PlanetId, Float64Array>>; readonly speed: Readonly<Record<PlanetId, Float64Array>> }

export function ChartTab(): JSX.Element {
  const { t, n, d } = useTranslator();
  const { gn, gshort, signDms, rn } = useJy();
  const uid = useId();
  const mode = usePageMode();
  const moment = useMoment((s) => s.moment);
  // The planets drawn over the candles (0.71); the nine grahas until the reader chooses.
  const [chosen, setPlanets] = useSticky<readonly PlanetId[]>('chart.planets', GRAHAS,
    (v) => Array.isArray(v) && v.every((x) => (PLANET_IDS as readonly unknown[]).includes(x)));
  // The switch for the whole overlay (0.72): off draws and works out nothing, and keeps the choice for later.
  const [overlay, setOverlay] = useSticky('chart.overlay', true, (v) => typeof v === 'boolean');
  const planets = overlay ? chosen : NO_PLANETS;
  // Degrees on their own scale, or Gann's planetary price lines on the price scale (0.81).
  const [drawAs, setDrawAs] = useSticky<DrawAs>('chart.drawAs', 'degrees', (v) => v === 'degrees' || v === 'prices');
  const [perDegree, setPerDegree] = useSticky('chart.perDegree', 1, (v) => typeof v === 'number' && v > 0 && Number.isFinite(v));
  const [pick, setPick] = useSticky('chart.pick', 'nifty50', (v) => typeof v === 'string' && instrumentById(v) !== undefined);
  const [tf, setTf] = useSticky<Timeframe>('chart.tf', '1D', (v) => (TIMEFRAMES as readonly unknown[]).includes(v));
  const symbol = instrumentById(pick)?.symbol ?? '^NSEI';
  const source = SOURCE[tf];
  const intraday = source !== '1d';
  const key = `${symbol}|${source}`;

  // Daily bars are the diary's own dataset; intraday bars are fetched for the chart.
  const daily = useInstrumentData((s) => s.datasets[pick]);
  const dailyBusy = useInstrumentData((s) => s.busy[pick] ?? false);
  const dailyError = useInstrumentData((s) => s.errors[pick]);
  const fetchDaily = useInstrumentData((s) => s.fetchFromProvider);
  const intra = useCandles((s) => s.data[key]);
  const intraBusy = useCandles((s) => s.busy[key] ?? false);
  const intraError = useCandles((s) => s.errors[key]);
  const fetchIntra = useCandles((s) => s.fetch);

  // A new price source or token (0.73): a daily series fetched before it is fetched again from the new one.
  const priceChangedAt = usePriceSource((s) => s.changedAt);
  const priceSource = usePriceSource((s) => s.source);
  const hasToken = usePriceSource((s) => s.savedAt !== null);
  const priceFallback = usePriceSource((s) => s.fallback);
  useEffect(() => {
    if (source === '1d') {
      const st = useInstrumentData.getState(); const ds = st.datasets[pick];
      const stale = !ds || (ds.origin === 'provider' && Date.parse(ds.importedAt) < priceChangedAt);
      if (stale && !st.busy[pick]) void fetchDaily(pick, symbol);
    } else void fetchIntra(symbol, source);
  }, [pick, symbol, source, fetchDaily, fetchIntra, priceChangedAt]);

  const busy = intraday ? intraBusy : dailyBusy;
  const error = intraday ? intraError : dailyError;
  const candles = useMemo(
    () => candlesFor(tf, intraday ? intra?.candles ?? [] : dailyCandles(daily?.series.bars ?? [])),
    [tf, intraday, intra, daily],
  );
  // An index has no volume of its own (0.87): the figure a source gives for one is not drawn.
  const indexNoVolume = instrumentById(pick)?.hasVolume === false;
  const hasVolume = !indexNoVolume && candles.some((c) => (c.volume ?? 0) > 0);

  /*
   * Intraday prices while NSE is trading (0.87): fetched again every five
   * minutes while this tab is on screen, and once more just after the close.
   * They used to be fetched once and then go stale without a word.
   */
  useEffect(() => {
    if (!intraday) return undefined;
    const tick = (): void => {
      if (document.visibilityState !== 'visible' || !nseTrading(Date.now())) return;
      const at = useCandles.getState().data[`${symbol}|${source}`]?.at ?? 0;
      if (Date.now() - at >= REFRESH_MS) void fetchIntra(symbol, source, true);
    };
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [intraday, symbol, source, fetchIntra]);
  const fetchedAt = intraday ? intra?.at ?? null : daily?.origin === 'provider' ? Date.parse(daily.importedAt) : null;

  // The planets at every candle (0.71), worked out in slices so the page stays responsive.
  // The last candle's end too: a week or month still forming gains days, and its planets move with its last day (0.87).
  const posKey = JSON.stringify([key, tf, candles.length, candles[0]?.time, candles[candles.length - 1]?.time, candles[candles.length - 1]?.end, moment.settings.zodiac, moment.settings.nodeType]);
  const [positions, setPositions] = useState<Positions | null>(null);
  const [posFailed, setPosFailed] = useState(false);
  const wantPlanets = planets.length > 0;
  useEffect(() => {
    if (!wantPlanets || candles.length === 0) return undefined;
    let live = true;
    setPosFailed(false);
    void (async () => {
      try {
        const provider = await getProvider();
        const [north, south] = NODE_BODIES[moment.settings.nodeType];
        const bodies: Body[] = PLANET_IDS.map((id) => (id === 'rahu' ? north : id === 'ketu' ? south : id));
        const lon = Object.fromEntries(PLANET_IDS.map((id) => [id, new Float64Array(candles.length)])) as Record<PlanetId, Float64Array>;
        const speed = Object.fromEntries(PLANET_IDS.map((id) => [id, new Float64Array(candles.length)])) as Record<PlanetId, Float64Array>;
        for (let i = 0; i < candles.length; i++) {
          const pos = provider.calcMany(candleJd(candles[i]!), bodies, { zodiac: moment.settings.zodiac });
          PLANET_IDS.forEach((id, k) => { lon[id][i] = pos[k]!.longitude; speed[id][i] = pos[k]!.longitudeSpeed; });
          if (i % 300 === 299) { await new Promise((r) => setTimeout(r, 0)); if (!live) return; }
        }
        if (live) setPositions({ key: posKey, lon, speed });
      } catch (cause) {
        console.error('chart planets failed', cause);
        if (live) setPosFailed(true);
      }
    })();
    return () => { live = false; };
  }, [posKey, wantPlanets]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = positions?.key === posKey ? positions : null;
  /*
   * Price lines too close to read (0.87): the overlay says which planets it left out for the prices on
   * screen. The page used to guess from the last year's prices, so a zoom could hide lines without a word.
   */
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const tooDense = overlay && drawAs === 'prices' && skipped.length > 0;
  const fast = planets.filter((id) => tooFast(id, STEP_HOURS[tf]));
  const drawn = PLANET_IDS.filter((id) => planets.includes(id) && !fast.includes(id));
  // Planets whose line breaks where a weekend or holiday lets them move over 45° between candles (0.87).
  const broken = useMemo(
    () => (pos ? linesWithBreaks(drawn.map((id) => ({ id, lon: pos.lon[id] }))) as PlanetId[] : []),
    [pos, drawn.join()], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // The chart: made once, given new colours with the theme and new candles with the choice.
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<{
    chart: IChartApi; price: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>;
    degrees: ISeriesApi<'Line'>; overlay: PlanetOverlay; signs: SignScaleLabels;
  } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  /** The stock and candle size the price scale was last fitted for. */
  const fittedFor = useRef('');
  /** The candles last drawn and what they were for, so new data for the same view keeps the reader's place (0.87). */
  const drawnRef = useRef<{ view: string; candles: readonly Candle[] }>({ view: '', candles: [] });
  const candlesRef = useRef<readonly Candle[]>([]);
  candlesRef.current = candles;
  const viewRef = useRef({ tf, label: '' });
  viewRef.current = { tf, label: `${pickerCode(pick)} · ${tf}` };
  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const chart = createChart(el, {
      autoSize: true,
      crosshair: { mode: CrosshairMode.Normal },
      layout: { background: { type: ColorType.Solid, color: 'rgba(0,0,0,0)' }, fontSize: 12 },
      // Room after the last candle for the planets' names at the ends of their lines (0.81).
      timeScale: { rightOffset: 7, secondsVisible: false },
    });
    // Each series formats its own scale: a chart-wide price formatter would print the degrees as prices too.
    // No price is below zero, so the scale shows nothing where it runs on under the candles into the volume.
    const price = chart.addSeries(CandlestickSeries, { priceLineVisible: true, priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => (p < 0 ? '' : n(p, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) } });
    // Volume has its own pane under the candles (0.81), so no price on the scale sits beside a volume bar.
    price.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.06 } });
    /*
     * The degrees' frame: an unseen series on the left scale holding 0° to 360° whatever is in view. The
     * planets themselves are drawn by the overlay on the candles, clipped to that band or, as price lines,
     * on the price scale (0.81).
     */
    const degrees = chart.addSeries(LineSeries, {
      priceScaleId: 'left', lineVisible: false, pointMarkersVisible: false, priceLineVisible: false, lastValueVisible: false,
      crosshairMarkerVisible: false, color: 'rgba(0,0,0,0)',
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 360 } }),
      priceFormat: { type: 'custom', minMove: 0.01, formatter: signTick },
    });
    chart.priceScale('left').applyOptions({ visible: false, scaleMargins: { top: 0.06, bottom: 0.06 } });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }, 1);
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0 } });
    chart.panes()[0]?.setStretchFactor(4);
    chart.panes()[1]?.setStretchFactor(1);
    const overlay = new PlanetOverlay(degrees);
    overlay.onSkipped = setSkipped;
    price.attachPrimitive(overlay);
    const signs = new SignScaleLabels();
    degrees.attachPrimitive(signs);
    chart.subscribeCrosshairMove((param) => {
      const i = param.logical === undefined || param.point === undefined ? null : Math.round(param.logical);
      setHover(i !== null && i >= 0 && i < candlesRef.current.length ? i : null);
    });
    // The days in view, for the Planet degrees chart to follow (0.74), once a zoom or scroll has settled.
    let settle: ReturnType<typeof setTimeout> | undefined;
    chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      clearTimeout(settle);
      settle = setTimeout(() => {
        const days = r ? daysInView(candlesRef.current, viewRef.current.tf, r.from, r.to) : null;
        useChartLink.getState().publish(days ? { ...days, tf: viewRef.current.tf, label: viewRef.current.label } : null);
      }, 400);
    });
    chartRef.current = { chart, price, volume, degrees, overlay, signs };
    return () => { clearTimeout(settle); chart.remove(); chartRef.current = null; useChartLink.getState().publish(null); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    const ink = cssColour('--as-ink', mode === 'dark' ? '#e5e7eb' : '#111827');
    const muted = cssColour('--as-ink-muted', mode === 'dark' ? '#9ca3af' : '#6b7280');
    const grid = cssColour('--as-border', mode === 'dark' ? '#2a2a3a' : '#e5e7eb');
    const up = cssColour('--as-success-ink', mode === 'dark' ? '#4ade80' : '#15803d');
    const down = cssColour('--as-danger-ink', mode === 'dark' ? '#f87171' : '#b91c1c');
    c.chart.applyOptions({
      layout: { textColor: muted, panes: { separatorColor: grid, separatorHoverColor: grid } },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: grid },
      leftPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid },
      crosshair: { vertLine: { color: muted, labelBackgroundColor: ink }, horzLine: { color: muted, labelBackgroundColor: ink } },
    });
    c.price.applyOptions({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down });
    c.volume.applyOptions({ color: muted });
    c.signs.setColours(muted, cssColour('--as-surface', mode === 'dark' ? '#140c2b' : '#ffffff'));
  }, [mode]);

  // New candles in the same view (another symbol of the same length) send no range event: publish anyway.
  useEffect(() => {
    const timer = setTimeout(() => {
      const r = chartRef.current?.chart.timeScale().getVisibleLogicalRange();
      const days = r ? daysInView(candles, tf, r.from, r.to) : null;
      useChartLink.getState().publish(days ? { ...days, tf, label: `${pickerCode(pick)} · ${tf}` } : null);
    }, 450);
    return () => clearTimeout(timer);
  }, [candles, tf, pick]);

  // The planets (0.81): handed to the overlay, which draws them as degrees or as price lines.
  const signNames = useMemo(() => Array.from({ length: 12 }, (_, k) => rn(k)), [rn]);
  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    const on = pos !== null && drawn.length > 0;
    const muted = cssColour('--as-ink-muted', mode === 'dark' ? '#9ca3af' : '#6b7280');
    const grid = cssColour('--as-border', mode === 'dark' ? '#2a2a3a' : '#e5e7eb');
    const surface = cssColour('--as-surface', mode === 'dark' ? '#140c2b' : '#ffffff');
    c.degrees.setData(on && drawAs === 'degrees' ? candles.map((x) => ({ time: chartTime(x, intraday), value: 180 })) : []);
    // Every pane's left scale together: the chart library fails when only one pane has it.
    for (let pane = 0; pane < c.chart.panes().length; pane += 1) c.chart.priceScale('left', pane).applyOptions({ visible: on && drawAs === 'degrees' });
    c.overlay.set({
      drawAs,
      perDegree,
      signs: signNames,
      muted, grid, surface,
      lines: on ? drawn.map((id) => ({ id, short: gshort(id), colour: LINE[id][mode], dash: dashOf(LINE[id].dash), lon: pos.lon[id] })) : [],
    });
  }, [pos, drawn.join(), candles, intraday, drawAs, perDegree, mode, gshort, signNames]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    // Before the new data: what was in view, for the same instrument and candle size.
    const view = `${key}|${tf}`;
    const was = drawnRef.current;
    const inView = c.chart.timeScale().getVisibleLogicalRange();
    const kept = was.view === view && inView ? keptRange(was.candles, candles, inView) : null;
    drawnRef.current = { view, candles };
    c.chart.applyOptions({ timeScale: { timeVisible: intraday } });
    c.price.setData(candles.map((x) => ({ time: chartTime(x, intraday), open: x.open, high: x.high, low: x.low, close: x.close })));
    const up = cssColour('--as-success-ink', '#15803d'); const down = cssColour('--as-danger-ink', '#b91c1c');
    const tint = (colour: string): string => colour.startsWith('#') && colour.length === 7 ? `${colour}66` : colour;
    // An index with no volume shrinks its pane to almost nothing rather than removing it: the chart library
    // cannot add a pane back once the left scale is shown.
    c.volume.setData(hasVolume ? candles.map((x) => ({ time: chartTime(x, intraday), value: x.volume ?? 0, color: tint(x.close >= x.open ? up : down) })) : []);
    c.chart.panes()[1]?.setStretchFactor(hasVolume ? 1 : 0.001);
    /*
     * Another instrument or candle size opens on the latest candles. The same one with new data (a refresh,
     * Fetch all market data) or a change of theme keeps the reader's place (0.87): both used to jump back.
     */
    if (kept) c.chart.timeScale().setVisibleLogicalRange(kept);
    else if (candles.length > 0) c.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - IN_VIEW[tf]), to: candles.length + 7 });
    // A price scale dragged or zoomed by hand stops fitting itself, and kept the last stock's range for the
    // next one (0.75: TCS drawn on INFY's 1,100 to 1,900). Another stock or candle size fits afresh.
    const shownAs = `${key}|${tf}|scale-fit`;
    if (shownAs !== fittedFor.current) {
      fittedFor.current = shownAs;
      c.price.priceScale().applyOptions({ autoScale: true });
      c.chart.priceScale('left').applyOptions({ autoScale: true });
    }
    setHover(null);
  }, [candles, intraday, hasVolume, tf, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // The legend: the candle under the pointer, else the latest.
  const shownAt = hover ?? (candles.length > 0 ? candles.length - 1 : null);
  const shown = shownAt !== null ? candles[shownAt] : undefined;
  const before = shownAt !== null && shownAt > 0 ? candles[shownAt - 1] : undefined;
  const change = shown && before ? shown.close - before.close : undefined;
  const price = (v: number): string => n(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const when = (c: Candle): string => (c.time.length > 10
    ? d(`${c.time.replace(' ', 'T')}:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : tf === '1M' ? d(`${c.time}T00:00:00Z`, { timeZone: 'UTC', month: 'long', year: 'numeric' })
      // A week is dated by its first session: say it is a week, not that day (0.87).
      : tf === '1W' ? t('fa.ch.weekOf', { date: d(`${c.time}T00:00:00Z`, { timeZone: 'UTC', dateStyle: 'medium' }) })
        : d(`${c.time}T00:00:00Z`, { timeZone: 'UTC', dateStyle: 'medium' }));
  const code = pickerCode(pick);
  const first = candles[0]; const last = candles[candles.length - 1];
  const summary = first && last
    ? t('fa.ch.summary', { code, tf: t(`fa.ch.tf.${tf}` as MessageKey), from: when(first), to: when(last), close: price(last.close) })
    : t('fa.ch.empty', { code });
  const recent = candles.slice(-100).reverse();
  const planetName = (id: PlanetId): string => (id === 'rahu' || id === 'ketu' ? gn(id) : t(`body.${id}` as MessageKey));
  const toggle = (id: PlanetId): void => setPlanets((s) => (s.includes(id) ? s.filter((x) => x !== id) : PLANET_IDS.filter((x) => x === id || s.includes(x))));
  const zodiacText = moment.settings.zodiac.kind === 'tropical' ? t('zodiac.tropical') : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${moment.settings.zodiac.ayanamsha}` as MessageKey)}`;

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby={`${uid}h`}>
        <h2 id={`${uid}h`} className="font-semibold">{t('fa.ch.heading')}</h2>
        <p className="max-w-prose text-sm leading-relaxed">{t('fa.ch.intro')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[14rem] flex-col gap-1">
            <span id={`${uid}pick`} className="text-xs as-text-muted">{t('fa.pick.label')}</span>
            <InstrumentPicker value={pick} onChange={setPick} labelId={`${uid}pick`} />
          </div>
          <div className="flex flex-col gap-1">
            <span id={`${uid}tf`} className="text-xs as-text-muted">{t('fa.ch.timeframe')}</span>
            <div role="group" aria-labelledby={`${uid}tf`} className="flex flex-wrap gap-1">
              {TIMEFRAMES.map((x) => (
                <button key={x} type="button" aria-pressed={tf === x} onClick={() => setTf(x)} title={t(`fa.ch.tf.${x}` as MessageKey)}
                  className={`${BUTTON} min-w-[44px] tabular-nums ${tf === x ? 'font-semibold' : 'as-text-muted'}`}
                  style={tf === x ? { background: 'var(--as-raised)', borderColor: 'var(--as-accent)' } : undefined}>
                  {x}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* The planets over the candles (0.71): the same colours and patterns as the Planet degrees tab. */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* On/off for the overlay: a switch that names its state in words, not by colour alone. */}
            <button type="button" role="switch" aria-checked={overlay} aria-labelledby={`${uid}pl`} onClick={() => setOverlay(!overlay)}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full pr-2 text-sm font-medium">
              <span id={`${uid}pl`}>{t('fa.ch.planets')}</span>
              <span aria-hidden="true" className="relative inline-block h-6 w-11 shrink-0 rounded-full border transition-colors duration-150"
                style={{ background: overlay ? 'var(--as-accent)' : 'var(--as-raised)', borderColor: overlay ? 'var(--as-accent)' : 'var(--as-border-strong)' }}>
                <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full shadow transition-[left] duration-150"
                  style={{ left: overlay ? 'calc(100% - 20px)' : '2px', background: overlay ? 'var(--as-surface)' : 'var(--as-ink-muted)' }} />
              </span>
              <span className={`min-w-[2.5em] text-left ${overlay ? '' : 'as-text-muted'}`}>{t(overlay ? 'fa.ch.overlayOn' : 'fa.ch.overlayOff')}</span>
            </button>
            {overlay ? (
              <>
                <button type="button" className={`${BUTTON} text-xs`} onClick={() => setPlanets(PLANET_IDS)}>{t('fa.pl.all')}</button>
                <button type="button" className={`${BUTTON} text-xs`} onClick={() => setPlanets(GRAHAS)}>{t('fa.pl.grahas')}</button>
                <button type="button" className={`${BUTTON} text-xs`} onClick={() => setPlanets(SLOW)}>{t('fa.pl.slow')}</button>
                <button type="button" className={`${BUTTON} text-xs`} onClick={() => setPlanets([])}>{t('fa.pl.none')}</button>
              </>
            ) : null}
          </div>
          {overlay ? (
          <div role="group" aria-labelledby={`${uid}pl`} className="flex flex-wrap gap-1.5">
            {PLANET_IDS.map((id) => {
              const on = chosen.includes(id);
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-3 text-sm transition-colors duration-150 ${on ? 'as-border-strong font-medium' : 'as-border-hair as-text-muted'}`}
                  style={on ? { background: 'var(--as-raised)' } : undefined}>
                  <svg width="22" height="10" aria-hidden="true" className="shrink-0" style={{ opacity: on ? 1 : 0.45 }}>
                    <line x1="1" y1="5" x2="21" y2="5" stroke={LINE[id][mode]} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={LINE[id].dash} />
                  </svg>
                  {planetName(id)}
                </button>
              );
            })}
          </div>
          ) : null}
          {overlay ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <span id={`${uid}as`} className="text-xs as-text-muted">{t('fa.ch.drawAs')}</span>
                <div role="group" aria-labelledby={`${uid}as`} className="flex gap-1">
                  {(['degrees', 'prices'] as const).map((x) => (
                    <button key={x} type="button" aria-pressed={drawAs === x} onClick={() => setDrawAs(x)}
                      className={`${BUTTON} ${drawAs === x ? 'font-semibold' : 'as-text-muted'}`}
                      style={drawAs === x ? { background: 'var(--as-raised)', borderColor: 'var(--as-accent)' } : undefined}>
                      {t(`fa.ch.drawAs.${x}` as MessageKey)}
                    </button>
                  ))}
                </div>
              </div>
              {drawAs === 'prices' ? (
                <label className="flex flex-col gap-1">
                  <span className="text-xs as-text-muted">{t('fa.ch.perDegree')}</span>
                  <input type="number" inputMode="decimal" min={0.01} step={0.25} defaultValue={perDegree} key={perDegree}
                    aria-describedby={`${uid}pd`}
                    className="min-h-[40px] w-28 rounded-md border as-border-strong px-3 text-sm tabular-nums"
                    style={{ background: 'var(--as-surface)', color: 'var(--as-ink)' }}
                    onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && Number.isFinite(v)) setPerDegree(v); else e.target.value = String(perDegree); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                  <span id={`${uid}pd`} className="text-xs as-text-muted">{t('fa.ch.perDegreeHint', { step: n(360 * perDegree, { maximumFractionDigits: 2 }) })}</span>
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <section className={CARD} aria-labelledby={`${uid}c`}>
        <h3 id={`${uid}c`} className="sr-only">{t('fa.ch.heading')}</h3>
        {/* The legend sits above the chart, in text colours; green or red with a sign says up or down. */}
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums" style={{ fontFamily: 'var(--as-font-numeric)' }}>
          <span className="font-semibold">{code} · {tf}</span>
          {shown ? (
            <>
              <span className="as-text-muted">{when(shown)}</span>
              {(['open', 'high', 'low', 'close'] as const).map((k) => (
                <span key={k}><span className="as-text-muted">{t(`fa.ch.${k}` as MessageKey)} </span>{price(shown[k])}</span>
              ))}
              {change !== undefined && before ? (
                <span style={{ color: change >= 0 ? 'var(--as-success-ink)' : 'var(--as-danger-ink)' }}>
                  {change >= 0 ? '+' : '−'}{price(Math.abs(change))} ({change >= 0 ? '+' : '−'}{n(Math.abs(change / before.close) * 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)
                </span>
              ) : null}
              {hasVolume && shown.volume !== undefined ? <span><span className="as-text-muted">{t('fa.ch.volume')} </span>{n(shown.volume, { notation: 'compact', maximumFractionDigits: 2 })}</span> : null}
            </>
          ) : null}
        </div>
        {pos && drawn.length > 0 && shownAt !== null ? (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums" style={{ fontFamily: 'var(--as-font-numeric)' }}>
            {drawn.map((id) => (
              <span key={id} className="inline-flex items-center gap-1">
                <svg width="14" height="6" aria-hidden="true"><line x1="1" y1="3" x2="13" y2="3" stroke={LINE[id][mode]} strokeWidth="2.5" strokeDasharray={LINE[id].dash} /></svg>
                <span className="as-text-muted">{gshort(id)}</span> {signDms(pos.lon[id][shownAt]!)}{pos.speed[id][shownAt]! < 0 ? ' ℞' : ''}
                {drawAs === 'prices' && shown ? (
                  <span title={t('fa.ch.nearestLevel')}> → {price(nearestLevel(pos.lon[id][shownAt]!, shown.close, perDegree))}</span>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
        {fetchedAt !== null && Number.isFinite(fetchedAt) && candles.length > 0 ? (
          <p className="text-xs as-text-muted" data-part="fetched-at">
            {t('fa.ch.fetchedAt', { when: d(new Date(fetchedAt).toISOString(), { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })}{' '}
            {intraday ? t('fa.ch.autoRefresh') : t('fa.ch.dailyRefresh')}
          </p>
        ) : null}
        {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t(`provider.error.${error}` as MessageKey)}</p> : null}
        <div className="relative">
          <div ref={host} role="img" aria-label={summary} className="h-[380px] w-full sm:h-[520px]" />
          {busy && candles.length === 0 ? <p role="status" className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.loading')}</p> : null}
          {!busy && !error && candles.length === 0 ? <p className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.empty', { code })}</p> : null}
        </div>
        <p className="text-xs as-text-muted">{priceSource === 'indmoney' && hasToken && !priceFallback ? t('fa.ch.sourceInd') : t(`fa.ch.source.${source}` as MessageKey)} {indexNoVolume ? `${t('fa.ch.indexNoVolume')} ` : ''}{t('fa.ch.how')}</p>
        {drawn.length > 0 ? (
          <p className="text-xs as-text-muted">
            {t(intraday ? 'fa.ch.planetsWhen.intraday' : 'fa.ch.planetsWhen.daily', { zodiac: zodiacText, node: t(`nodeType.${moment.settings.nodeType}` as MessageKey) })}{' '}
            {drawAs === 'prices'
              ? t('fa.ch.pricesScale', { u: n(perDegree, { maximumFractionDigits: 4 }), step: n(360 * perDegree, { maximumFractionDigits: 2 }) })
              : t('fa.ch.planetsScale')}
          </p>
        ) : null}
        {wantPlanets && !pos && !posFailed && candles.length > 0 ? <p role="status" className="text-xs as-text-muted">{t('fa.pl.working')}</p> : null}
        {posFailed ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.pl.failed')}</p> : null}
        {tooDense ? <p role="status" className="text-xs">{t('fa.ch.tooDense')}</p> : null}
        {fast.length > 0 ? <p role="status" className="text-xs">{t('fa.ch.tooFast', { list: fast.map(planetName).join(', ') })}</p> : null}
        {broken.length > 0 ? <p className="text-xs as-text-muted" data-part="line-breaks">{t('fa.ch.breaks', { list: broken.map(planetName).join(', ') })}</p> : null}
        {recent.length > 0 ? (
          <details className="text-sm">
            <summary className="min-h-[40px] cursor-pointer py-2">{t('fa.ch.table', { k: n(recent.length) })}</summary>
            <div className="max-h-[420px] overflow-auto">
              <table className="min-w-full text-sm">
                <thead><tr>
                  <th className={TH}>{t('fa.ch.time')}</th>
                  {(['open', 'high', 'low', 'close'] as const).map((k) => <th key={k} className={`${TH} text-right`}>{t(`fa.ch.${k}` as MessageKey)}</th>)}
                  {hasVolume ? <th className={`${TH} text-right`}>{t('fa.ch.volume')}</th> : null}
                </tr></thead>
                <tbody>{recent.map((c) => (
                  <tr key={c.time} className="border-t as-border-hair">
                    <th scope="row" className={`${TD} text-left font-normal`}>{when(c)}</th>
                    {(['open', 'high', 'low', 'close'] as const).map((k) => <td key={k} className={`${TD} text-right`}>{price(c[k])}</td>)}
                    {hasVolume ? <td className={`${TD} text-right`}>{c.volume !== undefined ? n(c.volume) : ''}</td> : null}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        ) : null}
      </section>
    </div>
  );
}
