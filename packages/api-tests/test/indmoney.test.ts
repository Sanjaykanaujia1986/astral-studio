/**
 * INDmoney (INDstocks) as a price source (0.73), on made-up answers: no real
 * token, no real prices. The token here is invented and only ever meets the
 * fake fetch below.
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useDatabaseForTests } from '../../../api/_lib.js';
import { resetSchemaCacheForTests } from '../../../api/_auth.js';
import * as auth from '../../../api/auth.js';
import * as prices from '../../../api/prices.js';
import * as ind from '../../../api/_indmoney.js';

const TOKEN = 'made-up-test-token-0123456789abcdef';
const IST = 19_800;
/** Seconds for a time on the IST clock. */
const ist = (iso: string): number => Date.parse(`${iso}Z`) / 1000 - IST;

describe('the token (0.73)', () => {
  it('is 20 to 8,192 printable characters without spaces, with a leading Bearer dropped', () => {
    expect(ind.cleanToken(`  ${TOKEN} `)).toBe(TOKEN);
    expect(ind.cleanToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(ind.cleanToken('short')).toBeNull();
    expect(ind.cleanToken(`${TOKEN} more`)).toBeNull();
    expect(ind.cleanToken(null)).toBeNull();
  });
});

describe('INDstocks codes (0.73)', () => {
  it('maps NSE and BSE shares from the equity list, preferring the EQ series and dropping -EQ', () => {
    const csv = [
      'EXCH,SEGMENT,SECURITY_ID,INSTRUMENT_NAME,TRADING_SYMBOL,SERIES',
      'NSE,E,9001,EQUITY,ACME-BE,BE',
      'NSE,E,1001,EQUITY,ACME-EQ,EQ',
      'BSE,E,500001,EQUITY,ACME,A',
      'NSE,D,7,FUTSTK,ACME,',
      'NSE,E,x,EQUITY,BAD,EQ',
    ].join('\n');
    const codes = ind.equityCodes(csv);
    expect(codes.get('ACME.NS')).toBe('NSE_1001');
    expect(codes.get('ACME.BO')).toBe('BSE_500001');
    expect(codes.has('BAD.NS')).toBe(false);
  });
  it('maps indices by name, NSE to NIDX_ and BSE to BIDX_', () => {
    const codes = ind.indexCodes('EXCH,SEGMENT,SECURITY_ID\nNSE,NIFTY 50,40000001\nBSE,SENSEX,40000006\n');
    expect(codes.get('NIFTY 50')).toBe('NIDX_40000001');
    expect(codes.get('SENSEX')).toBe('BIDX_40000006');
  });
});

describe('INDstocks candles as CSV (0.73)', () => {
  it('stamps intraday bars on the IST clock and drops one off the 09:15 grid', () => {
    const csv = ind.candlesToCsv([
      { ts: ist('2026-10-08T09:15:00'), o: 100, h: 101, l: 99, c: 100.5, v: 10 },
      { ts: ist('2026-10-08T13:36:00'), o: 1, h: 1, l: 1, c: 1, v: 1 },
      { ts: ist('2026-10-08T09:20:00'), o: 100.5, h: 102, l: 100, c: 101, v: 0 },
    ], { minutes: 5 }, Date.parse('2026-10-09T00:00:00Z'))!;
    expect(csv.split('\n')).toEqual([
      'time,open,high,low,close,volume',
      '2026-10-08 09:15,100,101,99,100.5,10',
      '2026-10-08 09:20,100.5,102,100,101,0',
    ]);
  });
  it('leaves out the closing-price bars from 15:30 to 15:59 IST, and keeps an evening Muhurat session (0.87)', () => {
    const bar = (t: string) => ({ ts: ist(`2026-11-08T${t}:00`), o: 100, h: 101, l: 99, c: 100.5, v: 10 });
    const csv = ind.candlesToCsv(['15:25', '15:30', '15:35', '15:55', '18:00'].map(bar), { minutes: 5 }, Date.parse('2026-11-09T00:00:00Z'))!;
    expect(csv.split('\n').slice(1).map((l) => l.slice(11, 16))).toEqual(['15:25', '18:00']);
  });
  it('dates daily bars by the IST day and leaves out today until 15:30 IST', () => {
    const bars = [
      { ts: Date.parse('2026-10-07T00:00:00Z') / 1000, o: 10, h: 11, l: 9, c: 10.5, v: 5 },
      { ts: Date.parse('2026-10-08T00:00:00Z') / 1000, o: 10.5, h: 12, l: 10, c: 11, v: 6 },
    ];
    const during = ind.candlesToCsv(bars, 'daily', Date.parse('2026-10-08T08:00:00Z'))!; // 13:30 IST
    expect(during.split('\n')).toEqual(['date,open,high,low,close,volume', '2026-10-07,10,11,9,10.5,5']);
    expect(ind.candlesToCsv(bars, 'daily', Date.parse('2026-10-08T10:30:00Z'))).toContain('2026-10-08,10.5,12,10,11,6');
    expect(ind.candlesToCsv([], 'daily', Date.now())).toBeNull();
  });
});

/*
 * The route, against an in-process Postgres so the admin gate is real.
 */
let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const schema = readFileSync(new URL('../../../db/schema.sql', import.meta.url), 'utf8')
    .replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', '');
  await pg.exec(schema);
  useDatabaseForTests({ query: async (text, params) => (await pg.query(text, params ? [...params] : [])).rows as Record<string, unknown>[] });
  resetSchemaCacheForTests();
  process.env.ADMIN_EMAILS = 'ind-admin@example.com';
});
afterAll(async () => {
  useDatabaseForTests(undefined);
  await pg.close();
});

const BIRTH = {
  date: { year: 1990, month: 1, day: 15 }, time: { hour: 9, minute: 30 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' }, place: { latitude: 19, longitude: 73, label: 'Testpur' },
};

async function signUp(email: string): Promise<string> {
  const res = await auth.POST(new Request('https://x.test/api/auth?action=register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'correct horse battery', name: 'Test Person', birth: BIRTH }),
  }));
  expect(res.status).toBe(201);
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

const get = (path: string, cookie: string, token?: string): Promise<Response> =>
  prices.GET(new Request(`https://x.test${path}`, { headers: { cookie, ...(token !== undefined ? { 'x-indmoney-token': token } : {}) } }));

interface Seen { readonly url: string; readonly authorization: string | null }

/** A fake INDstocks (and Yahoo) answering made-up bars; `accept` says whether the token is good. */
function fakeUpstreams(seen: Seen[], accept = true): void {
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    seen.push({ url, authorization: headers.get('authorization') });
    const u = new URL(url);
    if (u.hostname === 'api.indstocks.com') {
      if (!accept || headers.get('authorization') !== TOKEN) return new Response('{"message":"unauthorised"}', { status: 401 });
      if (u.pathname === '/user/profile') return new Response('{"data":{"name":"someone"}}', { status: 200 });
      if (u.pathname === '/market/instruments') {
        return new Response(u.searchParams.get('source') === 'index'
          ? 'EXCH,SEGMENT,SECURITY_ID\nNSE,NIFTY 50,40000001\n'
          : 'EXCH,SEGMENT,SECURITY_ID,INSTRUMENT_NAME,TRADING_SYMBOL,SERIES\nNSE,E,1001,EQUITY,ACME-EQ,EQ\n', { status: 200 });
      }
      const code = u.searchParams.get('scrip-codes')!;
      if (u.pathname === '/market/historical/5minute') {
        return Response.json({ data: { [code]: { candles: [{ ts: ist('2026-10-08T09:15:00'), o: 500, h: 501, l: 499, c: 500.5, v: 7 }] } } });
      }
      if (u.pathname === '/market/historical/1day') {
        // Bars in the newest year only, so the paging stops at the second year.
        const recent = Number(u.searchParams.get('start_time')) > Date.now() - 400 * 86_400_000;
        return Response.json({ data: { [code]: { candles: recent ? [{ ts: Date.parse('2026-10-07T00:00:00Z') / 1000, o: 50, h: 52, l: 49, c: 51, v: 9 }] : [] } } });
      }
      if (u.pathname === '/market/quotes/full') {
        return Response.json({ data: { NSE_1001: { live_price: 110, prev_close: 100, day_change_percentage: 10 } } });
      }
      return new Response('{}', { status: 404 });
    }
    if (u.pathname.includes('/spark')) return Response.json({ 'GC=F': { fulldayPrice: 2000, fulldayChange: 5, fulldayChangePercent: 0.25 } });
    // Yahoo's chart: one bar, so a fallback is easy to tell from INDmoney's.
    return new Response(JSON.stringify({ chart: { result: [{
      meta: { exchangeTimezoneName: 'Asia/Kolkata' }, timestamp: [ist('2026-10-08T09:15:00')],
      indicators: { quote: [{ open: [42], high: [42], low: [42], close: [42], volume: [1] }] },
    }], error: null } }), { status: 200 });
  });
}

describe('GET /api/prices&source=indmoney (0.73)', () => {
  let admin = '';
  beforeAll(async () => { admin = await signUp('ind-admin@example.com'); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.MARKET_DATA_PROVIDER; });

  it('checks a token with INDstocks and says only whether it works', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const ok = await get('/api/prices?check=indmoney', admin, TOKEN);
    expect(ok.status).toBe(200);
    const text = await ok.text();
    expect(JSON.parse(text)).toEqual({ ok: true });
    expect(text).not.toContain('someone');
    expect((await (await get('/api/prices?check=indmoney', admin, 'another-made-up-token-000000')).json())).toEqual({ error: 'TOKEN_REFUSED' });
    expect((await get('/api/prices?check=indmoney', admin, 'short')).status).toBe(422);
  });

  it('sends the token to INDstocks in the authorization header only, never in a URL or back in the answer', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?symbol=ACME.NS&interval=5m&source=indmoney', admin, TOKEN);
    const text = await res.text();
    const body = JSON.parse(text) as { provider: string; csv: string; fallback?: string };
    expect(body.provider).toBe('indmoney');
    expect(body.fallback).toBeUndefined();
    expect(body.csv).toContain('2026-10-08 09:15,500,501,499,500.5,7');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(text).not.toContain(TOKEN);
    const toInd = seen.filter((s) => s.url.startsWith('https://api.indstocks.com/'));
    expect(toInd.length).toBeGreaterThan(1);
    expect(toInd.every((s) => s.authorization === TOKEN && !s.url.includes(TOKEN))).toBe(true);
    expect(seen.filter((s) => !s.url.startsWith('https://api.indstocks.com/')).every((s) => s.authorization === null)).toBe(true);
    // Windows start at midnight IST: 5-minute windows are 7 days, starting 18:30 UTC.
    const starts = toInd.filter((s) => s.url.includes('/historical/')).map((s) => Number(new URL(s.url).searchParams.get('start_time')));
    expect(starts.every((ms) => new Date(ms).toISOString().endsWith('T18:30:00.000Z'))).toBe(true);
  }, 20_000);

  it('reads daily bars a year a call and stops at the first empty year', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const body = (await (await get('/api/prices?symbol=%5ENSEI&source=indmoney', admin, TOKEN)).json()) as { provider: string; csv: string };
    expect(body.provider).toBe('indmoney');
    expect(body.csv.split('\n')).toEqual(['date,open,high,low,close,volume', '2026-10-07,50,52,49,51,9']);
    expect(seen.filter((s) => s.url.includes('/historical/1day')).length).toBeLessThanOrEqual(4);
  }, 20_000);

  it('answers from Yahoo, and says why, for a symbol INDmoney does not carry, a refused token or none', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const gold = (await (await get('/api/prices?symbol=GC%3DF&interval=5m&source=indmoney', admin, TOKEN)).json()) as { provider: string; fallback: string; csv: string };
    expect(gold).toMatchObject({ provider: 'yahoo', fallback: 'NOT_ON_INDMONEY' });
    expect(gold.csv).toContain(',42,');
    const none = (await (await get('/api/prices?symbol=ACME.NS&interval=5m&source=indmoney', admin)).json()) as { provider: string; fallback: string };
    expect(none).toMatchObject({ provider: 'yahoo', fallback: 'TOKEN_MISSING' });
    vi.unstubAllGlobals();
    fakeUpstreams(seen, false);
    const refused = (await (await get('/api/prices?symbol=ACME.NS&source=indmoney', admin, TOKEN)).json()) as { provider: string; fallback: string };
    expect(refused).toMatchObject({ provider: 'yahoo', fallback: 'TOKEN_REFUSED' });
  }, 20_000);

  it('gives quotes from INDmoney and the rest from Yahoo', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const body = (await (await get('/api/prices?quotes=ACME.NS,GC%3DF&source=indmoney', admin, TOKEN)).json()) as { quotes: unknown };
    expect(body.quotes).toEqual({
      'ACME.NS': { price: 110, change: 10, changePct: 10 },
      'GC=F': { price: 2000, change: 5, changePct: 0.25 },
    });
  }, 20_000);

  it('leaves a Yahoo request exactly as before: no INDstocks call, cached as before', async () => {
    const seen: Seen[] = [];
    fakeUpstreams(seen);
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?symbol=ACME.NS&interval=5m', admin, TOKEN);
    expect(((await res.json()) as { provider: string }).provider).toBe('yahoo');
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    expect(seen.some((s) => s.url.includes('indstocks'))).toBe(false);
  });
});
