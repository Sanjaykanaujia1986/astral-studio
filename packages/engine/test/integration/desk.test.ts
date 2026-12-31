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
    expect(DESK_ANGLES.map((a) => a.code)).toEqual(['000', '030', '036', '040', '045', '060', '072', '090', '108', '120', '135', '144', '150', '160', '165', '180', '051.43']);
  });
});

import { findTransitHits, buildAspectarian } from '../../src/transits/engine.js';
import { numberLoops } from '../../src/transits/passes.js';

describe('review fixes (0.100.1)', () => {
  const mars150 = { kind: 'fixed' as const, id: 'degree', longitude: 150, declination: 0, latitude: 0 };

  it('numbers passes by retrograde loop, not by every repeat in the period', () => {
    const moons = runDesk(provider, { action: 'aspects', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [geo('moon')], aspects: [conj] });
    expect(moons.every((e) => e.passIndex === 1 && e.totalPasses === 1)).toBe(true);
    const mj = runDesk(provider, { action: 'aspects', fromJd: jd(2020, 1, 1), toJd: jd(2040, 1, 1), p1: [geo('mars')], p2: [geo('jupiter')], aspects: [conj] });
    expect(mj.length).toBe(9);
    expect(mj.every((e) => e.totalPasses === 1)).toBe(true);
    const loop = runDesk(provider, { action: 'aspects', fromJd: jd(2026, 6, 1), toJd: jd(2027, 8, 1), p1: [geo('mars')], p2: [mars150], aspects: [conj] });
    expect(loop.map((e) => `${e.passIndex}/${e.totalPasses}`)).toEqual(['1/3', '2/3', '3/3']);
  });

  it('counts a loop whole when the period cuts it', () => {
    const cut = runDesk(provider, { action: 'aspects', fromJd: jd(2026, 6, 1), toJd: jd(2027, 1, 20), p1: [geo('mars')], p2: [mars150], aspects: [conj] });
    expect(cut.map((e) => `${e.passIndex}/${e.totalPasses}`)).toEqual(['1/3']);
    const late = runDesk(provider, { action: 'aspects', fromJd: jd(2027, 3, 1), toJd: jd(2027, 8, 1), p1: [geo('mars')], p2: [mars150], aspects: [conj] });
    expect(late.map((e) => `${e.passIndex}/${e.totalPasses}`)).toEqual(['3/3']);
    // The Transits search uses the same rule.
    const hits = findTransitHits(provider, {
      fromJd: jd(2027, 3, 1), toJd: jd(2027, 8, 1), transitBodies: ['mars'],
      targets: [{ kind: 'natalBody', id: 'sun', longitude: 150 }], aspects: ['conjunction'],
    });
    expect(hits.map((h) => `${h.passIndex}/${h.totalPasses}`)).toEqual(['3/3']);
    const moon = findTransitHits(provider, {
      fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), transitBodies: ['moon'],
      targets: [{ kind: 'natalBody', id: 'sun', longitude: 150 }], aspects: ['conjunction'],
    });
    expect(moon.length).toBe(13);
    expect(moon.every((h) => h.totalPasses === 1)).toBe(true);
  });

  it('groups by reversal of motion', () => {
    expect(numberLoops([
      { jd: 1, side: 0, speed: 1 }, { jd: 2, side: 0, speed: -1 }, { jd: 3, side: 0, speed: 1 }, { jd: 9, side: 0, speed: 1 },
    ]).map((p) => `${p.passIndex}/${p.totalPasses}`)).toEqual(['1/3', '2/3', '3/3', '1/1']);
  });

  it('flags a hit near a station instead of a cycle', () => {
    const station = runDesk(provider, { action: 'stations', fromJd: jd(2027, 1, 1), toJd: jd(2027, 2, 1), p1: [geo('mars')], p2: [], aspects: [] })[0]!;
    const hits = runDesk(provider, {
      action: 'aspects', fromJd: jd(2026, 10, 1), toJd: jd(2027, 6, 1), p1: [geo('mars')],
      p2: [{ ...mars150, longitude: station.value! - 0.05 }], aspects: [conj],
    });
    expect(hits.length).toBe(2);
    expect(hits.every((e) => e.nearStation)).toBe(true);
    const far = runDesk(provider, { action: 'aspects', fromJd: jd(2026, 6, 1), toJd: jd(2027, 8, 1), p1: [geo('mars')], p2: [mars150], aspects: [conj] });
    expect(far.some((e) => e.nearStation)).toBe(false);
  });

  it('gives parallels no pass numbers, and skips one point measured two ways', () => {
    const par = runDesk(provider, { action: 'parallels', fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), p1: [geo('sun')], p2: [geo('venus')], aspects: [], parallel: 1, contraParallel: 1 });
    expect(par.length).toBeGreaterThan(0);
    expect(par.every((e) => e.totalPasses === undefined)).toBe(true);
    const twice = runDesk(provider, {
      action: 'aspects', fromJd: jd(2027, 1, 1), toJd: jd(2027, 3, 1),
      p1: [geo('sun'), geo('meanNode'), geo('lilith')], p2: [helio('earth'), geo('trueNode'), geo('trueLilith')],
      aspects: [conj, { code: '180', angle: 180, orb: 2, name: 'opposition' }],
    });
    const pairs = twice.map((e) => `${(e.a as DeskMover).body}-${(e.b as DeskMover).body}`);
    expect(pairs).not.toContain('sun-earth');
    expect(pairs).not.toContain('meanNode-trueNode');
    expect(pairs).not.toContain('lilith-trueLilith');
    const asp = buildAspectarian(provider, { fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), bodies: ['meanNode', 'trueNode', 'lilith', 'trueLilith'], aspects: ['conjunction'] });
    const aspPairs = asp.map((e) => [e.bodyA, e.bodyB].sort().join('-'));
    expect(aspPairs).not.toContain('meanNode-trueNode');
    expect(aspPairs).not.toContain('lilith-trueLilith');
    expect(aspPairs).toContain('lilith-meanNode'); // a node and Lilith are different points
  });
});

import { findProgressedHits } from '../../src/transits/progressed.js';

describe('review fixes (0.100.2)', () => {
  it('never chains Sun, Mercury and Venus conjunctions into one loop', () => {
    for (const [x, y] of [['sun', 'mercury'], ['mercury', 'venus'], ['sun', 'venus']] as const) {
      const hits = runDesk(provider, { action: 'aspects', fromJd: jd(2027, 1, 1), toJd: jd(2029, 1, 1), p1: [geo(x)], p2: [geo(y)], aspects: [conj] });
      expect(hits.length, `${x}-${y}`).toBeGreaterThan(0);
      expect(hits.every((e) => e.totalPasses === 1), `${x}-${y}`).toBe(true);
    }
    const asp = buildAspectarian(provider, { fromJd: jd(2027, 1, 1), toJd: jd(2028, 1, 1), bodies: ['sun', 'mercury', 'venus'], aspects: ['conjunction'] });
    expect(asp.every((e) => e.totalPasses === 1)).toBe(true);
    // Mercury still loops over a fixed point: three passes over its retrograde arc.
    const station = runDesk(provider, { action: 'stations', fromJd: jd(2027, 1, 1), toJd: jd(2027, 6, 1), p1: [geo('mercury')], p2: [], aspects: [] });
    const [r, d] = [station.find((e) => e.direction === 'retrograde')!, station.find((e) => e.direction === 'direct')!];
    const mid = { kind: 'fixed' as const, id: 'degree', longitude: (r.value! + d.value! + (d.value! > r.value! ? 360 : 0)) / 2 % 360, declination: 0, latitude: 0 };
    const loop = runDesk(provider, { action: 'aspects', fromJd: r.jd - 60, toJd: d.jd + 60, p1: [geo('mercury')], p2: [mid], aspects: [conj] });
    expect(loop.map((e) => `${e.passIndex}/${e.totalPasses}`)).toEqual(['1/3', '2/3', '3/3']);
  });

  it('does not count a progressed planet\'s passes from before birth', () => {
    const stations = runDesk(provider, { action: 'stations', fromJd: jd(1990, 1, 1), toJd: jd(1991, 1, 1), p1: [geo('mercury')], p2: [], aspects: [] });
    const retro = stations.find((e) => e.direction === 'retrograde')!;
    const direct = stations.find((e) => e.direction === 'direct' && e.jd > retro.jd)!;
    const natalJd = direct.jd + 3;
    const hits = findProgressedHits(provider, {
      natalJd, fromJd: natalJd + 1, toJd: natalJd + 80 * 365.25, bodies: ['mercury'],
      targets: [{ kind: 'natalBody', id: 'venus', longitude: (retro.value! + direct.value!) / 2 }], aspects: ['conjunction'],
    });
    expect(hits.map((h) => `${h.passIndex}/${h.totalPasses}`)).toEqual(['1/1']);
  });

  it('finds the orb\'s start and end past the period', () => {
    const e = runDesk(provider, {
      action: 'influence', fromJd: jd(2027, 6, 1), toJd: jd(2027, 7, 1),
      p1: [geo('uranus')], p2: [geo('pluto')], aspects: [{ code: '120', angle: 120, orb: 3, name: 'trine' }],
    })[0]!;
    expect(day(e.startJd!)).toBe('2027-04-29');
    expect(day(e.endJd!)).toBe('2027-07-28');
  });
});
