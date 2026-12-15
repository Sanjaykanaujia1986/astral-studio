/**
 * What can honestly be derived from an instrument's chart record, under the
 * chosen calculation settings.
 *
 * - With a recorded or provisional time: the Moon (longitude, nakṣatra and
 *   pāda) and the ascendant at that instant. Provisional stays provisional.
 * - With a date only: the Moon is reported at local noon AS A CONVENTION, and
 *   its sign, nakṣatra and pāda are each called certain only if the Moon
 *   keeps it from the start of the local day to its end (0.95: the sign and
 *   pāda were shown beside a nakṣatra-only check); the ascendant is
 *   unavailable, because it turns through every sign in a day.
 * - With a time (0.95): how long the ascendant keeps its sign, and the Moon
 *   its nakṣatra and pāda, either side of that time, so a provisional time
 *   shows how much rests on it.
 * - Nakṣatras are sidereal: under a tropical zodiac the facts are taken in
 *   Lahiri (`siderealChartSettings`), and the result says so.
 *
 * These are derived astronomical facts. A target entered by the user (a
 * name-based nakṣatra, say) is a different thing and is kept apart from them.
 */
import {
  resolveCivilTime, norm360,
  type EphemerisProvider, type NodeType, type ZodiacMode, type HouseSystem,
} from '@astro/engine';
import type { ChartRecord } from './instruments.js';

const SPAN = 40 / 3;

export interface ChartSettings {
  readonly zodiac: ZodiacMode;
  readonly nodeType: NodeType;
  readonly houseSystem: HouseSystem;
}

export type FactStatus = 'recorded' | 'provisional' | 'noon-convention' | 'unavailable';

/** A stretch of time (UT Julian days); an end is null when it lies beyond the search. */
export interface Hold {
  readonly fromJd: number | null;
  readonly toJd: number | null;
}

export interface MoonFact {
  readonly longitude: number;
  /** 0 = Aśvinī … 26 = Revatī. */
  readonly nakshatra: number;
  readonly pada: number;
  readonly status: FactStatus;
  /** For a date-only record: does the Moon keep this nakṣatra all day? Always true with a time. */
  readonly certainForDay: boolean;
  /** For a date-only record: does it keep its sign all day, and its pāda (0.95)? Always true with a time. */
  readonly signCertainForDay: boolean;
  readonly padaCertainForDay: boolean;
  /** For a date-only record: the Moon at the local day's start and end (0.95); null with a time. */
  readonly day: { readonly from: number; readonly to: number } | null;
  /** With a time (0.95): how long the Moon keeps this nakṣatra, and this pāda, around it. */
  readonly nakshatraHolds: Hold | null;
  readonly padaHolds: Hold | null;
}

export interface ChartFacts {
  readonly record: ChartRecord;
  readonly settings: ChartSettings;
  /** The instant used, UT Julian Day; null for a date-only record (noon is a convention, see `moon.status`). */
  readonly jd: number | null;
  readonly moon: MoonFact;
  /** Null when unavailable (no time). `holds`: how long it keeps its sign around the time (0.95). */
  readonly ascendant: { readonly longitude: number; readonly status: FactStatus; readonly holds: Hold } | null;
  /** True when the settings asked for the tropical zodiac and Lahiri was used instead (0.95). */
  readonly siderealSubstituted: boolean;
}

/**
 * Nakṣatras and pādas are sidereal. A tropical zodiac puts every Moon about
 * 24° (two nakṣatras) out, so tropical settings are read in Lahiri (0.95),
 * as the Vedha tab does since 0.93.
 */
export function siderealChartSettings<T extends ChartSettings>(settings: T): T {
  return settings.zodiac.kind === 'tropical' ? { ...settings, zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' } } : settings;
}

function jdAt(record: ChartRecord, hh: number, mm: number, dayOffset = 0): number {
  const [y, m, d] = record.date.split('-').map(Number);
  // Through Date.UTC so the day after the 31st is the 1st of the next month.
  const day = new Date(Date.UTC(y!, m! - 1, d! + dayOffset));
  return resolveCivilTime({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate() }, { hour: hh, minute: mm, second: 0 }, record.timeZone, { onNonexistent: 'shift-forward' }).jdUT;
}

/**
 * Around `jd`, the stretch over which `key` keeps its value: stepped out by
 * `step` days up to `limit` days each way, then bisected to about a second.
 */
function holdAround(key: (jd: number) => number, jd: number, step: number, limit: number): Hold {
  const k = key(jd);
  const edge = (dir: 1 | -1): number | null => {
    let inside = jd;
    for (let t = step; t <= limit + 1e-9; t += step) {
      const x = jd + dir * t;
      if (key(x) !== k) {
        let a = inside; let b = x;
        while (Math.abs(b - a) > 1e-5) { const mid = (a + b) / 2; if (key(mid) === k) a = mid; else b = mid; }
        return (a + b) / 2;
      }
      inside = x;
    }
    return null;
  };
  return { fromJd: edge(-1), toJd: edge(1) };
}

const nakOf = (lon: number): { nakshatra: number; pada: number } => {
  const l = norm360(lon);
  return { nakshatra: Math.floor(l / SPAN), pada: Math.floor((l % SPAN) / (SPAN / 4)) + 1 };
};

export function deriveChartFacts(provider: EphemerisProvider, record: ChartRecord, requested: ChartSettings): ChartFacts {
  const settings = siderealChartSettings(requested);
  const siderealSubstituted = settings !== requested;
  const zodiacOption = { zodiac: settings.zodiac };
  const moonAt = (jd: number): number => provider.calc(jd, 'moon', zodiacOption).longitude;
  if (record.time !== undefined && record.timeCertainty !== 'date-only') {
    const [hh, mm] = record.time.split(':').map(Number);
    const jd = jdAt(record, hh!, mm!);
    const moonLon = moonAt(jd);
    const status: FactStatus = record.timeCertainty === 'recorded' ? 'recorded' : 'provisional';
    const ascAt = (x: number): number => provider.houses(x, record.place.latitude, record.place.longitude, settings.houseSystem, zodiacOption).ascendant;
    return {
      record, settings, jd, siderealSubstituted,
      moon: {
        longitude: moonLon, ...nakOf(moonLon), status, certainForDay: true, signCertainForDay: true, padaCertainForDay: true, day: null,
        // The Moon crosses a pāda in about 6 hours and a nakṣatra in about a day.
        nakshatraHolds: holdAround((x) => nakOf(moonAt(x)).nakshatra, jd, 1 / 24, 1.5),
        padaHolds: holdAround((x) => { const n = nakOf(moonAt(x)); return n.nakshatra * 4 + n.pada; }, jd, 1 / 24, 0.5),
      },
      // The ascendant crosses a sign in about 2 hours (up to about 3 at high latitudes).
      ascendant: { longitude: ascAt(jd), status, holds: holdAround((x) => Math.floor(norm360(ascAt(x)) / 30), jd, 5 / 1440, 0.25) },
    };
  }
  const start = jdAt(record, 0, 0);
  const noon = jdAt(record, 12, 0);
  // The next local midnight, not start + 1: a day with a clock change is 23 or 25 hours (0.95).
  const end = jdAt(record, 0, 0, 1);
  const moonLon = moonAt(noon);
  const from = moonAt(start); const to = moonAt(end - 1e-6);
  const a = nakOf(from); const b = nakOf(to);
  return {
    record, settings, jd: null, siderealSubstituted,
    moon: {
      longitude: moonLon, ...nakOf(moonLon), status: 'noon-convention',
      // The Moon never turns back, and covers less than a nakṣatra and a sign a day, so the same value at both ends held all day.
      certainForDay: a.nakshatra === b.nakshatra,
      signCertainForDay: Math.floor(from / 30) === Math.floor(to / 30),
      padaCertainForDay: a.nakshatra === b.nakshatra && a.pada === b.pada,
      day: { from, to }, nakshatraHolds: null, padaHolds: null,
    },
    ascendant: null,
  };
}
