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
  createChart, CandlestickSeries, HistogramSeries, LineSeries, LineStyle, ColorType, CrosshairMode,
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
import { candleJd, candlesFor, clockSeconds, dailyCandles, SOURCE, STEP_HOURS, TIMEFRAMES, useCandles, type Candle, type Timeframe } from '../../state/candles.js';
import { useJy } from '../vedic/shared.js';
import { GRAHAS, LINE, PLANET_IDS, SLOW, degreeLabel, degreeLineData, tooFast, type PlanetId } from './planetLines.js';
import { InstrumentPicker, pickerCode } from './InstrumentPicker.js';
import { BUTTON, CARD, TD, TH } from './shared.js';

/** Candles in view when a chart opens: about two sessions of 5-minute candles, a year of days. */
const IN_VIEW: Readonly<Record<Timeframe, number>> = { '5m': 150, '15m': 130, '1h': 140, '1D': 250, '1W': 160, '1M': 240 };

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

type Lines = Readonly<Record<PlanetId, ISeriesApi<'Line'>>>;
/** Each planet's longitude and speed at every candle, for one set of candles and one zodiac. */
interface Positions { readonly key: string; readonly lon: Readonly<Record<PlanetId, Float64Array>>; readonly speed: Readonly<Record<PlanetId, Float64Array>> }

export function ChartTab(): JSX.Element {
  const { t, n, d } = useTranslator();
  const { gn, gshort, signDms } = useJy();
  const uid = useId();
  const mode = usePageMode();
  const moment = useMoment((s) => s.moment);
  // The planets drawn over the candles (0.71); the nine grahas until the reader chooses.
  const [chosen, setPlanets] = useSticky<readonly PlanetId[]>('chart.planets', GRAHAS,
    (v) => Array.isArray(v) && v.every((x) => (PLANET_IDS as readonly unknown[]).includes(x)));
  // The switch for the whole overlay (0.72): off draws and works out nothing, and keeps the choice for later.
  const [overlay, setOverlay] = useSticky('chart.overlay', true, (v) => typeof v === 'boolean');
  const planets = overlay ? chosen : NO_PLANETS;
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
  const refresh = (): void => { if (source === '1d') void fetchDaily(pick, symbol); else void fetchIntra(symbol, source, true); };

  const busy = intraday ? intraBusy : dailyBusy;
  const error = intraday ? intraError : dailyError;
  const candles = useMemo(
    () => candlesFor(tf, intraday ? intra?.candles ?? [] : dailyCandles(daily?.series.bars ?? [])),
    [tf, intraday, intra, daily],
  );
  const hasVolume = candles.some((c) => (c.volume ?? 0) > 0);

  // The planets at every candle (0.71), worked out in slices so the page stays responsive.
  const posKey = JSON.stringify([key, tf, candles.length, candles[0]?.time, candles[candles.length - 1]?.time, moment.settings.zodiac, moment.settings.nodeType]);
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
  const fast = planets.filter((id) => tooFast(id, STEP_HOURS[tf]));
  const drawn = PLANET_IDS.filter((id) => planets.includes(id) && !fast.includes(id));

  // The chart: made once, given new colours with the theme and new candles with the choice.
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<{ chart: IChartApi; price: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; lines: Lines } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  /** The stock and candle size the price scale was last fitted for. */
  const fittedFor = useRef('');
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
      timeScale: { rightOffset: 4, secondsVisible: false },
    });
    // Each series formats its own scale: a chart-wide price formatter would print the degrees as prices too.
    // No price is below zero, so the scale shows nothing where it runs on under the candles into the volume.
    const price = chart.addSeries(CandlestickSeries, { priceLineVisible: true, priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => (p < 0 ? '' : n(p, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) } });
    price.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'volume', lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    // The planets' degrees on their own scale, on the left, held at 0° to 360° whatever is in view.
    const lines = Object.fromEntries(PLANET_IDS.map((id) => [id, chart.addSeries(LineSeries, {
      priceScaleId: 'left', lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, visible: false,
      lineStyle: LINE[id].dash === '0.5 4.5' ? LineStyle.Dotted : LINE[id].dash ? LineStyle.Dashed : LineStyle.Solid,
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 360 } }),
      priceFormat: { type: 'custom', minMove: 0.01, formatter: degreeLabel },
    })])) as unknown as Lines;
    chart.priceScale('left').applyOptions({ visible: false, scaleMargins: { top: 0.08, bottom: 0.24 } });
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
    chartRef.current = { chart, price, volume, lines };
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
      layout: { textColor: muted },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      rightPriceScale: { borderColor: grid },
      leftPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid },
      crosshair: { vertLine: { color: muted, labelBackgroundColor: ink }, horzLine: { color: muted, labelBackgroundColor: ink } },
    });
    c.price.applyOptions({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down });
    c.volume.applyOptions({ color: muted });
    for (const id of PLANET_IDS) c.lines[id].applyOptions({ color: LINE[id][mode], title: gshort(id) });
  }, [mode, gshort]);

  // New candles in the same view (another symbol of the same length) send no range event: publish anyway.
  useEffect(() => {
    const timer = setTimeout(() => {
      const r = chartRef.current?.chart.timeScale().getVisibleLogicalRange();
      const days = r ? daysInView(candles, tf, r.from, r.to) : null;
      useChartLink.getState().publish(days ? { ...days, tf, label: `${pickerCode(pick)} · ${tf}` } : null);
    }, 450);
    return () => clearTimeout(timer);
  }, [candles, tf, pick]);

  // The planet lines: cut where a planet passes 0°/360°, so no line runs up or down across the chart.
  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    for (const id of PLANET_IDS) {
      const on = pos !== null && drawn.includes(id);
      c.lines[id].applyOptions({ visible: on });
      if (!on) { c.lines[id].setData([]); continue; }
      const lon = pos.lon[id];
      c.lines[id].setData(degreeLineData(candles.map((x) => chartTime(x, intraday)), lon));
    }
    c.chart.priceScale('left').applyOptions({ visible: pos !== null && drawn.length > 0 });
  }, [pos, drawn.join(), candles, intraday]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    c.chart.applyOptions({ timeScale: { timeVisible: intraday } });
    c.price.setData(candles.map((x) => ({ time: chartTime(x, intraday), open: x.open, high: x.high, low: x.low, close: x.close })));
    const up = cssColour('--as-success-ink', '#15803d'); const down = cssColour('--as-danger-ink', '#b91c1c');
    const tint = (colour: string): string => colour.startsWith('#') && colour.length === 7 ? `${colour}66` : colour;
    c.volume.setData(hasVolume ? candles.map((x) => ({ time: chartTime(x, intraday), value: x.volume ?? 0, color: tint(x.close >= x.open ? up : down) })) : []);
    if (candles.length > 0) c.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - IN_VIEW[tf]), to: candles.length + 3 });
    // A price scale dragged or zoomed by hand stops fitting itself, and kept the last stock's range for the
    // next one (0.75: TCS drawn on INFY's 1,100 to 1,900). Another stock or candle size fits afresh.
    const shownAs = `${key}|${tf}|scale-fit`;
    if (shownAs !== fittedFor.current) {
      fittedFor.current = shownAs;
      c.price.priceScale().applyOptions({ autoScale: true });
      c.chart.priceScale('left').applyOptions({ autoScale: true });
    }
    setHover(null);
  }, [candles, intraday, hasVolume, tf, mode]);

  // The legend: the candle under the pointer, else the latest.
  const shownAt = hover ?? (candles.length > 0 ? candles.length - 1 : null);
  const shown = shownAt !== null ? candles[shownAt] : undefined;
  const before = shownAt !== null && shownAt > 0 ? candles[shownAt - 1] : undefined;
  const change = shown && before ? shown.close - before.close : undefined;
  const price = (v: number): string => n(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const when = (c: Candle): string => (c.time.length > 10
    ? d(`${c.time.replace(' ', 'T')}:00Z`, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : tf === '1M' ? d(`${c.time}T00:00:00Z`, { timeZone: 'UTC', month: 'long', year: 'numeric' })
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
          <button type="button" className={BUTTON} onClick={refresh} disabled={busy}>{t('fa.ch.refresh')}</button>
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
              </span>
            ))}
          </div>
        ) : null}
        {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t(`provider.error.${error}` as MessageKey)}</p> : null}
        <div className="relative">
          <div ref={host} role="img" aria-label={summary} className="h-[380px] w-full sm:h-[520px]" />
          {busy && candles.length === 0 ? <p role="status" className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.loading')}</p> : null}
          {!busy && !error && candles.length === 0 ? <p className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.empty', { code })}</p> : null}
        </div>
        <p className="text-xs as-text-muted">{priceSource === 'indmoney' && hasToken && !priceFallback ? t('fa.ch.sourceInd') : t(`fa.ch.source.${source}` as MessageKey)} {t('fa.ch.how')}</p>
        {drawn.length > 0 ? (
          <p className="text-xs as-text-muted">
            {t(intraday ? 'fa.ch.planetsWhen.intraday' : 'fa.ch.planetsWhen.daily', { zodiac: zodiacText, node: t(`nodeType.${moment.settings.nodeType}` as MessageKey) })}{' '}
            {t('fa.ch.planetsScale')}
          </p>
        ) : null}
        {wantPlanets && !pos && !posFailed && candles.length > 0 ? <p role="status" className="text-xs as-text-muted">{t('fa.pl.working')}</p> : null}
        {posFailed ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.pl.failed')}</p> : null}
        {fast.length > 0 ? <p role="status" className="text-xs">{t('fa.ch.tooFast', { list: fast.map(planetName).join(', ') })}</p> : null}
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
