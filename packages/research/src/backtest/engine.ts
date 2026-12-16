/**
 * Backtesting a signal as a trading rule.
 *
 * ## Read this before reading any number this module produces
 *
 * A backtest is a description of what a rule would have done on data that has
 * already happened, chosen after seeing it. It is the most persuasive and least
 * reliable artefact in quantitative finance, and it becomes more persuasive as
 * it becomes less reliable: the more variants you try, the better the best one
 * looks and the less it means.
 *
 * This module therefore makes the unflattering facts hard to avoid. Costs are
 * charged on every position change and are not optional. The equity curve is
 * reported alongside buy-and-hold, because a rule that made money in a rising
 * market has not necessarily done anything. Turnover is reported, because a
 * strategy trading daily is making a far stronger claim than one trading twice
 * a year. `runBacktestParts` reports the training and held-back parts
 * separately (0.97), and `backtestRotation` ranks the result among the same
 * signal slid to random starting points, which is the comparison that says
 * whether the chosen days were any better than other days.
 *
 * ## Costs, annualising, shorts (0.97)
 *
 * The cost is per side: every unit of position change pays it, getting in on
 * the first bar and out after the last included, for buy-and-hold as well.
 * Annual figures use the calendar time the bars cover, not an assumed 252
 * bars a year: NSE data has about 245, so 252 overstated every annual figure.
 * A short earns the negative of the SIMPLE return, re-set each bar; the log of
 * that is log(2 − e^r), not −r, which overstated every short a little.
 *
 * ## Timing
 *
 * A position is taken at the close of the bar on which the signal is observed
 * and earns the NEXT bar's return. Using the same bar's return would be
 * look-ahead — trading on information not yet available — and it is the single
 * most common way a backtest comes out looking wonderful and is worthless. The
 * offset is applied here, once, so no caller can forget it.
 *
 * The one exception is a signal known before its bar starts. Where a planet
 * will stand on a day is known years ahead, so holding a position through
 * that day's return uses nothing that was not available at the previous
 * close. `signalLag: 0` says so explicitly (0.85); a caller has to ask for it.
 */
import type { ReturnPoint } from '../market/series.js';
import { mulberry32, rotationPValueFloor } from '../stats/tests.js';

export interface BacktestOptions {
  /**
   * Cost per side, in basis points of the amount traded (0.97: the code always
   * charged it per side; its description called it round-trip).
   *
   * Charged on |Δposition|, so getting in costs it once, getting out once more,
   * and a long-to-short switch twice. Defaults to 10bp.
   */
  readonly costBasisPoints?: number;
  /**
   * Bars per year, for annualising. Leave it out to measure it from the dates
   * the bars cover (0.97), which is what makes an annual figure the compound
   * annual growth. Do not assume 252.
   */
  readonly periodsPerYear?: number;
  /** Position when the signal is inactive. 0 = flat, −1 = short. */
  readonly inactivePosition?: 0 | -1;
  /**
   * Bars between the signal and the return it earns (0.85). 1, the default:
   * the signal seen on bar i earns bar i+1, as any signal made from prices
   * must. 0: the signal of bar i earns bar i itself, for a signal known before
   * the bar begins, such as a planet's position, which the ephemeris gives
   * years ahead. The Signal study compares each day's signal with that same
   * day's return, so its backtest uses 0 and trades the days it measured.
   */
  readonly signalLag?: 0 | 1;
}

export interface BacktestResult {
  readonly bars: number;
  /** The first and last return dates traded. */
  readonly firstDate: string;
  readonly lastDate: string;
  /** Calendar years the traded bars cover (from the close before the first). */
  readonly years: number;
  /** Bars per year used for annualising. */
  readonly periodsPerYear: number;
  /** Cumulative log return of the strategy, after costs. */
  readonly totalLogReturn: number;
  readonly totalReturn: number;
  readonly annualisedReturn: number;
  readonly annualisedVolatility: number;
  /** Excess return over volatility. Risk-free rate assumed zero — see notes. */
  readonly sharpe: number;
  readonly maxDrawdown: number;
  /** Share of bars spent in a non-zero position. */
  readonly exposure: number;
  /** Position changes per year. */
  readonly turnover: number;
  readonly costPaidLogReturn: number;
  /** The strategy before costs (0.97), so their share of the result is visible. */
  readonly beforeCosts: { readonly totalLogReturn: number; readonly annualisedReturn: number };
  /** Costs per year, as a simple fraction. */
  readonly costPerYear: number;
  /** The same series bought and held, for comparison: one entry, one exit. */
  readonly buyAndHold: {
    readonly totalLogReturn: number;
    readonly totalReturn: number;
    readonly annualisedReturn: number;
    readonly annualisedVolatility: number;
    readonly sharpe: number;
    readonly maxDrawdown: number;
    readonly costPaidLogReturn: number;
  };
  /** Cumulative log equity, one point per bar, for plotting. */
  readonly equityCurve: readonly number[];
}

const BASIS_POINT = 1e-4;

/**
 * Run a backtest.
 *
 * `active[i]` is the signal state observed on bar `i`; with the default lag of
 * one bar the position it implies earns `returns[i + 1]`. The final bar's
 * signal earns nothing, because there is no next bar — dropping it silently
 * would overstate the sample by one and, more importantly, hide that the
 * offset exists. With `signalLag: 0` the position of bar `i` earns
 * `returns[i]`, and every bar counts.
 */
export function runBacktest(
  returns: readonly ReturnPoint[],
  active: readonly boolean[],
  options: BacktestOptions,
): BacktestResult {
  if (returns.length !== active.length) {
    throw new RangeError(
      `backtest needs matching lengths, received ${returns.length} and ${active.length}`,
    );
  }
  if (returns.length < 2) throw new RangeError('backtest needs at least two bars');

  const cost = (options.costBasisPoints ?? 10) * BASIS_POINT;
  const inactive = options.inactivePosition ?? 0;
  const lag = options.signalLag ?? 1;
  const traded = returns.slice(lag);
  const years = calendarYears(traded);
  const periodsPerYear = options.periodsPerYear ?? (years > 0 ? traded.length / years : 0);
  if (!(periodsPerYear > 0)) {
    throw new RangeError('periodsPerYear must be positive; measure it from the series');
  }

  const strategyReturns: number[] = [];
  const holdReturns: number[] = [];
  const equityCurve: number[] = [];

  let equity = 0;
  let previousPosition = 0;
  let positionChanges = 0;
  let costPaid = 0;
  let barsInPosition = 0;

  for (let i = lag; i < returns.length; i++) {
    const position = active[i - lag] ? 1 : inactive;
    const change = Math.abs(position - previousPosition);
    if (change > 0) positionChanges += 1;

    // Cost is charged as a log return, consistent with everything else here.
    const barCost = change * cost;
    // The NEXT bar's return — see the timing note above.
    const barReturn = positionLogReturn(position, returns[i]!.logReturn) - barCost;

    costPaid += barCost;
    if (position !== 0) barsInPosition += 1;

    strategyReturns.push(barReturn);
    holdReturns.push(returns[i]!.logReturn);
    equity += barReturn;
    equityCurve.push(equity);

    previousPosition = position;
  }

  // Out after the last bar (0.97): an open position pays its exit like any other.
  const exitCost = Math.abs(previousPosition) * cost;
  if (exitCost > 0) {
    strategyReturns[strategyReturns.length - 1]! -= exitCost;
    equityCurve[equityCurve.length - 1]! -= exitCost;
    costPaid += exitCost;
    positionChanges += 1;
  }
  // Buy-and-hold pays one entry and one exit, so the two are compared alike.
  holdReturns[0]! -= cost;
  holdReturns[holdReturns.length - 1]! -= cost;

  const bars = strategyReturns.length;
  const gross = strategyReturns.reduce((sum, v) => sum + v, 0) + costPaid;

  return {
    bars,
    firstDate: traded[0]!.date,
    lastDate: traded[traded.length - 1]!.date,
    years,
    periodsPerYear,
    ...summarisePerformance(strategyReturns, periodsPerYear),
    // From the starting equity (0.96): a fall that begins on the first bar is a drawdown too.
    maxDrawdown: maxDrawdown([0, ...equityCurve]),
    exposure: barsInPosition / bars,
    turnover: positionChanges / (bars / periodsPerYear),
    costPaidLogReturn: costPaid,
    beforeCosts: { totalLogReturn: gross, annualisedReturn: Math.expm1((gross / bars) * periodsPerYear) },
    costPerYear: -Math.expm1(-(costPaid / bars) * periodsPerYear),
    buyAndHold: {
      ...summarisePerformance(holdReturns, periodsPerYear),
      maxDrawdown: maxDrawdown([0, ...cumulative(holdReturns)]),
      costPaidLogReturn: 2 * cost,
    },
    equityCurve,
  };
}

/**
 * A position's log return over a bar whose own log return is `r` (0.97).
 * Long: r. Short: the negative of the simple return, log(2 − e^r); a short
 * that loses everything stops at a loss of the whole stake.
 */
function positionLogReturn(position: number, r: number): number {
  if (position === 0) return 0;
  if (position > 0) return position * r;
  return Math.log(Math.max(1 - (-position) * Math.expm1(r), 1e-12));
}

/** Calendar years from the close before the first return to the last return's date. */
function calendarYears(returns: readonly ReturnPoint[]): number {
  if (returns.length === 0) return 0;
  const first = returns[0]!;
  const start = Date.parse(`${first.date}T00:00:00Z`) - Math.max(1, first.gapDays) * 86_400_000;
  const end = Date.parse(`${returns[returns.length - 1]!.date}T00:00:00Z`);
  const days = (end - start) / 86_400_000;
  return Number.isFinite(days) && days > 0 ? days / 365.25 : 0;
}

export interface BacktestParts {
  readonly whole: BacktestResult;
  /** Present when a held-back fraction is given and both parts have two bars or more. */
  readonly training?: BacktestResult;
  readonly heldBack?: BacktestResult;
}

/**
 * The whole series, and the training and held-back parts on their own (0.97),
 * split where the Signal study splits them, so a result chosen on the first
 * part is not quietly averaged with the part held back to check it.
 */
export function runBacktestParts(
  returns: readonly ReturnPoint[],
  active: readonly boolean[],
  options: BacktestOptions,
  heldBackFraction = 0,
): BacktestParts {
  const whole = runBacktest(returns, active, options);
  if (!(heldBackFraction > 0)) return { whole };
  const split = Math.floor(returns.length * (1 - heldBackFraction));
  const lag = options.signalLag ?? 1;
  if (split - lag < 2 || returns.length - split - lag < 2) return { whole };
  const part = (from: number, to: number) => runBacktest(returns.slice(from, to), active.slice(from, to), options);
  return { whole, training: part(0, split), heldBack: part(split, returns.length) };
}

export interface BacktestRotation {
  /** The strategy's total log return after costs. */
  readonly observed: number;
  readonly iterations: number;
  readonly seed: number;
  /** Slid versions that did at least as well. */
  readonly atLeastAsGood: number;
  /** (atLeastAsGood + 1) / (iterations + 1): the share, counting the real one. */
  readonly share: number;
  /** About the smallest share this signal can reach: its blocks over its bars. */
  readonly floor: number;
}

/**
 * Where the strategy ranks among the same signal slid along the returns to
 * random starting points (0.97).
 *
 * Buy-and-hold is in the market every day; a rule in it 5% of the days is not
 * comparable with it. A slid copy keeps the rule's exposure, its run lengths
 * and nearly its trades and costs, and loses only the alignment with the sky:
 * the same null the Signal study's rotation test uses, one-sided here because
 * a backtest asks whether the rule did better.
 */
export function backtestRotation(
  returns: readonly ReturnPoint[],
  active: readonly boolean[],
  options: BacktestOptions,
  settings: { readonly iterations?: number; readonly seed?: number } = {},
): BacktestRotation {
  const n = active.length;
  if (returns.length !== n || n < 3) throw new RangeError('backtestRotation needs matching lengths of three or more');
  const iterations = settings.iterations ?? 2000;
  const seed = settings.seed ?? 20260826;
  const cost = (options.costBasisPoints ?? 10) * BASIS_POINT;
  const inactive = options.inactivePosition ?? 0;
  const lag = options.signalLag ?? 1;
  const r = returns.map((p) => p.logReturn);
  const total = (offset: number): number => {
    let sum = 0;
    let previous = 0;
    for (let i = lag; i < n; i++) {
      const position = active[(i - lag + offset) % n] ? 1 : inactive;
      sum += positionLogReturn(position, r[i]!) - Math.abs(position - previous) * cost;
      previous = position;
    }
    return sum - Math.abs(previous) * cost;
  };
  const observed = total(0);
  const random = mulberry32(seed);
  let atLeastAsGood = 0;
  for (let k = 0; k < iterations; k++) {
    if (total(1 + Math.floor(random() * (n - 1))) >= observed) atLeastAsGood += 1;
  }
  return { observed, iterations, seed, atLeastAsGood, share: (atLeastAsGood + 1) / (iterations + 1), floor: rotationPValueFloor(active) };
}

function cumulative(values: readonly number[]): number[] {
  const out: number[] = [];
  let running = 0;
  for (const value of values) {
    running += value;
    out.push(running);
  }
  return out;
}

function summarisePerformance(
  values: readonly number[],
  periodsPerYear: number,
): {
  totalLogReturn: number;
  totalReturn: number;
  annualisedReturn: number;
  annualisedVolatility: number;
  sharpe: number;
} {
  const n = values.length;
  const total = values.reduce((sum, v) => sum + v, 0);
  const mean = total / n;
  const variance = n < 2
    ? 0
    : values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);

  const annualisedVolatility = sd * Math.sqrt(periodsPerYear);
  const annualisedLog = mean * periodsPerYear;

  return {
    totalLogReturn: total,
    totalReturn: Math.expm1(total),
    // Reported as the simple equivalent, which is what a reader compares
    // against a quoted return.
    annualisedReturn: Math.expm1(annualisedLog),
    annualisedVolatility,
    /*
     * Risk-free rate is taken as ZERO and this is not configurable, because a
     * configurable one invites quoting a Sharpe against whichever rate makes it
     * look best. Over a period when cash paid 4%, a "Sharpe" computed this way
     * flatters any long-biased strategy, and a reader comparing it with a
     * published figure is not comparing like with like.
     */
    sharpe: annualisedVolatility === 0 ? 0 : annualisedLog / annualisedVolatility,
  };
}

/**
 * Largest peak-to-trough fall in the log equity curve, as a simple fraction.
 *
 * Computed on log equity and converted at the end, so a 50% drawdown reads as
 * 0.5 rather than as a log quantity nobody has intuition for.
 */
export function maxDrawdown(logEquity: readonly number[]): number {
  let peak = Number.NEGATIVE_INFINITY;
  let worst = 0;
  for (const point of logEquity) {
    if (point > peak) peak = point;
    const drawdown = -Math.expm1(point - peak);
    if (drawdown > worst) worst = drawdown;
  }
  return worst;
}
