/**
 * The Yahoo adapter behind /api/prices, on synthetic chart JSON. No market
 * data is stored in this repository; these numbers are made up.
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useDatabaseForTests } from '../../../api/_lib.js';
import { resetSchemaCacheForTests } from '../../../api/_auth.js';
import * as auth from '../../../api/auth.js';
import * as prices from '../../../api/prices.js';

const at = (iso: string): number => Date.parse(iso) / 1000;

function chart(zone: string, stamps: number[], closes: (number | null)[], regular?: { start: number; end: number }, firstTradeDate?: number): string {
  return JSON.stringify({
    chart: {
      result: [{
        meta: { exchangeTimezoneName: zone, ...(regular ? { currentTradingPeriod: { regular } } : {}), ...(firstTradeDate !== undefined ? { firstTradeDate } : {}) },
        timestamp: stamps,
        indicators: { quote: [{ open: closes, high: closes, low: closes, close: closes, volume: closes.map(() => 1000) }] },
      }],
      error: null,
    },
  });
}

describe('yahooToCsv', () => {
  it('dates NSE bars in Asia/Kolkata: the 09:15 IST stamp is 03:45 UTC on the same day', () => {
    const csv = prices.yahooToCsv(chart('Asia/Kolkata', [at('2026-11-20T03:45:00Z'), at('2026-11-23T03:45:00Z')], [100, 101]), at('2026-11-24T12:00:00Z') * 1000)!;
    expect(csv.split('\n')).toEqual(['date,open,high,low,close,volume', '2026-11-20,100,100,100,100,1000', '2026-11-23,101,101,101,101,1000']);
  });
  it('dates COMEX bars in America/New_York across daylight saving, never a fixed offset', () => {
    // Midnight New York in July is 04:00 UTC; in January it is 05:00 UTC.
    const csv = prices.yahooToCsv(chart('America/New_York', [at('2026-07-10T04:00:00Z'), at('2026-01-09T05:00:00Z')], [10, 11]), Date.parse('2026-11-24T00:00:00Z'))!;
    expect(csv).toContain('2026-07-10,');
    expect(csv).toContain('2026-01-09,');
    expect(csv).not.toContain('2026-07-09');
  });
  it('drops the bar of a session that is still trading, keeps it once the session has closed', () => {
    const regular = { start: at('2026-11-25T03:45:00Z'), end: at('2026-11-25T10:00:00Z') };
    const body = chart('Asia/Kolkata', [at('2026-11-24T03:45:00Z'), at('2026-11-25T07:21:00Z')], [100, 102], regular);
    expect(prices.yahooToCsv(body, Date.parse('2026-11-25T07:30:00Z'))).not.toContain('2026-11-25');
    expect(prices.yahooToCsv(body, Date.parse('2026-11-25T11:00:00Z'))).toContain('2026-11-25,102');
  });
  it('skips a day with no close instead of filling it, and answers null for no data', () => {
    const csv = prices.yahooToCsv(chart('Asia/Kolkata', [at('2026-11-19T03:45:00Z'), at('2026-11-20T03:45:00Z')], [null, 100]), Date.now())!;
    expect(csv.split('\n')).toHaveLength(2);
    expect(prices.yahooToCsv('{"chart":{"result":null}}', Date.now())).toBeNull();
    expect(prices.yahooToCsv('not json', Date.now())).toBeNull();
  });
});

describe('yahooIntradayToCsv (0.57)', () => {
  it('stamps each five-minute bar with its start on the exchange clock, and its open is the price then', () => {
    const body = JSON.stringify({ chart: { result: [{
      meta: { exchangeTimezoneName: 'Asia/Kolkata' },
      // 15:15 and 15:20 IST on 8 Oct 2026; the middle row has no trade.
      timestamp: [at('2026-10-08T09:45:00Z'), at('2026-10-08T09:47:00Z'), at('2026-10-08T09:50:00Z')],
      indicators: { quote: [{ open: [1000.2171875, null, 999.4], high: [1000.2, null, 1000.5], low: [999.4, null, 999], close: [999.4, null, 999.8], volume: [0, null, 0] }] },
    }], error: null } });
    const csv = prices.yahooIntradayToCsv(body)!;
    expect(csv.split('\n')).toEqual([
      'time,open,high,low,close,volume',
      '2026-10-08 15:15,1000.2171875,1000.2,999.4,999.4,0',
      '2026-10-08 15:20,999.4,1000.5,999,999.8,0',
    ]);
    expect(prices.yahooIntradayToCsv('{"chart":{"result":null}}')).toBeNull();
  });
});

describe('yahooSparkToQuotes (0.60)', () => {
  it('reads the day change, works it out from the previous close when Yahoo omits it, and drops a symbol with no price', () => {
    const body = JSON.stringify({
      'AAA.NS': { fulldayPrice: 101, fulldayChange: 1, fulldayChangePercent: 1, close: [101], chartPreviousClose: 90 },
      'BBB.NS': { close: [null, 95], chartPreviousClose: 100 },
      'CCC.NS': { close: [null], chartPreviousClose: 100 },
    });
    expect(prices.yahooSparkToQuotes(body)).toEqual({
      'AAA.NS': { price: 101, change: 1, changePct: 1 },
      'BBB.NS': { price: 95, change: -5, changePct: -5 },
    });
    expect(prices.yahooSparkToQuotes('not json')).toBeNull();
  });
});

describe('yahooFirstTrade', () => {
  it('reads the first-trade day in the exchange zone, so a cut-short history can be told apart', () => {
    // 1995-07-10 09:15 IST is 03:45 UTC the same day; a fixed UTC reading of 1995-07-09T22:00Z would say the 9th.
    expect(prices.yahooFirstTrade(chart('Asia/Kolkata', [at('2026-11-13T03:45:00Z')], [100], undefined, at('1995-07-09T22:00:00Z')))).toBe('1995-07-10');
    expect(prices.yahooFirstTrade(chart('Asia/Kolkata', [at('2026-11-13T03:45:00Z')], [100]))).toBeNull();
    expect(prices.yahooFirstTrade('not json')).toBeNull();
  });
});

/*
 * The route itself, against an in-process Postgres so the admin gate is real.
 * Every account here is synthetic.
 */
let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  const schema = readFileSync(new URL('../../../db/schema.sql', import.meta.url), 'utf8')
    .replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', '');
  await pg.exec(schema);
  useDatabaseForTests({ query: async (text, params) => (await pg.query(text, params ? [...params] : [])).rows as Record<string, unknown>[] });
  resetSchemaCacheForTests();
  process.env.ADMIN_EMAILS = 'prices-admin@example.com,prices-intraday@example.com,prices-quotes@example.com';
});
afterAll(async () => {
  useDatabaseForTests(undefined);
  await pg.close();
});

const BIRTH = {
  date: { year: 1990, month: 1, day: 15 }, time: { hour: 9, minute: 30 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' }, place: { latitude: 19, longitude: 73, label: 'Testpur' },
};

/** A session cookie for a freshly registered synthetic account. */
async function signUp(email: string): Promise<string> {
  const res = await auth.POST(new Request('https://x.test/api/auth?action=register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'correct horse battery', name: 'Test Person', birth: BIRTH }),
  }));
  expect(res.status).toBe(201);
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

const get = (path: string, cookie?: string): Promise<Response> =>
  prices.GET(new Request(`https://x.test${path}`, cookie ? { headers: { cookie } } : {}));

describe('GET /api/prices with MARKET_DATA_PROVIDER=yahoo', () => {
  let admin = '';
  let customer = '';
  beforeAll(async () => {
    admin = await signUp('prices-admin@example.com');
    customer = await signUp('prices-customer@example.com');
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.MARKET_DATA_PROVIDER; });

  it('answers only an admin: signed out is 401, a customer 403, and the provider is never asked (0.45)', async () => {
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    let asked = 0;
    vi.stubGlobal('fetch', async () => { asked += 1; return new Response(chart('Asia/Kolkata', [at('2026-11-20T03:45:00Z')], [100]), { status: 200 }); });
    const anonymous = await get('/api/prices?symbol=%5ENSEI');
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({ error: 'SIGN_IN_REQUIRED' });
    const asCustomer = await get('/api/prices?symbol=%5ENSEI', customer);
    expect(asCustomer.status).toBe(403);
    expect(await asCustomer.json()).toEqual({ error: 'ADMIN_ONLY' });
    expect(asked).toBe(0);
    const asAdmin = await get('/api/prices?symbol=%5ENSEI', admin);
    expect(asAdmin.status).toBe(200);
    // Never a shared cache: the answer belongs to one signed-in admin.
    expect(asAdmin.headers.get('cache-control')).toBe('private, max-age=900');
    expect(asked).toBe(1);
  });

  it('accepts Yahoo symbols such as GC=F and M&M.NS, and reports the provider and its first-trade day', async () => {
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      seen.push(url);
      return new Response(chart('America/New_York', [at('2026-11-20T05:00:00Z')], [2000], undefined, at('2000-08-30T04:00:00Z')), { status: 200 });
    });
    for (const symbol of ['GC=F', 'M&M.NS', '^NSEI']) {
      const res = await get(`/api/prices?symbol=${encodeURIComponent(symbol)}`, admin);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { provider: string; csv: string; firstTrade?: string };
      expect(body.provider).toBe('yahoo');
      expect(body.csv).toContain('2026-11-20,');
      expect(body.firstTrade).toBe('2000-08-30');
    }
    expect(seen[0]).toContain('/v8/finance/chart/GC%3DF?period1=0');
    expect(seen[0]).toContain('interval=1d');
  });
  it('maps an unknown symbol to SYMBOL_NOT_FOUND and an outage to PROVIDER_UNAVAILABLE', async () => {
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    vi.stubGlobal('fetch', async () => new Response('{"chart":{"result":null}}', { status: 404 }));
    expect((await (await get('/api/prices?symbol=XXXX.NS', admin)).json())).toEqual({ error: 'SYMBOL_NOT_FOUND' });
    vi.stubGlobal('fetch', async () => new Response('busy', { status: 500 }));
    expect((await (await get('/api/prices?symbol=RELIANCE.NS', admin)).json())).toEqual({ error: 'PROVIDER_UNAVAILABLE' });
  });
  it('still refuses a symbol outside the whitelist', async () => {
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?symbol=' + encodeURIComponent('a/b?c'), admin);
    expect(res.status).toBe(400);
  });
});

/*
 * NSE index lists (0.46). Synthetic files in NSE's published shapes: the
 * companies, symbols and dates below are made up.
 */
const INDEX_CSV = [
  'Company Name,Industry,Symbol,Series,ISIN Code',
  'Alpha Widgets Ltd.,Capital Goods,ALPHA,EQ,INE000A00001',
  'Beta & Sons Ltd.,Consumer Durables,B&S,EQ,INE000B00002',
  'Gamma-Delta Ltd.,Financial Services,GAMMA-D,EQ,INE000C00003',
  'Trust Units,Realty,TRUSTU,RR,INE000D00004',
  'Alpha Widgets Ltd.,Capital Goods,ALPHA,EQ,INE000A00001',
].join('\r\n');
// EQUITY_L.csv pads its header names with a space, as NSE's does.
const EQUITY_CSV = [
  'SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE',
  'ALPHA,Alpha Widgets Limited,EQ,06-OCT-2008,5,1,INE000A00001,5',
  'B&S,Beta & Sons Limited,EQ,08-FEB-1995,5,1,INE000B00002,5',
  'GAMMA-D,Gamma-Delta Limited,EQ,31-FEB-2010,1,1,INE000C00003,1',
].join('\n');

describe('GET /api/prices?interval=5m (0.57)', () => {
  let admin = '';
  beforeAll(async () => { admin = await signUp('prices-intraday@example.com'); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.MARKET_DATA_PROVIDER; });

  it('asks Yahoo for five-minute bars, and refuses any other interval or provider', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { seen.push(url); return new Response(chart('Asia/Kolkata', [at('2026-10-08T09:45:00Z')], [1234]), { status: 200 }); });
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?symbol=%5ENSEI&interval=5m', admin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { csv: string; interval: string };
    expect(body.interval).toBe('5m');
    expect(body.csv).toContain('2026-10-08 15:15,1234');
    expect(seen[0]).toContain('interval=5m');
    expect((await get('/api/prices?symbol=%5ENSEI&interval=1m', admin)).status).toBe(400);
    process.env.MARKET_DATA_PROVIDER = 'tiingo';
    process.env.MARKET_DATA_KEY = 'test-key';
    const other = await get('/api/prices?symbol=%5ENSEI&interval=5m', admin);
    expect(await other.json()).toEqual({ error: 'INTERVAL_UNSUPPORTED' });
    delete process.env.MARKET_DATA_KEY;
    expect(seen).toHaveLength(1);
  });

  it('serves hourly bars too, for about two years (0.69)', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { seen.push(url); return new Response(chart('Asia/Kolkata', [at('2026-10-08T03:45:00Z')], [1234]), { status: 200 }); });
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?symbol=%5ENSEI&interval=1h', admin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { csv: string; interval: string };
    expect(body.interval).toBe('1h');
    expect(body.csv).toContain('2026-10-08 09:15,1234');
    expect(seen[0]).toContain('interval=60m');
    expect(seen[0]).toContain('range=730d');
    expect((await get('/api/prices?symbol=%5ENSEI&interval=toString', admin)).status).toBe(400);
  });
});

describe('GET /api/prices?quotes= (0.60)', () => {
  let admin = '';
  beforeAll(async () => { admin = await signUp('prices-quotes@example.com'); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.MARKET_DATA_PROVIDER; });

  it('asks Yahoo for at most 20 symbols in one call, and refuses more or a bad symbol', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      seen.push(url);
      return new Response(JSON.stringify({ 'AAA.NS': { fulldayPrice: 50, fulldayChange: -1, fulldayChangePercent: -2 } }), { status: 200 });
    });
    process.env.MARKET_DATA_PROVIDER = 'yahoo';
    const res = await get('/api/prices?quotes=AAA.NS,%5ENSEI', admin);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { quotes: unknown }).quotes).toEqual({ 'AAA.NS': { price: 50, change: -1, changePct: -2 } });
    expect(seen[0]).toContain('/v8/finance/spark?symbols=AAA.NS,%5ENSEI');
    const many = Array.from({ length: 21 }, (_, i) => `S${i}.NS`).join(',');
    expect((await get(`/api/prices?quotes=${many}`, admin)).status).toBe(400);
    expect((await get('/api/prices?quotes=bad%20symbol', admin)).status).toBe(400);
    expect(seen).toHaveLength(1);
  });
});

describe('NSE index lists', () => {
  it('reads NSE dates, and refuses an impossible one', () => {
    expect(prices.nseListingDate('06-OCT-2008')).toBe('2008-10-06');
    expect(prices.nseListingDate(' 08-feb-1995 ')).toBe('1995-02-08');
    expect(prices.nseListingDate('31-FEB-2010')).toBeNull();
    expect(prices.nseListingDate('2008-10-06')).toBeNull();
  });
  it('splits quoted cells', () => {
    expect(prices.csvCells('"Alpha, Ltd.",X, "a ""b"""')).toEqual(['Alpha, Ltd.', 'X', 'a "b"']);
  });
  it('joins the index to the equity list by symbol, keeps & and -, drops repeats, and leaves an unknown listing date out', () => {
    const stocks = prices.joinNseLists(INDEX_CSV, EQUITY_CSV);
    expect(stocks.map((s) => s.symbol)).toEqual(['ALPHA', 'B&S', 'GAMMA-D', 'TRUSTU']);
    expect(stocks[0]).toEqual({ symbol: 'ALPHA', name: 'Alpha Widgets Ltd.', industry: 'Capital Goods', series: 'EQ', isin: 'INE000A00001', listed: '2008-10-06' });
    expect(stocks[1]!.listed).toBe('1995-02-08');
    expect(stocks[2]!.listed).toBeUndefined();
    expect(stocks[3]!.listed).toBeUndefined();
  });
  it('still lists the stocks without the equity list, and refuses an error page', () => {
    expect(prices.joinNseLists(INDEX_CSV, null).every((s) => s.listed === undefined)).toBe(true);
    expect(() => prices.joinNseLists('<html>Access denied</html>', EQUITY_CSV)).toThrow();
  });
});

describe('GET /api/prices?list=', () => {
  let admin = '';
  beforeAll(async () => { admin = await signUp('lists-admin@example.com'); process.env.ADMIN_EMAILS = 'prices-admin@example.com,lists-admin@example.com'; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('answers only an admin, and needs no market-data provider', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      seen.push(`${url} ${new Headers(init?.headers).get('user-agent')}`);
      return new Response(url.includes('EQUITY_L') ? EQUITY_CSV : INDEX_CSV, { status: 200 });
    });
    expect((await get('/api/prices?list=nifty500')).status).toBe(401);
    expect(seen).toHaveLength(0);
    const res = await get('/api/prices?list=nifty500', admin);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, max-age=21600');
    const body = (await res.json()) as { name: string; stocks: unknown[]; sources: string[]; readOn: string; listingDatesUnavailable?: boolean };
    expect(body.name).toBe('NIFTY 500');
    expect(body.stocks).toHaveLength(4);
    expect(body.sources).toEqual([
      'https://archives.nseindia.com/content/indices/ind_nifty500list.csv',
      'https://archives.nseindia.com/content/equities/EQUITY_L.csv',
    ]);
    expect(body.readOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.listingDatesUnavailable).toBeUndefined();
    // The app's own name, never a browser's.
    expect(seen.every((s) => s.endsWith('astral-studio (+https://astro-beta-khaki.vercel.app)'))).toBe(true);
  });
  it('says when listing dates are missing, refuses an unknown list, and maps an outage', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.includes('EQUITY_L') ? new Response('busy', { status: 503 }) : new Response(INDEX_CSV, { status: 200 })));
    const partial = (await (await get('/api/prices?list=nifty50', admin)).json()) as { listingDatesUnavailable?: boolean; sources: string[] };
    expect(partial.listingDatesUnavailable).toBe(true);
    expect(partial.sources).toHaveLength(1);
    const unknown = await get('/api/prices?list=sensex', admin);
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ error: 'LIST_UNKNOWN' });
    expect((await (await get('/api/prices?list=__proto__', admin)).json())).toEqual({ error: 'LIST_UNKNOWN' });
    vi.stubGlobal('fetch', async () => new Response('busy', { status: 500 }));
    expect((await (await get('/api/prices?list=nifty500', admin)).json())).toEqual({ error: 'LIST_UNAVAILABLE' });
  });
});
