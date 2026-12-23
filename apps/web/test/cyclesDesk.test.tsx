/**
 * Cycles desk (0.100): the separate SE_Cycles-style page, driven through its
 * controls against the real ephemeris.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@astro/i18n';
import { SwissEphWasmProvider, calculateNatalChart, type BirthData } from '@astro/engine';

let provider: SwissEphWasmProvider;
vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));

const { CyclesDeskPanel, zoneLabel } = await import('../src/components/CyclesDeskPanel.js');
const { useChartStore } = await import('../src/state/chart.js');

const SAMPLE: BirthData = {
  name: 'Test Subject',
  date: { year: 1990, month: 1, day: 15 },
  time: { hour: 14, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 18.9667, longitude: 72.8333, label: 'Mumbai, India' },
};

beforeAll(async () => { provider = new SwissEphWasmProvider(); await provider.init(); }, 60_000);
afterAll(() => provider.close());
afterEach(() => {
  cleanup();
  localStorage.removeItem('astro.desk.settings');
  useChartStore.setState({ chart: null });
});

const wrap = () => render(<I18nProvider initialLocale="en"><CyclesDeskPanel /></I18nProvider>);
const setDates = (from: string, to: string, tz = '0') => {
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: from } });
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: to } });
  fireEvent.change(screen.getByLabelText('Time zone (hours from UTC)'), { target: { value: tz } });
};
const only = (list: 'P1' | 'P2', bodies: string[]) => {
  for (const box of screen.getAllByRole('checkbox', { name: new RegExp(`^${list} planets: `) })) {
    const name = box.getAttribute('aria-label')!.replace(`${list} planets: `, '');
    if ((box as HTMLInputElement).checked !== bodies.includes(name) && !(box as HTMLInputElement).disabled) fireEvent.click(box);
  }
};
const rows = async () => {
  const section = document.querySelector('[data-part="desk-results"]') as HTMLElement;
  await waitFor(() => expect(within(section).getAllByRole('row').length).toBeGreaterThan(1), { timeout: 20_000 });
  return within(section).getAllByRole('row').slice(1).map((r) => r.textContent ?? '');
};

describe('cycles desk page', () => {
  it('finds the 2020 great conjunction, heliocentric too, with its cycle', async () => {
    wrap();
    setDates('2020-06-01', '2021-06-01');
    only('P1', ['Jupiter']);
    only('P2', ['Saturn']);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    const found = await rows();
    const conj = found.find((r) => /Jupiter 000 Saturn/.test(r));
    expect(conj).toMatch(/2020-12-21|Dec 21, 2020/);
    expect(conj).toMatch(/\d+\.\d\d years/); // from the Earth, the speed of the moment
    fireEvent.click(screen.getByRole('checkbox', { name: 'P1 planets: Heliocentric' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'P2 planets: Heliocentric' }));
    // The Sun and Moon have no place from the Sun; the Earth now has one.
    expect((screen.getByRole('checkbox', { name: 'P1 planets: Moon' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'P1 planets: Earth' }) as HTMLInputElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    await waitFor(() => expect(screen.getByText(/Jupiter \(helio\) 000 Saturn \(helio\)/)).toBeTruthy(), { timeout: 20_000 });
    // From the Sun, 2 Nov 2020; the cycle uses the speed of the moment (Jupiter near perihelion), 17–20 years.
    const helio = (await rows()).find((r) => /helio/.test(r))!;
    expect(helio).toMatch(/Nov 2, 2020/);
    expect(helio).toMatch(/1[7-9]\.\d\d years/);
  }, 60_000);

  it('shows times in the chosen zone and format', async () => {
    wrap();
    setDates('2027-03-01', '2027-04-01', '5.5');
    fireEvent.change(screen.getByLabelText('Date format'), { target: { value: 'dmy' } });
    only('P1', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '5 · Zero crossings in declination' }));
    const found = await rows();
    // March equinox 2027: 20 March 20:24 UT, 21 March 01:54 at UTC+5:30.
    expect(found[0]).toMatch(/^21\/03\/2027 01:5\d/);
    expect(found[0]).toMatch(/Sun: declination 0°, going north/);
    expect(screen.getByRole('columnheader', { name: 'Date and time (UTC+5:30)' })).toBeTruthy();
    expect(zoneLabel(-3.5)).toBe('UTC−3:30');
  }, 60_000);

  it('marks eclipses, and gives orb start and end', async () => {
    wrap();
    setDates('2027-07-15', '2027-08-15');
    only('P1', ['Sun']);
    only('P2', ['Moon']);
    fireEvent.click(screen.getByLabelText('Mark eclipses'));
    fireEvent.click(screen.getByRole('button', { name: '7 · Aspects with orb start and end' }));
    const found = await rows();
    expect(found.some((r) => /Sun 000 Moon/.test(r) && /Total eclipse/.test(r))).toBe(true);
    expect(screen.getByRole('columnheader', { name: 'In orb from – to' })).toBeTruthy();
  }, 60_000);

  it('searches to natal planets from the open chart, and asks for a chart when none is open', async () => {
    wrap();
    fireEvent.click(screen.getByLabelText('Transit to natal planets'));
    expect(screen.getByText('Open a chart in Chart Studio to search to natal planets.')).toBeTruthy();
    expect((screen.getByRole('button', { name: '1 · Longitude aspects' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    useChartStore.setState({ chart: calculateNatalChart(provider, SAMPLE) });
    wrap();
    setDates('2027-01-01', '2028-01-01');
    only('P1', ['Sun']);
    only('P2', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    const found = await rows();
    // The solar return, around 15 January.
    expect(found.some((r) => /Sun 000 natal Sun/.test(r) && /Jan 15, 2027|Jan 14, 2027/.test(r))).toBe(true);
  }, 60_000);

  it('keeps the choices on this device', () => {
    wrap();
    only('P1', ['Mars']);
    cleanup();
    wrap();
    expect((screen.getByRole('checkbox', { name: 'P1 planets: Mars' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'P1 planets: Venus' }) as HTMLInputElement).checked).toBe(false);
  });
});
