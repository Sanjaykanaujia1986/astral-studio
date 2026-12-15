/**
 * Candles for the price chart (0.69): intraday bars from /api/prices
 * (5-minute for about 60 days, hourly for about two years) and the daily
 * series already loaded for the diary, grouped into the chart's timeframes.
 *
 * Intraday times are kept as the exchange's own clock, `YYYY-MM-DD HH:MM`,
 * exactly as the route sends them; the chart is told they are UTC so its
 * axis reads 09:15 for an NSE open wherever the reader is.
 */
import { create } from 'zustand';
import { NSE_CALENDAR, isShut, type Bar } from '@astro/research';
import { onPriceSourceChange, pricesFetch } from './priceSource.js';

export interface Candle {
  /** `YYYY-MM-DD` for a day or longer, `YYYY-MM-DD HH:MM` on the exchange's clock for intraday. */
  readonly time: string;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume?: number;
  /**
   * A week's or a month's last day in the data (0.87), where its close is
   * from and its planets are read. Absent for a single day or an intraday bar.
   */
  readonly end?: string;
}

export const TIMEFRAMES = ['5m', '15m', '1h', '1D', '1W', '1M'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
/** Where each timeframe's bars come from. */
export const SOURCE: Readonly<Record<Timeframe, '5m' | '1h' | '1d'>> = { '5m': '5m', '15m': '5m', '1h': '1h', '1D': '1d', '1W': '1d', '1M': '1d' };

/** A bar's high and low, trusted only when they bracket its open and close; otherwise the body's own ends. */
function range(open: number, close: number, high?: number, low?: number): { high: number; low: number } {
  const top = Math.max(open, close); const bottom = Math.min(open, close);
  const ok = high !== undefined && low !== undefined && Number.isFinite(high) && Number.isFinite(low) && low > 0 && high >= top && low <= bottom;
  return ok ? { high: high!, low: low! } : { high: top, low: bottom };
}

/** The route's `time,open,high,low,close,volume` CSV as candles, oldest first; rows without a positive open and close are skipped. */
export function parseCandlesCsv(csv: string): Candle[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = (lines[0] ?? '').split(',').map((h) => h.trim().toLowerCase());
  const col = (h: string): number => header.indexOf(h);
  const [ti, oi, hi, li, ci, vi] = [col('time'), col('open'), col('high'), col('low'), col('close'), col('volume')];
  if (ti < 0 || oi < 0 || ci < 0) return [];
  const num = (cells: string[], i: number): number | undefined => {
    if (i < 0) return undefined;
    const raw = cells[i]?.trim();
    if (!raw) return undefined;
    const v = Number(raw);
    return Number.isFinite(v) ? v : undefined;
  };
  const out: Candle[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    const time = cells[ti]?.trim() ?? '';
    const open = num(cells, oi); const close = num(cells, ci);
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time) || !open || !close || open <= 0 || close <= 0) continue;
    const volume = num(cells, vi);
    out.push({ time, open, close, ...range(open, close, num(cells, hi), num(cells, li)), ...(volume !== undefined && volume >= 0 ? { volume } : {}) });
  }
  return out.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

/** Daily bars as candles; a day with only a close is a flat candle at that close. */
export function dailyCandles(bars: readonly Bar[]): Candle[] {
  return bars.map((b) => {
    const open = b.open !== undefined && b.open > 0 ? b.open : b.close;
    return { time: b.date, open, close: b.close, ...range(open, b.close, b.high, b.low), ...(b.volume !== undefined && b.volume >= 0 ? { volume: b.volume } : {}) };
  });
}

/**
 * Candles grouped by a key, in order: the first open, the highest high, the
 * lowest low, the last close and the summed volume. Each group takes the time
 * of its first candle, so a week is dated by its first trading day.
 */
export function aggregate(candles: readonly Candle[], key: (time: string) => string): Candle[] {
  const out: Candle[] = [];
  let k = '';
  for (const c of candles) {
    const g = key(c.time);
    const last = out[out.length - 1];
    if (last && g === k) {
      const volume = last.volume !== undefined || c.volume !== undefined ? (last.volume ?? 0) + (c.volume ?? 0) : undefined;
      out[out.length - 1] = {
        time: last.time, open: last.open, close: c.close, high: Math.max(last.high, c.high), low: Math.min(last.low, c.low),
        ...(volume !== undefined ? { volume } : {}),
        // Days grouped into a week or a month remember their last day (0.87).
        ...(last.time.length === 10 ? { end: c.end ?? c.time } : {}),
      };
    } else {
      out.push(c);
      k = g;
    }
  }
  return out;
}

/**
 * Intraday candles with a bar that starts less than one interval after the one
 * before it, on the same day, folded into that one. Yahoo stamps the bar still
 * forming with the time of its last trade (13:58 in a 5-minute series), which
 * would otherwise draw a stray candle beside 13:55.
 */
export function snapIntraday(candles: readonly Candle[], minutes: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const last = out[out.length - 1];
    if (last && last.time.slice(0, 10) === c.time.slice(0, 10) && (clockSeconds(c.time) - clockSeconds(last.time)) / 60 < minutes) {
      out[out.length - 1] = aggregate([last, c], () => '')[0]!;
    } else out.push(c);
  }
  return out;
}

/** 15-minute groups on the clock's quarter hours: 09:15, 09:30 … */
export const quarterHour = (time: string): string => `${time.slice(0, 14)}${String(Math.floor(Number(time.slice(14, 16)) / 15) * 15).padStart(2, '0')}`;
/** The Monday of a date's week (ISO weeks), so a week's candle groups Monday to Sunday. */
export function weekOf(time: string): string {
  const d = new Date(`${time.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export const monthOf = (time: string): string => time.slice(0, 7);

/** The candles for a timeframe from its source's bars. */
export function candlesFor(tf: Timeframe, source: readonly Candle[]): Candle[] {
  if (tf === '15m') return aggregate(source, quarterHour);
  if (tf === '1W') return aggregate(source, weekOf);
  if (tf === '1M') return aggregate(source, monthOf);
  return [...source];
}

/** Seconds for an intraday time read as UTC, so the chart's axis shows the exchange's clock unchanged. */
export function clockSeconds(time: string): number {
  return Date.UTC(Number(time.slice(0, 4)), Number(time.slice(5, 7)) - 1, Number(time.slice(8, 10)), Number(time.slice(11, 13)), Number(time.slice(14, 16))) / 1000;
}

/** Hours between candles of a timeframe, about (a month as 30 days): how far a planet moves from one to the next. */
export const STEP_HOURS: Readonly<Record<Timeframe, number>> = { '5m': 5 / 60, '15m': 0.25, '1h': 1, '1D': 24, '1W': 168, '1M': 720 };

/**
 * The Julian day (UT) a candle's planets are read at (0.71). An intraday
 * candle at its start on the exchange's clock; a day at 15:30, the NSE and BSE
 * close; a week or a month at 15:30 on its last day (0.87), where its close
 * is from: on its first day, a month's Sun was 28° short of the close on
 * average. Both exchanges keep India Standard Time, UTC+5:30 with no summer
 * time, so the offset is fixed.
 */
export function candleJd(c: Candle): number {
  const clock = c.time.length > 10 ? c.time : `${c.end ?? c.time} 15:30`;
  return clockSeconds(clock) / 86_400 + 2_440_587.5 - 5.5 / 24;
}

interface State {
  /** Keyed `${symbol}|${interval}`. */
  readonly data: Readonly<Record<string, { readonly candles: readonly Candle[]; readonly at: number }>>;
  readonly busy: Readonly<Record<string, boolean>>;
  readonly errors: Readonly<Record<string, string>>;
  fetch(symbol: string, interval: '5m' | '1h', force?: boolean): Promise<void>;
}

/** Intraday candles, fetched once per symbol and interval until Refresh. */
export const useCandles = create<State>((set, get) => ({
  data: {},
  busy: {},
  errors: {},
  async fetch(symbol, interval, force = false) {
    const key = `${symbol}|${interval}`;
    if (get().busy[key] || (!force && get().data[key])) return;
    set((s) => ({ busy: { ...s.busy, [key]: true } }));
    let result: { candles: Candle[] } | { error: string };
    try {
      const response = await pricesFetch(`symbol=${encodeURIComponent(symbol)}&interval=${interval}`);
      const body = (await response.json().catch(() => ({}))) as { csv?: unknown; error?: unknown };
      if (!response.ok || typeof body.csv !== 'string') {
        result = { error: typeof body.error === 'string' ? body.error : response.status === 401 || response.status === 403 ? 'SIGN_IN_REQUIRED' : 'PROVIDER_UNAVAILABLE' };
      } else {
        const candles = snapIntraday(parseCandlesCsv(body.csv), interval === '5m' ? 5 : 60);
        result = candles.length ? { candles } : { error: 'MALFORMED_RESPONSE' };
      }
    } catch {
      result = { error: 'PROVIDER_UNAVAILABLE' };
    }
    set((s) => {
      const errors = { ...s.errors };
      if ('error' in result) errors[key] = result.error; else delete errors[key];
      return {
        busy: { ...s.busy, [key]: false },
        errors,
        data: 'candles' in result ? { ...s.data, [key]: { candles: result.candles, at: Date.now() } } : s.data,
      };
    });
  },
}));

// A new price source or token: the next look fetches again (0.73).
onPriceSourceChange(() => useCandles.setState({ data: {}, errors: {} }));

/** Minutes after 15:30 IST that one more fetch is made, so the session's last candle is complete. */
const AFTER_CLOSE_MIN = 10;

/**
 * Whether intraday prices can still change (0.87): an NSE session day by the
 * calendar, from 09:15 IST to a few minutes after the 15:30 close.
 */
export function nseTrading(nowMs: number): boolean {
  const ist = new Date(nowMs + 5.5 * 3_600_000).toISOString();
  const minutes = Number(ist.slice(11, 13)) * 60 + Number(ist.slice(14, 16));
  return !isShut(NSE_CALENDAR, ist.slice(0, 10)) && minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30 + AFTER_CLOSE_MIN;
}

/**
 * The candles in view kept across new data for the same instrument and candle
 * size (0.87): the range moved by however many candles came or went before
 * the first one in view, so the same dates stay on screen; a view showing the
 * latest candle keeps showing the latest. Null when the first candle in view
 * is not in the new data, and the view starts again at the latest.
 */
export function keptRange(before: readonly Candle[], after: readonly Candle[], range: { from: number; to: number }): { from: number; to: number } | null {
  if (before.length === 0 || after.length === 0) return null;
  const i = Math.min(before.length - 1, Math.max(0, Math.round(range.from)));
  const j = after.findIndex((c) => c.time === before[i]!.time);
  if (j < 0) return null;
  // The latest candle was in view: keep following the latest, as a chart left open in a session does.
  const shift = range.to >= before.length - 1 ? after.length - before.length : j - i;
  return { from: range.from + shift, to: range.to + shift };
}
