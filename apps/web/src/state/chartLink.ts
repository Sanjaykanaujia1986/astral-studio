/**
 * The Price chart and the Planet degrees chart, linked (0.74).
 *
 * The Price chart says which candles are in view (after each zoom or scroll,
 * once it settles); the Planet degrees chart, when it follows, draws the same
 * dates at a step fitting the candles. One way only: the planet chart has no
 * zoom of its own. In memory only: the link is about what is on screen now.
 */
import { create } from 'zustand';
import type { Candle, Timeframe } from './candles.js';

export interface ChartView {
  /** First and last day in view, `YYYY-MM-DD` on the exchange's clock. */
  readonly from: string;
  readonly to: string;
  readonly tf: Timeframe;
  /** What is drawn, for the note: `RELIANCE · 1D`. */
  readonly label: string;
}

interface State {
  readonly view: ChartView | null;
  publish(view: ChartView | null): void;
}

export const useChartLink = create<State>((set, get) => ({
  view: null,
  publish(view) {
    const now = get().view;
    if (now === view || (now && view && now.from === view.from && now.to === view.to && now.tf === view.tf && now.label === view.label)) return;
    set({ view });
  },
}));

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * The days the candles from index `a` to `b` (inclusive, clamped) cover. A
 * week's candle is dated by its first trading day and runs to Sunday; a
 * month's by its first day and runs to the month's end.
 */
export function daysInView(candles: readonly Candle[], tf: Timeframe, a: number, b: number): { from: string; to: string } | null {
  if (candles.length === 0) return null;
  const i = Math.min(candles.length - 1, Math.max(0, Math.floor(a)));
  const j = Math.min(candles.length - 1, Math.max(0, Math.ceil(b)));
  if (j < i) return null;
  const from = candles[i]!.time.slice(0, 10);
  const last = candles[j]!.time.slice(0, 10);
  let to = last;
  if (tf === '1W') {
    const day = new Date(`${last}T00:00:00Z`).getUTCDay();
    to = addDays(last, (7 - day) % 7);
  } else if (tf === '1M') {
    const d = new Date(`${last.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    d.setUTCDate(0);
    to = d.toISOString().slice(0, 10);
  }
  return { from, to };
}
