/**
 * The Square of Nine section's small rules (0.91): where "Centre on the close" puts the centre, when the close
 * counts as on the square, and how many decimals the square prints.
 */
import { describe, it, expect } from 'vitest';
import { centreFor, decimalsOf, figureDecimals, onSquare } from '../src/components/gann/squareRules.js';

describe('centring the square on the close', () => {
  it('cuts toward the side the square grows from, so the close is on it', () => {
    // Rounded, 25,900.6 became 25,901, above the close (NIFTY, 15 Dec 2026).
    expect(centreFor(25_900.6, 1)).toBe(25_900);
    expect(centreFor(25_900.4, 1)).toBe(25_900);
    expect(centreFor(25_900, 1)).toBe(25_900);
    // A square that counts down grows below its centre, so the centre goes up.
    expect(centreFor(25_900.4, -1)).toBe(25_901);
    expect(centreFor(25_901, -1)).toBe(25_901);
  });

  it('keeps two decimals under 100, cut the same way', () => {
    expect(centreFor(45.678, 0.25)).toBe(45.67);
    expect(centreFor(45.67, 0.25)).toBe(45.67);
    expect(centreFor(45.671, -0.25)).toBe(45.68);
  });
});

describe('whether the close is on the square', () => {
  it('uses the half-step rule the square marks every value with', () => {
    expect(onSquare(25_900.6, 25_901, 27_021, 1)).toBe(true);
    expect(onSquare(25_900.4, 25_901, 27_021, 1)).toBe(false);
    expect(onSquare(27_021.5, 25_901, 27_021, 1)).toBe(true);
    // The size of the step, whatever its sign.
    expect(onSquare(25_900.6, 25_901, 27_021, -1)).toBe(true);
  });
});

describe('the decimals the square prints', () => {
  it('reads how many decimals a number is written with', () => {
    expect(decimalsOf(1)).toBe(0);
    expect(decimalsOf(25_900.6)).toBe(1);
    expect(decimalsOf(0.005)).toBe(3);
    expect(decimalsOf(0.125)).toBe(3);
    expect(decimalsOf(1e-9)).toBe(6);
  });

  it('prints each value as itself', () => {
    // Two decimals printed 1.10, 1.10, 1.11, 1.11 for a step of 0.005 from 1.1.
    const d = figureDecimals(1.1, 0.005);
    expect([0, 1, 2, 3].map((i) => (1.1 + i * 0.005).toFixed(d))).toEqual(['1.100', '1.105', '1.110', '1.115']);
    expect(figureDecimals(1, 0.125)).toBe(3);
    expect(figureDecimals(25_901, 1)).toBe(0);
    expect(figureDecimals(25_900.6, 1)).toBe(1);
  });
});
