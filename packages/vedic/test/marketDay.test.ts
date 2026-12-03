/**
 * The market diary's day, checked against the handwritten entries it copies
 * (8 and 12 October 2026, Mumbai, Lahiri, mean node). The diary's times are a
 * minute or two from these; the asserted window is three minutes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { SwissEphWasmProvider } from '@astro/engine';
import { marketDay, type MarketDay } from '../src/index.js';

const MUMBAI = { latitude: 18.9388, longitude: 72.8354 };
const SID = { kind: 'sidereal', ayanamsha: 'lahiri' } as const;
/** UT JD of IST midnight starting a date. */
const istMidnight = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / 86_400_000 + 2440587.5 - 5.5 / 24;
/** IST hours after that midnight. */
const at = (jd: number, midnight: number): number => (jd - midnight) * 24;

let provider: SwissEphWasmProvider;
const day = (d: number): { m: MarketDay; mid: number } => {
  const mid = istMidnight(2026, 10, d);
  return { mid, m: marketDay(provider, { fromJd: mid, toJd: mid + 1, place: MUMBAI, zodiac: SID, nodeType: 'mean', civil: { year: 2026, month: 10 } }) };
};

describe('a day of the market diary', () => {
  beforeAll(async () => { provider = new SwissEphWasmProvider(); await provider.init(); });

  it('reads the pañcāṅga at sunrise and when each limb changes, past midnight too (8 Oct 2026)', () => {
    const { m, mid } = day(8);
    expect(m.masa).toBe(5); // Bhādrapada, amānta
    expect(m.adhika).toBe(false);
    expect(m.tithi.index).toBe(27); // kṛṣṇa 13
    expect(m.yoga.index).toBe(23); // Śukla
    expect(m.nakshatra).toMatchObject({ index: 10, next: 11 }); // Pūrva → Uttara Phalgunī
    expect(at(m.nakshatra.nextAtJd!, mid)).toBeCloseTo(21 + 21 / 60, 1);
    expect(m.moonSign).toMatchObject({ index: 4, next: 5 }); // Leo → Virgo
    expect(at(m.moonSign.nextAtJd!, mid)).toBeCloseTo(27 + 20 / 60, 1);
  });

  it('lists the aspects and parallels the diary lists, and no quintiles', () => {
    const { m, mid } = day(8);
    const find = (a: string, kind: string, b: string) => m.events.find((e) => e.kind === kind && [e.a, e.b].includes(a as never) && [e.a, e.b].includes(b as never));
    const near = (hours: number, e: ReturnType<typeof find>) => { expect(e).toBeDefined(); expect(Math.abs(at(e!.jd, mid) - hours)).toBeLessThan(3 / 60); };
    near(25 / 60, find('moon', 'sextile', 'mercury'));
    near(3 + 48 / 60, find('moon', 'quincunx', 'saturn'));
    near(16 + 20 / 60, find('moon', 'sesquiquadrate', 'pluto'));
    near(21 + 22 / 60, find('moon', 'parallel', 'saturn'));
    near(21 + 42 / 60, find('moon', 'semisquare', 'mars'));
    expect(m.events.some((e) => e.kind === 'biquintile' || e.kind === 'quintile')).toBe(false);
    expect(m.events.every((e) => e.jd >= mid && e.jd < mid + 1)).toBe(true);
    expect(m.events.map((e) => e.jd)).toEqual([...m.events.map((e) => e.jd)].sort((x, y) => x - y));
  });

  it('turns the month at the new moon (12 Oct 2026 is Āśvina śukla 2) and keeps Rāhu in the aspects', () => {
    const { m } = day(12);
    expect(m.masa).toBe(6);
    expect(m.tithi.index).toBe(1);
    const nine = day(9).m;
    expect(nine.events.some((e) => e.kind === 'quincunx' && (e.a === 'meanNode' || e.b === 'meanNode'))).toBe(true);
    expect(nine.events.some((e) => (e.kind === 'parallel' || e.kind === 'contraParallel') && (e.a === 'meanNode' || e.b === 'meanNode'))).toBe(false);
  });
});
