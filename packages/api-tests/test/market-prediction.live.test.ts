/**
 * The market prediction test on real prices. Opt-in: it downloads data.
 *
 *   MARKET_LIVE=1 npx vitest run test/market-prediction.live.test.ts
 *
 * Options (environment):
 *   MARKET_LIST      nifty50 (default), nifty100, nifty200 or nifty500 — NSE's
 *                    current members, plus NIFTY 50, NIFTY BANK and SENSEX
 *   MARKET_FROM      first date used, default 2000-01-01
 *   MARKET_SPLIT     first out-of-sample date, default 70% through the calendar
 *   MARKET_ROTATIONS null rotations, default 999
 *   MARKET_CACHE     where downloaded prices are kept (default: the system
 *                    temp folder). Never inside the repository: market data is
 *                    not committed.
 *   MARKET_REPORT    where the report goes (default: next to the cache)
 *
 * Prices come from Yahoo's daily chart endpoint, the provider the app itself
 * uses, through the app's own converter (yahooToCsv), so a bar here is the
 * bar the Price chart shows. A downloaded series is reused for a day.
 *
 * What it says, and what it cannot:
 *  - Each of the Signal study's eleven signals gets one verdict for the whole
 *    market: its mean out-of-sample edge, the share of instruments where it
 *    held, and a rotation p-value corrected across the eleven.
 *  - The members are today's. Shares that left the index (often after falling)
 *    are missing: survivorship bias. It inflates any long-only result, though
 *    not a signal-day versus other-day difference by much.
 *  - It is a test of the past. No result here is a forecast or advice.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { SwissEphWasmProvider } from '@astro/engine';
import {
  parseMarketCsv, makeSeries, screenBars, marketCalendar, signalCalendars, runMarketPrediction,
  STANDARD_SIGNALS, type Series, type MarketPredictionResult,
} from '@astro/research';
import { yahooToCsv, joinNseLists, NSE_LISTS } from '../../../api/prices.js';

const LIVE = process.env.MARKET_LIVE === '1';
const LIST = (process.env.MARKET_LIST ?? 'nifty50').toLowerCase();
const FROM = process.env.MARKET_FROM ?? '2000-01-01';
const ROTATIONS = Number(process.env.MARKET_ROTATIONS ?? 999);
const CACHE = process.env.MARKET_CACHE ?? join(tmpdir(), 'astral-studio-market-cache');
const REPORT = process.env.MARKET_REPORT ?? join(CACHE, 'reports');
const UA = 'astral-studio market test';
const INDICES = ['^NSEI', '^NSEBANK', '^BSESN'];

/** NSE's current members of the list, or null when NSE does not answer. */
async function members(): Promise<string[] | null> {
  const entry = NSE_LISTS[LIST];
  if (!entry) throw new Error(`MARKET_LIST must be one of ${Object.keys(NSE_LISTS).join(', ')}`);
  try {
    const res = await fetch(`https://archives.nseindia.com/content/indices/${entry.file}`, {
      signal: AbortSignal.timeout(15_000), headers: { accept: 'text/csv', 'user-agent': UA },
    });
    if (!res.ok) return null;
    return joinNseLists(await res.text(), null).map((s) => `${s.symbol}.NS`);
  } catch {
    return null;
  }
}

/** One symbol's daily bars from Yahoo, cached for a day. */
async function daily(symbol: string): Promise<Series | string> {
  const file = join(CACHE, `${symbol.replace(/[^A-Za-z0-9.^=-]/g, '_')}.csv`);
  let csv: string | null = null;
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 86_400_000) csv = readFileSync(file, 'utf8');
  if (!csv) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
      + `?period1=0&period2=${Math.floor(Date.now() / 1000)}&interval=1d`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', 'user-agent': UA } });
    if (!res.ok) return `HTTP ${res.status}`;
    csv = yahooToCsv(await res.text(), Date.now());
    if (!csv) return 'no bars';
    writeFileSync(file, csv);
  }
  const bars = screenBars(parseMarketCsv(csv).bars.filter((b) => b.date >= FROM)).bars;
  if (bars.length < 500) return `only ${bars.length} bars since ${FROM}`;
  return makeSeries(symbol, bars);
}

function report(result: MarketPredictionResult, universe: string, missing: readonly string[]): string {
  const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
  const p = (x: number) => (x < 0.001 ? '<0.001' : x.toFixed(3));
  const rows = [...result.signals].sort((a, b) => a.pValue - b.pValue).map((s) =>
    `| ${s.signalId} | ${pct(s.activeShare)} | ${s.instruments} | ${s.meanEdgeBp.toFixed(2)} | ${pct(s.heldShare)} | ${p(s.pValue)} | ${p(s.holm)} | ${p(s.fdr)} | ${s.survives ? 'yes' : 'no'} |`);
  const survivors = result.signals.filter((s) => s.survives).map((s) => s.signalId);
  return [
    '# Market prediction test',
    '',
    `Run ${new Date().toISOString()} · ${universe} · ${result.instruments} instruments · ${result.firstDate} to ${result.lastDate}`,
    `Trained before ${result.splitDate}, scored from it on · ${result.rotations} rotations · seed ${result.seed} · α ${result.alpha}`,
    '',
    survivors.length === 0
      ? '**No signal predicted returns across the market out of sample.** Every edge below is what rotating the signal’s calendar to random dates produces as often or more.'
      : `**Survived correction: ${survivors.join(', ')}.** Re-test on data after ${result.lastDate} before reading anything into it.`,
    '',
    '| Signal | Days active | Instruments | Edge (bp/day) | Held | p | Holm | FDR | Survives |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    'Edge: on each instrument, training chooses whether returns are higher or lower on signal days; the edge is the later, unseen difference in that direction (basis points of daily log return), averaged over instruments. Held: share of instruments where the chosen direction held. p: share of calendar rotations scoring at least as well (the same rotation for every instrument, so the market moving together is kept in the null).',
    '',
    'Members are today’s (survivorship bias). Past prices only; nothing here is a forecast or advice.',
    ...(missing.length ? ['', `Left out: ${missing.join('; ')}`] : []),
    ...(result.skipped.length ? ['', `Skipped: ${result.skipped.map((s) => `${s.symbol} (${s.reason})`).join('; ')}`] : []),
    '',
  ].join('\n');
}

let provider: SwissEphWasmProvider;
beforeAll(async () => { if (LIVE) { provider = new SwissEphWasmProvider(); await provider.init(); } }, 60_000);
afterAll(() => { if (LIVE) provider.close(); });

describe.skipIf(!LIVE)(`market prediction on real prices (${LIST})`, () => {
  it('tests every standard signal across the market, out of sample', async () => {
    mkdirSync(CACHE, { recursive: true });
    mkdirSync(REPORT, { recursive: true });
    const listed = await members();
    const symbols = [...INDICES, ...(listed ?? [])];
    const universe = listed ? `${NSE_LISTS[LIST]!.name} members (NSE, today) + 3 indices` : 'NSE list unavailable: the 3 indices only';

    const series: Series[] = [];
    const missing: string[] = [];
    // Four at a time, politely.
    for (let i = 0; i < symbols.length; i += 4) {
      const got = await Promise.all(symbols.slice(i, i + 4).map(async (s) => [s, await daily(s).catch((e: unknown) => String(e))] as const));
      for (const [s, r] of got) { if (typeof r === 'string') missing.push(`${s}: ${r}`); else series.push(r); }
    }
    expect(series.length, missing.join('\n')).toBeGreaterThanOrEqual(Math.ceil(symbols.length * 0.8));

    const calendar = marketCalendar(series);
    const signals = signalCalendars(provider, STANDARD_SIGNALS, calendar);
    const result = runMarketPrediction(series, calendar, signals, {
      rotations: ROTATIONS, ...(process.env.MARKET_SPLIT ? { splitDate: process.env.MARKET_SPLIT } : {}),
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const md = join(REPORT, `market-prediction-${LIST}-${stamp}.md`);
    writeFileSync(md, report(result, universe, missing));
    writeFileSync(join(REPORT, `market-prediction-${LIST}-${stamp}.json`), JSON.stringify({ universe, missing, result }, null, 1));
    process.stdout.write(`\nMARKET REPORT ${md}\n`);

    expect(result.signals).toHaveLength(STANDARD_SIGNALS.length);
    for (const s of result.signals) {
      expect(s.pValue).toBeGreaterThan(0);
      expect(s.pValue).toBeLessThanOrEqual(1);
    }
  }, 3_600_000);
});
