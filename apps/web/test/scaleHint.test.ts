/** The note when the fan's scale lays every line flat (0.83). */
import { describe, expect, it } from 'vitest';
import { flatScale, roundNeighbours } from '../src/components/gann/scaleHint.js';

describe('round prices per bar', () => {
  it('offers the nearest round number with the one either side', () => {
    expect(roundNeighbours(250)).toEqual([200, 250, 500]);
    expect(roundNeighbours(37)).toEqual([25, 50, 100]);
    expect(roundNeighbours(1)).toEqual([0.5, 1, 2]);
    expect(roundNeighbours(0.03)).toEqual([0.02, 0.025, 0.05]);
    expect(roundNeighbours(0)).toEqual([]);
  });
});

describe('a flat scale', () => {
  const index = Array.from({ length: 501 }, (_, i) => 20000 + 10 * i);
  it('is flagged when the 1×1 rises under a tenth of the range over the series', () => {
    const f = flatScale(index, 0.5)!;
    expect(f.rise).toBe(250);
    expect(f.range).toBe(5000);
    expect(f.offers).toEqual([5, 10, 20]);
  });
  it('is not flagged once the scale shows the lines', () => {
    expect(flatScale(index, 1)).toBeNull();
    expect(flatScale(index, 10)).toBeNull();
    expect(flatScale([100, 100, 100], 1)).toBeNull();
    expect(flatScale([100], 1)).toBeNull();
  });
});
