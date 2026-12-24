/**
 * The market prediction test, held to what it claims on markets built to a
 * known answer.
 *
 *  - Pure noise, with the strong common factor real shares have: nothing may
 *    survive. This is the test that matters most: a method that "finds"
 *    effects in noise would find them in real prices too.
 *  - An effect planted on one signal's days, on every share: it must be found,
 *    held out of sample, and ranked first.
 *  - An effect that is real before the split and reverses after it: training
 *    sees it, so the score must be negative and nothing may survive. This is
 *    the out-of-sample discipline doing its job.
 *
 * Synthetic prices only. The signals are the real ones, on the real sky.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { SwissEphWasmProvider } from '@astro/engine';
import { makeSeries, type Series } from '../src/market/series.js';
import { mulberry32 } from '../src/stats/tests.js';
import { runMarketPrediction, marketCalendar, signalCalendars, STANDARD_SIGNALS, type SignalCalendar, type MarketCalendar } from '../src/prediction/market.js';

const FIRST = '2006-01-02';
const LAST = '2024-12-31';
const SHARES = 30;
// Eleven signals corrected together need p below 0.05 / 11; with 399 rotations the floor is 1/400.
const ROTATIONS = 399;

let provider: SwissEphWasmProvider;
let calendar: MarketCalendar;
let signals: SignalCalendar[];
let tradingDays: string[];

/** Weekdays only, like an exchange without holidays. */
function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** Standard normal by Box–Muller. */
function gaussian(r: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/**
 * A market of correlated shares: each day's return is a beta on one market
 * return plus the share's own noise, and `extra(day, share)` on top.
 */
function market(seed: number, extra: (day: string, index: number) => number = () => 0): Series[] {
  const g = gaussian(mulberry32(seed));
  const marketMove = tradingDays.map(() => 0.011 * g());
  return Array.from({ length: SHARES }, (_, s) => {
    const beta = 0.6 + 0.8 * ((s * 7919) % 100) / 100;
    // Some shares list late, as real ones do.
    const start = s % 5 === 0 ? 800 : 0;
    let close = 100;
    const bars = [{ date: tradingDays[start]!, close }];
    for (let i = start + 1; i < tradingDays.length; i++) {
      const day = tradingDays[i]!;
      close *= Math.exp(beta * marketMove[i]! + 0.016 * g() + extra(day, s));
      bars.push({ date: day, close });
    }
    return makeSeries(`SYN${s}`, bars);
  });
}

const activeOn = (id: string): ((day: string) => boolean) => {
  const s = signals.find((x) => x.id === id)!;
  return (day) => s.active[calendar.index.get(day)!]!;
};

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
  tradingDays = weekdays(FIRST, LAST);
  calendar = marketCalendar([makeSeries('CAL', [{ date: FIRST, close: 1 }, { date: LAST, close: 1 }])]);
  signals = signalCalendars(provider, STANDARD_SIGNALS, calendar);
}, 120_000);
afterAll(() => provider.close());

describe('the market prediction test', { timeout: 120_000 }, () => {
  it('finds nothing in correlated noise', () => {
    const result = runMarketPrediction(market(11), calendar, signals, { rotations: ROTATIONS });
    expect(result.instruments).toBe(SHARES);
    expect(result.signals.filter((s) => s.survives)).toEqual([]);
    // No pile-up of small p-values either: with eleven signals, one under 0.05 is chance, four is not.
    expect(result.signals.filter((s) => s.pValue < 0.05).length).toBeLessThanOrEqual(2);
  });

  it('finds an effect planted on one signal’s days, out of sample, and ranks it first', () => {
    const waxing = activeOn('waxing');
    const result = runMarketPrediction(market(12, (day) => (waxing(day) ? 0.0015 : 0)), calendar, signals, { rotations: ROTATIONS });
    const best = [...result.signals].sort((a, b) => a.pValue - b.pValue || b.meanEdgeBp - a.meanEdgeBp)[0]!;
    expect(best.signalId).toBe('waxing');
    const w = result.signals.find((s) => s.signalId === 'waxing')!;
    expect(w.survives).toBe(true);
    expect(w.pValue).toBeLessThanOrEqual(1 / (ROTATIONS + 1) + 1e-12);
    expect(w.heldShare).toBeGreaterThan(0.9);
    // 0.15% a day is 15 bp; the edge measures it (log returns, noise around it).
    expect(w.meanEdgeBp).toBeGreaterThan(8);
    expect(w.meanEdgeBp).toBeLessThan(22);
  });

  it('scores an effect that reverses after the split as a failure, not a find', () => {
    const rx = activeOn('mercury-rx');
    const split = calendar.days[Math.floor(calendar.days.length * 0.7)]!;
    const result = runMarketPrediction(
      market(13, (day) => (rx(day) ? (day < split ? 0.002 : -0.002) : 0)), calendar, signals, { rotations: ROTATIONS },
    );
    const m = result.signals.find((s) => s.signalId === 'mercury-rx')!;
    expect(m.meanEdgeBp).toBeLessThan(0);
    expect(m.heldShare).toBeLessThan(0.2);
    expect(m.survives).toBe(false);
  });

  it('gives the same answer for the same seed, and says which shares it left out', () => {
    const shares = market(14);
    const a = runMarketPrediction(shares, calendar, signals, { rotations: 49, seed: 5 });
    const b = runMarketPrediction(shares, calendar, signals, { rotations: 49, seed: 5 });
    expect(a.signals.map((s) => s.pValue)).toEqual(b.signals.map((s) => s.pValue));
    const late = makeSeries('LATE', [{ date: '2023-01-02', close: 10 }, { date: '2023-01-03', close: 11 }]);
    const c = runMarketPrediction([...shares, late], calendar, signals, { rotations: 9 });
    expect(c.skipped).toEqual([{ symbol: 'LATE', reason: 'no history before the split' }]);
  });

  it('refuses a split outside the data and a signal on another calendar', () => {
    const shares = market(15);
    expect(() => runMarketPrediction(shares, calendar, signals, { splitDate: '1990-01-01' })).toThrow(RangeError);
    expect(() => runMarketPrediction(shares, calendar, [{ id: 'short', active: [true, false] }])).toThrow(RangeError);
  });
});
