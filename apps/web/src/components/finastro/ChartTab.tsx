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
  createChart, CandlestickSeries, HistogramSeries, ColorType, CrosshairMode,
  type IChartApi, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { instrumentById } from '@astro/research';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { usePageMode } from '../../lib/chart-theme.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { useSticky } from '../../state/sticky.js';
import { candlesFor, clockSeconds, dailyCandles, SOURCE, TIMEFRAMES, useCandles, type Candle, type Timeframe } from '../../state/candles.js';
import { InstrumentPicker, pickerCode } from './InstrumentPicker.js';
import { BUTTON, CARD, TD, TH } from './shared.js';

/** Candles in view when a chart opens: about two sessions of 5-minute candles, a year of days. */
const IN_VIEW: Readonly<Record<Timeframe, number>> = { '5m': 150, '15m': 130, '1h': 140, '1D': 250, '1W': 160, '1M': 240 };

/** A CSS colour (a theme variable's value) as the rgb() or hex form the chart library reads. */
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

export function ChartTab(): JSX.Element {
  const { t, n, d } = useTranslator();
  const uid = useId();
  const mode = usePageMode();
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

  useEffect(() => {
    if (source === '1d') { if (!useInstrumentData.getState().datasets[pick] && !useInstrumentData.getState().busy[pick]) void fetchDaily(pick, symbol); }
    else void fetchIntra(symbol, source);
  }, [pick, symbol, source, fetchDaily, fetchIntra]);
  const refresh = (): void => { if (source === '1d') void fetchDaily(pick, symbol); else void fetchIntra(symbol, source, true); };

  const busy = intraday ? intraBusy : dailyBusy;
  const error = intraday ? intraError : dailyError;
  const candles = useMemo(
    () => candlesFor(tf, intraday ? intra?.candles ?? [] : dailyCandles(daily?.series.bars ?? [])),
    [tf, intraday, intra, daily],
  );
  const hasVolume = candles.some((c) => (c.volume ?? 0) > 0);

  // The chart: made once, given new colours with the theme and new candles with the choice.
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<{ chart: IChartApi; price: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'> } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const candlesRef = useRef<readonly Candle[]>([]);
  candlesRef.current = candles;
  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const chart = createChart(el, {
      autoSize: true,
      crosshair: { mode: CrosshairMode.Normal },
      layout: { background: { type: ColorType.Solid, color: 'rgba(0,0,0,0)' }, fontSize: 12 },
      timeScale: { rightOffset: 4, secondsVisible: false },
      localization: { priceFormatter: (p: number) => n(p, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    });
    const price = chart.addSeries(CandlestickSeries, { priceLineVisible: true });
    price.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'volume', lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.subscribeCrosshairMove((param) => {
      const i = param.logical === undefined || param.point === undefined ? null : Math.round(param.logical);
      setHover(i !== null && i >= 0 && i < candlesRef.current.length ? i : null);
    });
    chartRef.current = { chart, price, volume };
    return () => { chart.remove(); chartRef.current = null; };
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
      timeScale: { borderColor: grid },
      crosshair: { vertLine: { color: muted, labelBackgroundColor: ink }, horzLine: { color: muted, labelBackgroundColor: ink } },
    });
    c.price.applyOptions({ upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down });
    c.volume.applyOptions({ color: muted });
  }, [mode]);

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    c.chart.applyOptions({ timeScale: { timeVisible: intraday } });
    c.price.setData(candles.map((x) => ({ time: chartTime(x, intraday), open: x.open, high: x.high, low: x.low, close: x.close })));
    const up = cssColour('--as-success-ink', '#15803d'); const down = cssColour('--as-danger-ink', '#b91c1c');
    const tint = (colour: string): string => colour.startsWith('#') && colour.length === 7 ? `${colour}66` : colour;
    c.volume.setData(hasVolume ? candles.map((x) => ({ time: chartTime(x, intraday), value: x.volume ?? 0, color: tint(x.close >= x.open ? up : down) })) : []);
    if (candles.length > 0) c.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - IN_VIEW[tf]), to: candles.length + 3 });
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
        {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t(`provider.error.${error}` as MessageKey)}</p> : null}
        <div className="relative">
          <div ref={host} role="img" aria-label={summary} className="h-[380px] w-full sm:h-[520px]" />
          {busy && candles.length === 0 ? <p role="status" className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.loading')}</p> : null}
          {!busy && !error && candles.length === 0 ? <p className="absolute left-3 top-3 text-sm as-text-muted">{t('fa.ch.empty', { code })}</p> : null}
        </div>
        <p className="text-xs as-text-muted">{t(`fa.ch.source.${source}` as MessageKey)} {t('fa.ch.how')}</p>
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
