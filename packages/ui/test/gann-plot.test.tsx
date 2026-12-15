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
  DEFAULT_PLOT, makeScale, priceDomain, priceTicks, clipLine, spreadLabels,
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

  it('draws nothing from an anchor on the last bar, as there is no time after it', () => {
    expect(clipLine(100, 200, -10, DOMAIN)).toBeUndefined();
  });

  it('starts at the anchor, never before it (0.90)', () => {
    // A fan from bar 50 runs forward only; it used to be drawn back to the first bar as well.
    const rising = clipLine(50, 20, 1, DOMAIN)!;
    expect(rising.fromBar).toBe(50);
    expect(rising.toBar).toBe(100);
    const flat = clipLine(50, 100, 0, DOMAIN)!;
    expect(flat.fromBar).toBe(50);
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

describe('spreading price-line labels (0.90)', () => {
  it('leaves labels that do not touch where they are', () => {
    expect(spreadLabels([40, 100, 70], 11, 0, 200)).toEqual([40, 100, 70]);
  });

  it('moves close labels apart, in their own order, and keeps them inside the band', () => {
    const ys = spreadLabels([100, 101, 99, 198], 11, 0, 200);
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(11 - 1e-9);
    expect(ys[2]).toBeLessThan(ys[0]!);
    expect(ys[0]).toBeLessThan(ys[1]!);
    expect(Math.max(...ys)).toBeLessThanOrEqual(200);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });

  it('pushes a crowd at the bottom edge back up', () => {
    const ys = spreadLabels([199, 200, 200], 10, 0, 200);
    expect([...ys].sort((a, b) => a - b)).toEqual([180, 190, 200]);
  });

  it('spreads evenly when they cannot all fit', () => {
    expect(spreadLabels([5, 5, 5], 100, 0, 100)).toEqual([0, 50, 100]);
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
      degrees={[{ angle: 45, label: 'Sun 45°', short: 'Su', body: 'sun' }, { angle: 46, label: 'Moon 46°', short: 'Mo', body: 'moon' }, { angle: 47, label: 'Mars 47°', short: 'Ma', body: 'mars' }]} />);
    expect(svg).toContain('data-part="planets-in-cell"');
    // 0.78: each planet's drawn symbol in the cell, and too many names for one cell leaves the symbols alone.
    const tag = svg.slice(svg.indexOf('data-part="planet-tag"'), svg.indexOf('data-part="degree-key"'));
    expect(tag.match(/scale\(/g)).toHaveLength(3);
    expect(tag).not.toContain('>Su<');
    expect(svg).toContain('Moon 46°');
    // The key carries the symbol too, and a point with no drawing keeps its short name.
    expect(svg).toContain('data-part="degree-key"');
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

  it('grows the square and the polygon with their rings, so the numbers keep reading size (0.80)', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildSquare, buildPolygon, polygonPoint } = await import('@astro/gann');
    const { SquareOfNineFigure } = await import('../src/gann/SquareOfNineFigure.js');
    const { polygonGeometry } = await import('../src/gann/wheel.js');
    const { figureStyle } = await import('../src/gann/zoom.js');
    const sizeOf = (rings: number) => {
      const svg = renderToStaticMarkup(<SquareOfNineFigure square={buildSquare({ originValue: 22650, increment: 1, rings })} />);
      return Number(/viewBox="0 0 (\d+(?:\.\d+)?)/.exec(svg)![1]);
    };
    expect(sizeOf(2)).toBe(520);
    // Ten rings of five-digit prices: 21 cells, each wide enough for 12px numbers.
    expect(sizeOf(10)).toBeGreaterThanOrEqual(21 * (5 * 0.6 * 12 + 10) - 1e-6);
    expect(sizeOf(20)).toBeGreaterThan(sizeOf(10));

    for (const sides of [3, 4, 6, 8, 12]) {
      for (const rings of [1, 5, 10, 20]) {
        const chart = buildPolygon({ sides, rings, originValue: 25607 });
        const g = polygonGeometry(chart, 0, 520);
        expect(g.size).toBeLessThanOrEqual(3200.001);
        const step = (g.size / 2) * 0.86 / rings;
        const boxes = chart.cells.filter((c) => c.ring > 0).map((c) => {
          const [x, y] = polygonPoint(c);
          return { x: x * step, y: -y * step, w: c.value.toFixed(0).length * 0.6 * g.fontSize };
        });
        let touching = 0;
        boxes.forEach((p, i) => {
          for (let j = i + 1; j < boxes.length; j += 1) {
            const q = boxes[j]!;
            if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < g.fontSize) touching += 1;
          }
        });
        expect(touching, `${sides} sides, ${rings} rings`).toBe(0);
        if (g.size < 3200) expect(g.fontSize).toBeCloseTo(12, 6);
      }
    }

    expect(figureStyle(900, 'fit', true)).toMatchObject({ width: '100%', maxWidth: '900px' });
    expect(figureStyle(900, 0.5, true)).toMatchObject({ width: '450px', maxWidth: 'none' });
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
          expect(g.size).toBeLessThanOrEqual(3200.001);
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

  it('draws the planets on the outermost ring, apart from the price cells, on both radial layouts, and none when not asked (0.78)', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { buildCircle, buildPolygon } = await import('@astro/gann');
    const { RadialLayoutFigure } = await import('../src/gann/RadialLayoutFigure.js');
    for (const chart of [buildCircle(), buildPolygon()]) {
      expect(renderToStaticMarkup(<RadialLayoutFigure chart={chart} />)).not.toContain('data-part="degrees"');
      const svg = renderToStaticMarkup(<RadialLayoutFigure chart={chart} degrees={[{ angle: 24, label: 'Sun 24°', short: 'Su', body: 'sun' }, { angle: 200, label: 'Ascendant 200°', short: 'As' }]} marks={[{ value: 9999, label: 'OUT' }]} />);
      expect(svg).toContain('data-part="degrees"');
      expect(svg.match(/data-part="planets-on-ring"/g)).toHaveLength(2);
      expect(svg).toContain('data-part="planet-tag"');
      expect(svg).toContain('>As<');
      expect(svg).toContain('Sun 24°');
      expect(svg).toContain('1 value falls outside this chart');
    }
  });

  it('puts each degree on the outermost ring’s value nearest it, 0° at the top and clockwise (0.78)', async () => {
    const { placeOnOuterRing } = await import('../src/gann/rim.js');
    // Eight values a ring, one ring out: 0° at the top, 90° to the right.
    const cells = [
      { x: 0, y: 0, ring: 0 },
      ...Array.from({ length: 8 }, (_, i) => ({ x: Math.sin((i * 45 * Math.PI) / 180), y: Math.cos((i * 45 * Math.PI) / 180), ring: 1 })),
    ];
    const at = (angle: number) => placeOnOuterRing([{ angle, label: 'X' }], cells)[0]!.index;
    expect(at(0)).toBe(1);
    expect(at(90)).toBe(3);
    expect(at(350)).toBe(1);
    expect(at(200)).toBe(5);
    // Never the centre, and planets near one value share it, in order of degree.
    expect(placeOnOuterRing([{ angle: 10, label: 'B' }, { angle: 5, label: 'A' }], cells)).toEqual([{ index: 1, marks: [{ angle: 5, label: 'A' }, { angle: 10, label: 'B' }] }]);
  });

  it('draws a crowded planet tag smaller so it stays inside its cell, and names As in the key box (0.79)', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { planetTagWidth, DegreeKey, layoutDegreeKey } = await import('../src/gann/degreeKey.js');
    const { resolveTheme } = await import('../src/chart-wheel/theme.js');
    const three = [
      { angle: 1, label: 'Sun 1°', short: 'Su', body: 'sun' },
      { angle: 2, label: 'Moon 2°', short: 'Mo', body: 'moon' },
      { angle: 3, label: 'Mars 3°', short: 'Ma', body: 'mars' },
    ];
    expect(planetTagWidth(three, 22, 9)).toBeLessThanOrEqual(22 + 1e-9);
    expect(planetTagWidth(three.slice(0, 1), 60, 9)).toBeGreaterThan(planetTagWidth(three.slice(0, 1), 12, 9));
    const as = [{ angle: 13, label: 'Ascendant 13°', short: 'As' }];
    const key = renderToStaticMarkup(
      <svg><DegreeKey layout={layoutDegreeKey(as, 400, 11)} left={0} top={20} fontSize={11} colours={resolveTheme()} /></svg>,
    );
    // Once in the box, once beside it.
    expect(key.match(/>As</g)?.length).toBe(2);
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
