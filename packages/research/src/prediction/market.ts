/**
 * Does a sky signal predict share prices, across a whole market, on data it
 * has not seen?
 *
 * One instrument can always be found where a signal "worked": with eleven
 * signals and five hundred shares, chance alone supplies dozens. So the
 * question is asked of the market at once, and answered out of sample:
 *
 *  1. Each signal is a set of calendar days (Mercury retrograde, a waxing
 *     Moon …). On each instrument, the earlier part of its history — before
 *     one split date shared by every instrument — chooses the signal's
 *     direction: are returns on signal days higher or lower than on the
 *     rest? That choice is the prediction.
 *  2. The later part, never looked at in step 1, scores it. The edge on an
 *     instrument is the later difference (signal days minus other days, in
 *     mean daily log return) taken in the predicted direction: positive when
 *     the prediction held.
 *  3. The market's score is the mean edge over every instrument with enough
 *     signal and non-signal days on both sides of the split.
 *
 * ## Why a rotation test, not a count of instruments
 *
 * Shares move together. On a day the whole market falls, five hundred
 * "independent" results fall with it, and a binomial test over instruments
 * would call a coincidence of a few market days a discovery. The null here
 * keeps that dependence: the signal's calendar is rotated in time by a random
 * offset — the same offset for every instrument — and the whole procedure,
 * training included, is repeated. A rotated signal has the same length and
 * rhythm of runs and meets the same market days in the same cross-section,
 * but has no reason to line up with prices. The p-value is the share of
 * rotations that score at least as well as the real calendar.
 *
 * Several signals are corrected together (Holm for the family-wise error,
 * Benjamini–Hochberg for the false-discovery rate), as the single-series
 * study does.
 *
 * This measures whether an effect exists in past prices. It forecasts no
 * price, and a surviving signal is a finding to re-test on later data, not a
 * trading rule.
 */
import type { EphemerisProvider } from '@astro/engine';
import { evaluateSignal, dateRange } from '../signals/evaluate.js';
import type { SignalSpec } from '../signals/types.js';
import type { Series } from '../market/series.js';
import { holmBonferroni, benjaminiHochberg } from '../stats/multiple.js';
import { mulberry32 } from '../stats/tests.js';

/**
 * The signals the Signal study offers, one list for the page and the market
 * test, so a market verdict is about exactly what the page tests.
 */
export const STANDARD_SIGNALS: readonly SignalSpec[] = [
  { id: 'mercury-rx', kind: 'retrograde', body: 'mercury' },
  { id: 'venus-rx', kind: 'retrograde', body: 'venus' },
  { id: 'mars-rx', kind: 'retrograde', body: 'mars' },
  { id: 'jupiter-rx', kind: 'retrograde', body: 'jupiter' },
  { id: 'saturn-rx', kind: 'retrograde', body: 'saturn' },
  { id: 'new-moon', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 350, toDegrees: 10 },
  { id: 'full-moon', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 170, toDegrees: 190 },
  { id: 'waxing', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 0, toDegrees: 180 },
  { id: 'sun-saturn', kind: 'aspect-window', bodyA: 'sun', bodyB: 'saturn', aspect: 'conjunction', windowDays: 3 },
  { id: 'sun-jupiter', kind: 'aspect-window', bodyA: 'sun', bodyB: 'jupiter', aspect: 'conjunction', windowDays: 3 },
  { id: 'mars-saturn-sq', kind: 'aspect-window', bodyA: 'mars', bodyB: 'saturn', aspect: 'square', windowDays: 3 },
];

/** A signal as a calendar: day index → active. */
export interface SignalCalendar {
  readonly id: string;
  /** One flag per day of `MarketCalendar.days`. */
  readonly active: readonly boolean[];
}

export interface MarketCalendar {
  /** Every UTC day from the first bar of any series to the last. */
  readonly days: readonly string[];
  readonly index: ReadonlyMap<string, number>;
}

export function marketCalendar(series: readonly Series[]): MarketCalendar {
  if (series.length === 0) throw new RangeError('a market test needs at least one series');
  let first = series[0]!.firstDate;
  let last = series[0]!.lastDate;
  for (const s of series) {
    if (s.firstDate < first) first = s.firstDate;
    if (s.lastDate > last) last = s.lastDate;
  }
  const days = dateRange(first, last);
  return { days, index: new Map(days.map((d, i) => [d, i])) };
}

/** Each signal evaluated once on the shared calendar (the costly, astronomical part). */
export function signalCalendars(
  provider: EphemerisProvider,
  specs: readonly SignalSpec[],
  calendar: MarketCalendar,
): SignalCalendar[] {
  return specs.map((spec) => ({ id: spec.id, active: evaluateSignal(provider, spec, calendar.days).active }));
}

export interface MarketPredictionOptions {
  /** Days before this ISO date train; from it on they score. Default: 70% through the calendar. */
  readonly splitDate?: string;
  /** Rotations in the null. Default 500. */
  readonly rotations?: number;
  readonly seed?: number;
  readonly alpha?: number;
  /** Signal and non-signal days an instrument needs on each side of the split. Default 20. */
  readonly minimumDays?: number;
  /** A rotation closer to zero than this many days is skipped: it is nearly the real calendar. Default 60. */
  readonly minimumShiftDays?: number;
}

export interface InstrumentEdge {
  readonly symbol: string;
  /** Train-period difference, signal days minus others, mean daily log return. */
  readonly trainDifference: number;
  readonly testDifference: number;
  /** testDifference in the direction training chose. */
  readonly edge: number;
  readonly held: boolean;
}

export interface SignalVerdict {
  readonly signalId: string;
  readonly instruments: number;
  /** Share of calendar days the signal is active. */
  readonly activeShare: number;
  /** Mean out-of-sample edge, in basis points of log return per day. */
  readonly meanEdgeBp: number;
  /** Share of instruments where the trained direction held out of sample. */
  readonly heldShare: number;
  readonly pValue: number;
  readonly holm: number;
  readonly fdr: number;
  readonly survives: boolean;
  readonly perInstrument: readonly InstrumentEdge[];
}

export interface MarketPredictionResult {
  readonly splitDate: string;
  readonly firstDate: string;
  readonly lastDate: string;
  readonly instruments: number;
  readonly rotations: number;
  readonly seed: number;
  readonly alpha: number;
  readonly signals: readonly SignalVerdict[];
  /** Symbols left out, with why. */
  readonly skipped: readonly { readonly symbol: string; readonly reason: string }[];
}

interface Prepared {
  readonly symbol: string;
  /** Calendar index of each return's date. */
  readonly at: Int32Array;
  readonly value: Float64Array;
  /** First return index at or after the split. */
  readonly split: number;
}

function prepare(series: readonly Series[], calendar: MarketCalendar, splitIndex: number): { prepared: Prepared[]; skipped: { symbol: string; reason: string }[] } {
  const prepared: Prepared[] = [];
  const skipped: { symbol: string; reason: string }[] = [];
  for (const s of series) {
    const at: number[] = [];
    const value: number[] = [];
    for (let i = 1; i < s.bars.length; i++) {
      const a = s.bars[i - 1]!.close;
      const b = s.bars[i]!.close;
      if (!(a > 0) || !(b > 0)) continue;
      at.push(calendar.index.get(s.bars[i]!.date)!);
      value.push(Math.log(b / a));
    }
    const split = at.findIndex((x) => x >= splitIndex);
    if (split <= 0) { skipped.push({ symbol: s.symbol, reason: split === 0 ? 'no history before the split' : 'no history after the split' }); continue; }
    prepared.push({ symbol: s.symbol, at: Int32Array.from(at), value: Float64Array.from(value), split });
  }
  return { prepared, skipped };
}

/** Train and test differences for one instrument under a calendar rotated by `shift`. */
function differences(p: Prepared, active: readonly boolean[], shift: number, minimum: number): { train: number; test: number } | null {
  const n = active.length;
  let tOnS = 0, tOnN = 0, tOffS = 0, tOffN = 0, sOnS = 0, sOnN = 0, sOffS = 0, sOffN = 0;
  for (let i = 0; i < p.value.length; i++) {
    let k = p.at[i]! + shift; if (k >= n) k -= n;
    const on = active[k]!;
    const v = p.value[i]!;
    if (i < p.split) { if (on) { tOnS += v; tOnN++; } else { tOffS += v; tOffN++; } }
    else if (on) { sOnS += v; sOnN++; } else { sOffS += v; sOffN++; }
  }
  if (tOnN < minimum || tOffN < minimum || sOnN < minimum || sOffN < minimum) return null;
  return { train: tOnS / tOnN - tOffS / tOffN, test: sOnS / sOnN - sOffS / sOffN };
}

function score(prepared: readonly Prepared[], active: readonly boolean[], shift: number, minimum: number): { mean: number; edges: { p: Prepared; train: number; test: number; edge: number }[] } {
  const edges: { p: Prepared; train: number; test: number; edge: number }[] = [];
  for (const p of prepared) {
    const d = differences(p, active, shift, minimum);
    if (!d) continue;
    // A train difference of exactly zero predicts nothing; it scores zero.
    edges.push({ p, ...d, edge: Math.sign(d.train) * d.test });
  }
  const mean = edges.length === 0 ? Number.NaN : edges.reduce((a, e) => a + e.edge, 0) / edges.length;
  return { mean, edges };
}

export function runMarketPrediction(
  series: readonly Series[],
  calendar: MarketCalendar,
  signals: readonly SignalCalendar[],
  options: MarketPredictionOptions = {},
): MarketPredictionResult {
  const rotations = options.rotations ?? 500;
  const seed = options.seed ?? 20261224;
  const alpha = options.alpha ?? 0.05;
  const minimum = options.minimumDays ?? 20;
  const minShift = options.minimumShiftDays ?? 60;
  const n = calendar.days.length;
  if (n < 4 * minShift) throw new RangeError(`the calendar spans ${n} days; a rotation test needs at least ${4 * minShift}`);
  const splitDate = options.splitDate ?? calendar.days[Math.floor(n * 0.7)]!;
  const splitIndex = calendar.index.get(splitDate);
  if (splitIndex === undefined) throw new RangeError(`split date ${splitDate} lies outside ${calendar.days[0]} – ${calendar.days[n - 1]}`);
  for (const s of signals) {
    if (s.active.length !== n) throw new RangeError(`signal ${s.id} has ${s.active.length} days, the calendar ${n}`);
  }

  const { prepared, skipped } = prepare(series, calendar, splitIndex);
  // One set of offsets for every signal, so the signals are judged against the same null.
  const random = mulberry32(seed);
  const shifts = Array.from({ length: rotations }, () => minShift + Math.floor(random() * (n - 2 * minShift)));

  const raw = signals.map((s) => {
    const real = score(prepared, s.active, 0, minimum);
    let atLeast = 0;
    let counted = 0;
    for (const k of shifts) {
      const r = score(prepared, s.active, k, minimum).mean;
      if (!Number.isFinite(r)) continue;
      counted++;
      if (r >= real.mean) atLeast++;
    }
    const pValue = Number.isFinite(real.mean) && counted > 0 ? (1 + atLeast) / (1 + counted) : 1;
    const activeShare = s.active.reduce((a, x) => a + (x ? 1 : 0), 0) / n;
    return { s, real, pValue, activeShare };
  });

  const holm = holmBonferroni(raw.map((x) => x.pValue));
  const fdr = benjaminiHochberg(raw.map((x) => x.pValue));
  const verdicts: SignalVerdict[] = raw.map((x, i) => {
    const h = holm.find((a) => a.index === i)!.adjusted;
    const f = fdr.find((a) => a.index === i)!.adjusted;
    const edges = x.real.edges;
    return {
      signalId: x.s.id,
      instruments: edges.length,
      activeShare: x.activeShare,
      meanEdgeBp: Number.isFinite(x.real.mean) ? x.real.mean * 1e4 : Number.NaN,
      heldShare: edges.length === 0 ? Number.NaN : edges.filter((e) => e.edge > 0).length / edges.length,
      pValue: x.pValue,
      holm: h,
      fdr: f,
      survives: h <= alpha && x.real.mean > 0,
      perInstrument: edges.map((e) => ({ symbol: e.p.symbol, trainDifference: e.train, testDifference: e.test, edge: e.edge, held: e.edge > 0 })),
    };
  });

  return {
    splitDate,
    firstDate: calendar.days[0]!,
    lastDate: calendar.days[n - 1]!,
    instruments: prepared.length,
    rotations,
    seed,
    alpha,
    signals: verdicts,
    skipped,
  };
}
