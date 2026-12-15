/**
 * Planets on the price chart (0.71): the moment each candle's planets are read
 * at, how far a planet moves between candles, the degrees scale's labels and
 * the cut where a line passes 0°/360°.
 */
import { describe, expect, it } from 'vitest';
import { STEP_HOURS, candleJd, candlesFor } from '../src/state/candles.js';
import { HIDDEN, PLANET_IDS, degreeLabel, degreeLineData, tooFast } from '../src/components/finastro/planetLines.js';

const jan2026 = 2461041.5; // 2026-01-01 00:00 UTC

describe('the moment of a candle (0.71)', () => {
  it('reads an intraday candle at its start on the exchange’s clock, IST being UTC+5:30', () => {
    const c = { time: '2026-01-01 09:15', open: 1, high: 1, low: 1, close: 1 };
    expect(candleJd(c)).toBeCloseTo(jan2026 + 3.75 / 24, 9);
  });
  it('reads a day at 15:30 IST, the close', () => {
    const c = { time: '2026-01-01', open: 1, high: 1, low: 1, close: 1 };
    expect(candleJd(c)).toBeCloseTo(jan2026 + 10 / 24, 9);
  });
  it('reads a week or a month at 15:30 IST on its last day, where its close is from (0.87)', () => {
    const days = ['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-30'].map((time) => ({ time, open: 1, high: 1, low: 1, close: 1 }));
    const [month] = candlesFor('1M', days);
    expect(month!.time).toBe('2026-01-01');
    expect(month!.end).toBe('2026-01-30');
    expect(candleJd(month!)).toBeCloseTo(jan2026 + 29 + 10 / 24, 9);
    const weeks = candlesFor('1W', days);
    expect(weeks.map((w) => [w.time, w.end])).toEqual([['2026-01-01', '2026-01-02'], ['2026-01-05', undefined], ['2026-01-30', undefined]]);
    // A week of one session is read on that day.
    expect(candleJd(weeks[1]!)).toBeCloseTo(jan2026 + 4 + 10 / 24, 9);
  });
});

describe('planets too fast for the candles (0.71)', () => {
  it('draw every planet from 5-minute to daily candles and leave out only the Moon on weeks and months', () => {
    for (const tf of ['5m', '15m', '1h', '1D'] as const) expect(PLANET_IDS.filter((id) => tooFast(id, STEP_HOURS[tf]))).toEqual([]);
    for (const tf of ['1W', '1M'] as const) expect(PLANET_IDS.filter((id) => tooFast(id, STEP_HOURS[tf]))).toContain('moon');
    expect(tooFast('sun', STEP_HOURS['1M'])).toBe(false);
  });
});

describe('the degrees scale (0.71)', () => {
  it('labels whole degrees from 0° to 360° and nothing in the margins past them', () => {
    expect(degreeLabel(0)).toBe('0°');
    expect(degreeLabel(359.6)).toBe('360°');
    expect(degreeLabel(123.4)).toBe('123°');
    expect(degreeLabel(-40)).toBe('');
    expect(degreeLabel(400)).toBe('');
  });
});

describe('a planet line on the price chart (0.71)', () => {
  it('runs on unbroken where the planet does not pass 0°/360°', () => {
    expect(degreeLineData(['a', 'b', 'c'], [10, 11, 12])).toEqual([
      { time: 'a', value: 10 }, { time: 'b', value: 11 }, { time: 'c', value: 12 },
    ]);
  });
  it('hides the one segment where it passes 360° going forward', () => {
    const d = degreeLineData(['a', 'b', 'c', 'd'], [358, 359.5, 1, 2]);
    expect(d.map((x) => x.color)).toEqual([undefined, HIDDEN, undefined, undefined]);
    expect(d.map((x) => x.value)).toEqual([358, 359.5, 1, 2]);
  });
  it('hides it too where a retrograde planet passes 0° going back', () => {
    expect(degreeLineData(['a', 'b', 'c'], [1, 359, 358]).map((x) => x.color)).toEqual([HIDDEN, undefined, undefined]);
  });
  it('never hides the last point, so the line’s last value keeps its colour', () => {
    expect(degreeLineData(['a', 'b'], [359, 1])[1]!.color).toBeUndefined();
  });
});
