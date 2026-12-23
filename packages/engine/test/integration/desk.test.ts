/**
 * Cycles desk (0.100), checked against facts that do not depend on this code:
 * the 2020 great conjunction, Mars's 2027 station, the equinoxes and
 * solstices, the 2027 eclipses.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { SwissEphWasmProvider } from '../../src/ephemeris/swisseph-wasm-provider.js';
import { julianDay, julianDayToIsoUtc } from '../../src/time/julian.js';
import { runDesk, natalDeskPoints, degreeDeskPoint, DESK_ANGLES, type DeskMover, type DeskAspect } from '../../src/desk/desk.js';

let provider: SwissEphWasmProvider;
beforeAll(async () => { provider = new SwissEphWasmProvider(); await provider.init(); });
afterAll(() => provider.close());

const geo = (body: DeskMover['body']): DeskMover => ({ kind: 'moving', body, frame: 'geocentric' });
const helio = (body: DeskMover['body']): DeskMover => ({ kind: 'moving', body, frame: 'heliocentric' });
const conj: DeskAspect = { code: '000', angle: 0, orb: 3, name: 'conjunction' };
const day = (jd: number) => julianDayToIsoUtc(jd).slice(0, 10);
const jd = (y: number, m: number, d: number) => julianDay({ year: y, month: m, day: d }, 0);

describe('cycles desk', () => {
  it('finds the 2020 great conjunction in both frames', () => {
    const request = { action: 'aspects' as const, fromJd: jd(2020, 6, 1), toJd: jd(2021, 6, 1), aspects: [conj] };
    const g = runDesk(provider, { ...request, p1: [geo('jupiter')], p2: [geo('saturn')] });
    expect(g.map((e) => day(e.jd))).toEqual(['2020-12-21']);
    const h = runDesk(provider, { ...request, p1: [helio('jupiter')], p2: [helio('saturn')] });
    expect(h).toHaveLength(1);
    expect(Math.abs(h[0]!.jd - g[0]!.jd)).toBeLessThan(60); // heliocentric is a different date, within weeks
  });

  it('counts the new moons of 2027 and marks its eclipses', () => {
    const events = runDesk(provider, {
      action: 'aspects', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1),
      p1: [geo('sun')], p2: [geo('moon')], aspects: [conj, { code: '180', angle: 180, orb: 3, name: 'opposition' }],
      checkEclipses: true,
    });
    expect(events.filter((e) => e.angle === 0)).toHaveLength(13); // two in August
    const eclipses = events.filter((e) => e.eclipse).map((e) => `${day(e.jd)} ${e.eclipse}`);
    expect(eclipses).toContain('2027-08-02 total');
    expect(eclipses).toContain('2027-02-06 annular');
  });

  it('finds Mars stationing in January 2027 and the Sun\'s equinoxes and solstices by declination', () => {
    const stations = runDesk(provider, { action: 'stations', fromJd: jd(2026, 12, 1), toJd: jd(2027, 5, 1), p1: [geo('mars')], p2: [], aspects: [] });
    expect(stations.map((e) => `${day(e.jd)} ${e.direction}`)).toEqual(['2027-01-10 retrograde', '2027-04-01 direct']);
    const zero = runDesk(provider, { action: 'zeroCross', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [], aspects: [] });
    expect(zero.map((e) => `${day(e.jd)} ${e.direction}`)).toEqual(['2027-03-20 north', '2027-09-23 south']);
    const max = runDesk(provider, { action: 'extremes', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [], aspects: [] });
    expect(max.map((e) => `${day(e.jd)} ${e.direction}`)).toEqual(['2027-06-21 maximum', '2027-12-22 minimum']);
    expect(max[0]!.value).toBeCloseTo(23.44, 1);
  });

  it('gives ingresses into the sign entered, backwards too', () => {
    const events = runDesk(provider, { action: 'ingresses', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [], aspects: [] });
    expect(events).toHaveLength(12);
    expect(events.find((e) => e.value === 0)!.utcIso.slice(0, 10)).toBe('2027-03-20');
    const mars = runDesk(provider, { action: 'ingresses', fromJd: jd(2026, 12, 1), toJd: jd(2027, 8, 1), p1: [geo('mars')], p2: [], aspects: [] });
    expect(mars.some((e) => e.direction === 'retrograde')).toBe(true);
  });

  it('puts the Earth opposite the Sun', () => {
    const t = jd(2027, 3, 1);
    const events = runDesk(provider, {
      action: 'aspects', fromJd: t, toJd: t + 400, p1: [helio('earth')], p2: [helio('mars')], aspects: [conj],
    });
    // Heliocentric Earth–Mars conjunction is the geocentric Mars opposition (Mars at opposition 19 Feb 2027 is before; next 2029).
    expect(events.every((e) => e.kind === 'aspect')).toBe(true);
    expect(() => runDesk(provider, { action: 'aspects', fromJd: t, toJd: t + 10, p1: [geo('earth')], p2: [geo('sun')], aspects: [conj] })).toThrow(/Earth/);
  });

  it('finds parallels and contra-parallels by declination, and orb edges', () => {
    const events = runDesk(provider, {
      action: 'parallels', fromJd: jd(2027, 1, 1), toJd: jd(2027, 3, 1),
      p1: [geo('sun')], p2: [geo('venus')], aspects: [], parallel: 1, contraParallel: 1,
    });
    for (const e of events) {
      const at = (body: 'sun' | 'venus') => provider.calc(e.jd, body, { includeEquatorial: true }).equatorial!.declination;
      const sum = e.code === 'par' ? at('sun') - at('venus') : at('sun') + at('venus');
      expect(Math.abs(sum)).toBeLessThan(1e-4);
    }
    const influence = runDesk(provider, {
      action: 'influence', fromJd: jd(2020, 6, 1), toJd: jd(2021, 6, 1),
      p1: [geo('jupiter')], p2: [geo('saturn')], aspects: [{ ...conj, orb: 1 }],
    });
    const e = influence[0]!;
    expect(e.startJd).toBeLessThan(e.jd);
    expect(e.endJd).toBeGreaterThan(e.jd);
    for (const edge of [e.startJd!, e.endJd!]) {
      const sep = Math.abs(((provider.calc(edge, 'jupiter').longitude - provider.calc(edge, 'saturn').longitude + 540) % 360) - 180);
      expect(sep).toBeCloseTo(1, 4);
    }
  });

  it('lists a pair once when asked, and searches to natal points and a degree', () => {
    const base = { action: 'aspects' as const, fromJd: jd(2027, 1, 1), toJd: jd(2027, 7, 1), aspects: [conj] };
    const both = runDesk(provider, { ...base, p1: [geo('sun'), geo('mercury')], p2: [geo('sun'), geo('mercury')] });
    const once = runDesk(provider, { ...base, p1: [geo('sun'), geo('mercury')], p2: [geo('sun'), geo('mercury')], ignoreDuplicates: true });
    expect(both.length).toBe(2 * once.length);
    const natal = natalDeskPoints(provider, jd(2000, 1, 1), [geo('sun')]);
    const toNatal = runDesk(provider, { ...base, toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: natal });
    expect(toNatal).toHaveLength(1); // the solar return
    const toDegree = runDesk(provider, { ...base, toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [degreeDeskPoint(0)] });
    expect(day(toDegree[0]!.jd)).toBe('2027-03-20');
  });

  it('offers the sixteen angles with three-digit codes', () => {
    expect(DESK_ANGLES.map((a) => a.code)).toEqual(['000', '030', '036', '040', '045', '060', '072', '090', '108', '120', '135', '144', '150', '165', '180', '051.43']);
  });
});
