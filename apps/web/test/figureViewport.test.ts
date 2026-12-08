/** Zoom steps for the Gann figures (0.80). */
import { describe, expect, it } from 'vitest';
import { stepZoom, ZOOM_STEPS } from '../src/components/gann/FigureViewport.js';

describe('Gann figure zoom (0.80)', () => {
  it('steps in and out from reading size, and from what a Fit worked out to', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.8);
    expect(stepZoom(0.69, 1)).toBe(0.8);
    expect(stepZoom(0.69, -1)).toBe(0.67);
    expect(stepZoom(2, 1)).toBe(2);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(0.3, -1)).toBe(ZOOM_STEPS[0]);
  });
});
