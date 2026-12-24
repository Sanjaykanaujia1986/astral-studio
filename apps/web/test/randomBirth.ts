/**
 * Random births for the fuzz tests: any year the forms accept, any time zone,
 * polar and equatorial places, every house system, both zodiacs, every
 * ayanamsha, both node types, with and without a time or its seconds.
 * Generated, never real.
 */
import {
  HOUSE_SYSTEMS, AYANAMSHAS,
  type BirthData, type ChartSettings, type HouseSystem, type Ayanamsha,
} from '@astro/engine';

/** mulberry32: small, seedable, good enough to spread inputs. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZONES = Intl.supportedValuesOf('timeZone');
const HOUSES = Object.keys(HOUSE_SYSTEMS) as HouseSystem[];
const AYANS = (Object.keys(AYANAMSHAS) as Ayanamsha[]).filter((a) => a !== 'custom');

function gregorianDays(y: number, m: number): number {
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}

export interface RandomCase {
  readonly birth: BirthData;
  readonly settings: Partial<ChartSettings>;
  readonly locale: 'en' | 'hi' | 'gu';
}

export function randomCase(r: () => number): RandomCase {
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const u = r();
  // Mostly the Swiss Ephemeris years, with the Moshier years and both far edges.
  const year = u < 0.74 ? int(1800, 2399) : u < 0.82 ? int(1, 1799) : u < 0.9 ? int(2400, 2999)
    : u < 0.95 ? int(2940, 2999) : int(1, 60);
  const month = int(1, 12);
  const day = int(1, gregorianDays(year, month));
  const t = r();
  const time = t < 0.12 ? undefined
    : t < 0.3 ? ({ hour: int(0, 23), minute: int(0, 59) } as unknown as BirthData['time'])
    : { hour: int(0, 23), minute: int(0, 59), second: int(0, 59) };
  const polar = r() < 0.2;
  const latitude = polar ? (r() < 0.5 ? -1 : 1) * (66 + r() * 23.9) : -60 + r() * 120;
  const longitude = -180 + r() * 360;
  const zone: BirthData['zone'] = r() < 0.8
    ? { kind: 'iana', zone: pick(ZONES) }
    : { kind: 'fixedOffset', offsetMinutes: int(-48, 56) * 15 };
  const birth: BirthData = {
    ...(r() < 0.7 ? { name: `Random ${int(1, 9999)}` } : {}),
    date: { year, month, day },
    ...(time ? { time } : {}),
    zone,
    place: { latitude, longitude, label: `Random place ${latitude.toFixed(2)}, ${longitude.toFixed(2)}` },
  };
  const settings: Partial<ChartSettings> = {
    houseSystem: pick(HOUSES),
    nodeType: r() < 0.5 ? 'true' : 'mean',
    zodiac: r() < 0.5 ? { kind: 'tropical' } : { kind: 'sidereal', ayanamsha: pick(AYANS) },
  };
  return { birth, settings, locale: pick(['en', 'en', 'hi', 'gu'] as const) };
}

