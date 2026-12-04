/**
 * The Price chart and the Planet degrees chart linked (0.74): which days the
 * candles in view cover, and the step the planet chart follows them at.
 */
import { describe, expect, it } from 'vitest';
import { daysInView, useChartLink } from '../src/state/chartLink.js';
import { MAX_POINTS, followRange, rangeFor } from '../src/components/finastro/PlanetPathsTab.js';

const c = (time: string) => ({ time, open: 1, high: 1, low: 1, close: 1 });
const moment = { time: '10:00', place: { timezone: 'Asia/Kolkata', label: 'Test', latitude: 19, longitude: 73 } } as Parameters<typeof rangeFor>[0];

describe('the days in view (0.74)', () => {
  it('runs from the first candle in view to the last, clamped to the candles there are', () => {
    const days = [c('2026-11-02'), c('2026-11-03'), c('2026-11-04'), c('2026-11-05')];
    expect(daysInView(days, '1D', 1, 2)).toEqual({ from: '2026-11-03', to: '2026-11-04' });
    expect(daysInView(days, '1D', -5, 40)).toEqual({ from: '2026-11-02', to: '2026-11-05' });
    expect(daysInView([], '1D', 0, 1)).toBeNull();
  });
  it('takes intraday candles by their day', () => {
    expect(daysInView([c('2026-11-02 09:15'), c('2026-11-03 15:25')], '5m', 0, 1)).toEqual({ from: '2026-11-02', to: '2026-11-03' });
  });
  it('runs a week to its Sunday and a month to its last day', () => {
    expect(daysInView([c('2026-11-02'), c('2026-11-09')], '1W', 0, 1)).toEqual({ from: '2026-11-02', to: '2026-11-15' });
    expect(daysInView([c('2026-01-01'), c('2026-02-02')], '1M', 0, 1)).toEqual({ from: '2026-01-01', to: '2026-02-28' });
  });
  it('is published only when it changes', () => {
    const v = { from: '2026-11-02', to: '2026-11-05', tf: '1D' as const, label: 'X · 1D' };
    useChartLink.getState().publish(v);
    const first = useChartLink.getState().view;
    useChartLink.getState().publish({ ...v });
    expect(useChartLink.getState().view).toBe(first);
  });
});

describe('following the candles (0.74)', () => {
  it('samples at the candles’ own step when it fits', () => {
    expect(followRange(moment, { from: '2026-11-02', to: '2026-11-04', tf: '5m', label: '' }).step).toBe('5m');
    expect(followRange(moment, { from: '2025-11-02', to: '2026-11-04', tf: '1D', label: '' }).step).toBe('1d');
    expect(followRange(moment, { from: '2020-01-01', to: '2026-11-04', tf: '1W', label: '' }).step).toBe('auto');
  });
  it('steps up to a coarser step rather than pass the point cap', () => {
    // Two months of 5-minute candles would be about 17,000 points.
    const r = followRange(moment, { from: '2026-09-01', to: '2026-11-01', tf: '5m', label: '' });
    expect(r.step).toBe('15m');
    expect(rangeFor(moment, r.from, r.to, r.step).points).toBeLessThanOrEqual(MAX_POINTS);
  });
  it('draws a single day hourly, as one date is not a range for daily points', () => {
    expect(followRange(moment, { from: '2026-11-04', to: '2026-11-04', tf: '1D', label: '' }).step).toBe('auto');
  });
});
