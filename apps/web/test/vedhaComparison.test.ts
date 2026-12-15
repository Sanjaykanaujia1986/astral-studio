/**
 * Daily vedha's comparison with the instrument's direction (0.86): sessions
 * split by how many malefic grahas hit the target, and a rotation test of
 * days with any hit against days without. Every day and price here is
 * synthetic.
 */
import { describe, it, expect } from 'vitest';
import type { DailyRow } from '@astro/research';
import type { VedhaDay, VedhaEvaluation } from '@astro/vedic';
import { vedhaComparison } from '../src/components/finastro/VedhaTab.js';

type Hit = { readonly graha: string; readonly kind?: string; readonly cls?: 'malefic' | 'benefic' };

/** A day whose evaluations are the hits given, for both methods, on the natal-Moon target unless stated. */
function day(date: string, hits: readonly Hit[]): VedhaDay {
  const evaluations = (['A', 'B'] as const).flatMap((method) => [
    // One no-hit row so a day without hits is still evaluated.
    { method, graha: 'jupiter', outcome: 'no-hit', classification: 'benefic', target: { kind: 'natal-moon-nakshatra', cell: [0, 1] } },
    ...hits.map((h) => ({ method, graha: h.graha, outcome: 'hit', classification: h.cls ?? 'malefic', target: { kind: h.kind ?? 'natal-moon-nakshatra', cell: [0, 1] } })),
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
    expect(a!.buckets.map((b) => b.n)).toEqual([1, 1, 1, 1]);
    expect(a!.buckets[3]!.mean).toBeCloseTo(-2, 12);
    // With every target, Saturn on two targets is still one graha.
    const any = vedhaComparison(days, rows, 'any')[0]!;
    expect(any.buckets.map((b) => b.n)).toEqual([1, 1, 1, 1]);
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
});
