import { describe, it, expect } from 'vitest';
import { runBacktest, runBacktestParts, backtestRotation, maxDrawdown } from '../src/backtest/engine.js';
import type { ReturnPoint } from '../src/market/series.js';

/** Synthetic return points at one-day spacing. */
function points(logReturns: readonly number[]): ReturnPoint[] {
  return logReturns.map((logReturn, i) => ({
    date: new Date(Date.UTC(2024, 0, 2 + i)).toISOString().slice(0, 10),
    logReturn,
    gapDays: 1,
  }));
}

const FREE = { periodsPerYear: 252, costBasisPoints: 0 } as const;

describe('backtest timing', () => {
  it('earns the NEXT bar return, not the current one', () => {
    /*
     * The single most common way a backtest comes out wonderful and is
     * worthless. Here the signal fires on the bar BEFORE each +10% move, so a
     * correctly lagged strategy captures both moves. If the engine used the
     * same bar's return it would capture nothing, because the signal bars
     * themselves are flat.
     */
    const returns = points([0, 0.1, 0, 0.1, 0]);
    const active = [true, false, true, false, false];
    const result = runBacktest(returns, active, FREE);
    expect(result.totalLogReturn).toBeCloseTo(0.2, 12);
  });

  it('cannot see the future: shifting the signal one bar later earns nothing', () => {
    // The mirror of the test above. Aligning the signal WITH the move rather
    // than before it must produce zero, which it only does if the lag is real.
    const returns = points([0, 0.1, 0, 0.1, 0]);
    const active = [false, true, false, true, false];
    expect(runBacktest(returns, active, FREE).totalLogReturn).toBeCloseTo(0, 12);
  });

  it('drops the final bar, because its signal has no return to earn', () => {
    const returns = points([0.01, 0.01, 0.01, 0.01]);
    expect(runBacktest(returns, [true, true, true, true], FREE).bars).toBe(3);
  });

  it('holds a signal known in advance on its own bar when asked (0.85)', () => {
    // A planet's position is known before the day starts, so the Signal study
    // trades the very days it compared; the lag of one bar is the default only.
    const returns = points([0, 0.1, 0, 0.1, 0]);
    const sameDay = runBacktest(returns, [false, true, false, true, false], { ...FREE, signalLag: 0 });
    expect(sameDay.totalLogReturn).toBeCloseTo(0.2, 12);
    expect(sameDay.bars).toBe(5);
    // The default still waits a bar, so the same mask earns nothing.
    expect(runBacktest(returns, [false, true, false, true, false], FREE).totalLogReturn).toBeCloseTo(0, 12);
  });
});

describe('costs', () => {
  it('charges on every position change', () => {
    // Flat → long → flat → long → flat is four changes at 10bp each.
    const returns = points([0, 0, 0, 0, 0, 0]);
    const active = [true, false, true, false, false, false];
    const result = runBacktest(returns, active, { periodsPerYear: 252, costBasisPoints: 10 });
    expect(result.costPaidLogReturn).toBeCloseTo(4 * 0.001, 12);
    // With flat returns, the whole loss is cost.
    expect(result.totalLogReturn).toBeCloseTo(-4 * 0.001, 12);
  });

  it('charges double for a long-to-short reversal', () => {
    const returns = points([0, 0, 0]);
    const active = [true, false, false];
    const result = runBacktest(returns, active, {
      periodsPerYear: 252, costBasisPoints: 10, inactivePosition: -1,
    });
    // Flat→long is 1 unit, long→short is 2 units, and closing the short after the last bar 1 more (0.97).
    expect(result.costPaidLogReturn).toBeCloseTo(4 * 0.001, 12);
  });

  it('applies a default cost rather than letting a caller forget', () => {
    const returns = points([0, 0, 0]);
    const result = runBacktest(returns, [true, false, false], { periodsPerYear: 252 });
    expect(result.costPaidLogReturn).toBeGreaterThan(0);
  });
});

describe('performance statistics', () => {
  it('annualises with the periods actually supplied', () => {
    /*
     * A weekly series annualised at 252 would overstate volatility by √(252/52)
     * ≈ 2.2×. Asserting both directions catches a hard-coded constant.
     */
    const returns = points(Array.from({ length: 100 }, (_, i) => (i % 2 ? 0.01 : -0.005)));
    const active = new Array<boolean>(100).fill(true);
    const daily = runBacktest(returns, active, { periodsPerYear: 252, costBasisPoints: 0 });
    const weekly = runBacktest(returns, active, { periodsPerYear: 52, costBasisPoints: 0 });
    expect(daily.annualisedVolatility / weekly.annualisedVolatility)
      .toBeCloseTo(Math.sqrt(252 / 52), 10);
    // The Sharpe ratio scales the same way, so the two disagree markedly.
    expect(daily.sharpe / weekly.sharpe).toBeCloseTo(Math.sqrt(252 / 52), 10);
  });

  it('refuses to annualise without a measured period', () => {
    expect(() => runBacktest(points([0.1, 0.1]), [true, true], { periodsPerYear: 0 }))
      .toThrow(/periodsPerYear/);
  });

  it('reports buy-and-hold alongside, so a rising market is visible', () => {
    /*
     * A rule that is long 80% of the time in a market that rose throughout will
     * show a handsome return while having done nothing. Reporting the benchmark
     * next to it is what makes that legible.
     */
    const returns = points(new Array<number>(100).fill(0.002));
    const active = Array.from({ length: 100 }, (_, i) => i % 5 !== 0);
    const result = runBacktest(returns, active, FREE);
    expect(result.buyAndHold.totalLogReturn).toBeGreaterThan(result.totalLogReturn);
  });

  it('reports exposure and turnover', () => {
    const returns = points(new Array<number>(101).fill(0));
    // Active in blocks of 10, so 10 position changes over 100 usable bars.
    const active = Array.from({ length: 101 }, (_, i) => Math.floor(i / 10) % 2 === 0);
    const result = runBacktest(returns, active, FREE);
    expect(result.exposure).toBeCloseTo(0.5, 1);
    expect(result.turnover).toBeGreaterThan(0);
  });

  it('gives a flat strategy zero Sharpe rather than dividing by zero', () => {
    const result = runBacktest(points([0, 0, 0, 0]), [false, false, false, false], FREE);
    expect(result.sharpe).toBe(0);
    expect(Number.isFinite(result.sharpe)).toBe(true);
  });
});

describe('maxDrawdown', () => {
  it('measures peak to trough as a simple fraction', () => {
    // Log equity rising to log(2), falling to log(1), recovering.
    const curve = [0, Math.log(2), Math.log(1), Math.log(1.5)];
    // From 2 down to 1 is a 50% drawdown.
    expect(maxDrawdown(curve)).toBeCloseTo(0.5, 12);
  });

  it('is zero for a curve that never falls', () => {
    expect(maxDrawdown([0, 0.1, 0.2, 0.3])).toBeCloseTo(0, 12);
  });

  it('finds the worst fall, not the last one', () => {
    const curve = [0, Math.log(2), Math.log(1), Math.log(3), Math.log(2.5)];
    expect(maxDrawdown(curve)).toBeCloseTo(0.5, 12);
  });

  it('handles a curve that only falls', () => {
    expect(maxDrawdown([0, Math.log(0.5)])).toBeCloseTo(0.5, 12);
  });
});

describe('drawdown from the start (0.96)', () => {
  it('counts a fall that begins on the first bar', () => {
    const result = runBacktest(points([-0.1, 0.05]), [true, true], { ...FREE, signalLag: 0 });
    expect(result.maxDrawdown).toBeCloseTo(-Math.expm1(-0.1), 12);
    expect(result.buyAndHold.maxDrawdown).toBeCloseTo(-Math.expm1(-0.1), 12);
  });
});

describe('input validation', () => {
  it('rejects mismatched lengths', () => {
    expect(() => runBacktest(points([0.1, 0.2]), [true], FREE)).toThrow(/matching lengths/);
  });

  it('rejects a series too short to trade', () => {
    expect(() => runBacktest(points([0.1]), [true], FREE)).toThrow(/at least two bars/);
  });
});

describe('backtest fixes (0.97)', () => {
  /** Weekday return points from `from`, so the dates carry real weekend gaps. */
  function weekdays(from: string, count: number, r: (i: number) => number): ReturnPoint[] {
    const out: ReturnPoint[] = [];
    let t = Date.parse(`${from}T00:00:00Z`);
    let previous = t - 86_400_000;
    while (out.length < count) {
      const w = new Date(t).getUTCDay();
      if (w !== 0 && w !== 6) {
        out.push({ date: new Date(t).toISOString().slice(0, 10), logReturn: r(out.length), gapDays: Math.round((t - previous) / 86_400_000) });
        previous = t;
      }
      t += 86_400_000;
    }
    return out;
  }

  it('charges the cost per side, getting in and out, for buy-and-hold too', () => {
    const returns = points([0, 0, 0]);
    const result = runBacktest(returns, [true, true, true], { periodsPerYear: 252, costBasisPoints: 10, signalLag: 0 });
    expect(result.costPaidLogReturn).toBeCloseTo(0.002, 12);
    expect(result.buyAndHold.costPaidLogReturn).toBeCloseTo(0.002, 12);
    expect(result.buyAndHold.totalLogReturn).toBeCloseTo(-0.002, 12);
    expect(result.turnover).toBeCloseTo(2 / (3 / 252), 9);
  });

  it('shows the result before costs', () => {
    const returns = points([0.01, -0.02, 0.03, 0]);
    const result = runBacktest(returns, [true, false, true, false], { periodsPerYear: 252, costBasisPoints: 25, signalLag: 0 });
    expect(result.beforeCosts.totalLogReturn).toBeCloseTo(result.totalLogReturn + result.costPaidLogReturn, 12);
    expect(result.beforeCosts.totalLogReturn).toBeCloseTo(0.04, 12);
  });

  it('annualises by calendar time when no period is given, so buy-and-hold reads as compound growth', () => {
    const returns = weekdays('2021-01-04', 520, (i) => (i % 3 ? 0.002 : -0.001));
    const result = runBacktest(returns, new Array<boolean>(520).fill(true), { costBasisPoints: 0, signalLag: 0 });
    const days = (Date.parse(`${returns.at(-1)!.date}T00:00:00Z`) - Date.parse('2021-01-03T00:00:00Z')) / 86_400_000;
    expect(result.years).toBeCloseTo(days / 365.25, 12);
    const total = returns.reduce((s, p) => s + p.logReturn, 0);
    expect(result.buyAndHold.annualisedReturn).toBeCloseTo(Math.expm1(total / result.years), 12);
    expect(result.periodsPerYear).toBeGreaterThan(255);
    expect(result.periodsPerYear).toBeLessThan(265);
  });

  it('earns a short the negative of the simple return', () => {
    const result = runBacktest(points([Math.log(1.1), Math.log(0.8)]), [false, false], { periodsPerYear: 252, costBasisPoints: 0, inactivePosition: -1, signalLag: 0 });
    // Down 10%, then up 20%: 0.9 × 1.2.
    expect(result.totalLogReturn).toBeCloseTo(Math.log(0.9 * 1.2), 12);
  });

  it('reports the training and held-back parts on their own, split where the study splits', () => {
    const returns = weekdays('2020-01-01', 400, (i) => Math.sin(i) * 0.01);
    const active = returns.map((_, i) => i % 7 < 3);
    const parts = runBacktestParts(returns, active, { costBasisPoints: 10, signalLag: 0 }, 0.3);
    expect(parts.training!.bars).toBe(Math.floor(400 * 0.7));
    expect(parts.heldBack!.bars).toBe(400 - Math.floor(400 * 0.7));
    expect(parts.training!.lastDate < parts.heldBack!.firstDate).toBe(true);
    expect(parts.whole.bars).toBe(400);
    expect(runBacktestParts(returns, active, { costBasisPoints: 10, signalLag: 0 }).training).toBeUndefined();
  });

  it('ranks the result among the same signal slid to random starting points', () => {
    const returns = weekdays('2020-01-01', 600, (i) => (i % 10 < 2 ? 0.01 : -0.001));
    const lucky = returns.map((_, i) => i % 10 < 2);
    const options = { costBasisPoints: 10, signalLag: 0 } as const;
    const rank = backtestRotation(returns, lucky, options, { iterations: 500 });
    expect(rank.observed).toBeCloseTo(runBacktest(returns, lucky, options).totalLogReturn, 12);
    // Every 10th shift lines up again, so the share sits on its floor, not below it.
    expect(rank.share).toBeGreaterThanOrEqual(rank.floor * 0.5);
    expect(rank.share).toBeLessThan(0.2);
    const unlucky = returns.map((_, i) => i % 10 >= 5 && i % 10 < 7);
    expect(backtestRotation(returns, unlucky, options, { iterations: 500 }).share).toBeGreaterThan(0.5);
  });
});
