/**
 * Daily vedha's comparison with the instrument's direction (0.86): sessions
 * split by how many malefic grahas hit the target, and a rotation test of
 * days with any hit against days without. Every day and price here is
 * synthetic.
 */
import { describe, it, expect } from 'vitest';
import type { DailyRow } from '@astro/research';
import type { VedhaDay, VedhaEvaluation } from '@astro/vedic';
import { vedhaComparison, vedhaComparisonFamily, vedhaSettings, sampleTimeOf } from '../src/components/finastro/VedhaTab.js';

type Hit = {
  readonly graha: string; readonly kind?: string; readonly cls?: 'malefic' | 'benefic' | 'variable';
  /** A graha the rule could not judge (a station), or a target nothing can reach, instead of a hit. */
  readonly reason?: 'MOTION_NOT_COVERED' | 'TARGET_NEVER_PIERCED';
};

/** A day whose evaluations are the hits given, for both methods, on the natal-Moon target unless stated. */
function day(date: string, hits: readonly Hit[]): VedhaDay {
  const evaluations = (['A', 'B'] as const).flatMap((method) => [
    // One no-hit row so a day without hits is still evaluated.
    { method, graha: 'jupiter', outcome: 'no-hit', classification: 'benefic', target: { kind: 'natal-moon-nakshatra', cell: [0, 1] } },
    ...hits.map((h) => ({
      method, graha: h.graha, outcome: h.reason ? 'not-evaluated' : 'hit', ...(h.reason ? { reason: h.reason } : {}),
      classification: h.cls ?? 'malefic', target: { kind: h.kind ?? 'natal-moon-nakshatra', cell: [0, 1] },
    })),
  ]) as unknown as VedhaEvaluation[];
  return { date, jd: 0, tithi: 1, paksha: 'shukla', states: [], evaluations, concurrent: [] };
}

function row(date: string, changePct: number, status: DailyRow['status'] = 'session'): DailyRow {
  return { date, status, close: 100, previousDate: null, changePct, direction: changePct > 0.01 ? 'up' : changePct < -0.01 ? 'down' : 'flat' };
}

const dateOf = (i: number): string => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);

describe('vedha comparison (0.86)', () => {
  it('counts distinct malefic grahas on the target, never benefic ones, on valid sessions only', () => {
    const days = [
      day(dateOf(0), []),
      day(dateOf(1), [{ graha: 'saturn' }, { graha: 'saturn', kind: 'natal-moon-sign' }]),
      day(dateOf(2), [{ graha: 'saturn' }, { graha: 'mars' }, { graha: 'venus', cls: 'benefic' }]),
      day(dateOf(3), [{ graha: 'saturn' }, { graha: 'mars' }, { graha: 'rahu' }, { graha: 'ketu' }]),
      day(dateOf(4), [{ graha: 'mars' }]),
    ];
    const rows = [row(dateOf(0), 1), row(dateOf(1), -1), row(dateOf(2), 0.5), row(dateOf(3), -2), row(dateOf(4), 0, 'holiday')];
    const [a] = vedhaComparison(days, rows, 'natal-moon-nakshatra');
    expect(a!.buckets.map((b) => b.group)).toEqual(['none', 'other', '1', '2', '3+']);
    expect(a!.buckets.map((b) => b.n)).toEqual([1, 0, 1, 1, 1]);
    expect(a!.buckets[4]!.mean).toBeCloseTo(-2, 12);
    // With every target, Saturn on two targets is still one graha.
    const any = vedhaComparison(days, rows, 'any')[0]!;
    expect(any.buckets.map((b) => b.n)).toEqual([1, 0, 1, 1, 1]);
    // Four sessions are too few to test.
    expect(a!.test).toBeNull();
  });

  it('tests days with a hit against days without, and corrects across the two methods', () => {
    // Hits on an irregular rhythm, each hit day 1% lower than a day without.
    const random = (i: number): number => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const days: VedhaDay[] = []; const rows: DailyRow[] = [];
    for (let i = 0; i < 120; i++) {
      const hit = random(i) < 0.35;
      days.push(day(dateOf(i), hit ? [{ graha: 'saturn' }] : []));
      rows.push(row(dateOf(i), (hit ? -1 : 0) + (random(i + 500) - 0.5) * 0.2));
    }
    const [a, b] = vedhaComparison(days, rows, 'natal-moon-nakshatra');
    expect(a!.test).not.toBeNull();
    expect(a!.test!.difference).toBeLessThan(-0.8);
    expect(a!.test!.p).toBeLessThan(0.01);
    expect(a!.test!.floor).toBeGreaterThan(0);
    // Two tests, Holm: the smaller adjusted p is twice the raw one (here both are equal).
    expect(a!.holm!).toBeCloseTo(Math.min(1, 2 * a!.test!.p), 12);
    expect(b!.hitDays).toBe(a!.hitDays);
  });

  it('finds nothing when the hits have nothing to do with the price', () => {
    const random = (i: number): number => ((Math.sin(i * 78.233) * 12345.678) % 1 + 1) % 1;
    const days: VedhaDay[] = []; const rows: DailyRow[] = [];
    for (let i = 0; i < 200; i++) {
      days.push(day(dateOf(i), random(i) < 0.5 ? [{ graha: 'mars' }] : []));
      rows.push(row(dateOf(i), (random(i + 1000) - 0.5) * 2));
    }
    expect(vedhaComparison(days, rows, 'any')[0]!.test!.p).toBeGreaterThan(0.05);
  });

  it('keeps days hit only by benefics or an unclassified Mercury out of the baseline and the test (0.93)', () => {
    const days = [
      day(dateOf(0), []),
      day(dateOf(1), [{ graha: 'venus', cls: 'benefic' }]),
      day(dateOf(2), [{ graha: 'mercury', cls: 'variable' }]),
      day(dateOf(3), [{ graha: 'saturn' }, { graha: 'jupiter', cls: 'benefic' }]),
    ];
    const rows = [row(dateOf(0), 1), row(dateOf(1), 2), row(dateOf(2), 3), row(dateOf(3), -1)];
    const [a] = vedhaComparison(days, rows, 'natal-moon-nakshatra');
    expect(a!.buckets.map((b) => b.n)).toEqual([1, 2, 1, 0, 0]);
    expect(a!.buckets[1]!.mean).toBeCloseTo(2.5, 12);
    expect([a!.sessions, a!.hitDays, a!.clean, a!.otherDays]).toEqual([2, 1, 1, 2]);
  });

  it('leaves out a day an unjudged graha could change, and never reads it as "no hit" (0.93)', () => {
    const days = [
      // A stationary Saturn and nothing else: the day could have been a hit.
      day(dateOf(0), [{ graha: 'saturn', reason: 'MOTION_NOT_COVERED' }]),
      // A stationary Venus with no malefic hit: it could have made the day benefic-only.
      day(dateOf(1), [{ graha: 'venus', cls: 'benefic', reason: 'MOTION_NOT_COVERED' }]),
      // Mars hits and the unjudged graha is a benefic: the malefic count is known.
      day(dateOf(2), [{ graha: 'mars' }, { graha: 'venus', cls: 'benefic', reason: 'MOTION_NOT_COVERED' }]),
      // Mars hits but a malefic is unjudged: 1 or 2, unknown.
      day(dateOf(3), [{ graha: 'mars' }, { graha: 'saturn', reason: 'MOTION_NOT_COVERED' }]),
      day(dateOf(4), []),
    ];
    const rows = [0, 1, 2, 3, 4].map((i) => row(dateOf(i), i - 2));
    const [a] = vedhaComparison(days, rows, 'natal-moon-nakshatra');
    expect(a!.unjudged).toBe(3);
    expect(a!.buckets.map((b) => b.n)).toEqual([1, 0, 1, 0, 0]);
    expect(a!.notEvaluated).toBe(0);
  });

  it('leaves a target no line can reach out of the comparison, as a target, not as a day (0.93)', () => {
    const days = [day(dateOf(0), [{ graha: 'saturn', kind: 'tithi-group', reason: 'TARGET_NEVER_PIERCED' }]), day(dateOf(1), [{ graha: 'mars' }])];
    const rows = [row(dateOf(0), 1), row(dateOf(1), -1)];
    const any = vedhaComparison(days, rows, 'any')[0]!;
    expect([any.unjudged, any.buckets[0]!.n, any.buckets[2]!.n]).toEqual([0, 1, 1]);
    // Chosen on its own, every day of an unreachable target is not evaluated.
    const only = vedhaComparison(days, rows, 'tithi-group')[0]!;
    expect([only.notEvaluated, only.sessions]).toEqual([2, 0]);
  });
});

describe('the zodiac Vedha reads (0.93)', () => {
  it('reads a tropical calculation moment in Lahiri and leaves a sidereal one alone', () => {
    const base = { nodeType: 'true', houseSystem: 'wholeSign' } as const;
    expect(vedhaSettings({ ...base, zodiac: { kind: 'tropical' } }).zodiac).toEqual({ kind: 'sidereal', ayanamsha: 'lahiri' });
    const kp = { ...base, zodiac: { kind: 'sidereal', ayanamsha: 'krishnamurti' } } as const;
    expect(vedhaSettings(kp as never)).toBe(kp);
    expect(vedhaSettings({ ...base, zodiac: { kind: 'tropical' } }).nodeType).toBe('true');
  });
});

describe('every target, one correction (0.93)', () => {
  it('Holm-corrects across every test that ran, not only A and B of the chosen target', () => {
    const random = (i: number): number => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const days: VedhaDay[] = []; const rows: DailyRow[] = [];
    for (let i = 0; i < 120; i++) {
      const hit = random(i) < 0.35;
      const sign = random(i + 900) < 0.4;
      days.push(day(dateOf(i), [...(hit ? [{ graha: 'saturn' }] : []), ...(sign ? [{ graha: 'mars', kind: 'natal-moon-sign' }] : [])]));
      rows.push(row(dateOf(i), (hit ? -1 : 0) + (random(i + 500) - 0.5) * 0.2));
    }
    const family = vedhaComparisonFamily(days, rows);
    // Any target and the Moon nakṣatra are testable, for A and B: four tests. The Moon sign has hit days only (no day without
    // a hit is evaluated on it here), and the other targets have no evaluations: none of those is a test, so none counts.
    expect(family.tests).toBe(4);
    expect(family.byTarget['natal-moon-sign'].every((m) => m.test === null)).toBe(true);
    const alone = vedhaComparison(days, rows, 'natal-moon-nakshatra');
    const [a] = family.byTarget['natal-moon-nakshatra'];
    expect(a!.test!.p).toBe(alone[0]!.test!.p);
    // The family's adjusted p is never below the two-test one, and the raw values are unchanged.
    expect(a!.holm!).toBeGreaterThanOrEqual(alone[0]!.holm!);
    const ps = (['any', 'natal-moon-nakshatra'] as const).flatMap((k) => family.byTarget[k].map((m) => m.test!.p)).sort((x, y) => x - y);
    expect(Math.min(...(['any', 'natal-moon-nakshatra'] as const).flatMap((k) => family.byTarget[k].map((m) => m.holm!)))).toBeCloseTo(Math.min(1, 4 * ps[0]!), 12);
    expect(family.byTarget['tithi-group'].every((m) => m.test === null && m.holm === null)).toBe(true);
  });
});

describe('the time the transits were read (0.93)', () => {
  it('is the close on the exchange clock in close mode, the moment’s time otherwise', () => {
    const nse = { closeLocal: '15:30', timeZone: 'Asia/Kolkata' };
    expect(sampleTimeOf({ sampleAt: 'close', time: '20:00', zone: 'Europe/London' }, nse)).toEqual({ time: '15:30', zone: 'Asia/Kolkata' });
    expect(sampleTimeOf({ sampleAt: 'moment', time: '20:00', zone: 'Europe/London' }, nse)).toEqual({ time: '20:00', zone: 'Europe/London' });
  });
});
