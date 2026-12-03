/**
 * The market diary's price at a clock time (0.57): the open of the
 * five-minute bar that starts then (how the diary reads SENSEX at 15:15).
 * The bars are synthetic.
 */
import { describe, expect, it } from 'vitest';
import { parseIntradayCsv, priceAt } from '../src/state/intraday.js';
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
  it('is the open of the bar starting then, or at the five minutes before', () => {
    expect(priceAt(bars, '2026-10-08', '15:15')).toBeCloseTo(1000.22, 2);
    expect(priceAt(bars, '2026-10-08', '15:19')).toBeCloseTo(1000.22, 2);
    expect(priceAt(bars, '2026-10-08', '15:20')).toBe(999.4);
    expect(priceAt(bars, '2026-10-09', '15:15')).toBeNull();
    expect(priceAt(bars, '2026-10-08', 'x')).toBeNull();
  });
  it('writes a time past midnight as a pañcāṅga does', () => {
    const midnight = 2461320.5;
    expect(clockAfter(midnight + (27 + 20 / 60) / 24, midnight)).toBe('27:20');
    expect(clockAfter(midnight + 0.25 / 24, midnight)).toBe('00:15');
  });
});
