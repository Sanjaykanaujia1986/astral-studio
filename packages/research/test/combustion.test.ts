/**
 * Venus combustion: the band rule at its boundaries, episodes and their
 * events, and the chart-record facts that depend on time certainty.
 *
 * Exact conjunction instants are re-derived independently with the native
 * Swiss Ephemeris build (`sweph`) by bisection on the Sun–Venus longitude
 * difference, and checked against the published dates: inferior conjunction
 * 23 March 2025, superior 6 January 2026, inferior 24 October 2026 (UT).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import native from 'sweph';
import { SwissEphWasmProvider, julianDay, norm180, resolveCivilTime } from '@astro/engine';
import {
  VENUS_COMBUSTION_V1, VENUS_COMBUSTION_CLASSICAL, validatePreset, bandFor, combustionEpisodes, sampleCombustion,
  skyDistance, episodeCrossings,
  type CombustionPreset,
} from '../src/combustion/venus.js';
import {
  episodeObservations, dailyStateObservations, sweepOrbs, sweepCandidates, dailySampleJds, episodeSweepCandidates, inEpisodeDates,
} from '../src/combustion/study.js';
import { deriveChartFacts } from '../src/chartFacts.js';
import { CHART_RECORDS, MISSING_RECORDS, INSTRUMENTS, validateRecord, recordWarnings, type ChartRecord } from '../src/instruments.js';

const EPHE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine', 'ephe');
const HAVE_ORACLE = existsSync(join(EPHE, 'sepl_18.se1'));
const NC = native.constants;

let provider: SwissEphWasmProvider;
beforeAll(async () => {
  if (HAVE_ORACLE) native.set_ephe_path(EPHE);
  provider = new SwissEphWasmProvider();
  await provider.init();
});
afterAll(() => provider.close());

const profile = { zodiac: { kind: 'tropical' } as const, preset: VENUS_COMBUSTION_V1 };

describe('the band rule', () => {
  it('accepts the research preset and refuses gaps, overlaps and a missing open band', () => {
    expect(validatePreset(VENUS_COMBUSTION_V1)).toEqual([]);
    const swap: CombustionPreset = { ...VENUS_COMBUSTION_V1, bands: [VENUS_COMBUSTION_V1.bands[1]!, VENUS_COMBUSTION_V1.bands[0]!, ...VENUS_COMBUSTION_V1.bands.slice(2)] };
    expect(validatePreset(swap).map((p) => p.code)).toContain('BOUND_NOT_INCREASING');
    const closed: CombustionPreset = { ...VENUS_COMBUSTION_V1, bands: VENUS_COMBUSTION_V1.bands.slice(0, 4) };
    expect(validatePreset(closed).map((p) => p.code)).toEqual(['LAST_BAND_NOT_OPEN']);
    const early: CombustionPreset = { ...VENUS_COMBUSTION_V1, bands: [{ id: 'x', upTo: null, score: 0 }, ...VENUS_COMBUSTION_V1.bands] };
    expect(validatePreset(early).map((p) => p.code)).toContain('OPEN_BAND_NOT_LAST');
    expect(validatePreset({ ...VENUS_COMBUSTION_V1, version: ' ' }).map((p) => p.code)).toContain('NO_VERSION');
  });

  it('puts each bound in the lower band and a hair above it in the next', () => {
    const eps = 1e-9;
    const cases: [number, string, number][] = [
      [0, 'very-strong', -90], [1, 'very-strong', -90], [1 + eps, 'strong', -70],
      [3 - eps, 'strong', -70], [3, 'strong', -70], [3 + eps, 'moderate', -40],
      [5, 'moderate', -40], [5 + eps, 'transition', -20],
      [8, 'transition', -20], [8 + eps, 'outside', 0], [179, 'outside', 0],
    ];
    for (const [sep, id, score] of cases) {
      const band = bandFor(sep, VENUS_COMBUSTION_V1);
      expect([sep, band.id, band.score]).toEqual([sep, id, score]);
    }
  });
});

function oracleConjunction(fromJd: number, toJd: number): number {
  const d = (jd: number): number => {
    const sun = native.calc_ut(jd, NC.SE_SUN, NC.SEFLG_SWIEPH).data[0]!;
    const venus = native.calc_ut(jd, NC.SE_VENUS, NC.SEFLG_SWIEPH).data[0]!;
    return norm180(venus - sun);
  };
  let lo = fromJd; let hi = toJd;
  for (let i = 0; i < 60; i += 1) { const mid = (lo + hi) / 2; if (Math.sign(d(mid)) === Math.sign(d(lo))) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

describe('combustion episodes', () => {
  const from = julianDay({ year: 2025, month: 1, day: 1 }, 0);
  const to = julianDay({ year: 2026, month: 12, day: 31 }, 0);

  it('finds the three conjunctions of 2025–26 with their kind, matching the native build to a second', () => {
    const episodes = combustionEpisodes(provider, from, to, profile);
    expect(episodes.map((e) => [new Date((e.exactJds[0]! - 2440587.5) * 864e5).toISOString().slice(0, 10), e.conjunction])).toEqual([
      ['2025-03-23', 'inferior'], ['2026-01-06', 'superior'], ['2026-10-24', 'inferior'],
    ]);
    if (HAVE_ORACLE) {
      for (const e of episodes) {
        const ref = oracleConjunction(e.exactJds[0]! - 1, e.exactJds[0]! + 1);
        expect(Math.abs(ref - e.exactJds[0]!) * 86400).toBeLessThan(1);
      }
    }
  });

  it('orders entry, band crossings, exact and exit, all under one episode id', () => {
    const [e] = combustionEpisodes(provider, from, to, profile);
    const kinds = e!.events.map((x) => `${x.kind}${x.band ? `:${x.band}` : ''}`);
    expect(kinds).toEqual([
      'entry:transition', 'band-entry:moderate', 'band-entry:strong', 'band-entry:very-strong',
      'exact',
      'band-exit:very-strong', 'band-exit:strong', 'band-exit:moderate', 'exit:transition',
    ]);
    expect(new Set(e!.events.map((x) => x.episodeId))).toEqual(new Set([e!.id]));
    // Crossings sit on their bounds; applying before exact, separating after.
    const at = (k: string) => e!.events.find((x) => `${x.kind}${x.band ? `:${x.band}` : ''}` === k)!;
    expect(at('entry:transition').state.separation).toBeCloseTo(8, 5);
    expect(at('band-entry:strong').state.separation).toBeCloseTo(3, 5);
    expect(at('band-entry:strong').state.phase).toBe('applying');
    expect(at('band-exit:strong').state.phase).toBe('separating');
  });

  it('labels daily samples with the episode they fall in, and only those as daily-state observations', () => {
    const days = dailySampleJds('2025-03-10', '2025-04-05', '10:00', 'Asia/Kolkata');
    const episodes = combustionEpisodes(provider, from, to, profile);
    const samples = sampleCombustion(provider, days.map((d) => d.jd), episodes, profile);
    const inside = samples.filter((s) => s.episodeId !== null);
    expect(new Set(inside.map((s) => s.episodeId))).toEqual(new Set([episodes[0]!.id]));
    for (const s of samples) expect(s.episodeId === null).toBe(s.state.separation > 8);
    const daily = dailyStateObservations(days.map((d) => d.date), samples);
    expect(daily).toHaveLength(inside.length);
    expect(new Set(daily.map((o) => o.keys.band))).toEqual(new Set(['very-strong', 'strong', 'moderate', 'transition']));
  });

  it('gives each episode one observation per chosen event', () => {
    const episodes = combustionEpisodes(provider, from, to, profile);
    expect(episodeObservations(episodes, 'exact')).toHaveLength(3);
    expect(episodeObservations(episodes, 'entry').every((o) => o.keys.event === 'entry')).toBe(true);
  });

  it('sweeps orbs from 0.5° to 8° and never beyond the window', () => {
    expect(sweepOrbs(profile)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8]);
    const days = dailySampleJds('2025-03-10', '2025-04-05', '10:00', 'Asia/Kolkata');
    const episodes = combustionEpisodes(provider, from, to, profile);
    const samples = sampleCombustion(provider, days.map((d) => d.jd), episodes, profile);
    const c = sweepCandidates(days.map((d) => d.date), samples, [1, 8]);
    expect(c[0]!.observations.length).toBeLessThan(c[1]!.observations.length);
  });

  it('offers the classical orbs: 10° round a superior conjunction, 8° round an inferior one (0.86)', () => {
    const classical = { ...profile, preset: VENUS_COMBUSTION_CLASSICAL };
    expect(validatePreset(VENUS_COMBUSTION_CLASSICAL)).toEqual([]);
    expect(validatePreset({ ...VENUS_COMBUSTION_CLASSICAL, retrogradeOrb: -1 }).map((p) => p.code)).toEqual(['BAD_RETROGRADE_ORB']);
    const research = combustionEpisodes(provider, from, to, profile);
    const wide = combustionEpisodes(provider, from, to, classical);
    expect(wide.map((e) => [e.id, e.conjunction])).toEqual(research.map((e) => [e.id, e.conjunction]));
    research.forEach((r, i) => {
      const c = wide[i]!;
      const entry = c.events.find((x) => x.kind === 'entry')!;
      if (c.conjunction === 'inferior') {
        // Venus retrograde: the same 8° episode as the research preset.
        expect(c.entryJd!).toBeCloseTo(r.entryJd!, 6);
        expect(c.exitJd!).toBeCloseTo(r.exitJd!, 6);
        expect(entry.state.separation).toBeCloseTo(8, 5);
      } else {
        // Venus direct: entered at 10°, weeks earlier than at 8°.
        expect(entry.state.separation).toBeCloseTo(10, 5);
        expect(r.entryJd! - c.entryJd!).toBeGreaterThan(5);
        expect(c.exitJd! - r.exitJd!).toBeGreaterThan(5);
      }
    });
    // A sample 9° from a retrograde Venus is outside: its bound is 8°.
    const inferior = wide.find((e) => e.conjunction === 'inferior')!;
    const nineBefore = combustionEpisodes(provider, inferior.entryJd! - 3, inferior.entryJd! - 0.01, { ...profile, preset: { ...VENUS_COMBUSTION_V1, bands: [{ id: 'x', upTo: 9.5, score: 0 }, { id: 'outside', upTo: null, score: 0 }] } });
    expect(nineBefore.length).toBeGreaterThan(0);
    const [sample] = sampleCombustion(provider, [nineBefore[0]!.entryJd! + 0.01], wide, classical);
    expect(sample!.state.separation).toBeGreaterThan(8);
    expect(sample!.episodeId).toBeNull();
    expect(sample!.band.id).toBe('outside');
  });

  it('runs fifteen years in reasonable time and finds every conjunction', () => {
    const t0 = performance.now();
    const episodes = combustionEpisodes(provider, julianDay({ year: 2011, month: 1, day: 1 }, 0), julianDay({ year: 2026, month: 1, day: 1 }, 0), profile);
    const ms = performance.now() - t0;
    // Two conjunctions every 583.9 days: 18 or 19 in fifteen years.
    expect(episodes.length).toBeGreaterThanOrEqual(18);
    expect(episodes.length).toBeLessThanOrEqual(20);
    expect(ms).toBeLessThan(15_000);
    const kinds = episodes.filter((e) => e.conjunction !== null).map((e) => e.conjunction);
    for (let i = 1; i < kinds.length; i += 1) expect(kinds[i]).not.toBe(kinds[i - 1]);
  }, 30_000);
});

describe('0.94: distance in the sky, the full sweep, episode sweeps', () => {
  const from = julianDay({ year: 2025, month: 1, day: 1 }, 0);
  const to = julianDay({ year: 2026, month: 12, day: 31 }, 0);
  const sky = { ...profile, measure: 'sky' as const };
  const isoOf = (jd: number): string => new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 10);

  it('measures the great-circle distance, checked against the spherical law of cosines', () => {
    const R = Math.PI / 180;
    const cosines = (l1: number, b1: number, l2: number, b2: number): number =>
      Math.acos(Math.sin(b1 * R) * Math.sin(b2 * R) + Math.cos(b1 * R) * Math.cos(b2 * R) * Math.cos((l2 - l1) * R)) / R;
    for (const [l1, b1, l2, b2] of [[10, 0, 20, 0], [359, 0.2, 3, -7.5], [100, 1, 100, 9], [45, -3, 120, 4]] as const) {
      expect(skyDistance(l1, b1, l2, b2)).toBeCloseTo(cosines(l1, b1, l2, b2), 8);
    }
    expect(skyDistance(200, 0, 200, 0)).toBe(0);
  });

  it('drops the 2025 inferior conjunction, Venus 8.4° north of the Sun, and keeps the 2026 one at its true distance', () => {
    const episodes = combustionEpisodes(provider, from, to, sky);
    expect(episodes.map((e) => [e.id.slice(-10), e.conjunction])).toEqual([['2026-01-06', 'superior'], ['2026-10-24', 'inferior']]);
    const inferior = episodes[1]!;
    // At the longitude conjunction the distance is Venus's latitude, about 6.5° south.
    const exact = inferior.events.find((x) => x.kind === 'exact')!;
    expect(exact.state.longitudeSeparation).toBeLessThan(1e-4);
    expect(exact.state.latitudeB).toBeLessThan(-6);
    expect(exact.state.separation).toBeCloseTo(Math.abs(exact.state.latitudeB - exact.state.latitudeA), 3);
    expect(inferior.closestSeparation).toBeGreaterThan(6);
    expect(inferior.closestSeparation).toBeLessThanOrEqual(exact.state.separation + 1e-9);
    // Its entry and exit sit on 8° of true distance; no inner band is reached.
    const entry = inferior.events.find((x) => x.kind === 'entry')!;
    expect(entry.state.separation).toBeCloseTo(8, 4);
    expect(entry.state.longitudeSeparation).toBeLessThan(entry.state.separation);
    expect(inferior.events.filter((x) => x.kind === 'band-entry').map((x) => x.band)).toEqual([]);
    expect(entry.state.phase).toBe('applying');
    expect(inferior.events.find((x) => x.kind === 'exit')!.state.phase).toBe('separating');
    // Read in longitude, the same conjunction is "very strong".
    expect(combustionEpisodes(provider, from, to, profile).find((e) => e.id === inferior.id)!.closestSeparation).toBeLessThan(1e-4);
  });

  it('agrees with longitude at a superior conjunction, where Venus is near the ecliptic', () => {
    const [s] = combustionEpisodes(provider, from, to, sky).filter((e) => e.conjunction === 'superior');
    const l = combustionEpisodes(provider, from, to, profile).find((e) => e.id === s!.id)!;
    expect(s!.exitJd! - s!.entryJd!).toBeLessThan(l.exitJd! - l.entryJd!);
    expect(Math.abs((s!.exitJd! - s!.entryJd!) - (l.exitJd! - l.entryJd!))).toBeLessThan(3);
    for (const x of s!.events) expect(x.state.skySeparation).toBeGreaterThanOrEqual(x.state.longitudeSeparation - 1e-9);
  });

  it('sweeps up to the widest bound of the preset: 10° for the classical one', () => {
    expect(sweepOrbs({ ...profile, preset: VENUS_COMBUSTION_CLASSICAL }).at(-1)).toBe(10);
    expect(sweepOrbs({ ...profile, preset: VENUS_COMBUSTION_CLASSICAL })).toHaveLength(20);
    const odd = { ...VENUS_COMBUSTION_V1, bands: [...VENUS_COMBUSTION_V1.bands.slice(0, 3), { id: 'transition', upTo: 9.7, score: -20 }, VENUS_COMBUSTION_V1.bands[4]!] };
    expect(sweepOrbs({ ...profile, preset: odd }).slice(-2)).toEqual([9.5, 9.7]);
  });

  it('finds each episode crossing each orb, on its own band crossing, held at its own bound', () => {
    const classical = { ...profile, preset: VENUS_COMBUSTION_CLASSICAL };
    const episodes = combustionEpisodes(provider, from, to, classical);
    const orbs = [0.5, 3, 9];
    const crossings = episodeCrossings(provider, episodes, orbs, from, to, classical);
    for (const e of episodes) {
      const at3 = crossings.find((c) => c.episodeId === e.id && c.orb === 3)!;
      expect(at3.entryJd).toBeCloseTo(e.events.find((x) => x.kind === 'band-entry' && x.band === 'strong')!.jd, 5);
      expect(at3.exitJd).toBeCloseTo(e.events.find((x) => x.kind === 'band-exit' && x.band === 'strong')!.jd, 5);
      const at9 = crossings.find((c) => c.episodeId === e.id && c.orb === 9)!;
      if (e.conjunction === 'inferior') expect([at9.entryJd, at9.exitJd]).toEqual([e.entryJd, e.exitJd]);
      else expect(at9.entryJd!).toBeGreaterThan(e.entryJd!);
    }
    const c = episodeSweepCandidates(episodes, crossings, orbs, 'entry');
    expect(c.map((x) => x.observations.length)).toEqual([3, 3, 3]);
    expect(new Set(c[1]!.observations.map((o) => o.episodeId)).size).toBe(3);
    // In the sky an episode joins an orb only once it truly comes that close: the inferior ones never within 3°,
    // and the 2026 superior one not within 0.5° (Venus was about 1° off the ecliptic).
    const skyC = { ...classical, measure: 'sky' as const };
    const se = combustionEpisodes(provider, from, to, skyC);
    const sc = episodeSweepCandidates(se, episodeCrossings(provider, se, orbs, from, to, skyC), orbs, 'exact');
    expect(sc.map((x) => x.observations.length)).toEqual(orbs.map((o) => se.filter((e) => e.closestSeparation <= o).length));
    expect(sc.map((x) => x.observations.length).slice(0, 2)).toEqual([0, 1]);
    expect(isoOf(se.find((e) => e.conjunction === 'superior')!.exactJds[0]!)).toBe('2026-01-06');
  });

  it('keys daily observations by conjunction, and names the sessions inside episodes', () => {
    const days = dailySampleJds('2025-12-01', '2026-11-30', '10:00', 'Asia/Kolkata');
    const episodes = combustionEpisodes(provider, from, to, profile);
    const samples = sampleCombustion(provider, days.map((d) => d.jd), episodes, profile);
    const dates = days.map((d) => d.date);
    const obs = dailyStateObservations(dates, samples, episodes);
    const superior = obs.filter((o) => o.keys.conjunction === 'superior').length;
    const inferior = obs.filter((o) => o.keys.conjunction === 'inferior').length;
    expect(superior + inferior).toBe(obs.length);
    // About 80 days against about 10.
    expect(superior).toBeGreaterThan(5 * inferior);
    expect(inferior).toBeGreaterThan(0);
    expect(inEpisodeDates(dates, samples).size).toBe(samples.filter((s) => s.episodeId !== null).length);
  });
});

describe('chart records', () => {
  const settings = { zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' } as const, nodeType: 'mean' as const, houseSystem: 'wholeSign' as const };
  it('derives the Moon and ascendant of the provisional NIFTY launch and keeps it provisional', () => {
    const rec = CHART_RECORDS.find((r) => r.id === 'nifty50-launch-provisional')!;
    const f = deriveChartFacts(provider, rec, settings);
    expect(f.moon.status).toBe('provisional');
    expect(f.ascendant?.status).toBe('provisional');
    expect(f.ascendant!.longitude).toBeGreaterThanOrEqual(0);
  });
  it('changes with the ayanamsha', () => {
    const rec = CHART_RECORDS.find((r) => r.id === 'nifty50-launch-provisional')!;
    const lahiri = deriveChartFacts(provider, rec, settings).moon.longitude;
    const raman = deriveChartFacts(provider, rec, { ...settings, zodiac: { kind: 'sidereal', ayanamsha: 'raman' } }).moon.longitude;
    const jd = deriveChartFacts(provider, rec, settings).jd!;
    const expected = provider.ayanamsha(jd, { kind: 'sidereal', ayanamsha: 'lahiri' }) - provider.ayanamsha(jd, { kind: 'sidereal', ayanamsha: 'raman' });
    expect(norm180(raman - lahiri)).toBeCloseTo(expected, 6);
  });
  it('gives a date-only record no ascendant, and a noon Moon labelled as a convention', () => {
    const rec = CHART_RECORDS.find((r) => r.id === 'reliance-incorporation')!;
    const f = deriveChartFacts(provider, rec, settings);
    expect(f.jd).toBeNull();
    expect(f.ascendant).toBeNull();
    expect(f.moon.status).toBe('noon-convention');
    expect(typeof f.moon.certainForDay).toBe('boolean');
  });
  it('refuses a time on a date-only record and a record without a source', () => {
    const rec = CHART_RECORDS.find((r) => r.id === 'reliance-incorporation')!;
    expect(validateRecord({ ...rec, time: '10:00' })).toContain('TIME_WITHOUT_CERTAINTY');
    expect(validateRecord({ ...rec, source: ' ' })).toContain('NO_SOURCE');
    for (const r of CHART_RECORDS) expect(validateRecord(r)).toEqual([]);
  });
  it('holds Reliance incorporation and listing as separate date-only records, each with its source', () => {
    const rel = CHART_RECORDS.filter((r) => r.instrumentId === 'reliance');
    expect(rel.map((r) => [r.kind, r.date, r.timeCertainty])).toEqual([['incorporation', '1973-05-08', 'date-only'], ['listing', '1978-01-23', 'date-only']]);
    expect(rel[1]!.source).toMatch(/Annual Report 1976-77/);
    expect(MISSING_RECORDS).toEqual([]);
  });
  it('reads nakṣatras in Lahiri when the settings are tropical, and says so (0.95)', () => {
    for (const rec of CHART_RECORDS) {
      const lahiri = deriveChartFacts(provider, rec, settings);
      const tropical = deriveChartFacts(provider, rec, { ...settings, zodiac: { kind: 'tropical' } });
      expect(tropical.siderealSubstituted).toBe(true);
      expect(lahiri.siderealSubstituted).toBe(false);
      expect([tropical.moon.nakshatra, tropical.moon.pada]).toEqual([lahiri.moon.nakshatra, lahiri.moon.pada]);
      expect(tropical.settings.zodiac).toEqual({ kind: 'sidereal', ayanamsha: 'lahiri' });
    }
  });

  it('tells which of sign, nakṣatra and pāda a date-only Moon keeps all day (0.95)', () => {
    const byId = (id: string) => deriveChartFacts(provider, CHART_RECORDS.find((r) => r.id === id)!, settings).moon;
    for (const id of ['nifty50-base', 'sensex-launch', 'reliance-incorporation', 'reliance-listing']) {
      const m = byId(id);
      expect(m.day).not.toBeNull();
      // 12-14° a day: never the same pāda all day, and here never the same nakṣatra.
      expect(m.padaCertainForDay).toBe(false);
      expect(m.certainForDay).toBe(false);
      expect(Math.floor(m.day!.from / 30) === Math.floor(m.day!.to / 30)).toBe(m.signCertainForDay);
    }
    // Two of them change sign during the day.
    expect(byId('nifty50-base').signCertainForDay).toBe(false);
    expect(byId('reliance-listing').signCertainForDay).toBe(false);
    expect(byId('sensex-launch').signCertainForDay).toBe(true);
  });

  it('shows how long a timed ascendant keeps its sign, and the Moon its nakṣatra and pāda (0.95)', () => {
    const rec = CHART_RECORDS.find((r) => r.id === 'nifty50-launch-provisional')!;
    const f = deriveChartFacts(provider, rec, settings);
    const asc = (jd: number) => Math.floor(provider.houses(jd, rec.place.latitude, rec.place.longitude, 'wholeSign', { zodiac: settings.zodiac }).ascendant / 30);
    const h = f.ascendant!.holds;
    expect(h.fromJd!).toBeLessThan(f.jd!);
    expect(h.toJd!).toBeGreaterThan(f.jd!);
    // 10:00 is barely inside Gemini: it entered about 20 minutes before.
    expect((f.jd! - h.fromJd!) * 1440).toBeGreaterThan(10);
    expect((f.jd! - h.fromJd!) * 1440).toBeLessThan(40);
    expect((h.toJd! - h.fromJd!) * 24).toBeGreaterThan(1);
    expect((h.toJd! - h.fromJd!) * 24).toBeLessThan(3);
    const minute = 1 / 1440;
    expect(asc(h.fromJd! - minute)).not.toBe(asc(f.jd!));
    expect(asc(h.fromJd! + minute)).toBe(asc(f.jd!));
    expect(asc(h.toJd! + minute)).not.toBe(asc(f.jd!));
    const p = f.moon.padaHolds!;
    expect(p.fromJd!).toBeLessThan(f.jd!);
    expect(p.toJd!).toBeGreaterThan(f.jd!);
    expect((p.toJd! - p.fromJd!) * 24).toBeLessThan(8);
    expect(f.moon.nakshatraHolds!.toJd! - f.moon.nakshatraHolds!.fromJd!).toBeGreaterThan(p.toJd! - p.fromJd!);
  });

  it('takes a date-only day to the next local midnight, 23 hours on a clock change (0.95)', () => {
    const rec: ChartRecord = { id: 'x', instrumentId: 'gold', kind: 'listing', date: '2026-03-08', timeCertainty: 'date-only', place: { label: 'New York', latitude: 40.71, longitude: -74.0 }, timeZone: 'America/New_York', source: 'test' };
    const m = deriveChartFacts(provider, rec, settings).moon;
    const end = resolveCivilTime({ year: 2026, month: 3, day: 9 }, { hour: 0, minute: 0, second: 0 }, 'America/New_York').jdUT;
    expect(m.day!.to).toBeCloseTo(provider.calc(end - 1e-6, 'moon', { zodiac: settings.zodiac }).longitude, 6);
  });

  it('refuses an impossible date and questions a zone far from the place (0.95)', () => {
    const rec = { ...CHART_RECORDS.find((r) => r.id === 'reliance-listing')! };
    expect(validateRecord({ ...rec, date: '2026-02-30' })).toContain('BAD_DATE');
    expect(validateRecord({ ...rec, date: '2024-02-29' })).toEqual([]);
    expect(recordWarnings(rec)).toEqual([]);
    expect(recordWarnings({ ...rec, timeZone: 'America/New_York' })).toEqual(['ZONE_FAR_FROM_PLACE']);
    expect(recordWarnings({ ...rec, place: { label: 'Kiritimati', latitude: 1.87, longitude: -157.4 }, timeZone: 'Pacific/Kiritimati', date: '2020-01-01' })).toEqual([]);
    expect(recordWarnings({ ...rec, place: { label: 'Kashgar', latitude: 39.47, longitude: 75.99 }, timeZone: 'Asia/Shanghai' })).toEqual([]);
  });

  it('offers roll-free ETF series beside the COMEX continuous futures', () => {
    for (const id of ['goldbees', 'silverbees']) expect(INSTRUMENTS.find((i) => i.id === id)).toMatchObject({ priceBasis: 'etf-units', currency: 'INR' });
    for (const id of ['gold', 'silver']) expect(INSTRUMENTS.find((i) => i.id === id)!.contract).toMatch(/cannot be reconstructed/);
  });
});
