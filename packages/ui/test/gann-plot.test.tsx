/**
 * Price-plot geometry.
 *
 * Arithmetic, not pictures. The property that matters most is that the plot
 * is purely presentational: resizing the box must move pixels and leave the
 * construction alone, because a Gann line that shifts when a window is
 * resized is not a construction at all.
 */
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PLOT, makeScale, priceDomain, priceTicks, clipLine,
  type PlotDomain,
} from '../src/gann/plot.js';

const DOMAIN: PlotDomain = { firstBar: 0, lastBar: 100, minPrice: 0, maxPrice: 200 };

describe('the price domain', () => {
  it('pads the extremes so the series does not touch the frame', () => {
    const { minPrice, maxPrice } = priceDomain([10, 20], 0.1);
    expect(minPrice).toBeCloseTo(9, 12);
    expect(maxPrice).toBeCloseTo(21, 12);
  });

  it('never returns a zero-height band for a flat series', () => {
    // REGRESSION GUARD: a zero span divides by zero, every point becomes NaN,
    // and the chart renders empty rather than erroring.
    const flat = priceDomain([50, 50, 50]);
    expect(flat.maxPrice).toBeGreaterThan(flat.minPrice);
    const zero = priceDomain([0, 0]);
    expect(zero.maxPrice).toBeGreaterThan(zero.minPrice);
  });

  it('handles an empty series without NaN', () => {
    const empty = priceDomain([]);
    expect(Number.isFinite(empty.minPrice)).toBe(true);
    expect(Number.isFinite(empty.maxPrice)).toBe(true);
  });
});

describe('the pixel mapping', () => {
  const scale = makeScale(DOMAIN);

  it('puts the domain edges on the padding boundaries', () => {
    expect(scale.xOf(0)).toBeCloseTo(DEFAULT_PLOT.padLeft, 9);
    expect(scale.xOf(100)).toBeCloseTo(DEFAULT_PLOT.width - DEFAULT_PLOT.padRight, 9);
    expect(scale.yOf(200)).toBeCloseTo(DEFAULT_PLOT.padTop, 9);
    expect(scale.yOf(0)).toBeCloseTo(DEFAULT_PLOT.height - DEFAULT_PLOT.padBottom, 9);
  });

  it('runs y downward, as SVG does', () => {
    expect(scale.yOf(150)).toBeLessThan(scale.yOf(50));
  });

  it('is linear in both axes', () => {
    const midX = (scale.xOf(0) + scale.xOf(100)) / 2;
    expect(scale.xOf(50)).toBeCloseTo(midX, 9);
    const midY = (scale.yOf(0) + scale.yOf(200)) / 2;
    expect(scale.yOf(100)).toBeCloseTo(midY, 9);
  });

  it('survives a single-bar domain without dividing by zero', () => {
    const one = makeScale({ firstBar: 7, lastBar: 7, minPrice: 1, maxPrice: 2 });
    expect(Number.isFinite(one.xOf(7))).toBe(true);
  });

  it('changes pixels, not prices, when the box is resized', () => {
    /*
     * The assertion this file exists for. A fan line is defined by price per
     * BAR; the plot only decides where that lands on screen. Doubling the box
     * must move every pixel and leave the price at a bar untouched.
     */
    const wide = makeScale(DOMAIN, { ...DEFAULT_PLOT, width: 1520 });
    expect(wide.xOf(50)).not.toBeCloseTo(scale.xOf(50), 1);
    // Same fraction of the inner width, in both boxes.
    const fraction = (s: typeof scale) => (s.xOf(50) - s.box.padLeft) / s.innerWidth;
    expect(fraction(wide)).toBeCloseTo(fraction(scale), 12);
  });
});

describe('clipping a line to the visible band', () => {
  it('keeps a line that crosses the whole chart', () => {
    const clip = clipLine(0, 0, 2, DOMAIN)!;
    expect(clip.fromBar).toBeCloseTo(0, 9);
    expect(clip.toBar).toBeCloseTo(100, 9);
  });

  it('cuts a steep line where it leaves the price band', () => {
    // 10 per bar from 0 reaches the top of the band (200) at bar 20.
    const clip = clipLine(0, 0, 10, DOMAIN)!;
    expect(clip.toBar).toBeCloseTo(20, 9);
  });

  it('clips a falling line the same way', () => {
    // Anchored at the top-left, 10 down per bar reaches the floor at bar 20.
    const clip = clipLine(0, 200, -10, DOMAIN)!;
    expect(clip.fromBar).toBeCloseTo(0, 9);
    expect(clip.toBar).toBeCloseTo(20, 9);
  });

  it('drops a falling line anchored at the right edge, which only rises leftward', () => {
    /*
     * Not a defect, and worth pinning: extended BACKWARD from a high at the
     * last bar, a descending line climbs above the band immediately and
     * touches it at exactly one point. Drawing that point as a line would
     * put a stray mark on the right edge of every down-fan.
     */
    expect(clipLine(100, 200, -10, DOMAIN)).toBeUndefined();
  });

  it('drops a line that never enters the band', () => {
    // REGRESSION GUARD: returning coordinates far outside the viewBox stretches
    // the SVG's bounding box and shrinks everything else on the page.
    expect(clipLine(0, 10_000, 0, DOMAIN)).toBeUndefined();
    expect(clipLine(-500, 0, -10, DOMAIN)).toBeUndefined();
  });

  it('keeps a flat line that sits inside the band', () => {
    const clip = clipLine(0, 100, 0, DOMAIN)!;
    expect(clip.fromBar).toBe(0);
    expect(clip.toBar).toBe(100);
  });
});

describe('axis ticks', () => {
  it('chooses round numbers a reader would have picked', () => {
    expect(priceTicks({ ...DOMAIN, minPrice: 0, maxPrice: 100 })).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it('stays inside the domain', () => {
    const ticks = priceTicks({ ...DOMAIN, minPrice: 13.7, maxPrice: 48.2 });
    expect(ticks[0]).toBeGreaterThanOrEqual(13.7);
    expect(ticks[ticks.length - 1]!).toBeLessThanOrEqual(48.2);
  });

  it('does not emit floating-point noise as a label', () => {
    // REGRESSION GUARD: repeated addition of 0.1 produces 41.300000000000004,
    // which is what the axis would have displayed.
    for (const tick of priceTicks({ ...DOMAIN, minPrice: 41, maxPrice: 41.5 })) {
      expect(String(tick).length).toBeLessThan(10);
    }
  });

  it('returns something for a degenerate band rather than looping forever', () => {
    expect(priceTicks({ ...DOMAIN, minPrice: 5, maxPrice: 5 })).toEqual([5]);
  });
});

/*
 * Marking the square. Not plot geometry, but the same class of defect: a
 * value that is not on the square must not be drawn as though it were.
 */
describe('marks on the Square of Nine', () => {
  it('drops a value outside the square instead of clamping it to the edge', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildSquare } = await import('@astro/gann');
    const { SquareOfNineFigure } = await import('../src/gann/SquareOfNineFigure.js');

    const square = buildSquare({ rings: 2 });   // values 1..25
    const svg = renderToStaticMarkup(
      <SquareOfNineFigure
        square={square}
        marks={[
          { value: 13, label: 'IN' },
          { value: 400, label: 'OUT' },
          { value: -5, label: 'UNDER' },
        ]}
      />,
    );

    expect(svg).toContain('IN');
    // REGRESSION GUARD: clamping put every projected planet on one edge cell,
    // which reads as a cluster of bodies at a single price.
    expect(svg).not.toContain('OUT');
    expect(svg).not.toContain('UNDER');
    // And it says how many it dropped rather than hiding them.
    expect(svg).toContain('2 values fall outside this square');
  });

  it('marks each degree on the edge, exactly, in the spiral’s own direction (0.52)', async () => {
    const { placeRimMarks } = await import('../src/gann/rim.js');
    const at = (angle: number, direction: 'clockwise' | 'anticlockwise') =>
      placeRimMarks([{ angle, label: 'X' }], { left: 0, top: 0, size: 100, direction, fontSize: 10 })[0]!.tick;
    const expectAt = (t: { x: number; y: number }, x: number, y: number) => { expect(t.x).toBeCloseTo(x, 9); expect(t.y).toBeCloseTo(y, 9); };
    expectAt(at(0, 'clockwise'), 100, 0);       // upper right
    expectAt(at(45, 'clockwise'), 100, 50);     // east
    expectAt(at(90, 'clockwise'), 100, 100);    // lower right
    expectAt(at(135, 'clockwise'), 50, 100);    // south
    expectAt(at(225, 'clockwise'), 0, 50);      // west
    expectAt(at(0, 'anticlockwise'), 100, 100);
    expectAt(at(90, 'anticlockwise'), 100, 0);
  });

  it('keeps labels apart and inside the figure when planets crowd together (0.52)', async () => {
    const { placeRimMarks, rimMargins, rimTextWidth } = await import('../src/gann/rim.js');
    for (const base of [0, 40, 85, 130, 178, 220, 268, 310]) {
      const marks = Array.from({ length: 14 }, (_, i) => ({ angle: (base + i * 0.8) % 360, label: `Mercury ${i} 123°` }));
      const size = 520; const fontSize = 11;
      const margin = rimMargins(marks, size, 'clockwise', fontSize);
      const placed = placeRimMarks(marks, { left: margin.x, top: margin.y, size, direction: 'clockwise', fontSize });
      const boxes = placed.map((p) => {
        const w = rimTextWidth(p.label, fontSize);
        const x = p.text.anchor === 'end' ? p.text.x - w : p.text.anchor === 'middle' ? p.text.x - w / 2 : p.text.x;
        return { x, r: x + w, y: p.text.y - fontSize, b: p.text.y };
      });
      boxes.forEach((a, i) => {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.r).toBeLessThanOrEqual(size + 2 * margin.x);
        expect(a.y).toBeGreaterThanOrEqual(-0.001);
        expect(a.b).toBeLessThanOrEqual(size + 2 * margin.y);
        boxes.slice(i + 1).forEach((c) => {
          const overlap = Math.min(a.r, c.r) - Math.max(a.x, c.x) > 0.01 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 0.01;
          expect(overlap, `around ${base}°`).toBe(false);
        });
      });
    }
  });

  it('puts each planet inside the square, in the outer ring at its own degree (0.77)', async () => {
    const { placeInsideMarks } = await import('../src/gann/rim.js');
    const cellOf = (angle: number, direction: 'clockwise' | 'anticlockwise' = 'clockwise') => {
      const [c] = placeInsideMarks([{ angle, label: 'X' }], 5, direction);
      return { x: c!.x, y: c!.y };
    };
    expect(cellOf(0)).toEqual({ x: 5, y: 5 });      // the up-right corner, where 0° is
    expect(cellOf(45)).toEqual({ x: 5, y: 0 });     // east
    expect(cellOf(90)).toEqual({ x: 5, y: -5 });    // lower right
    expect(cellOf(225)).toEqual({ x: -5, y: 0 });   // west
    expect(cellOf(0, 'anticlockwise')).toEqual({ x: 5, y: -5 });
    // Every planet lands on the outer ring, never outside it.
    for (let a = 0; a < 360; a += 7.3) {
      const { x, y } = cellOf(a);
      expect(Math.max(Math.abs(x), Math.abs(y))).toBe(5);
    }
    // Planets close together share a cell, in order of degree.
    const shared = placeInsideMarks([{ angle: 46, label: 'B' }, { angle: 45, label: 'A' }], 5, 'clockwise');
    expect(shared).toHaveLength(1);
    expect(shared[0]!.marks.map((m) => m.label)).toEqual(['A', 'B']);
  });

  it('draws the planets in their cells with a key below, not round the outside (0.77)', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildSquare } = await import('@astro/gann');
    const { SquareOfNineFigure } = await import('../src/gann/SquareOfNineFigure.js');
    const svg = renderToStaticMarkup(<SquareOfNineFigure square={buildSquare({ rings: 5 })} size={520}
      degrees={[{ angle: 45, label: 'Sun 45°', short: 'Su' }, { angle: 46, label: 'Moon 46°', short: 'Mo' }, { angle: 47, label: 'Mars 47°', short: 'Ma' }]} />);
    expect(svg).toContain('data-part="planets-in-cell"');
    expect(svg).toContain('>Su +2<');
    expect(svg).toContain('Moon 46°');
    // Nothing is drawn left of the square or right of it.
    expect(svg).toMatch(/viewBox="0 0 520 /);
  });

  it('draws the edge marks apart from the price cells, and none when not asked', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildSquare } = await import('@astro/gann');
    const { SquareOfNineFigure } = await import('../src/gann/SquareOfNineFigure.js');
    const square = buildSquare({ rings: 2 });
    expect(renderToStaticMarkup(<SquareOfNineFigure square={square} />)).not.toContain('data-part="degrees"');
    const svg = renderToStaticMarkup(<SquareOfNineFigure square={square} degrees={[{ angle: 24, label: 'Sun 24°' }]} />);
    expect(svg).toContain('data-part="degrees"');
    expect(svg).toContain('Sun 24°');
    expect(svg).toContain('270°');
  });

  it('never lets two numbers on a wheel touch, at any divisions, turns or digits (0.54)', async () => {
    const { buildCircle } = await import('@astro/gann');
    const { wheelGeometry } = await import('../src/gann/wheel.js');
    for (const divisions of [2, 3, 4, 8, 12, 24, 36, 52, 90]) {
      for (const turns of [1, 2, 5, 12, 20]) {
        if (divisions * turns > 720) continue;
        for (const [originValue, decimals] of [[1, 0], [25607, 0], [25607.2, 2]] as const) {
          const chart = buildCircle({ divisions, turns, originValue });
          const g = wheelGeometry(chart, decimals, 520);
          expect(g.size).toBeLessThanOrEqual(960.001);
          const boxes = chart.cells.map((c) => {
            const a = (c.angle * Math.PI) / 180; const r = g.radii[c.turn]!;
            return { x: r * Math.sin(a), y: -r * Math.cos(a), w: c.value.toFixed(decimals).length * 0.6 * g.fontSize };
          });
          let touching = 0;
          boxes.forEach((p, i) => {
            for (let j = i + 1; j < boxes.length; j += 1) {
              const q = boxes[j]!;
              if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < g.fontSize) touching += 1;
            }
            // Inside the degree ring.
            if (Math.abs(p.x) + p.w / 2 > (g.size / 2) * 0.985) touching += 1;
          });
          expect(touching, `${divisions} × ${turns}, ${originValue}`).toBe(0);
        }
      }
    }
    // The case a reader asked about keeps a readable size.
    expect(wheelGeometry(buildCircle({ divisions: 24, turns: 5, originValue: 25607 }), 0, 520).fontSize).toBe(11);
  });

  it('marks degrees on the ring outside a wheel or polygon, 0° at the top, clockwise (0.53)', async () => {
    const { placeRingMarks } = await import('../src/gann/rim.js');
    const at = (angle: number) => placeRingMarks([{ angle, label: 'X' }], { cx: 50, cy: 50, radius: 40, fontSize: 10 })[0]!.tick;
    for (const [angle, x, y] of [[0, 50, 10], [90, 90, 50], [180, 50, 90], [270, 10, 50]] as const) {
      expect(at(angle).x).toBeCloseTo(x, 9);
      expect(at(angle).y).toBeCloseTo(y, 9);
    }
  });

  it('keeps ring labels apart, inside the figure and off the ring when planets crowd together (0.53)', async () => {
    const { placeRingMarks, ringMargins, rimTextWidth } = await import('../src/gann/rim.js');
    const size = 520; const fontSize = 11; const radius = 256;
    for (const base of [0, 40, 85, 130, 174, 220, 268, 310, 352]) {
      const marks = [0, 90, 180, 270].map((angle) => ({ angle, label: `${angle}°` }))
        .concat(Array.from({ length: 14 }, (_, i) => ({ angle: (base + i * 0.8) % 360, label: `Mercury ${i} 123°` })));
      const margin = ringMargins(marks, size, radius, fontSize);
      const cx = margin.x + size / 2; const cy = margin.y + size / 2;
      const boxes = placeRingMarks(marks, { cx, cy, radius, fontSize }).map((p) => {
        const w = rimTextWidth(p.label, fontSize);
        const x = p.text.anchor === 'end' ? p.text.x - w : p.text.x;
        return { x, r: x + w, y: p.text.y - fontSize * 0.8, b: p.text.y + fontSize * 0.1 };
      });
      boxes.forEach((a, i) => {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.r).toBeLessThanOrEqual(size + 2 * margin.x);
        expect(a.y).toBeGreaterThanOrEqual(-0.001);
        expect(a.b).toBeLessThanOrEqual(size + 2 * margin.y);
        const nx = Math.max(a.x, Math.min(cx, a.r)); const ny = Math.max(a.y, Math.min(cy, a.b));
        expect(Math.hypot(nx - cx, ny - cy), `around ${base}°`).toBeGreaterThan(radius);
        boxes.slice(i + 1).forEach((c) => {
          const overlap = Math.min(a.r, c.r) - Math.max(a.x, c.x) > 0.01 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 0.01;
          expect(overlap, `around ${base}°`).toBe(false);
        });
      });
    }
  });

  it('draws the ring apart from the price cells on both radial layouts, and none when not asked', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildCircle, buildPolygon } = await import('@astro/gann');
    const { RadialLayoutFigure } = await import('../src/gann/RadialLayoutFigure.js');
    for (const chart of [buildCircle(), buildPolygon()]) {
      expect(renderToStaticMarkup(<RadialLayoutFigure chart={chart} />)).not.toContain('data-part="degrees"');
      const svg = renderToStaticMarkup(<RadialLayoutFigure chart={chart} degrees={[{ angle: 24, label: 'Sun 24°' }]} marks={[{ value: 9999, label: 'OUT' }]} />);
      expect(svg).toContain('data-part="degrees"');
      expect(svg).toContain('Sun 24°');
      expect(svg).toContain('1 value falls outside this chart');
    }
  });

  it('caps the labels in one cell and counts the rest', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildSquare } = await import('@astro/gann');
    const { SquareOfNineFigure } = await import('../src/gann/SquareOfNineFigure.js');

    const svg = renderToStaticMarkup(
      <SquareOfNineFigure
        square={buildSquare({ rings: 2 })}
        marks={['a', 'b', 'c', 'd', 'e'].map((label) => ({ value: 13, label }))}
      />,
    );
    expect(svg).toContain('a b c +2');
  });
});
