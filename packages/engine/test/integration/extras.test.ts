/**
 * The extra bodies and harmonic aspects of 0.99.
 *
 * Asteroid positions are held to orbital facts rather than to copied tables:
 * each body's distance from the Sun must stay between its perihelion and
 * aphelion (q = a(1 - e), Q = a(1 + e), from the published orbital elements),
 * which a wrong body number or a missing file would fail at once.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { SwissEphWasmProvider } from '../../src/ephemeris/swisseph-wasm-provider.js';
import { ALL_BODIES, EXTRA_BODIES, type Body } from '../../src/ephemeris/types.js';
import { ALL_ASPECTS, ASPECT_DEFINITIONS, EVERY_ASPECT, HARMONIC_ASPECTS } from '../../src/aspects/definitions.js';
import { julianDay } from '../../src/time/julian.js';
import { separation } from '../../src/math/angles.js';

let provider: SwissEphWasmProvider;

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
}, 60_000);
afterAll(() => provider.close());

/** Perihelion and aphelion in AU, from a and e, with a little slack for perturbations. */
const SUN_DISTANCE: Readonly<Partial<Record<Body, readonly [number, number]>>> = {
  ceres: [2.55 - 0.05, 2.98 + 0.05],
  pallas: [2.13 - 0.05, 3.41 + 0.05],
  juno: [1.98 - 0.05, 3.35 + 0.05],
  vesta: [2.15 - 0.05, 2.57 + 0.05],
  pholus: [8.7 - 0.3, 31.9 + 0.3],
};

describe('extra bodies (0.99)', () => {
  it('keeps the charts unchanged: the extras are offered, not added', () => {
    for (const body of EXTRA_BODIES) expect(ALL_BODIES).not.toContain(body);
  });

  it('places each asteroid at a distance from the Sun its orbit allows', () => {
    const start = julianDay({ year: 1990, month: 1, day: 1 }, 0);
    for (const [body, [q, Q]] of Object.entries(SUN_DISTANCE) as [Body, [number, number]][]) {
      const distances: number[] = [];
      for (let k = 0; k < 120; k += 1) {
        distances.push(provider.calc(start + k * 100, body, { frame: 'heliocentric' }).distanceAu);
      }
      expect(Math.min(...distances), body).toBeGreaterThan(q);
      expect(Math.max(...distances), body).toBeLessThan(Q);
    }
  });

  it('gives each asteroid its own place, not a copy of another body', () => {
    const jd = julianDay({ year: 2026, month: 12, day: 23 }, 0);
    const longitudes = (['sun', 'chiron', ...EXTRA_BODIES] as Body[]).map((b) => provider.calc(jd, b).longitude);
    expect(new Set(longitudes.map((l) => l.toFixed(3))).size).toBe(longitudes.length);
  });

  it('keeps the true Black Moon within its swing about the mean one', () => {
    const start = julianDay({ year: 2020, month: 1, day: 1 }, 0);
    let widest = 0;
    for (let k = 0; k < 400; k += 1) {
      const jd = start + k * 1.7;
      widest = Math.max(widest, separation(provider.calc(jd, 'trueLilith').longitude, provider.calc(jd, 'lilith').longitude));
    }
    // The osculating apogee swings up to about 30° either side of the mean.
    expect(widest).toBeGreaterThan(5);
    expect(widest).toBeLessThan(35);
  });

  it('says why Chiron and the asteroids stop where their files do (0.103)', () => {
    // The bundled seas_18.se1 holds 1800–2399; the planets fall back to Moshier, these cannot.
    for (const year of [1700, 2450]) {
      const jd = julianDay({ year, month: 6, day: 1 }, 0);
      for (const body of ['chiron', 'pallas'] as const) {
        let code: unknown;
        try { provider.calc(jd, body); } catch (cause) { code = (cause as { code?: unknown }).code; }
        expect(code, `${body} ${year}`).toBe('bodyOutsideFiles');
      }
      expect(Number.isFinite(provider.calc(jd, 'saturn').longitude)).toBe(true);
    }
    expect(Number.isFinite(provider.calc(julianDay({ year: 2000, month: 1, day: 1 }, 0), 'pallas').longitude)).toBe(true);
  });
});

describe('harmonic aspects (0.99)', () => {
  it('leaves the eleven classical aspects as the chart set', () => {
    expect(ALL_ASPECTS).toHaveLength(11);
    for (const a of HARMONIC_ASPECTS) expect(ALL_ASPECTS).not.toContain(a);
    expect(EVERY_ASPECT).toHaveLength(16);
  });

  it('uses the exact harmonic angles', () => {
    expect(ASPECT_DEFINITIONS.decile.angle).toBe(36);
    expect(ASPECT_DEFINITIONS.novile.angle).toBe(40);
    expect(ASPECT_DEFINITIONS.septile.angle).toBeCloseTo(51.428571, 6);
    expect(ASPECT_DEFINITIONS.tridecile.angle).toBe(108);
    expect(ASPECT_DEFINITIONS.quindecile.angle).toBe(165);
  });
});

import { findDistanceEvents, findEclipses, findLatitudeEvents } from '../../src/events/orbit.js';
import { findProgressedHits } from '../../src/transits/progressed.js';
import { buildAspectarian } from '../../src/transits/engine.js';
import { secondaryProgression } from '../../src/progressions/engine.js';
import { calculateNatalChart } from '../../src/chart/natal.js';
import { targetsFromChart } from '../../src/transits/engine.js';
import { aspectError } from '../../src/aspects/engine.js';

const jdOf = (y: number, m: number, d: number, h = 0) => julianDay({ year: y, month: m, day: d }, h);

describe('eclipses (0.99)', () => {
  it('finds the four eclipses of 2024 with their published types and dates', () => {
    const found = findEclipses(provider, { fromJd: jdOf(2024, 1, 1), toJd: jdOf(2025, 1, 1) });
    const summary = found.map((e) => `${e.eclipse} ${e.type} ${e.utcIso.slice(0, 10)}`);
    expect(summary).toEqual([
      'lunar penumbral 2024-03-25',
      'solar total 2024-04-08',
      'lunar partial 2024-09-18',
      'solar annular 2024-10-02',
    ]);
    // Greatest eclipse of 8 April 2024: 18:17 UT.
    const april = found[1]!;
    expect(Math.abs(april.jd - jdOf(2024, 4, 8, 18 + 17 / 60)) * 1440).toBeLessThan(3);
  });
});

describe('fixed stars (0.99)', () => {
  it('places Regulus and Spica where the catalogue puts them for 2000', () => {
    const jd = jdOf(2000, 1, 1, 12);
    expect(provider.fixedStar(jd, 'Regulus').longitude).toBeCloseTo(149.83, 1);
    expect(provider.fixedStar(jd, 'Spica').longitude).toBeCloseTo(203.84, 1);
    expect(() => provider.fixedStar(jd, 'Nostar')).toThrow();
  });
});

describe('latitude and distance events (0.99)', () => {
  it('has the Moon cross the ecliptic northward at its true node', () => {
    const events = findLatitudeEvents(provider, { fromJd: jdOf(2026, 1, 1), toJd: jdOf(2026, 7, 1), bodies: ['moon'] });
    const north = events.filter((e) => e.type === 'northward');
    expect(north.length).toBeGreaterThanOrEqual(6);
    for (const e of north) {
      expect(Math.abs(e.latitude)).toBeLessThan(1e-5);
      expect(separation(e.longitude, provider.calc(e.jd, 'trueNode').longitude)).toBeLessThan(0.5);
    }
    const max = events.filter((e) => e.type === 'maximum');
    for (const e of max) expect(e.latitude).toBeGreaterThan(4.9);
  });

  it('alternates Mars perihelion and aphelion one orbit apart, at its smallest distance', () => {
    const events = findDistanceEvents(provider, { fromJd: jdOf(2015, 1, 1), toJd: jdOf(2026, 1, 1), bodies: ['mars'], from: 'sun' });
    const peri = events.filter((e) => e.type === 'perihelion');
    expect(peri.length).toBeGreaterThanOrEqual(5);
    for (let k = 1; k < peri.length; k += 1) expect(peri[k]!.jd - peri[k - 1]!.jd).toBeCloseTo(687, -1);
    for (const e of peri) expect(e.distanceAu).toBeCloseTo(1.381, 2);
    expect(events.map((e) => e.type).join(',')).not.toMatch(/perihelion,perihelion|aphelion,aphelion/);
  });
});

describe('heliocentric aspectarian (0.99)', () => {
  it('finds the 2020 great conjunction from the Sun too, without retrograde repeats', () => {
    const helio = buildAspectarian(provider, {
      fromJd: jdOf(2020, 6, 1), toJd: jdOf(2021, 6, 1), bodies: ['jupiter', 'saturn'], aspects: ['conjunction'], frame: 'heliocentric',
    });
    expect(helio).toHaveLength(1);
    expect(helio[0]!.exactUtcIso).toMatch(/^2020-1[01]/);
    expect(() => buildAspectarian(provider, {
      fromJd: jdOf(2020, 6, 1), toJd: jdOf(2020, 7, 1), bodies: ['sun', 'mars'], aspects: ['square'], frame: 'heliocentric',
    })).toThrow();
  });
});

describe('progressed to natal aspects (0.99)', () => {
  it('reports aspects that are exact on the progressed chart of that date', () => {
    const natal = calculateNatalChart(provider, {
      date: { year: 1990, month: 1, day: 15 }, time: { hour: 9, minute: 0, second: 0 },
      zone: { kind: 'fixedOffset', offsetMinutes: 0 }, place: { latitude: 19, longitude: 73 },
    });
    const hits = findProgressedHits(provider, {
      natalJd: natal.jdUT, fromJd: jdOf(2010, 1, 1), toJd: jdOf(2030, 1, 1),
      bodies: ['sun', 'moon', 'mercury', 'venus', 'mars'], targets: targetsFromChart(natal), aspects: ['conjunction', 'square', 'trine', 'sextile', 'opposition'],
    });
    expect(hits.length).toBeGreaterThan(20);
    for (const hit of hits.slice(0, 30)) {
      const progressed = secondaryProgression(provider, { natalJd: natal.jdUT, targetJd: hit.exactJd, place: natal.place });
      const lon = progressed.chart.bodies.find((b) => b.position.body === hit.transitBody)!.position.longitude;
      expect(Math.abs(aspectError(lon, hit.target.longitude, ASPECT_DEFINITIONS[hit.aspect].angle))).toBeLessThan(1e-4);
      expect(hit.exactJd).toBeGreaterThanOrEqual(jdOf(2010, 1, 1));
    }
    // The progressed Sun moves about a degree a year.
    const sun = hits.find((h) => h.transitBody === 'sun')!;
    expect(sun.speedPerYear).toBeGreaterThan(0.95);
    expect(sun.speedPerYear).toBeLessThan(1.03);
  });
});

import { FIXED_STARS, degreeTarget, fixedStarTargets } from '../../src/transits/stars.js';
import { findTransitHits } from '../../src/transits/engine.js';

describe('fixed-star and degree targets (0.99)', () => {
  it('resolves every offered star, sidereal ones by the ayanamsha', () => {
    const jd = jdOf(2026, 6, 1);
    const tropical = fixedStarTargets(provider, FIXED_STARS, jd);
    expect(tropical).toHaveLength(FIXED_STARS.length);
    const lahiri = fixedStarTargets(provider, FIXED_STARS, jd, { kind: 'sidereal', ayanamsha: 'lahiri' });
    const ayan = provider.ayanamsha(jd, { kind: 'sidereal', ayanamsha: 'lahiri' });
    tropical.forEach((star, k) => expect(separation(star.longitude - ayan, lahiri[k]!.longitude)).toBeLessThan(0.01));
    // Regulus moved into Virgo (tropical) in 2011.
    expect(tropical.find((s) => s.id === 'Regulus')!.longitude).toBeGreaterThan(150);
  });

  it('finds Saturn entering Aries as a conjunction with 0°', () => {
    const hits = findTransitHits(provider, {
      fromJd: jdOf(2025, 1, 1), toJd: jdOf(2026, 12, 31), transitBodies: ['saturn'], targets: [degreeTarget(0)], aspects: ['conjunction'],
    });
    // Saturn enters Aries 25 May 2025, backs out 1 Sep 2025, re-enters 14 Feb 2026.
    expect(hits.map((h) => h.exactUtcIso.slice(0, 10))).toEqual(['2025-05-24', '2025-09-01', '2026-02-13'].map((d) => expect.stringMatching(d.slice(0, 8)) as unknown as string));
    expect(() => degreeTarget(360)).toThrow();
  });
});

import { STAR_LATITUDE_LIMIT } from '../../src/transits/stars.js';

describe('review fixes (0.99.1)', () => {
  it('gives Neptune one perihelion and one aphelion, measured from the barycentre', () => {
    const events = findDistanceEvents(provider, { fromJd: jdOf(1950, 1, 1), toJd: jdOf(2100, 1, 1), bodies: ['neptune'], from: 'sun' });
    expect(events.map((e) => e.type)).toEqual(['aphelion', 'perihelion']);
    expect(events[1]!.utcIso.slice(0, 3)).toBe('204');
    // Uranus and Pluto, also from the barycentre, keep their single extremes.
    const pluto = findDistanceEvents(provider, { fromJd: jdOf(1940, 1, 1), toJd: jdOf(2140, 1, 1), bodies: ['pluto'], from: 'sun' });
    expect(pluto.map((e) => e.type)).toEqual(['perihelion', 'aphelion']);
    expect(pluto[0]!.utcIso.slice(0, 4)).toMatch(/^198[89]$/);
  });

  it('labels every latitude turning point by the way it turns, north of the ecliptic or not', () => {
    for (const body of ['saturn', 'pluto', 'mercury', 'venus', 'moon'] as const) {
      const turns = findLatitudeEvents(provider, { fromJd: jdOf(2026, 1, 1), toJd: jdOf(2028, 1, 1), bodies: [body] })
        .filter((e) => e.type === 'maximum' || e.type === 'minimum');
      expect(turns.length, body).toBeGreaterThan(0);
      for (const e of turns) {
        const before = provider.calc(e.jd - 2, body).latitude;
        const after = provider.calc(e.jd + 2, body).latitude;
        expect(e.type === 'maximum', `${body} ${e.utcIso}`).toBe(e.latitude > before && e.latitude > after);
      }
    }
  });

  it('keeps the progressed lunar return', () => {
    const natal = calculateNatalChart(provider, {
      date: { year: 1990, month: 1, day: 15 }, time: { hour: 9, minute: 0, second: 0 },
      zone: { kind: 'fixedOffset', offsetMinutes: 0 }, place: { latitude: 19, longitude: 73 },
    });
    const hits = findProgressedHits(provider, {
      natalJd: natal.jdUT, fromJd: natal.jdUT, toJd: jdOf(2020, 1, 1), bodies: ['moon'],
      targets: targetsFromChart(natal).filter((x) => x.id === 'moon'), aspects: ['conjunction'],
    });
    // Not the birth moment itself; the return at about 27 years.
    expect(hits).toHaveLength(1);
    expect(Number(hits[0]!.exactUtcIso.slice(0, 4))).toBeGreaterThanOrEqual(2016);
  });

  it('numbers passes per side: a waxing and a waning sextile are two aspects', () => {
    // Jupiter sextile 0° Aries from behind (300°, 2033) and ahead (60°, 2024 and again later).
    const hits = findTransitHits(provider, {
      fromJd: jdOf(2023, 1, 1), toJd: jdOf(2035, 1, 1), transitBodies: ['jupiter'], targets: [degreeTarget(0)], aspects: ['sextile'],
    });
    const ahead = hits.filter((h) => h.target.longitude === 0 && Math.abs(provider.calc(h.exactJd, 'jupiter').longitude - 60) < 1);
    const behind = hits.filter((h) => Math.abs(provider.calc(h.exactJd, 'jupiter').longitude - 300) < 1);
    expect(ahead.length).toBeGreaterThan(0);
    expect(behind.length).toBeGreaterThan(0);
    for (const group of [ahead, behind]) {
      group.forEach((h, i) => { expect(h.passIndex).toBe(i + 1); expect(h.totalPasses).toBe(group.length); });
    }
  });

  it('offers only stars near the ecliptic', () => {
    for (const star of fixedStarTargets(provider, FIXED_STARS, jdOf(2026, 1, 1))) {
      expect(Math.abs(provider.fixedStar(jdOf(2026, 1, 1), star.id).latitude), star.id).toBeLessThanOrEqual(STAR_LATITUDE_LIMIT);
    }
  });

  it('marks hits at a station so "1° takes" is not extrapolated from a pause', () => {
    // Saturn's three passes over a point: the middle one falls far from its stations,
    // but a degree chosen at a station longitude is crossed near one.
    const station = findTransitHits(provider, {
      fromJd: jdOf(2026, 1, 1), toJd: jdOf(2027, 12, 31), transitBodies: ['mars'], targets: [degreeTarget(provider.calc(jdOf(2027, 1, 10), 'mars').longitude)], aspects: ['conjunction'],
    });
    expect(station.some((h) => h.nearStation)).toBe(true);
    expect(station.every((h) => h.nearStation === (Math.abs(h.speed) < 0.1 * 360 / 686.98))).toBe(true);
  });
});

import { dropMirroredNodeHits } from '../../src/transits/progressed.js';

describe('mirrored node hits (0.99.1)', () => {
  const hit = (id: string, aspect: 'conjunction' | 'opposition' | 'square' | 'trine' | 'sextile', jd = 100) => ({
    transitBody: 'sun' as const, target: { kind: 'natalBody' as const, id, longitude: 0 }, aspect,
    exactJd: jd, exactUtcIso: '', direction: 'direct' as const, passIndex: 1, totalPasses: 1, speed: 1,
  });
  it('keeps the north node row, or the south node conjunction', () => {
    expect(dropMirroredNodeHits([hit('meanNode', 'square'), hit('meanSouthNode', 'square')]).map((h) => h.target.id)).toEqual(['meanNode']);
    expect(dropMirroredNodeHits([hit('trueNode', 'opposition'), hit('southNode', 'conjunction')]).map((h) => h.target.id)).toEqual(['southNode']);
    expect(dropMirroredNodeHits([hit('meanNode', 'trine'), hit('meanSouthNode', 'sextile')]).map((h) => h.aspect)).toEqual(['trine']);
    // Different moments are different events.
    expect(dropMirroredNodeHits([hit('meanNode', 'square', 100), hit('meanSouthNode', 'square', 200)])).toHaveLength(2);
  });
});
