/**
 * INDmoney's INDstocks API, for /api/prices (0.73).
 *
 * The reader chooses Yahoo or INDmoney in the app and pastes their own
 * INDstocks access token. The token lives in their browser only; it reaches
 * this function in the `x-indmoney-token` request header (never the URL, which
 * logs and caches keep), is sent on to api.indstocks.com and nowhere else, and
 * is never stored, logged or sent back. A redirect would carry it to another
 * address, so redirects are refused.
 *
 * Why through this function and not from the page: INDstocks' Cloudflare
 * refuses the browser's CORS preflight (403 on OPTIONS, checked 4 Dec 2026),
 * and the app's CSP is `connect-src 'self'` in any case.
 *
 * What INDstocks gives, as found by the market-lab and trader-india tools on
 * this account (Nov 2026; partly undocumented):
 * - `/market/historical/{1day|60minute|5minute}?scrip-codes=&start_time=&end_time=`
 *   (milliseconds), at most 365, 15 and 7 days a call, `{data: {code: {candles:
 *   [{ts, o, h, l, c, v}]}}}` with `ts` in seconds at the bar's start, rupees.
 *   A window that starts inside a session gets a stray bar at its start time,
 *   so windows start at midnight IST and off-grid bars are dropped.
 * - `/market/quotes/full?scrip-codes=` gives `live_price`, `prev_close`,
 *   `day_change_percentage`.
 * - Codes: `NSE_<id>` / `BSE_<id>` for shares from `/market/instruments?source=equity`,
 *   `NIDX_<id>` / `BIDX_<id>` for indices from `?source=index`.
 * - 5 calls a second; 429 past that. Every token ends at 07:00 IST.
 */

const BASE = 'https://api.indstocks.com';
const UA = 'astral-studio (+https://astro-beta-khaki.vercel.app)';
const DAY_MS = 86_400_000;
const IST_MS = 19_800_000;

/** What went wrong, as the codes the page shows. */
export type IndmoneyProblem = 'TOKEN_MISSING' | 'TOKEN_REFUSED' | 'NOT_ON_INDMONEY' | 'INDMONEY_UNAVAILABLE';

export class IndmoneyError extends Error {
  constructor(readonly problem: IndmoneyProblem) {
    super(problem);
  }
}

/**
 * The pasted text as a token, or null: 20 to 8,192 printable characters with
 * no spaces, a leading "Bearer " dropped (INDstocks wants the bare token).
 */
export function cleanToken(raw: string | null | undefined): string | null {
  let t = (raw ?? '').trim();
  if (/^bearer\s+/i.test(t)) t = t.replace(/^bearer\s+/i, '').trim();
  if (t.length < 20 || t.length > 8192 || !/^[\x21-\x7e]+$/.test(t)) return null;
  return t;
}

/** Yahoo's index symbols and INDstocks' names for them (checked against Yahoo's levels on 28 Nov 2026). */
export const INDEX_NAMES: Readonly<Record<string, string>> = {
  '^NSEI': 'NIFTY 50', '^NSEBANK': 'BANK NIFTY', '^BSESN': 'SENSEX', '^INDIAVIX': 'INDIA VIX',
  '^CNXIT': 'NIFTY IT', '^CNXAUTO': 'NIFTY AUTO', '^CNXPHARMA': 'NIFTY PHARMA', '^CNXFMCG': 'NIFTY FMCG',
  '^CNXMETAL': 'NIFTY METAL', '^CNXREALTY': 'NIFTY REALTY', '^CNXENERGY': 'NIFTY ENERGY',
  '^CNXPSUBANK': 'NIFTY PSU BANK', '^CNXMEDIA': 'NIFTY MEDIA', '^CNXINFRA': 'NIFTY INFRA',
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/* At most four calls a second from one instance, below INDstocks' five. */
let nextSlot = 0;
async function slot(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 250;
  if (at > now) await sleep(at - now);
}

class BadCodes extends Error {}

async function call(path: string, params: Record<string, string>, token: string, raw: true): Promise<string>;
async function call(path: string, params: Record<string, string>, token: string, raw?: false): Promise<unknown>;
async function call(path: string, params: Record<string, string>, token: string, raw = false): Promise<unknown> {
  const url = `${BASE}${path}?${new URLSearchParams(params).toString().replace(/%2C/g, ',')}`;
  for (let attempt = 0; ; attempt++) {
    await slot();
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(raw ? 20_000 : 12_000),
        headers: { authorization: token, accept: raw ? 'text/csv, */*' : 'application/json', 'user-agent': UA },
      });
    } catch {
      throw new IndmoneyError('INDMONEY_UNAVAILABLE');
    }
    if (response.status === 429 && attempt < 2) { await sleep(1500 * (attempt + 1)); continue; }
    if (response.status === 401 || response.status === 403) throw new IndmoneyError('TOKEN_REFUSED');
    if (response.status === 400) throw new BadCodes();
    if (!response.ok) throw new IndmoneyError('INDMONEY_UNAVAILABLE');
    const text = await response.text();
    if (raw) return text;
    try { return JSON.parse(text) as unknown; } catch { throw new IndmoneyError('INDMONEY_UNAVAILABLE'); }
  }
}

/** Whether INDstocks accepts the token. Nothing it answers about the account is kept or returned. */
export async function checkToken(token: string): Promise<void> {
  try {
    await call('/user/profile', {}, token);
  } catch (cause) {
    if (cause instanceof BadCodes) throw new IndmoneyError('TOKEN_REFUSED');
    throw cause;
  }
}

// ------------------------------------------------------------------ symbols

/** One CSV line into cells; INDstocks' lists are unquoted today, a quoted cell is honoured anyway. */
function cells(line: string): string[] {
  if (!line.includes('"')) return line.split(',').map((c) => c.trim());
  const out: string[] = [];
  let cell = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cell.trim()); cell = ''; } else cell += c;
  }
  out.push(cell.trim());
  return out;
}

const SERIES_RANK: Readonly<Record<string, number>> = { EQ: 0, BE: 1, SM: 2, ST: 2, BZ: 3 };

/** `RELIANCE.NS` → `NSE_2885` from the equity list; the best series wins where a symbol has several. Exported for the tests. */
export function equityCodes(csv: string): Map<string, string> {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/);
  const head = cells(lines[0] ?? '').map((h) => h.toUpperCase());
  const at = (h: string): number => head.indexOf(h);
  const [ex, seg, id, sym, ser] = [at('EXCH'), at('SEGMENT'), at('SECURITY_ID'), at('TRADING_SYMBOL'), at('SERIES')];
  const out = new Map<string, string>();
  const rank = new Map<string, number>();
  if (ex < 0 || id < 0 || sym < 0) return out;
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const c = cells(line);
    const exch = (c[ex] ?? '').toUpperCase();
    if (exch !== 'NSE' && exch !== 'BSE') continue;
    const segment = (c[seg] ?? '').toUpperCase();
    if (seg >= 0 && segment !== 'E' && segment !== 'EQUITY') continue;
    const name = (c[sym] ?? '').toUpperCase().replace(/-EQ$/, '');
    const sid = c[id] ?? '';
    if (!name || !/^\d+$/.test(sid)) continue;
    const key = `${name}${exch === 'NSE' ? '.NS' : '.BO'}`;
    const r = SERIES_RANK[(c[ser] ?? '').toUpperCase()] ?? 9;
    if (r < (rank.get(key) ?? 99)) { out.set(key, `${exch}_${sid}`); rank.set(key, r); }
  }
  return out;
}

/** `NIFTY 50` → `NIDX_40000001` from the index list (EXCH, name under the SEGMENT heading, SECURITY_ID). Exported for the tests. */
export function indexCodes(csv: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of csv.replace(/^﻿/, '').split(/\r?\n/).slice(1)) {
    const c = cells(line);
    const exch = (c[0] ?? '').toUpperCase();
    if ((exch === 'NSE' || exch === 'BSE') && c[1] && /^\d+$/.test(c[2] ?? '')) {
      out.set(c[1].toUpperCase(), `${exch === 'NSE' ? 'NIDX' : 'BIDX'}_${c[2]}`);
    }
  }
  return out;
}

/* The lists change rarely; each is read once per IST day per instance. */
const lists: { day: string; index?: Map<string, string>; equity?: Map<string, string> } = { day: '' };
const istDay = (ms: number): string => new Date(ms + IST_MS).toISOString().slice(0, 10);

async function codeFor(symbol: string, token: string): Promise<string> {
  const s = symbol.toUpperCase();
  const today = istDay(Date.now());
  if (lists.day !== today) { lists.day = today; delete lists.index; delete lists.equity; }
  const read = async (source: 'index' | 'equity'): Promise<string> => {
    try { return await call('/market/instruments', { source }, token, true); } catch (cause) {
      if (cause instanceof BadCodes) throw new IndmoneyError('INDMONEY_UNAVAILABLE');
      throw cause;
    }
  };
  let code: string | undefined;
  if (Object.hasOwn(INDEX_NAMES, s)) {
    lists.index ??= indexCodes(await read('index'));
    code = lists.index.get(INDEX_NAMES[s]!);
  } else if (/\.(NS|BO)$/.test(s)) {
    lists.equity ??= equityCodes(await read('equity'));
    code = lists.equity.get(s);
  }
  if (!code) throw new IndmoneyError('NOT_ON_INDMONEY');
  return code;
}

// ------------------------------------------------------------------ candles

interface RawCandle { ts?: unknown; o?: unknown; h?: unknown; l?: unknown; c?: unknown; v?: unknown }
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function windowCandles(name: string, code: string, from: number, to: number, token: string): Promise<RawCandle[]> {
  try {
    const doc = await call(`/market/historical/${name}`, { 'scrip-codes': code, start_time: String(from), end_time: String(to) }, token) as
      { data?: Record<string, { candles?: RawCandle[] } | null> } | null;
    return doc?.data?.[code]?.candles ?? [];
  } catch (cause) {
    if (cause instanceof BadCodes) throw new IndmoneyError('NOT_ON_INDMONEY');
    throw cause;
  }
}

/** Midnight IST of the day `ms` falls on, in UTC milliseconds. */
const istMidnight = (ms: number): number => Math.floor((ms + IST_MS) / DAY_MS) * DAY_MS - IST_MS;

/**
 * Candles as `date,open,high,low,close,volume` (daily) or
 * `time,open,high,low,close,volume` (intraday, `YYYY-MM-DD HH:MM` IST), the
 * same CSV the Yahoo path gives. Exported for the tests.
 *
 * Daily: a bar dated today is dropped until 15:30 IST, as the Yahoo path
 * drops a session still trading. Intraday: a bar off the session's grid
 * (09:15 plus whole intervals) is dropped; the bar still forming is kept. A
 * bar starting from 15:30 to 15:59 IST is dropped too (0.87): the closing
 * price is set then and the post-close session trades only at it, so a 15:30
 * bar is a single price drawn as an extra candle after the 15:25 one. A
 * Muhurat session in the evening is kept.
 */
/** 15:30 IST, the close, and 16:00, the end of the post-close session, in minutes after midnight. */
const CLOSE_MIN = 15 * 60 + 30;
const POST_CLOSE_END_MIN = 16 * 60;

export function candlesToCsv(candles: readonly RawCandle[], kind: 'daily' | { minutes: number }, now: number): string | null {
  const rows = new Map<string, string>();
  const today = istDay(now);
  const closed = (now + IST_MS) % DAY_MS >= 15.5 * 3_600_000;
  for (const k of candles) {
    const ts = num(k.ts); const o = num(k.o); const c = num(k.c);
    if (ts === null || o === null || c === null || o <= 0 || c <= 0) continue;
    const ist = new Date(ts * 1000 + IST_MS).toISOString();
    const h = num(k.h); const l = num(k.l); const v = num(k.v);
    const tail = `${o},${h ?? ''},${l ?? ''},${c},${v !== null && v >= 0 ? v : ''}`;
    if (kind === 'daily') {
      const date = ist.slice(0, 10);
      if (date === today && !closed) continue;
      rows.set(date, `${date},${tail}`);
    } else {
      const minutes = Number(ist.slice(11, 13)) * 60 + Number(ist.slice(14, 16));
      if (ts % 60 !== 0 || minutes < 555 || (minutes - 555) % kind.minutes !== 0) continue;
      if (minutes >= CLOSE_MIN && minutes < POST_CLOSE_END_MIN) continue;
      const time = `${ist.slice(0, 10)} ${ist.slice(11, 16)}`;
      rows.set(time, `${time},${tail}`);
    }
  }
  if (rows.size === 0) return null;
  const head = kind === 'daily' ? 'date' : 'time';
  return [`${head},open,high,low,close,volume`, ...[...rows.keys()].sort().map((key) => rows.get(key)!)].join('\n');
}

/** Windows of `days` from `from` to `to`, each starting at midnight IST. */
function windows(from: number, to: number, days: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let a = istMidnight(from); a < to; a += days * DAY_MS) out.push([a, Math.min(a + days * DAY_MS, to)]);
  return out;
}

/** Runs the calls `width` at a time, in order. */
async function inBatches<T>(jobs: ReadonlyArray<() => Promise<T>>, width: number): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < jobs.length; i += width) out.push(...await Promise.all(jobs.slice(i, i + width).map((j) => j())));
  return out;
}

/** How far back each intraday interval goes from INDmoney, and the reason for the limit. */
export const INTRADAY_SPAN: Readonly<Record<'5m' | '1h', { readonly name: string; readonly window: number; readonly days: number; readonly minutes: number }>> = {
  // About Yahoo's reach for 5-minute bars (59 sessions): 12 calls.
  '5m': { name: '5minute', window: 7, days: 84, minutes: 5 },
  // Half a year in 12 calls; two years, as Yahoo gives, would take 49 and outlast the function.
  '1h': { name: '60minute', window: 15, days: 180, minutes: 60 },
};

export async function intradayCsv(symbol: string, interval: '5m' | '1h', token: string, now = Date.now()): Promise<string> {
  const spec = INTRADAY_SPAN[interval];
  const code = await codeFor(symbol, token);
  const parts = await inBatches(windows(now - spec.days * DAY_MS, now, spec.window).map(([a, b]) => () => windowCandles(spec.name, code, a, b, token)), 4);
  const csv = candlesToCsv(parts.flat(), { minutes: spec.minutes }, now);
  if (csv === null) throw new IndmoneyError('NOT_ON_INDMONEY');
  return csv;
}

/**
 * Every daily bar INDstocks has: a year a call, newest first, four at a time,
 * stopping at the first empty year once bars have been found (the listing),
 * and after 35 years at most.
 */
export async function dailyCsv(symbol: string, token: string, now = Date.now()): Promise<string> {
  const code = await codeFor(symbol, token);
  const all: RawCandle[] = [];
  const end = istMidnight(now) + DAY_MS;
  for (let year = 0; year < 35; year += 4) {
    const jobs = [0, 1, 2, 3].filter((k) => year + k < 35).map((k) => () => {
      const b = end - (year + k) * 365 * DAY_MS;
      return windowCandles('1day', code, b - 365 * DAY_MS, b, token);
    });
    const parts = await inBatches(jobs, 4);
    let ended = false;
    for (const p of parts) {
      if (p.length === 0 && (all.length > 0 || year > 0)) { ended = true; break; }
      all.push(...p);
    }
    if (ended || (year === 0 && all.length === 0)) break;
  }
  const csv = candlesToCsv(all, 'daily', now);
  if (csv === null) throw new IndmoneyError('NOT_ON_INDMONEY');
  return csv;
}

// ------------------------------------------------------------------ quotes

export interface IndQuote { readonly price: number; readonly change: number; readonly changePct: number }

/** Quotes for the symbols INDmoney has; the rest come back in `missing` for Yahoo to answer. */
export async function quotes(symbols: readonly string[], token: string): Promise<{ quotes: Record<string, IndQuote>; missing: string[] }> {
  const codes = new Map<string, string>();
  const missing: string[] = [];
  for (const s of symbols) {
    try { codes.set(await codeFor(s, token), s); } catch (cause) {
      if (cause instanceof IndmoneyError && cause.problem === 'NOT_ON_INDMONEY') missing.push(s); else throw cause;
    }
  }
  const out: Record<string, IndQuote> = {};
  if (codes.size > 0) {
    let doc: { data?: Record<string, { live_price?: unknown; prev_close?: unknown; day_change_percentage?: unknown } | null> } | null;
    try {
      doc = await call('/market/quotes/full', { 'scrip-codes': [...codes.keys()].join(',') }, token) as typeof doc;
    } catch (cause) {
      if (cause instanceof BadCodes) throw new IndmoneyError('INDMONEY_UNAVAILABLE');
      throw cause;
    }
    for (const [code, symbol] of codes) {
      const q = doc?.data?.[code];
      const price = num(q?.live_price); const prev = num(q?.prev_close);
      if (price === null || price <= 0 || prev === null || prev <= 0) { missing.push(symbol); continue; }
      const pct = num(q?.day_change_percentage);
      out[symbol] = { price, change: price - prev, changePct: pct ?? ((price - prev) / prev) * 100 };
    }
  }
  return { quotes: out, missing };
}
