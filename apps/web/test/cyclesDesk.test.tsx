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

const { CyclesDeskPanel, zoneLabel, zoneOffsetMinutes } = await import('../src/components/CyclesDeskPanel.js');
const { runDesk } = await import('@astro/engine');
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

/** The desk's own person, as Use on the desk keeps it. */
const withPerson = (settings: object = {}) => localStorage.setItem('astro.desk.settings',
  JSON.stringify({ person: { birth: SAMPLE, settings }, mode: 'natal' }));
const wrap = () => render(<I18nProvider initialLocale="en"><CyclesDeskPanel /></I18nProvider>);
const setDates = (from: string, to: string, zone = 'UTC') => {
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: from } });
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: to } });
  fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: zone } });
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
    setDates('2027-03-01', '2027-04-01', 'UTC+5:30');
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

  it('searches to the desk\'s own person, not the open chart, and asks for one when none is entered (0.105)', async () => {
    // A chart open in Chart Studio no longer feeds the desk.
    useChartStore.setState({ chart: calculateNatalChart(provider, SAMPLE) });
    wrap();
    fireEvent.click(screen.getByLabelText('Transit to natal planets'));
    expect(screen.getByText('Enter a person above to search to natal planets.')).toBeTruthy();
    expect((screen.getByRole('button', { name: '1 · Longitude aspects' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    withPerson();
    wrap();
    expect(await screen.findByText(/Natal planets of the person above: Test Subject/)).toBeTruthy();
    expect(document.querySelector('[data-part="desk-person-line"]')!.textContent).toMatch(/^Test Subject · .*1990 14:30 · Mumbai, India$/);
    setDates('2027-01-01', '2028-01-01');
    only('P1', ['Sun']);
    only('P2', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    const found = await rows();
    // The solar return, around 15 January.
    expect(found.some((r) => /Sun 000 natal Sun/.test(r) && /Jan 15, 2027|Jan 14, 2027/.test(r))).toBe(true);
  }, 60_000);

  it('prints the results on light paper, then puts the screen theme back (0.105)', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    document.documentElement.dataset.theme = 'dark';
    wrap();
    setDates('2027-01-01', '2027-12-31');
    only('P1', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '5 · Zero crossings in declination' }));
    await rows();
    fireEvent.click(screen.getByRole('button', { name: 'Print / Save as PDF' }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    expect(document.documentElement.dataset.theme).toBe('light');
    globalThis.dispatchEvent(new Event('afterprint'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByText(/Searched 2027-01-01 to 2027-12-31/)).toBeTruthy();
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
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

describe('cycles desk review fixes (0.100.1)', () => {
  it('follows summer time in a place\'s zone, and keeps a fixed offset fixed', async () => {
    wrap();
    setDates('2027-01-01', '2027-12-31', 'America/New_York');
    fireEvent.change(screen.getByLabelText('Date format'), { target: { value: 'ymd' } });
    only('P1', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '5 · Zero crossings in declination' }));
    const found = await rows();
    // Equinoxes 20 Mar 20:24 UT and 23 Sep 06:01 UT: both in New York summer time (UTC−4).
    expect(found[0]).toMatch(/^2027-03-20 16:2\d/);
    expect(found[1]).toMatch(/^2027-09-23 02:0\d/);
    expect(zoneOffsetMinutes('America/New_York', Date.UTC(2027, 0, 15))).toBe(-300);
    expect(zoneOffsetMinutes('America/New_York', Date.UTC(2027, 6, 15))).toBe(-240);
    expect(zoneOffsetMinutes('UTC+5:30', Date.UTC(2027, 6, 15))).toBe(330);
    expect(zoneOffsetMinutes('Mars/Olympus', 0)).toBeNull();
  }, 60_000);

  it('refuses an unknown zone in words', () => {
    wrap();
    setDates('2027-01-01', '2027-02-01', 'Nowhere/Atlantis');
    fireEvent.click(screen.getByRole('button', { name: '2 · Sign ingresses' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Unknown time zone: Nowhere\/Atlantis/);
  });

  it('keeps an offset saved before 0.100.1', () => {
    localStorage.setItem('astro.desk.settings', JSON.stringify({ tzHours: 5.5 }));
    wrap();
    expect((screen.getByLabelText('Time zone') as HTMLInputElement).value).toBe('UTC+5:30');
  });

  it('searches to natal planets in the person\'s zodiac', async () => {
    withPerson({ zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' }, nodeType: 'mean' });
    wrap();
    await screen.findByText(/Natal planets of the person above/);
    fireEvent.click(screen.getByLabelText('Transit to natal planets'));
    setDates('2027-01-01', '2028-01-01');
    fireEvent.change(screen.getByLabelText('Date format'), { target: { value: 'ymd' } });
    expect(screen.getByDisplayValue('From the person: Sidereal · Lahiri')).toBeTruthy();
    only('P1', ['Sun']);
    only('P2', ['Sun']);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    const found = await rows();
    // Sidereal solar return 20:38 UT; the tropical one would be 08:28.
    expect(found.find((r) => /Sun 000 natal Sun/.test(r))).toMatch(/^2027-01-15 20:3\d/);
  }, 60_000);

  it('says "near a station" instead of a cycle, and gives parallels none', async () => {
    const station = runDesk(provider, {
      action: 'stations', fromJd: 2461406.5, toJd: 2461437.5,
      p1: [{ kind: 'moving', body: 'mars', frame: 'geocentric' }], p2: [], aspects: [],
    })[0]!;
    wrap();
    setDates('2026-10-01', '2027-06-01');
    fireEvent.change(screen.getByLabelText('Zodiac degree'), { target: { value: (Math.round((station.value! - 0.05) * 100) / 100).toFixed(2) } });
    only('P1', ['Mars']);
    fireEvent.click(screen.getByRole('button', { name: 'Transits to this degree (longitude only)' }));
    const found = await rows();
    const conj = found.filter((r) => / 000 /.test(r));
    expect(conj.length).toBe(2);
    for (const r of conj) expect(r).toMatch(/near a station/);
    cleanup();
    wrap();
    setDates('2027-01-01', '2028-01-01');
    only('P1', ['Sun']);
    only('P2', ['Venus']);
    fireEvent.click(screen.getByRole('button', { name: '4 · Parallels in declination' }));
    const par = await rows();
    for (const r of par) expect(r).not.toMatch(/days|months|years|of \d/);
  }, 60_000);

  it('says what is missing instead of "no events", and lists a custom angle equal to a ticked one once', async () => {
    wrap();
    for (const name of ['par', 'c.p']) {
      const box = screen.getAllByRole('checkbox').find((c) => c.parentElement?.textContent === name) as HTMLInputElement;
      if (box.checked) fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole('button', { name: '4 · Parallels in declination' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Tick par or c.p for parallels.');
    for (const code of ['000', '060', '090', '120', '180']) {
      const box = screen.getByRole('checkbox', { name: code }) as HTMLInputElement;
      if (box.checked) fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Tick at least one aspect for this calculation.'));
    fireEvent.click(screen.getByRole('checkbox', { name: '060' }));
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Custom angle' })[0]!);
    fireEvent.change(screen.getAllByRole('spinbutton', { name: 'Custom angle' })[0]!, { target: { value: '60' } });
    setDates('2027-01-01', '2027-02-01');
    only('P1', ['Sun']);
    only('P2', ['Moon']);
    fireEvent.click(screen.getByRole('button', { name: '1 · Longitude aspects' }));
    const found = await rows();
    expect(found.every((r) => / 060 /.test(r) && !/ 60 /.test(r))).toBe(true);
    expect(new Set(found.map((r) => r.slice(0, 20))).size).toBe(found.length);
  }, 60_000);
});

describe('cycles desk review fixes (0.100.2)', () => {
  it('says where a parallel meets, names the degree\'s zodiac, and dates an orb entered before the period', async () => {
    wrap();
    expect(document.querySelector('[data-part="desk-degree"]')!.textContent).toMatch(/00°00' Aries · Tropical/);
    setDates('2027-01-01', '2027-03-01');
    fireEvent.change(screen.getByLabelText('Date format'), { target: { value: 'ymd' } });
    only('P1', ['Sun']);
    only('P2', ['Venus']);
    fireEvent.click(screen.getByRole('button', { name: '4 · Parallels in declination' }));
    const par = await rows();
    expect(par.some((r) => /Sun par Venus/.test(r) && /Sun at \d+\.\d\d° S/.test(r))).toBe(true);
    cleanup();
    wrap();
    setDates('2027-06-01', '2027-07-01');
    fireEvent.change(screen.getByLabelText('Date format'), { target: { value: 'ymd' } });
    for (const code of ['000', '060', '090', '180']) {
      const box = screen.getByRole('checkbox', { name: code }) as HTMLInputElement;
      if (box.checked) fireEvent.click(box);
    }
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Orb for 120' }), { target: { value: '3' } });
    only('P1', ['Uranus']);
    only('P2', ['Pluto']);
    fireEvent.click(screen.getByRole('button', { name: '7 · Aspects with orb start and end' }));
    const found = await rows();
    // Orb of 3° entered on 29 April, before the period starts.
    expect(found.find((r) => /Uranus 120 Pluto/.test(r))).toMatch(/2027-04-29 \d\d:\d\d – 2027-07-28/);
  }, 60_000);
});
