/**
 * The Planet degrees tab (0.66): the pure pieces of the chart. Line cuts at
 * 0°/360°, the sampling step, which planets are too fast to draw, the time
 * ticks and the colours. No planet positions are needed here.
 */
import { describe, expect, it } from 'vitest';
import { LINE, MAX_POINTS, PLANET_IDS, degreeTicks, exchangeClock, fitWindow, followRange, linePath, nearestIndex, rangeFor, sampleJds, stepHoursFor, timeTicks, tooFast } from '../src/components/finastro/PlanetPathsTab.js';

const x = (i: number): number => i * 10;
const y = (deg: number): number => deg;

describe('a planet line (0.66)', () => {
  it('runs straight when it does not cross 0°/360°', () => {
    expect(linePath([100, 110, 120], x, y)).toBe('M0,100L10,110L20,120');
  });
  it('is cut at 360° going forward and goes on from 0°, meeting the edge where it crosses', () => {
    // 350° to 10° is 20° forward; 360° is reached halfway.
    expect(linePath([350, 10], x, y)).toBe('M0,350L5,360M5,0L10,10');
  });
  it('is cut at 0° going backward (retrograde) and goes on from 360°', () => {
    expect(linePath([10, 350], x, y)).toBe('M0,10L5,0M5,360L10,350');
  });
  it('places the cut in proportion to the distance to the edge', () => {
    // 355° to 15°: 5° of 20° to the edge, a quarter of the way.
    expect(linePath([355, 15], x, y)).toBe('M0,355L2.5,360M2.5,0L10,15');
  });
});

describe('the sampling step (0.66)', () => {
  it('keeps a line near 1,200 points', () => {
    expect(stepHoursFor(30)).toBe(1);
    expect(stepHoursFor(182)).toBe(4);
    expect(stepHoursFor(366)).toBe(8);
    expect(stepHoursFor(7304)).toBe(168);
  });
  it('goes past a month in whole days for very long spans', () => {
    const step = stepHoursFor(146_000);
    expect(step % 24).toBe(0);
    expect((146_000 * 24) / step).toBeLessThanOrEqual(1200);
  });
  it('leaves out a planet that would move over 45° between two points', () => {
    expect(tooFast('moon', 24)).toBe(false);
    expect(tooFast('moon', 168)).toBe(true);
    expect(tooFast('sun', 168)).toBe(false);
    expect(PLANET_IDS.filter((id) => tooFast(id, 168))).toEqual(['moon']);
  });
});

describe('time ticks (0.66)', () => {
  const place = { timezone: 'UTC', label: 'Test', latitude: 0, longitude: 0 };
  const jan2026 = 2461041.5; // 2026-01-01 00:00 UTC

  it('falls on the first of every other month across a year', () => {
    const ticks = timeTicks(jan2026, jan2026 + 365, place);
    // Jan, Mar, May, Jul, Sep, Nov and the end date, 1 January 2027.
    expect(ticks.map((t) => t.kind)).toEqual(Array(7).fill('month'));
    expect(ticks[6]!.jd).toBeCloseTo(jan2026 + 365, 6);
    expect(ticks[0]!.jd).toBeCloseTo(jan2026, 6);
    expect(ticks[1]!.jd).toBeCloseTo(jan2026 + 59, 6); // 1 March
  });
  it('falls on round years across twenty years, eight at most', () => {
    const ticks = timeTicks(jan2026, jan2026 + 7305, place);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks.length).toBeLessThanOrEqual(8);
    expect(new Set(ticks.map((t) => t.kind))).toEqual(new Set(['year']));
  });
  it('falls on days across a month and on hours across a day', () => {
    const month = timeTicks(jan2026, jan2026 + 30, place);
    expect(month.length).toBeLessThanOrEqual(8);
    expect(month.every((t) => t.kind === 'day')).toBe(true);
    const day = timeTicks(jan2026, jan2026 + 1, place);
    expect(day.map((t) => t.kind)).toEqual(Array(day.length).fill('hour'));
    expect(day.length).toBeLessThanOrEqual(9);
  });
});

describe('line colours (0.66)', () => {
  it('give every planet its own colour in each theme', () => {
    for (const mode of ['light', 'dark'] as const) {
      const colours = PLANET_IDS.map((id) => LINE[id][mode].toLowerCase());
      expect(new Set(colours).size).toBe(PLANET_IDS.length);
    }
  });
  it('mark the outer planets and the nodes with dashes as well, so colour is not the only cue', () => {
    expect(['uranus', 'neptune', 'pluto', 'rahu', 'ketu'].every((id) => LINE[id as keyof typeof LINE].dash)).toBe(true);
  });
});

describe('five-minute points (0.68)', () => {
  const moment = { time: '10:00', place: { timezone: 'UTC', label: 'Test', latitude: 0, longitude: 0 } } as Parameters<typeof rangeFor>[0];
  const jan2026 = 2461041.5; // 2026-01-01 00:00 UTC

  it('fill a whole day from 00:00 to 24:00, so they land on 09:15, 09:20 and so on', () => {
    const r = rangeFor(moment, '2026-01-01', '2026-01-01', '5m');
    expect(r.ok).toBe(true);
    expect(r.subDay).toBe(true);
    expect(r.fromJd).toBeCloseTo(jan2026, 9);
    expect(r.toJd).toBeCloseTo(jan2026 + 1, 9);
    expect(r.points).toBe(24 * 12 + 1);
    // 09:15 is point 111.
    expect(r.fromJd + (111 * r.stepHours) / 24).toBeCloseTo(jan2026 + 9.25 / 24, 9);
  });
  it('cover a week in 2,017 points and stop at the cap past about 41 days', () => {
    expect(rangeFor(moment, '2026-01-01', '2026-01-07', '5m').points).toBe(7 * 288 + 1);
    expect(rangeFor(moment, '2026-01-01', '2026-02-10', '5m').points).toBeLessThanOrEqual(MAX_POINTS);
    expect(rangeFor(moment, '2026-01-01', '2026-02-11', '5m').points).toBeGreaterThan(MAX_POINTS);
  });
  it('keep the moment’s clock time for points a day or more apart, where one date alone is not a range', () => {
    const daily = rangeFor(moment, '2026-01-01', '2026-01-31', '1d');
    expect(daily.subDay).toBe(false);
    expect(daily.fromJd).toBeCloseTo(jan2026 + 10 / 24, 9);
    expect(daily.points).toBe(31);
    expect(rangeFor(moment, '2026-01-01', '2026-01-01', '1d').ok).toBe(false);
    expect(rangeFor(moment, '2026-01-02', '2026-01-01', '5m').ok).toBe(false);
  });
  it('choose hourly points for one day when left automatic', () => {
    const r = rangeFor(moment, '2026-01-01', '2026-01-01', 'auto');
    expect(r.stepHours).toBe(1);
    expect(r.points).toBe(25);
  });
});

describe('points on the clock, where clocks change (0.89)', () => {
  const london = { time: '10:00', place: { timezone: 'Europe/London', label: 'London', latitude: 51.5, longitude: -0.1 } } as Parameters<typeof rangeFor>[0];
  const clockOf = (jd: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(Math.round((jd - 2440587.5) * 1440) * 60_000);
  it('takes a day’s point at the clock time on every date, summer time or not', () => {
    const r = rangeFor(london, '2026-01-01', '2026-12-31', '1d');
    const jds = sampleJds(london, '2026-01-01', r);
    expect(jds.length).toBe(365);
    expect(new Set(Array.from(jds, clockOf))).toEqual(new Set(['10:00']));
  });
  it('never puts the last point after To', () => {
    const r = rangeFor(london, '2026-01-01', '2026-06-30', '1d');
    const jds = sampleJds(london, '2026-01-01', r);
    expect(jds.length).toBe(181);
    expect(jds[jds.length - 1]).toBeCloseTo(r.toJd, 9);
  });
});

describe('following the Price chart on the exchange’s clock (0.89)', () => {
  it('reads each day at the 15:30 IST close whatever the Calculation moment’s time and place', () => {
    const elsewhere = { time: '10:00', place: { timezone: 'America/New_York', label: 'NY', latitude: 40.7, longitude: -74 } } as Parameters<typeof rangeFor>[0];
    const clock = exchangeClock(elsewhere);
    const f = followRange(clock, { from: '2026-11-02', to: '2026-11-06', tf: '1D', label: '' });
    const r = rangeFor(clock, f.from, f.to, f.step);
    // 2026-11-02 15:30 IST is 10:00 UTC.
    expect(r.fromJd).toBeCloseTo(Date.UTC(2026, 10, 2, 10, 0) / 86_400_000 + 2440587.5, 9);
    // Intraday candles: whole days from IST midnight, so 5-minute points land on 09:15.
    const intra = rangeFor(clock, '2026-11-02', '2026-11-02', '5m');
    expect(intra.fromJd).toBeCloseTo(Date.UTC(2026, 10, 1, 18, 30) / 86_400_000 + 2440587.5, 9);
  });
});

describe('a degree scale fitted to the planets shown (0.89)', () => {
  it('holds a slow planet crossing 0° in a narrow window round 0°', () => {
    const saturn = Float64Array.from({ length: 30 }, (_, i) => (355 + i * 0.3) % 360);
    const w = fitWindow([saturn])!;
    expect(w.span).toBeGreaterThan(8.7);
    expect(w.span).toBeLessThan(12);
    // 355° is inside the window, just past its start.
    expect((((355 - w.lo) % 360) + 360) % 360).toBeLessThan(2);
  });
  it('leaves the whole circle to lines that fill it', () => {
    const moon = Float64Array.from({ length: 60 }, (_, i) => (i * 13) % 360);
    expect(fitWindow([moon])).toBeNull();
    expect(fitWindow([])).toBeNull();
  });
  it('counts the degrees between points, not only the points', () => {
    // Two points 40° apart: the stretch between is passed through, so the window is at least 40° wide.
    expect(fitWindow([Float64Array.from([100, 140])])!.span).toBeGreaterThanOrEqual(40);
  });
  it('labels round degrees, a sign’s start among them', () => {
    expect(degreeTicks(355, 10)).toEqual([355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 365]);
    expect(degreeTicks(100, 60)).toEqual([100, 110, 120, 130, 140, 150, 160]);
  });
  it('finds the point nearest an instant', () => {
    expect(nearestIndex([1, 2, 3, 4], 2.4)).toBe(1);
    expect(nearestIndex([1, 2, 3, 4], 9)).toBe(3);
    expect(nearestIndex([1, 2, 3, 4], -1)).toBe(0);
  });
});
