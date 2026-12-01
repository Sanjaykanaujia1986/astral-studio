/**
 * The calculation moment (0.50): what it accepts, the instants it gives, and
 * what each of its parts changes. Synthetic data only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SwissEphWasmProvider, type NatalChart } from '@astro/engine';
import { evaluateSignal, type SignalSpec } from '@astro/research';
import {
  MUMBAI_PLACE, asMoment, defaultMoment, localDateOf, momentChart, momentJd, momentJdOn, nowIn, useMoment, validDate, validTime,
  type CalcMoment,
} from '../src/state/moment.js';

const NEW_YORK = { label: 'New York', latitude: 40.7128, longitude: -74.006, timezone: 'America/New_York' };
const KOLKATA = { label: 'Kolkata', latitude: 22.5726, longitude: 88.3639, timezone: 'Asia/Kolkata' };
const SIGNALS: readonly SignalSpec[] = [
  { id: 'mercury-rx', kind: 'retrograde', body: 'mercury' },
  { id: 'new-moon', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 350, toDegrees: 10 },
  { id: 'sun-saturn', kind: 'aspect-window', bodyA: 'sun', bodyB: 'saturn', aspect: 'conjunction', windowDays: 3 },
];
const M: CalcMoment = { ...defaultMoment(), date: '2024-06-10', time: '10:00' };

let provider: SwissEphWasmProvider;
beforeAll(async () => { provider = new SwissEphWasmProvider(); await provider.init(); }, 60_000);
afterAll(() => provider.close());
beforeEach(() => { localStorage.clear(); useMoment.setState({ moment: M }); });

const lon = (c: NatalChart, body: string): number => c.bodies.find((b) => b.position.body === body)!.position.longitude;
const minute = (jd: number): string => new Date(Math.round((jd - 2440587.5) * 1440) * 60_000).toISOString().slice(0, 16);

describe('what it accepts', () => {
  it('refuses impossible and half-typed dates and times', () => {
    expect(validDate('2024-02-29')).toBe(true);
    for (const bad of ['2023-02-29', '0020-01-01', '2024-13-01', '2024-6-1', '']) expect(validDate(bad), bad).toBe(false);
    expect(validTime('23:59')).toBe(true);
    for (const bad of ['24:00', '9:00', '']) expect(validTime(bad), bad).toBe(false);
  });

  it('never trusts a stored moment', () => {
    expect(asMoment(M)).toEqual(M);
    expect(asMoment(null)).toBeNull();
    expect(asMoment({ ...M, place: { ...M.place, timezone: 'Nowhere/City' } })).toBeNull();
    expect(asMoment({ ...M, place: { ...M.place, latitude: 91 } })).toBeNull();
    expect(asMoment({ ...M, settings: { ...M.settings, nodeType: 'both' } })).toBeNull();
  });

  it('keeps the last good moment when a change is not one, and stores only good ones', () => {
    useMoment.getState().update({ date: '2024-02-31' });
    expect(useMoment.getState().moment.date).toBe('2024-06-10');
    expect(localStorage.getItem('astro.calc.moment')).toBeNull();
    useMoment.getState().update({ date: '2024-07-01' });
    expect(asMoment(JSON.parse(localStorage.getItem('astro.calc.moment')!))!.date).toBe('2024-07-01');
  });
});

describe('the instant', () => {
  it('reads the clock of the place, summer time included', () => {
    expect(minute(momentJd(M))).toBe('2024-06-10T04:30');
    expect(minute(momentJdOn({ time: '10:00', place: NEW_YORK }, '2024-06-10'))).toBe('2024-06-10T14:00');
    expect(minute(momentJdOn({ time: '10:00', place: NEW_YORK }, '2024-12-10'))).toBe('2024-12-10T15:00');
  });

  it('gives the date and time now at a zone, and the date an instant falls on there', () => {
    expect(nowIn('Asia/Kolkata', new Date('2024-06-10T20:00:00Z'))).toEqual({ date: '2024-06-11', time: '01:30' });
    expect(nowIn('Asia/Kolkata', new Date('2024-06-10T18:30:00Z')).time).toBe('00:00');
    expect(localDateOf('2024-06-10T20:00:00Z', 'America/New_York')).toBe('2024-06-10');
  });
});

describe('what each part changes', () => {
  it('mean or true moves Rāhu and Ketu and nothing else', () => {
    const mean = momentChart(provider, M);
    const tru = momentChart(provider, { ...M, settings: { ...M.settings, nodeType: 'true' } });
    const NODES: Record<string, string> = { meanNode: 'trueNode', meanSouthNode: 'southNode' };
    for (const { position } of mean.bodies) {
      const other = NODES[position.body];
      if (other) {
        const gap = Math.abs(lon(tru, other) - position.longitude);
        expect(gap).toBeGreaterThan(0.001);
        expect(gap).toBeLessThan(2);
      } else expect(lon(tru, position.body), position.body).toBe(position.longitude);
    }
  });

  it('a place in the same zone moves the ascendant and no planet', () => {
    const a = momentChart(provider, M);
    const b = momentChart(provider, { ...M, place: KOLKATA });
    expect(Math.abs(a.houses!.ascendant - b.houses!.ascendant)).toBeGreaterThan(1);
    for (const x of a.bodies) expect(lon(b, x.position.body)).toBe(x.position.longitude);
  });

  it('date, time and zone move the Moon', () => {
    const base = lon(momentChart(provider, M), 'moon');
    for (const change of [{ date: '2024-06-11' }, { time: '11:00' }, { place: { ...MUMBAI_PLACE, timezone: 'America/New_York' } }]) {
      expect(lon(momentChart(provider, { ...M, ...change }), 'moon')).not.toBe(base);
    }
  });

  it('the signal study samples at the instant it is given, and at 00:00 UT when none is', () => {
    const dates = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10));
    const utc = { time: '00:00', place: { ...MUMBAI_PLACE, timezone: 'UTC' } };
    let moved = 0;
    for (const spec of SIGNALS) {
      const plain = evaluateSignal(provider, spec, dates).active;
      expect(evaluateSignal(provider, spec, dates, (d) => momentJdOn(utc, d)).active, spec.id).toEqual(plain);
      const at = evaluateSignal(provider, spec, dates, (d) => momentJdOn({ time: '18:00', place: NEW_YORK }, d)).active;
      if (JSON.stringify(at) !== JSON.stringify(plain)) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });
});
