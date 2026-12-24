/**
 * The faults the random-data runs found (0.103), each pinned to its cause so
 * it cannot come back unnoticed. Synthetic births only.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, configure } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@astro/i18n';
import { paperSpec } from '@astro/ui';
import { SwissEphWasmProvider, calculateNatalChart, type BirthData, type NatalChart } from '@astro/engine';
import { dashas, grahaLongitudes, vedicChart } from '@astro/vedic';

let provider: SwissEphWasmProvider;
vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));

const { KundliBooklet } = await import('../src/components/vedic/KundliBooklet.js');
const { ReturnsPanel } = await import('../src/components/ReturnsPanel.js');
const { ReportPanel } = await import('../src/components/ReportPanel.js');
const { AspectWindowsPanel } = await import('../src/components/AspectWindowsPanel.js');
const { CyclesDeskPanel } = await import('../src/components/CyclesDeskPanel.js');
const { periodId } = await import('../src/components/vedic/shared.js');
const { DayPanel } = await import('../src/components/DayPanel.js');
const { SkyEventsPanel } = await import('../src/components/SkyEventsPanel.js');
const { engineErrorKey } = await import('../src/lib/engineError.js');

const TIMED: BirthData = {
  name: 'Test Subject',
  date: { year: 1995, month: 6, day: 15 },
  time: { hour: 8, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 19.076, longitude: 72.8777, label: 'Mumbai, India' },
};
const { time: _unused, ...UNTIMED } = TIMED;
const SIDEREAL = { zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' }, nodeType: 'mean' } as const;

let timed: NatalChart;
let untimed: NatalChart;
beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
  timed = calculateNatalChart(provider, TIMED);
  untimed = calculateNatalChart(provider, UNTIMED as BirthData, { settings: SIDEREAL });
}, 60_000);
afterAll(() => provider.close());
configure({ asyncUtilTimeout: 20_000 });
afterEach(() => { cleanup(); localStorage.removeItem('astro.desk.settings'); });

const wrap = (node: JSX.Element) => render(<I18nProvider initialLocale="en"><MemoryRouter>{node}</MemoryRouter></I18nProvider>);

describe('random-data faults (0.103)', () => {
  it('names each daśā period by lord path and start, so a cycle that comes round again is a new row', () => {
    const v = vedicChart(untimed);
    const g = grahaLongitudes(v);
    // Yoginī runs 36 years: in 120 its lords come round three times.
    const result = dashas('yogini', g.lon.moon, untimed.jdUT, { spanYears: 120 });
    const paths = result.mahadashas.map((m) => m.path.join('/'));
    const ids = result.mahadashas.map(periodId);
    expect(new Set(paths).size).toBeLessThan(paths.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('lays out the whole booklet for a birth without a time (no lagna, so no aṣṭakavarga)', async () => {
    const all = Object.fromEntries(['charts', 'vargas', 'tables', 'strength', 'yogas', 'dasha', 'otherDashas', 'kp', 'western', 'annual', 'transits', 'matching'].map((k) => [k, true]));
    wrap(<KundliBooklet chart={untimed} paper={paperSpec('a4', 'portrait')} sections={all} attribution="test" generatedIso="2026-12-24T06:00:00Z" />);
    await waitFor(() => expect(document.body.textContent).toMatch(/Mahādaśā|Mahadasha/i));
    expect(document.body.textContent).not.toMatch(/\bNaN\b|undefined/);
  });

  it('says a progression needs a date after birth, instead of failing', async () => {
    wrap(<ReturnsPanel chart={timed} />);
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'progressed' } });
    fireEvent.change(screen.getByLabelText('For date'), { target: { value: '1980-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    await screen.findByText(/count forward from birth/);
    expect(screen.queryByText('Something went wrong while calculating the chart.')).toBeNull();
  });

  it('prints where the browser has no font-loading API', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { value: undefined, configurable: true });
    try {
      wrap(<ReportPanel chart={timed} />);
      fireEvent.click(screen.getByRole('button', { name: 'Print / Save as PDF' }));
      await waitFor(() => expect(print).toHaveBeenCalledOnce());
    } finally {
      if (fonts) Object.defineProperty(document, 'fonts', fonts); else delete (document as { fonts?: unknown }).fonts;
      vi.unstubAllGlobals();
    }
  });

  it('reads Your day for a birth past the 130-year daśā table, without the daśā line', async () => {
    const old = calculateNatalChart(provider, { ...TIMED, date: { year: 1850, month: 3, day: 1 } });
    wrap(<DayPanel natal={old} />);
    await waitFor(() => expect(document.querySelector('[data-day-panel]')?.textContent ?? '').toMatch(/Moon|Candra|Chandra/i));
    expect(document.body.textContent).not.toMatch(/\bundefined\b|NaN/);
  });

  it('says there is no day to read yet for a birth after today', () => {
    const future = calculateNatalChart(provider, { ...TIMED, date: { year: 2400, month: 1, day: 1 } });
    wrap(<DayPanel natal={future} />);
    expect(screen.getByText('This birth is after today, so there is no day to read yet.')).toBeTruthy();
  });

  it('says why an asteroid search before 1800 cannot run, instead of "Something went wrong"', async () => {
    wrap(<SkyEventsPanel />);
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value: 'ingress' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Pallas/ }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '1700-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/only from 1800 to 2399/);
  });

  it('has a sentence for every engine error code, in every language', async () => {
    const { LOCALES } = await import('@astro/i18n');
    const codes = ['timeDoesNotExist', 'unknownTimeZone', 'implausibleOffset', 'dateOutOfRange', 'houseSystemUndefined', 'invalidCoordinates', 'frameUnsupported', 'bodyOutsideFiles'];
    for (const locale of Object.values(LOCALES)) {
      for (const code of codes) {
        const key = engineErrorKey({ code }, 'test');
        expect(key).toBe(`error.${code}`);
        // In the locale's own catalogue, not just the English fallback.
        expect((locale.catalog as Record<string, string | undefined>)[key], `${locale.code} ${key}`).toBeTruthy();
      }
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(engineErrorKey(new Error('boom'), 'test')).toBe('error.unknown');
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it('keeps Aspect windows open with a cleared date, and holds Calculate back', () => {
    wrap(<AspectWindowsPanel />);
    const [from] = screen.getAllByDisplayValue(/^\d{4}-\d{2}-\d{2}$/) as HTMLInputElement[];
    fireEvent.change(from!, { target: { value: '' } });
    expect((screen.getByRole('button', { name: 'Calculate' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('asks for both dates on the Cycles desk when one is cleared', async () => {
    wrap(<CyclesDeskPanel />);
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter both dates.');
  });
});
