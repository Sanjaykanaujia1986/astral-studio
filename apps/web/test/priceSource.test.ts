/**
 * The price source switch (0.73): Yahoo or INDmoney with the reader's token.
 * The token here is made up; fetch is faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanToken, lastSevenIst, pricesFetch, usePriceSource } from '../src/state/priceSource.js';

const TOKEN = 'made-up-test-token-0123456789abcdef';

describe('when INDmoney tokens end (0.73)', () => {
  it('finds the last 07:00 IST, which is 01:30 UTC', () => {
    expect(new Date(lastSevenIst(Date.parse('2026-12-04T09:00:00Z'))).toISOString()).toBe('2026-12-04T01:30:00.000Z');
    // 06:59 IST is still yesterday's token day.
    expect(new Date(lastSevenIst(Date.parse('2026-12-04T01:29:00Z'))).toISOString()).toBe('2026-12-03T01:30:00.000Z');
    expect(new Date(lastSevenIst(Date.parse('2026-12-04T01:30:00Z'))).toISOString()).toBe('2026-12-04T01:30:00.000Z');
  });
  it('reads a pasted token the way the server does', () => {
    expect(cleanToken(` Bearer ${TOKEN} `)).toBe(TOKEN);
    expect(cleanToken('too short')).toBeNull();
  });
});

describe('price requests (0.73)', () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  beforeEach(() => {
    calls.length = 0;
    localStorage.clear();
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, ...(init ? { init } : {}) });
      if (url.includes('check=indmoney')) {
        const ok = new Headers(init?.headers).get('x-indmoney-token') === TOKEN;
        return Response.json(ok ? { ok: true } : { error: 'TOKEN_REFUSED' }, { status: ok ? 200 : 422 });
      }
      return Response.json({ csv: 'x', fallback: url.includes('GC') ? 'NOT_ON_INDMONEY' : undefined });
    });
    usePriceSource.setState({ source: 'yahoo', savedAt: null, check: 'idle', fallback: null });
  });
  afterEach(() => { vi.unstubAllGlobals(); usePriceSource.getState().setSource('yahoo'); });

  it('asks Yahoo exactly as before when Yahoo is chosen: no source, no header', async () => {
    await pricesFetch('symbol=ACME.NS');
    expect(calls[0]).toEqual({ url: '/api/prices?symbol=ACME.NS' });
  });

  it('saves a token only once INDmoney accepts it, and then sends it in a header with every INDmoney request', async () => {
    const s = usePriceSource.getState();
    expect(await s.saveToken('another-made-up-token-000000')).toBe('refused');
    expect(usePriceSource.getState().savedAt).toBeNull();
    expect(localStorage.getItem('astro.prices.indmoney')).toBeNull();
    expect(await s.saveToken(TOKEN)).toBe('ok');
    s.setSource('indmoney');
    const before = usePriceSource.getState().generation;
    await pricesFetch('symbol=ACME.NS&interval=5m');
    const last = calls[calls.length - 1]!;
    expect(last.url).toBe('/api/prices?symbol=ACME.NS&interval=5m&source=indmoney');
    expect(last.url).not.toContain(TOKEN);
    expect(new Headers(last.init?.headers).get('x-indmoney-token')).toBe(TOKEN);
    usePriceSource.getState().removeToken();
    expect(usePriceSource.getState().generation).toBe(before + 1);
    await pricesFetch('symbol=ACME.NS');
    expect(new Headers(calls[calls.length - 1]!.init?.headers).has('x-indmoney-token')).toBe(false);
  });

  it('drops a token saved before the last 07:00 IST: INDmoney would only refuse it', async () => {
    localStorage.setItem('astro.prices.indmoney', JSON.stringify({ token: TOKEN, savedAt: lastSevenIst(Date.now()) - 60_000 }));
    usePriceSource.getState().setSource('indmoney');
    await pricesFetch('symbol=ACME.NS');
    expect(new Headers(calls[0]!.init?.headers).has('x-indmoney-token')).toBe(false);
    expect(localStorage.getItem('astro.prices.indmoney')).toBeNull();
  });

  it('refuses a paste that is not a token without asking INDmoney', async () => {
    expect(await usePriceSource.getState().saveToken('not a token')).toBe('malformed');
    expect(calls).toHaveLength(0);
  });
});
