/**
 * The market diary's price at a clock time (0.57; the nearest bar edge since
 * 0.92): at 15:15 the open of the bar that starts then.
 * The bars are synthetic.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayRange, parseIntradayCsv, priceAt, useIntraday } from '../src/state/intraday.js';
import { clockAfter } from '../src/components/finastro/DailySheetTab.js';

const CSV = [
  'time,open,high,low,close,volume',
  '2026-10-08 15:10,1001,1002,999.9,1000.2,0',
  '2026-10-08 15:15,1000.2171875,1000.2,999.4,999.4,0',
  'not a row',
  '2026-10-08 15:20,999.4,1000.5,999,999.8,0',
].join('\n');

describe('the price at a clock time', () => {
  const bars = parseIntradayCsv(CSV);
  it('reads the bars and skips a row that does not parse', () => { expect(bars.size).toBe(3); });
  it('is the nearest edge of the bar the time falls in (0.92)', () => {
    expect(priceAt(bars, '2026-10-08', '15:15')).toBeCloseTo(1000.22, 2);
    // 0 to 2 minutes in: the bar's open; 3 or 4 minutes in: its close (it was the open, up to 4:59 early).
    expect(priceAt(bars, '2026-10-08', '15:17')).toBeCloseTo(1000.22, 2);
    expect(priceAt(bars, '2026-10-08', '15:18')).toBe(999.4);
    expect(priceAt(bars, '2026-10-08', '15:19')).toBe(999.4);
    expect(priceAt(bars, '2026-10-08', '15:20')).toBe(999.4);
    // After the last bar: on its closing edge, its close; later, nothing.
    expect(priceAt(bars, '2026-10-08', '15:25')).toBe(999.8);
    expect(priceAt(bars, '2026-10-08', '15:26')).toBeNull();
    // Before the first bar, nothing: an edge reads a bar that ends there, never one that starts later.
    expect(priceAt(bars, '2026-10-08', '15:05')).toBeNull();
    expect(priceAt(bars, '2026-10-09', '15:15')).toBeNull();
    expect(priceAt(bars, '2026-10-08', 'x')).toBeNull();
  });
  it('writes a time past midnight as a pañcāṅga does', () => {
    const midnight = 2461320.5;
    expect(clockAfter(midnight + (27 + 20 / 60) / 24, midnight)).toBe('27:20');
    expect(clockAfter(midnight + 0.25 / 24, midnight)).toBe('00:15');
  });
});

describe('the day\'s open, high and low (0.64)', () => {
  const bars = parseIntradayCsv(CSV);
  it('keeps a bar\'s high and low only when they bracket its open and close', () => {
    expect(bars.get('2026-10-08 15:10')).toEqual({ open: 1001, close: 1000.2, high: 1002, low: 999.9 });
    // 15:15's high, 1000.2, is below its open: that range is not trusted.
    expect(bars.get('2026-10-08 15:15')).toEqual({ open: 1000.2171875, close: 999.4 });
  });
  it('is the first bar\'s open and the extremes of every bar that day', () => {
    expect(dayRange(bars, '2026-10-08')).toEqual({ open: 1001, high: 1002, low: 999 });
    expect(dayRange(bars, '2026-10-09')).toBeNull();
  });
});

describe('fetching five-minute prices (0.64)', () => {
  afterEach(() => { vi.unstubAllGlobals(); useIntraday.setState({ bars: {}, busy: false, errors: {} }); });
  it('does not drop a symbol asked for while another is loading, nor ask twice for one on its way', async () => {
    const asked: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.stubGlobal('fetch', async (url: string) => {
      const symbol = new URL(url, 'http://localhost').searchParams.get('symbol')!;
      asked.push(symbol);
      if (symbol === '^NSEI') await gate;
      return new Response(JSON.stringify({ csv: CSV }), { status: 200 });
    });
    const first = useIntraday.getState().fetch(['^NSEI']);
    await useIntraday.getState().fetch(['^NSEI', 'AAAX.NS']);
    expect(useIntraday.getState().bars['AAAX.NS']?.size).toBe(3);
    expect(useIntraday.getState().busy).toBe(true);
    release();
    await first;
    expect(asked).toEqual(['^NSEI', 'AAAX.NS']);
    expect(Object.keys(useIntraday.getState().bars).sort()).toEqual(['AAAX.NS', '^NSEI']);
    expect(useIntraday.getState().busy).toBe(false);
  });
});
