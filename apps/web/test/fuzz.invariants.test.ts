/**
 * Rules that must hold for any birth, checked on random ones.
 *
 * Fixed fixtures test the numbers; these test the shape of the answer where no
 * fixture reaches: polar places, ancient and far-future years, every house
 * system and ayanamsha. Each rule is one any reference work states:
 * longitudes in [0°, 360°); a quadrant system's first and tenth cusps are the
 * Ascendant and Midheaven; one ayanamsha separates every tropical body from its
 * sidereal self; the Sarvāṣṭakavarga totals 337; Vimśottarī mahādaśās are
 * contiguous and run 120 years from the start of the first; a solar return
 * puts the Sun back on its natal degree; a composite Sun is the midpoint of
 * the two Suns; the tithi follows from the Moon–Sun elongation.
 *
 * FUZZ_SEED repeats a run; FUZZ_N sets the number of charts.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  SwissEphWasmProvider, calculateNatalChart, findNextReturn, natalLongitudeOf, analyseSynastry,
  compositeChart, separation, norm360, ALL_ASPECTS, type NatalChart, type BirthData, type ChartSettings,
} from '@astro/engine';
import { vedicChart, grahaLongitudes, ashtakavarga, dashas, nakshatraOf, tithiFrom } from '@astro/vedic';
import { interpretChart } from '@astro/interpretation';
import { rng, randomCase } from './randomBirth.js';

const SEED = Number(process.env.FUZZ_SEED ?? Date.now() % 1_000_000_007);
const N = Number(process.env.FUZZ_N ?? 40);
const QUADRANT = new Set(['placidus', 'koch', 'campanus', 'regiomontanus', 'porphyry', 'alcabitius', 'topocentric']);

let provider: SwissEphWasmProvider;
beforeAll(async () => { provider = new SwissEphWasmProvider(); await provider.init(); }, 60_000);
afterAll(() => provider.close());

function cast(birth: BirthData, settings: Partial<ChartSettings>): NatalChart | string {
  try {
    return calculateNatalChart(provider, birth, { settings: { ...settings, aspects: ALL_ASPECTS } });
  } catch (e) {
    const code = (e as { code?: string }).code;
    return code ?? `THREW ${String(e).slice(0, 160)} :: ${JSON.stringify({ birth, settings })}`;
  }
}

describe(`chart rules on random births (seed ${SEED}, ${N} charts)`, () => {
  it('hold for every chart', () => {
    const r = rng(SEED);
    const bad: string[] = [];
    const refusals: Record<string, number> = {};
    const fail = (what: string, c: unknown) => bad.push(`${what} :: ${JSON.stringify(c)}`);
    let previous: NatalChart | undefined;
    for (let i = 0; i < N; i++) {
      const c = randomCase(r);
      const chart = cast(c.birth, c.settings);
      if (typeof chart === 'string') {
        if (chart.startsWith('THREW')) bad.push(chart); else refusals[chart] = (refusals[chart] ?? 0) + 1;
        continue;
      }

      for (const b of chart.bodies) {
        const lon = b.position.longitude;
        if (!(lon >= 0 && lon < 360)) fail(`${b.position.body} longitude ${lon}`, c);
        if (!Number.isFinite(b.position.longitudeSpeed)) fail(`${b.position.body} speed`, c);
      }
      const h = chart.houses;
      if (c.birth.time && !h) fail('houses missing with a birth time', c);
      if (!c.birth.time && h) fail('houses present without a birth time', c);
      if (h) {
        if (h.cusps.length !== 12 || h.cusps.some((x) => !(x >= 0 && x < 360))) fail(`cusps ${h.cusps}`, c);
        if (QUADRANT.has(h.system) && !h.fallbackFrom) {
          if (separation(h.cusps[0]!, h.ascendant) > 1e-6) fail(`cusp 1 ${h.cusps[0]} ≠ Asc ${h.ascendant} (${h.system})`, c);
          if (separation(h.cusps[9]!, h.midheaven) > 1e-6) fail(`cusp 10 ${h.cusps[9]} ≠ MC ${h.midheaven} (${h.system})`, c);
        }
        if (h.fallbackFrom && Math.abs(c.birth.place.latitude) < 60) fail(`fallback from ${h.fallbackFrom} at low latitude`, c);
      }

      // Reading text must not crash or leave holes on any chart.
      const reading = interpretChart(chart);
      if (/undefined|NaN/.test(JSON.stringify(reading))) fail('interpretation has undefined/NaN', c);

      // One ayanamsha separates every body from its sidereal self.
      const sid = cast(c.birth, { ...c.settings, zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' } });
      const trop = cast(c.birth, { ...c.settings, zodiac: { kind: 'tropical' } });
      if (typeof sid !== 'string' && typeof trop !== 'string') {
        const diffs = trop.bodies.map((b, k) => norm360(b.position.longitude - sid.bodies[k]!.position.longitude));
        if (Math.max(...diffs) - Math.min(...diffs) > 1e-6) fail(`ayanamsha not uniform: ${diffs.map((d) => d.toFixed(6))}`, c);

        const v = vedicChart(sid, { vimshottari: { yearLength: 'julian' }, provider, place: sid.place });
        const g = grahaLongitudes(v);
        // Aṣṭakavarga counts from the lagna, so it needs the birth time.
        if (g.lagna !== undefined) {
          const total = ashtakavarga(g).sarva.reduce((a, b) => a + b, 0);
          if (total !== 337) fail(`sarvashtakavarga ${total}`, c);
        }

        const moon = g.lon.moon;
        const nk = nakshatraOf(moon);
        if (nk.index !== Math.floor(moon / (360 / 27)) || nk.pada < 1 || nk.pada > 4) fail(`nakshatra ${nk.index}/${nk.pada} for ${moon}`, c);

        const d = dashas('vimshottari', moon, sid.jdUT, { spanYears: 130 });
        const md = d.mahadashas;
        for (let k = 1; k < md.length; k++) {
          if (Math.abs(md[k]!.startJd - md[k - 1]!.endJd) > 1e-6) fail(`dasha gap at ${k}`, c);
        }
        const fullYears = (md[8]!.endJd - md[0]!.startJd) / d.yearDays;
        if (md.length >= 9 && Math.abs(fullYears - 120) > 1e-6) fail(`nine mahadashas span ${fullYears} years`, c);
        if (!(sid.jdUT >= md[0]!.startJd && sid.jdUT <= md[0]!.endJd)) fail('birth outside the first mahadasha', c);

        const tithi = tithiFrom(g.lon.sun, moon);
        const expected = Math.floor(norm360(moon - g.lon.sun) / 12) + 1;
        if (tithi.number !== expected) fail(`tithi ${JSON.stringify(tithi)} vs ${expected}`, c);
      }

      // A solar return lands on the natal degree, in the chart's zodiac.
      if (c.birth.date.year > 1800 && c.birth.date.year < 2390) {
        const ret = findNextReturn(provider, {
          body: 'sun', natalLongitude: natalLongitudeOf(chart, 'sun'), fromJd: chart.jdUT + 30,
          place: chart.place, settings: chart.settings, zodiac: chart.settings.zodiac,
        });
        const sun = ret.chart.bodies.find((b) => b.position.body === 'sun')!.position.longitude;
        if (separation(sun, natalLongitudeOf(chart, 'sun')) > 1e-4) fail(`solar return Sun ${sun} vs natal ${natalLongitudeOf(chart, 'sun')}`, c);
        const days = ret.exactJd - chart.jdUT;
        if (days < 330 || days > 400) fail(`solar return after ${days} days`, c);
      }

      // Pairs: synastry both ways, and the composite Sun.
      if (previous && previous.settings.zodiac.kind === chart.settings.zodiac.kind) {
        const ab = analyseSynastry(previous, chart, { aspects: ALL_ASPECTS });
        const ba = analyseSynastry(chart, previous, { aspects: ALL_ASPECTS });
        if (ab.aspects.length !== ba.aspects.length) fail(`synastry ${ab.aspects.length} vs ${ba.aspects.length}`, c);
        const comp = compositeChart({ chartA: previous, chartB: chart });
        const cs = comp.positions.find((p) => p.body === 'sun')!;
        const sA = natalLongitudeOf(previous, 'sun');
        const sB = natalLongitudeOf(chart, 'sun');
        const half = separation(sA, sB) / 2;
        if (Math.abs(separation(cs.longitude, sA) - half) > 1e-6 || Math.abs(separation(cs.longitude, sB) - half) > 1e-6) {
          fail(`composite Sun ${cs.longitude} not the midpoint of ${sA} and ${sB}`, c);
        }
      }
      previous = chart;
    }
    // eslint-disable-next-line no-console
    console.log(`seed ${SEED}: refusals ${JSON.stringify(refusals)}`);
    expect(bad, `seed ${SEED}`).toEqual([]);
  }, 600_000);
});
