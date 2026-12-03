/**
 * Five-minute prices for the market diary (0.57).
 *
 * In memory only, like every other price series here: storing someone's
 * market data is their choice, not a side effect. Yahoo keeps about 60 days
 * of five-minute bars, so an older day has no intraday price and says so.
 */
import { create } from 'zustand';

export interface IntradayBar {
  readonly open: number;
  readonly close: number;
}

/** Bars keyed `YYYY-MM-DD HH:MM`, the bar's start on the exchange's clock. */
export type IntradayBars = ReadonlyMap<string, IntradayBar>;

/** The CSV the route answers with, as bars. Rows that do not parse are skipped. */
export function parseIntradayCsv(csv: string): IntradayBars {
  const out = new Map<string, IntradayBar>();
  const lines = csv.split(/\r?\n/);
  const header = (lines[0] ?? '').split(',').map((h) => h.trim().toLowerCase());
  const [ti, oi, ci] = [header.indexOf('time'), header.indexOf('open'), header.indexOf('close')];
  if (ti < 0 || oi < 0 || ci < 0) return out;
  for (const line of lines.slice(1)) {
    const cells = line.split(',');
    const time = cells[ti]?.trim() ?? '';
    const open = Number(cells[oi]); const close = Number(cells[ci]);
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time) && open > 0 && close > 0) out.set(time, { open, close });
  }
  return out;
}

/**
 * The price at a clock time: the open of the five-minute bar that starts
 * then, or starts at the five minutes before it. Null when there is no such
 * bar (no session, or older than the provider keeps).
 */
export function priceAt(bars: IntradayBars, date: string, time: string): number | null {
  const [h, m] = time.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const minutes = h! * 60 + m! - ((h! * 60 + m!) % 5);
  const key = `${date} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return bars.get(key)?.open ?? null;
}

interface State {
  readonly bars: Readonly<Record<string, IntradayBars>>;
  readonly busy: boolean;
  /** Symbol → error code, for the last attempt. */
  readonly errors: Readonly<Record<string, string>>;
  fetch(symbols: readonly string[]): Promise<void>;
}

export const useIntraday = create<State>((set, get) => ({
  bars: {},
  busy: false,
  errors: {},
  async fetch(symbols) {
    set({ busy: true });
    const errors: Record<string, string> = {};
    const bars: Record<string, IntradayBars> = { ...get().bars };
    for (const symbol of symbols) {
      try {
        const response = await fetch(`/api/prices?symbol=${encodeURIComponent(symbol)}&interval=5m`);
        const body = (await response.json().catch(() => ({}))) as { csv?: unknown; error?: unknown };
        if (!response.ok || typeof body.csv !== 'string') {
          errors[symbol] = typeof body.error === 'string' ? body.error : response.status === 401 || response.status === 403 ? 'SIGN_IN_REQUIRED' : 'PROVIDER_UNAVAILABLE';
          continue;
        }
        const parsed = parseIntradayCsv(body.csv);
        if (parsed.size === 0) errors[symbol] = 'MALFORMED_RESPONSE';
        else bars[symbol] = parsed;
      } catch {
        errors[symbol] = 'PROVIDER_UNAVAILABLE';
      }
    }
    set({ bars, errors, busy: false });
  },
}));
