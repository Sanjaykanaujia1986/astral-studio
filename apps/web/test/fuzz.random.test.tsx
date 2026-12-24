/**
 * Random births through every page.
 *
 * Each run casts random charts — any year the forms accept, any time zone,
 * polar and equatorial places, every house system, both zodiacs, every
 * ayanamsha, both node types, births with and without a time or seconds — and
 * renders each workspace with them, clicking through every tab. A page passes
 * when it renders without throwing and prints no "NaN", "undefined",
 * "Infinity", "Invalid Date" or "[object Object]", in its text or in an SVG
 * attribute.
 *
 * Births are generated, never real. The seed is printed with any failure, and
 * FUZZ_SEED repeats a run; FUZZ_N sets how many charts (a few by default, so
 * the everyday suite stays quick).
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { JSX } from 'react';
import { appendFileSync } from 'node:fs';
import { I18nProvider } from '@astro/i18n';
import { SwissEphWasmProvider, calculateNatalChart, type NatalChart } from '@astro/engine';
import { rng, randomCase } from './randomBirth.js';
import {
  DashboardRoute, ChartStudioRoute, EventExplorerRoute, CalendarRoute, VedicRoute,
  GannLabRoute, ResearchRoute, CyclesDeskRoute, ReportsRoute, SettingsRoute, RelationshipsRoute,
} from '../src/shell/routes.js';
import { useChartStore } from '../src/state/chart.js';
import { useSession } from '../src/state/session.js';

let provider: SwissEphWasmProvider;

vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));

// jsdom has no canvas, so the price chart library cannot draw; a stand-in that
// accepts every call keeps the page itself under test.
vi.mock('lightweight-charts', () => {
  const stub: unknown = new Proxy(function () {}, {
    get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => 0 : stub),
    apply: () => stub,
    construct: () => stub as object,
  });
  return new Proxy({}, { get: (_t, key) => (key === 'then' ? undefined : stub), has: () => true });
});

const SEED = Number(process.env.FUZZ_SEED ?? Date.now() % 1_000_000_007);
const N = Number(process.env.FUZZ_N ?? 3);

const BAD = /\bNaN\b|(?<!\b(?:is|are|be) )\bundefined\b|-?Infinity\b|Invalid Date|\[object Object\]/;
const BAD_ATTR = /="[^"]*(NaN|undefined|Infinity)[^"]*"/;

/** What is wrong with a rendered page, if anything. */
function problems(root: HTMLElement): string[] {
  const out: string[] = [];
  const text = root.textContent ?? '';
  const m = BAD.exec(text);
  if (m) out.push(`text: …${text.slice(Math.max(0, m.index - 80), m.index + 40)}…`);
  const a = BAD_ATTR.exec(root.innerHTML);
  if (a) out.push(`attribute: ${a[0].slice(0, 160)}`);
  if (/Something in this workspace failed/.test(text)) out.push('workspace boundary');
  return out;
}

const ROUTES: ReadonlyArray<[string, () => JSX.Element]> = [
  ['/', DashboardRoute], ['/chart', ChartStudioRoute], ['/relationships', RelationshipsRoute],
  ['/events', EventExplorerRoute], ['/calendar', CalendarRoute], ['/vedic', VedicRoute],
  ['/gann', GannLabRoute], ['/research', ResearchRoute], ['/desk', CyclesDeskRoute],
  ['/reports', ReportsRoute], ['/settings', SettingsRoute],
];

/** FUZZ_TRACE names a file that gets one line per step, to find a step that hangs. */
const trace = (line: string): void => { if (process.env.FUZZ_TRACE) appendFileSync(process.env.FUZZ_TRACE, `${new Date().toISOString().slice(11, 19)} ${line}\n`); };
const MONKEY = Number(process.env.FUZZ_MONKEY ?? 12);
const MONKEY_TEXT = ['', ' ', 'x'.repeat(300), '0', '-1', '1e9', 'abc', 'ā ṣ ॐ 😀', "<b>'\"", 'Mumbai', 'RELIANCE', '2026-02-31'];
// Leaving the page, deleting, printing and downloading are tested elsewhere.
const SKIP_BUTTON = /sign out|log out|delete|remove|forget|print|download|export|csv|copy link|share/i;

/** One random action on the page; a description of it, or null when nothing is left to do. */
function monkeyStep(root: HTMLElement, r: () => number): string | null {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const live = (e: Element) => !(e as HTMLInputElement).disabled && !e.closest('[hidden], [aria-hidden="true"]');
  const controls = [
    ...root.querySelectorAll('select'),
    ...root.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="password"])'),
    ...root.querySelectorAll('textarea'),
    ...[...root.querySelectorAll('button, summary')].filter((b) => !SKIP_BUTTON.test(b.textContent ?? '') && !SKIP_BUTTON.test(b.getAttribute('aria-label') ?? '')),
  ].filter(live) as HTMLElement[];
  if (controls.length === 0) return null;
  const el = pick(controls);
  const name = `${el.tagName.toLowerCase()}${(el as HTMLInputElement).type ? `[${(el as HTMLInputElement).type}]` : ''} "${(el.getAttribute('aria-label') ?? el.closest('label')?.textContent ?? el.textContent ?? '').trim().slice(0, 30)}"`;
  if (el instanceof HTMLSelectElement) {
    const opt = pick([...el.options].filter((o) => !o.disabled));
    if (!opt) return null;
    fireEvent.change(el, { target: { value: opt.value } });
    return `${name}=${opt.value}`;
  }
  if (el instanceof HTMLInputElement) {
    const t = el.type;
    if (t === 'checkbox' || t === 'radio') { fireEvent.click(el); return `${name} click`; }
    let v: string;
    if (t === 'number' || t === 'range') {
      const min = el.min === '' ? -1000 : Number(el.min); const max = el.max === '' ? 1000 : Number(el.max);
      v = String(pick([min, max, min - 1, max + 1, Math.round(min + r() * (max - min)), '', -0.5, 1e6]));
    } else if (t === 'date') {
      v = pick(['', `${String(1 + Math.floor(r() * 2999)).padStart(4, '0')}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, '1582-10-10', '2026-12-24']);
    } else if (t === 'time') {
      v = pick(['', `${String(Math.floor(r() * 24)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}`, '00:00', '23:59:59']);
    } else {
      v = pick(MONKEY_TEXT);
    }
    fireEvent.change(el, { target: { value: v } });
    if (r() < 0.3) fireEvent.blur(el);
    return `${name}=${JSON.stringify(v).slice(0, 20)}`;
  }
  if (el instanceof HTMLTextAreaElement) { const v = pick(MONKEY_TEXT); fireEvent.change(el, { target: { value: v } }); return `${name}=${JSON.stringify(v).slice(0, 20)}`; }
  fireEvent.click(el);
  return `${name} click`;
}

const settle = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
  // jsdom has no matchMedia; the price chart library asks for it.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }));
  // jsdom has neither printing nor object URLs.
  vi.stubGlobal('print', () => {});
  URL.createObjectURL ??= () => 'blob:fuzz';
  URL.revokeObjectURL ??= () => {};
  // Offline: every network call fails the way a dropped connection does.
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  useSession.setState({
    status: 'signedIn',
    user: { id: 'fuzz', email: 'fuzz@localhost.test', role: 'admin', name: 'Fuzz Admin' } as never,
  });
}, 60_000);

afterAll(() => { provider.close(); vi.unstubAllGlobals(); });
afterEach(cleanup);

describe(`random births through every page (seed ${SEED}, ${N} charts)`, () => {
  const r = rng(SEED);
  const cases = Array.from({ length: N }, () => randomCase(r));

  cases.forEach((c, i) => {
    it(`chart ${i + 1}: ${JSON.stringify(c.birth.date)} ${c.birth.time ? JSON.stringify(c.birth.time) : 'no time'} ${JSON.stringify(c.birth.zone)} lat ${c.birth.place.latitude.toFixed(1)} ${JSON.stringify(c.settings)} ${c.locale}`, async () => {
      let chart: NatalChart;
      try {
        chart = calculateNatalChart(provider, c.birth, { settings: c.settings });
      } catch (e) {
        // A refusal the app explains is fine; anything else is a fault.
        const code = (e as { code?: string }).code;
        expect(code, `seed ${SEED}: cast threw ${String(e)}`).toBeTruthy();
        return;
      }
      for (const b of chart.bodies) {
        expect(Number.isFinite(b.position.longitude), `${b.position.body} longitude`).toBe(true);
      }
      const r2 = rng(SEED * 31 + i);
      const failures: string[] = [];
      const errors: string[] = [];
      const spy = vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args.map(String).join(' ').slice(0, 300)); });
      useChartStore.setState({ chart, hydrating: false, busy: false, errorCode: null });
      for (const [path, Route] of ROUTES) {
        trace(`chart ${i + 1} ${path} render`);
        let view: ReturnType<typeof render>;
        try {
          view = render(
            <I18nProvider initialLocale={c.locale}>
              <MemoryRouter initialEntries={[path]}><Route /></MemoryRouter>
            </I18nProvider>,
          );
        } catch (e) {
          failures.push(`${path}: threw ${String(e)}`);
          continue;
        }
        await settle(path === '/vedic' || path === '/reports' ? 2500 : 600);
        for (const p of problems(view.container)) failures.push(`${path}: ${p}`);
        // Every tab of the page, one after another.
        const tabs = [...view.container.querySelectorAll<HTMLElement>('[role="tab"]')];
        for (const tab of tabs) {
          try {
            fireEvent.click(tab);
          } catch (e) {
            failures.push(`${path} tab "${tab.textContent}": threw ${String(e)}`);
            continue;
          }
          await settle(400);
          for (const p of problems(view.container)) failures.push(`${path} tab "${tab.textContent}": ${p}`);
        }
        // Then a monkey: random choices, numbers, dates, ticks and presses.
        const log: string[] = [];
        for (let step = 0; step < MONKEY; step++) {
          const action = monkeyStep(view.container, r2);
          if (!action) break;
          trace(`chart ${i + 1} ${path} ${action}`);
          log.push(action);
          await settle(150);
          const found = problems(view.container);
          if (found.length) { for (const p of found) failures.push(`${path} after [${log.join(' → ')}]: ${p}`); break; }
        }
        await settle(800);
        for (const p of problems(view.container)) failures.push(`${path} after [${log.join(' → ')}]: ${p}`);
        cleanup();
      }
      spy.mockRestore();
      const realErrors = errors.filter((e) => !/Failed to fetch|not wrapped in act|OFFLINE|API_UNAVAILABLE/.test(e));
      expect([...new Set(failures)], `seed ${SEED}`).toEqual([]);
      expect(realErrors, `seed ${SEED}: console errors`).toEqual([]);
    }, 600_000);
  });
});
