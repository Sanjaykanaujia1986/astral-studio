/**
 * The price chart's candles (0.69): parsing the route's CSV, folding Yahoo's
 * still-forming bar, and grouping into 15-minute, weekly and monthly candles.
 * Every price here is made up.
 */
import { describe, expect, it } from 'vitest';
import {
  aggregate, candlesFor, clockSeconds, dailyCandles, keptRange, monthOf, nseTrading, parseCandlesCsv, quarterHour, snapIntraday, SOURCE, weekOf, type Candle,
} from '../src/state/candles.js';

const CSV = [
  'time,open,high,low,close,volume',
  '2026-10-08 09:20,101,103,100,102,20',
  '2026-10-08 09:15,100,102,99,101,10',
  '2026-10-08 09:25,102,101,101.5,101.8,',
  '2026-10-08 09:30,0,1,1,1,5',
  'bad row',
].join('\n');

describe('candles from the price route (0.69)', () => {
  it('are read oldest first, skipping rows without a positive open and close', () => {
    const c = parseCandlesCsv(CSV);
    expect(c.map((x) => x.time)).toEqual(['2026-10-08 09:15', '2026-10-08 09:20', '2026-10-08 09:25']);
    expect(c[0]).toEqual({ time: '2026-10-08 09:15', open: 100, high: 102, low: 99, close: 101, volume: 10 });
  });
  it('keep a high and low only when they bracket the open and close', () => {
    // 09:25's high, 101, is below its open: the body's own ends stand in.
    const c = parseCandlesCsv(CSV)[2]!;
    expect([c.high, c.low]).toEqual([102, 101.8]);
    expect(c.volume).toBeUndefined();
  });
  it('fold the bar still forming into the one it belongs to', () => {
    const c: Candle[] = [
      { time: '2026-12-04 13:50', open: 10, high: 11, low: 9, close: 10.5, volume: 100 },
      { time: '2026-12-04 13:55', open: 10.5, high: 10.8, low: 10.2, close: 10.6, volume: 50 },
      { time: '2026-12-04 13:58', open: 10.6, high: 11.2, low: 10.6, close: 11, volume: 0 },
    ];
    const s = snapIntraday(c, 5);
    expect(s).toHaveLength(2);
    expect(s[1]).toEqual({ time: '2026-12-04 13:55', open: 10.5, high: 11.2, low: 10.2, close: 11, volume: 50 });
    // A new day is never folded into the last bar of the day before.
    expect(snapIntraday([{ ...c[0]!, time: '2026-12-03 15:29' }, { ...c[1]!, time: '2026-12-04 09:15' }], 5)).toHaveLength(2);
  });
});

describe('grouping into longer candles (0.69)', () => {
  it('takes the first open, the extremes, the last close and the summed volume', () => {
    const c = aggregate(parseCandlesCsv(CSV), () => 'one');
    expect(c).toEqual([{ time: '2026-10-08 09:15', open: 100, high: 103, low: 99, close: 101.8, volume: 30 }]);
  });
  it('groups 5-minute candles on the quarter hours, 09:15 to 09:29 in one', () => {
    expect(['09:15', '09:20', '09:25', '09:30', '09:44', '09:45'].map((h) => quarterHour(`2026-10-08 ${h}`).slice(11)))
      .toEqual(['09:15', '09:15', '09:15', '09:30', '09:30', '09:45']);
    expect(candlesFor('15m', parseCandlesCsv(CSV))).toHaveLength(1);
  });
  it('groups days into Monday-to-Sunday weeks and calendar months', () => {
    expect(weekOf('2026-12-04')).toBe('2026-11-30'); // a Friday
    expect(weekOf('2026-11-30')).toBe('2026-11-30'); // the Monday itself
    expect(weekOf('2026-12-06')).toBe('2026-11-30'); // the Sunday
    expect(monthOf('2026-12-04')).toBe('2026-12');
    const days = dailyCandles([
      { date: '2026-11-27', close: 10 }, { date: '2026-11-30', open: 10, high: 12, low: 9, close: 11, volume: 5 },
      { date: '2026-12-04', open: 11, high: 13, low: 10, close: 12, volume: 7 },
    ]);
    expect(days[0]).toEqual({ time: '2026-11-27', open: 10, high: 10, low: 10, close: 10 });
    expect(candlesFor('1W', days).map((x) => [x.time, x.close])).toEqual([['2026-11-27', 10], ['2026-11-30', 12]]);
    expect(candlesFor('1M', days).map((x) => [x.time, x.open, x.close])).toEqual([['2026-11-27', 10, 11], ['2026-12-04', 11, 12]]);
  });
  it('reads intraday times as UTC so the axis shows the exchange clock, and knows each timeframe\'s source', () => {
    expect(new Date(clockSeconds('2026-10-08 09:15') * 1000).toISOString()).toBe('2026-10-08T09:15:00.000Z');
    expect(SOURCE).toEqual({ '5m': '5m', '15m': '5m', '1h': '1h', '1D': '1d', '1W': '1d', '1M': '1d' });
  });
});

describe('keeping the reader\'s place across new data (0.87)', () => {
  const bar = (time: string) => ({ time, open: 1, high: 1, low: 1, close: 1 });
  const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => bar(`2026-10-${String(from + k).padStart(2, '0')}`));
  it('keeps the same dates when the start of the window moves on', () => {
    // Days 1-20 then 4-21: the 6th to the 10th were in view (indices 5 to 9), now at 2 to 6.
    expect(keptRange(days(1, 20), days(4, 21), { from: 5, to: 9 })).toEqual({ from: 2, to: 6 });
    // The same data again, as on a change of theme: nothing moves.
    expect(keptRange(days(1, 20), days(1, 20), { from: 5, to: 9 })).toEqual({ from: 5, to: 9 });
  });
  it('keeps following the latest candle when it was in view', () => {
    expect(keptRange(days(1, 20), days(1, 22), { from: 10, to: 27 })).toEqual({ from: 12, to: 29 });
  });
  it('starts again when the first candle in view is gone', () => {
    expect(keptRange(days(1, 20), days(10, 25), { from: 2, to: 8 })).toBeNull();
    expect(keptRange([], days(1, 3), { from: 0, to: 2 })).toBeNull();
  });
});

describe('whether intraday prices can still change (0.87)', () => {
  const at = (iso: string) => Date.parse(iso);
  it('is true on an NSE session day from 09:15 to just after 15:30 IST', () => {
    expect(nseTrading(at('2026-12-15T03:44:00Z'))).toBe(false); // 09:14 IST, a Tuesday
    expect(nseTrading(at('2026-12-15T03:45:00Z'))).toBe(true); // 09:15
    expect(nseTrading(at('2026-12-15T10:05:00Z'))).toBe(true); // 15:35
    expect(nseTrading(at('2026-12-15T10:15:00Z'))).toBe(false); // 15:45
  });
  it('is false on a weekend and an NSE holiday', () => {
    expect(nseTrading(at('2026-12-13T06:00:00Z'))).toBe(false); // a Sunday
    expect(nseTrading(at('2026-12-25T06:00:00Z'))).toBe(false); // Christmas
  });
});
