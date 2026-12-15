/**
 * The planets drawn over the price chart (0.81): lines that run through
 * 0°/360° instead of stopping short, and Gann's planetary price lines.
 */
import { describe, expect, it } from 'vitest';
import { MAX_HARMONICS, PlanetOverlay, degreeSegments, harmonicRange, linesWithBreaks, nearestLevel, tooFarToJoin, unwrapDegrees } from '../src/components/finastro/planetOverlay.js';

describe('a line through 0°/360° (0.81)', () => {
  it('draws an ordinary move as one piece', () => {
    expect(degreeSegments(10, 23)).toEqual([[10, 23]]);
    expect(degreeSegments(200, 199.5)).toEqual([[200, 199.5]]);
  });
  it('carries a planet past 360° to the top edge and on from 0° at the bottom', () => {
    const [a, b] = degreeSegments(355, 8);
    expect(a![0]).toBe(355);
    expect(a![1]).toBeCloseTo(368, 9);
    expect(b![0]).toBeCloseTo(-5, 9);
    expect(b![1]).toBeCloseTo(8, 9);
  });
  it('carries a retrograde planet back past 0° to 360°', () => {
    const [a, b] = degreeSegments(0.5, 359.5);
    expect(a![1]).toBeCloseTo(-0.5, 9);
    expect(b![0]).toBeCloseTo(360.5, 9);
    expect(b![1]).toBeCloseTo(359.5, 9);
  });
  it('makes longitudes continuous both ways', () => {
    expect([...unwrapDegrees([350, 359, 5, 14])]).toEqual([350, 359, 365, 374]);
    expect([...unwrapDegrees([2, 1, 359, 358])]).toEqual([2, 1, -1, -2]);
  });
});

describe('planetary price lines (0.81)', () => {
  it('finds every repeat that can cross the prices in view', () => {
    // Sun near 238°, a price per degree of 1, prices 22,000 to 26,400: 238 + 360·n.
    const [from, to] = harmonicRange(230, 240, 22000, 26400, 1);
    for (let n = from; n <= to; n += 1) {
      const lo = (230 + 360 * n); const hi = (240 + 360 * n);
      expect(hi >= 22000 - 1e-9 && lo <= 26400 + 1e-9).toBe(true);
    }
    expect(240 + 360 * (from - 1)).toBeLessThan(22000);
    expect(230 + 360 * (to + 1)).toBeGreaterThan(26400);
    expect(to - from + 1).toBeLessThanOrEqual(MAX_HARMONICS);
  });
  it('gives the level nearest a price', () => {
    expect(nearestLevel(238.18, 25931.5, 1)).toBeCloseTo(25798.18, 6);
    expect(nearestLevel(10, 100, 2)).toBeCloseTo(20, 9);
    expect(nearestLevel(10, 700, 2)).toBeCloseTo(740, 9);
  });
});

describe('a line broken across a gap (0.87)', () => {
  it('joins up to 45° the short way round, through 0°/360° too, and no further', () => {
    expect(tooFarToJoin(10, 55)).toBe(false);
    expect(tooFarToJoin(10, 56)).toBe(true);
    expect(tooFarToJoin(340, 20)).toBe(false); // 40° through 0°
    expect(tooFarToJoin(330, 20)).toBe(true); // 50°
    expect(tooFarToJoin(20, 330)).toBe(true); // retrograde the other way
  });
  it('names the planets that break somewhere in the candles', () => {
    // A Moon over a Friday-to-Tuesday holiday gap: 13°, 13°, then 60°.
    expect(linesWithBreaks([
      { id: 'moon', lon: [100, 113, 126, 186] },
      { id: 'sun', lon: [250, 251, 252, 256] },
    ])).toEqual(['moon']);
  });
});

describe('the overlay says which price lines it left out (0.87)', () => {
  it('passes the list on after the frame, only when it changes', async () => {
    const overlay = new PlanetOverlay({} as never);
    const told: string[] = [];
    overlay.onSkipped = (ids) => told.push(ids.join() || '-');
    overlay.report(['moon']); overlay.report(['moon']); overlay.report([]);
    expect(told).toEqual([]); // not inside the drawing
    await Promise.resolve();
    expect(told).toEqual(['moon', '-']);
  });
});
