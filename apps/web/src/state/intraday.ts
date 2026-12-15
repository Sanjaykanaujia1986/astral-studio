/**
 * Five-minute prices for the market diary (0.57).
 *
 * In memory only, like every other price series here: storing someone's
 * market data is their choice, not a side effect. Yahoo keeps about 60 days
 * of five-minute bars, so an older day has no intraday price and says so.
 */
import { create } from 'zustand';
import { onPriceSourceChange, pricesFetch } from './priceSource.js';

export interface IntradayBar {
  readonly open: number;
  readonly close: number;
  /** The bar's range (0.64), when the provider gives it. */
  readonly high?: number;
  readonly low?: number;
}

/** Bars keyed `YYYY-MM-DD HH:MM`, the bar's start on the exchange's clock. */
export type IntradayBars = ReadonlyMap<string, IntradayBar>;

/** The CSV the route answers with, as bars. Rows that do not parse are skipped. */
export function parseIntradayCsv(csv: string): IntradayBars {
  const out = new Map<string, IntradayBar>();
  const lines = csv.split(/\r?\n/);
  const header = (lines[0] ?? '').split(',').map((h) => h.trim().toLowerCase());
  const [ti, oi, ci, hi, li] = ['time', 'open', 'close', 'high', 'low'].map((h) => header.indexOf(h)) as [number, number, number, number, number];
  if (ti < 0 || oi < 0 || ci < 0) return out;
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    const time = cells[ti]?.trim() ?? '';
    const open = Number(cells[oi]); const close = Number(cells[ci]);
    if (!(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time) && open > 0 && close > 0)) continue;
    // A high or low is kept only when it is a number that brackets the bar's open and close.
    const high = hi >= 0 && cells[hi]?.trim() ? Number(cells[hi]) : NaN;
    const low = li >= 0 && cells[li]?.trim() ? Number(cells[li]) : NaN;
    const range = Number.isFinite(high) && Number.isFinite(low) && low > 0 && high >= Math.max(open, close) && low <= Math.min(open, close);
    out.set(time, range ? { open, close, high, low } : { open, close });
  }
  return out;
}

/**
 * The price at a clock time from 5-minute bars (0.92): the nearest edge of the bar the time falls in. A bar
 * gives prices only at its edges, its open at the start and its close at the end, so a time in the first
 * half of the bar (0 to 2 minutes in) reads the open and one in the second half (3 or 4 minutes in) the
 * close. A time on an edge with no bar starting there (15:30, after the last bar) reads the close of the
 * bar that ends there. Until 0.92 it was always the open, up to 4 minutes 59 seconds before the time, and
 * 15:30 read nothing.
 */
export function priceAt(bars: IntradayBars, date: string, time: string): number | null {
  const [h, m] = time.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const total = h! * 60 + m!;
  const into = total % 5;
  const keyOf = (minutes: number): string => `${date} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const bar = bars.get(keyOf(total - into));
  if (bar) return into <= 2 ? bar.open : bar.close;
  // On an edge with no bar starting there: the bar that ends there.
  return into === 0 ? bars.get(keyOf(total - 5))?.close ?? null : null;
}

interface State {
  readonly bars: Readonly<Record<string, IntradayBars>>;
  readonly busy: boolean;
  /** Symbol → error code, for the last attempt. */
  readonly errors: Readonly<Record<string, string>>;
  fetch(symbols: readonly string[]): Promise<void>;
}

/** Symbols being fetched now. A second request for one of them waits for the first rather than repeating it. */
const inFlight = new Set<string>();

/**
 * 0.64: a request made while another is running is no longer dropped (a stock
 * chosen while the indices were still loading used to show "At 15:15 —" until
 * Refresh), and each symbol's bars are stored as they arrive, so two requests
 * never overwrite each other's.
 */
export const useIntraday = create<State>((set) => ({
  bars: {},
  busy: false,
  errors: {},
  async fetch(symbols) {
    const todo = [...new Set(symbols)].filter((s) => !inFlight.has(s));
    if (todo.length === 0) return;
    for (const s of todo) inFlight.add(s);
    set({ busy: true });
    const done = (symbol: string, result: { bars: IntradayBars } | { error: string }): void => {
      inFlight.delete(symbol);
      set((st) => {
        const errors = { ...st.errors };
        if ('error' in result) errors[symbol] = result.error; else delete errors[symbol];
        return { bars: 'bars' in result ? { ...st.bars, [symbol]: result.bars } : st.bars, errors, busy: inFlight.size > 0 };
      });
    };
    for (const symbol of todo) {
      try {
        const response = await pricesFetch(`symbol=${encodeURIComponent(symbol)}&interval=5m`);
        const body = (await response.json().catch(() => ({}))) as { csv?: unknown; error?: unknown };
        if (!response.ok || typeof body.csv !== 'string') {
          done(symbol, { error: typeof body.error === 'string' ? body.error : response.status === 401 || response.status === 403 ? 'SIGN_IN_REQUIRED' : 'PROVIDER_UNAVAILABLE' });
          continue;
        }
        const parsed = parseIntradayCsv(body.csv);
        done(symbol, parsed.size === 0 ? { error: 'MALFORMED_RESPONSE' } : { bars: parsed });
      } catch {
        done(symbol, { error: 'PROVIDER_UNAVAILABLE' });
      }
    }
  },
}));

/** The day's open, high and low from its five-minute bars (0.64); null when the day has none. */
export function dayRange(bars: IntradayBars, date: string): { readonly open: number; readonly high: number; readonly low: number } | null {
  const keys = [...bars.keys()].filter((k) => k.startsWith(`${date} `)).sort();
  if (keys.length === 0) return null;
  let high = -Infinity; let low = Infinity;
  for (const k of keys) {
    const b = bars.get(k)!;
    high = Math.max(high, b.high ?? Math.max(b.open, b.close));
    low = Math.min(low, b.low ?? Math.min(b.open, b.close));
  }
  return { open: bars.get(keys[0]!)!.open, high, low };
}

// A new price source or token: the next look fetches again (0.73).
onPriceSourceChange(() => useIntraday.setState({ bars: {}, errors: {} }));
