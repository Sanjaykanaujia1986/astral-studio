/**
 * Methods taken from SE_Cycles (0.99), each reached through the screens:
 * harmonic aspects, Chiron and the asteroids, fixed-star and degree targets,
 * speed and time per degree, progressed-to-natal aspects, latitude, distance
 * and eclipse events, the heliocentric aspectarian, degree alerts and CSV.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { I18nProvider, createTranslator, LOCALES } from '@astro/i18n';
import {
  SwissEphWasmProvider,
  calculateNatalChart,
  julianDay,
  type AspectarianOptions,
  type BirthData,
  type NatalChart,
  type TransitHit,
  type TransitOptions,
} from '@astro/engine';
import { TransitTable, perDegreeLabel } from '@astro/ui';

const MUMBAI: BirthData = {
  name: 'Test Subject',
  date: { year: 1990, month: 1, day: 15 },
  time: { hour: 14, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 18.9667, longitude: 72.8333, label: 'Mumbai, India' },
};

let provider: SwissEphWasmProvider;
let sidereal: NatalChart;
let tropical: NatalChart;

const transitCalls: TransitOptions[] = [];
const aspectarianCalls: AspectarianOptions[] = [];

vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));
vi.mock('../src/lib/search.js', () => ({
  searchTransits: (options: TransitOptions) => { transitCalls.push(options); return Promise.resolve([]); },
  searchAspectarian: (options: AspectarianOptions) => { aspectarianCalls.push(options); return Promise.resolve([]); },
}));

const { TransitsPanel } = await import('../src/components/TransitsPanel.js');
const { ReturnsPanel } = await import('../src/components/ReturnsPanel.js');
const { SkyEventsPanel } = await import('../src/components/SkyEventsPanel.js');
const { AspectarianPanel } = await import('../src/components/AspectarianPanel.js');
const { AlertsPanel } = await import('../src/components/AlertsPanel.js');
const { toPlainCsv } = await import('../src/components/CsvButton.js');
const { useAlerts } = await import('../src/state/alerts.js');

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
  sidereal = calculateNatalChart(provider, MUMBAI, {
    settings: { zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' }, nodeType: 'mean' },
  });
  tropical = calculateNatalChart(provider, MUMBAI);
}, 60_000);

afterAll(() => provider.close());
afterEach(() => { cleanup(); useAlerts.getState().clear(); });

const wrap = (node: JSX.Element) => render(<I18nProvider initialLocale="en">{node}</I18nProvider>);

describe('Transits: SE_Cycles options (0.99)', () => {
  it('sends harmonic aspects, minor bodies, star and degree targets, all in the chart’s zodiac', async () => {
    transitCalls.length = 0;
    wrap(<TransitsPanel chart={sidereal} />);
    fireEvent.change(screen.getByLabelText('Aspects'), { target: { value: 'harmonic' } });
    fireEvent.click(screen.getByLabelText('Chiron and asteroids'));
    fireEvent.click(screen.getByLabelText('Fixed stars near the ecliptic'));
    fireEvent.change(screen.getByLabelText('Also to a degree'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find transits' }));
    await waitFor(() => expect(transitCalls).toHaveLength(1));
    const call = transitCalls[0]!;
    expect(call.aspects).toEqual(expect.arrayContaining(['septile', 'novile', 'decile', 'tridecile', 'quindecile', 'quincunx']));
    expect(call.transitBodies).toEqual(expect.arrayContaining(['chiron', 'ceres', 'pallas', 'juno', 'vesta', 'pholus']));
    expect(call.transitBodies).not.toContain('trueLilith');
    const regulus = call.targets.find((x) => x.kind === 'star' && x.id === 'Regulus')!;
    // Lahiri Regulus sits near 5–6° Leo; tropical it is past 0° Virgo.
    expect(regulus.longitude).toBeGreaterThan(124);
    expect(regulus.longitude).toBeLessThan(128);
    expect(call.targets.find((x) => x.kind === 'degree')).toMatchObject({ longitude: 120 });
  });

  it('refuses a degree outside 0 to 360', () => {
    wrap(<TransitsPanel chart={tropical} />);
    fireEvent.change(screen.getByLabelText('Also to a degree'), { target: { value: '360' } });
    expect((screen.getByRole('button', { name: 'Find transits' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/at least 0 and less than 360/)).toBeTruthy();
  });

  it('prints each hit’s speed and the time it takes to move one degree', () => {
    const hit: TransitHit = {
      transitBody: 'saturn', target: { kind: 'star', id: 'Regulus', longitude: 150.3 }, aspect: 'septile',
      exactJd: 2461400, exactUtcIso: '2026-12-23T12:00:00Z', direction: 'direct', passIndex: 1, totalPasses: 1, speed: 0.08,
    };
    wrap(<TransitTable hits={[hit]} />);
    expect(screen.getByText('Regulus (star)')).toBeTruthy();
    // A star is not a natal point (0.99.1).
    expect(screen.getByRole('columnheader', { name: 'Point' })).toBeTruthy();
    expect(screen.getByText('Septile')).toBeTruthy();
    expect(screen.getByText('+0.0800°/day')).toBeTruthy();
    expect(screen.getByText('12.5 days')).toBeTruthy();
    const { t } = createTranslator(LOCALES.en);
    expect(perDegreeLabel(13.2, 'day', t)).toBe('1.8 h');
    expect(perDegreeLabel(0, 'day', t)).toBe('—');
    expect(perDegreeLabel(1.01, 'year', t)).toBe('11.9 months');
  });
});

describe('Returns: progressed-to-natal aspects (0.99)', () => {
  it('lists progressed aspects around the chosen date with speeds per year', async () => {
    wrap(<ReturnsPanel chart={tropical} />);
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'progressed' } });
    fireEvent.change(screen.getByLabelText('For date'), { target: { value: '2026-12-23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    const section = await waitFor(() => {
      const found = document.querySelector('[data-part="progressed-hits"]');
      expect(found).toBeTruthy();
      return found as HTMLElement;
    }, { timeout: 20_000 });
    const rows = within(section).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(3);
    // Dates fall within five years of the chosen one.
    for (const row of rows) {
      const year = Number(/\b(20\d\d)\b/.exec(row.textContent ?? '')?.[1]);
      expect(year).toBeGreaterThanOrEqual(2021);
      expect(year).toBeLessThanOrEqual(2032);
    }
    expect(within(section).getAllByText(/°\/year$/).length).toBe(rows.length);
    expect(within(section).getByText('Progressed')).toBeTruthy();
  }, 30_000);
});

describe('Sky events: latitude, distance and eclipses (0.99)', () => {
  const search = async (kind: string, from: string, months: string) => {
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value: kind } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: from } });
    fireEvent.change(screen.getByLabelText('Months ahead'), { target: { value: months } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  };

  it('finds the eclipses of 2024', async () => {
    wrap(<SkyEventsPanel />);
    await search('eclipse', '2024-01-01', '12');
    await waitFor(() => expect(screen.getByText(/Total solar eclipse, Sun at 19°\d\d' Aries/)).toBeTruthy(), { timeout: 20_000 });
    expect(screen.getByText(/Annular solar eclipse/)).toBeTruthy();
    expect(screen.getByText(/Partial lunar eclipse/)).toBeTruthy();
    expect(screen.getByText(/Penumbral lunar eclipse/)).toBeTruthy();
  }, 30_000);

  it('finds Mars at perihelion and the Moon at perigee', async () => {
    wrap(<SkyEventsPanel />);
    // Mars is ticked by default.
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value: 'distance' } });
    await search('distance', '2024-01-01', '24');
    await waitFor(() => expect(screen.getByText(/Mars at perihelion, 1\.38\d* AU from the Sun/)).toBeTruthy(), { timeout: 20_000 });

    fireEvent.change(screen.getByLabelText('Distance from'), { target: { value: 'earth' } });
    fireEvent.click(screen.getByLabelText('Moon'));
    await search('distance', '2026-01-01', '3');
    await waitFor(() => expect(screen.getAllByText(/Moon at perigee, 3[5-7]\d,\d{3} km from the Earth/).length).toBeGreaterThan(1), { timeout: 20_000 });
  }, 40_000);

  it('finds the Moon crossing the ecliptic', async () => {
    wrap(<SkyEventsPanel />);
    fireEvent.change(screen.getByLabelText('Event type'), { target: { value: 'latitude' } });
    fireEvent.click(screen.getByLabelText('Moon'));
    await search('latitude', '2026-01-01', '3');
    await waitFor(() => expect(screen.getAllByText(/Moon crosses the ecliptic going north at/).length).toBeGreaterThanOrEqual(3), { timeout: 20_000 });
    expect(screen.getAllByText(/Moon turns back south, latitude 5\.\d+° N/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/farthest/)).toBeNull();
  }, 30_000);
});

describe('Aspectarian from the Sun (0.99)', () => {
  it('searches heliocentrically without the Sun or the Moon, and adds harmonic aspects', async () => {
    aspectarianCalls.length = 0;
    wrap(<AspectarianPanel />);
    await waitFor(() => expect(aspectarianCalls.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByLabelText('Seen from the Sun'));
    fireEvent.click(screen.getByLabelText('Harmonic aspects'));
    await waitFor(() => {
      const last = aspectarianCalls.at(-1)!;
      expect(last.frame).toBe('heliocentric');
      expect(last.aspects).toContain('septile');
    });
    const last = aspectarianCalls.at(-1)!;
    expect(last.bodies).not.toContain('sun');
    expect(last.bodies).not.toContain('moon');
    expect(screen.getByText(/nothing turns retrograde/)).toBeTruthy();
  });
});

describe('Alerts to a zodiac degree (0.99)', () => {
  it('adds a degree alert and finds Saturn reaching it', async () => {
    const fromJd = julianDay({ year: 2025, month: 1, day: 1 }, 0);
    wrap(<AlertsPanel chart={tropical} fromJd={fromJd} lookaheadDays={730} />);
    fireEvent.change(screen.getByLabelText('Natal point'), { target: { value: 'degree' } });
    fireEvent.change(screen.getByLabelText('A zodiac degree'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add alert' }));
    expect(useAlerts.getState().alerts[0]!.target).toEqual({ kind: 'degree', longitude: 0, zodiac: { kind: 'tropical' } });
    expect(screen.getAllByText(/Saturn Conjunction 00°00' Aries \(Tropical\), within 1°/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/natal 00°00'/)).toBeNull();
    // Saturn reaches 0° Aries three times in 2025–26.
    await waitFor(() => expect(screen.getByText("3 upcoming")).toBeTruthy(), { timeout: 20_000 });
  }, 30_000);
});

describe('CSV export (0.99)', () => {
  it('writes UTF-8 with a byte-order mark and quotes what needs it', () => {
    const csv = toPlainCsv(
      [{ key: 'a', label: 'Body' }, { key: 'b', label: 'Note' }],
      [{ a: 'शनि', b: 'a, "b"' }, { a: 'Mars', b: 1.5 }],
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('Body,Note\r\nशनि,"a, ""b"""\r\nMars,1.5\r\n');
  });
});

describe('review fixes (0.99.1)', () => {
  it('keeps a degree alert in the zodiac it was chosen in when a chart of the other zodiac is open', async () => {
    const fromJd = julianDay({ year: 2025, month: 1, day: 1 }, 0);
    // Chosen with the sidereal chart: sidereal 0° Aries, which Saturn reaches in 2027.
    const first = wrap(<AlertsPanel chart={sidereal} fromJd={fromJd} lookaheadDays={1100} />);
    fireEvent.change(screen.getByLabelText('Natal point'), { target: { value: 'degree' } });
    fireEvent.change(screen.getByLabelText('A zodiac degree'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add alert' }));
    first.unmount();
    wrap(<AlertsPanel chart={tropical} fromJd={fromJd} lookaheadDays={1100} />);
    expect(screen.getAllByText(/\(Sidereal · Lahiri\)/).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByText(/upcoming/)).toBeTruthy(), { timeout: 20_000 });
    // Tropical 0° Aries would be 2025–26; the stored sidereal degree is reached in 2027.
    const items = screen.getAllByRole('listitem').map((li) => li.textContent ?? '').filter((x) => / UTC/.test(x));
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item).toMatch(/2027|2028/);
  }, 30_000);

  it('says "near a station" instead of extrapolating a pause', () => {
    const hit: TransitHit = {
      transitBody: 'mars', target: { kind: 'natalBody', id: 'sun', longitude: 140 }, aspect: 'conjunction',
      exactJd: 2461400, exactUtcIso: '2027-01-10T12:00:00Z', direction: 'retrograde', passIndex: 1, totalPasses: 3, speed: -0.0004, nearStation: true,
    };
    wrap(<TransitTable hits={[hit]} />);
    expect(screen.getByText('near a station')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Natal point' })).toBeTruthy();
  });

  it('lists a node aspect once in the progressed list', async () => {
    wrap(<ReturnsPanel chart={tropical} />);
    fireEvent.change(screen.getByLabelText('Technique'), { target: { value: 'progressed' } });
    fireEvent.change(screen.getByLabelText('For date'), { target: { value: '2026-12-23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    const section = await waitFor(() => {
      const found = document.querySelector('[data-part="progressed-hits"]');
      expect(found).toBeTruthy();
      return found as HTMLElement;
    }, { timeout: 20_000 });
    const rows = within(section).getAllByRole('row').slice(1).map((r) => r.textContent ?? '');
    const dates = rows.filter((r) => /Rahu|Ketu/.test(r)).map((r) => r.slice(0, 22));
    expect(new Set(dates).size).toBe(dates.length);
  }, 30_000);

  it('offers only stars near the ecliptic and says why', async () => {
    transitCalls.length = 0;
    wrap(<TransitsPanel chart={tropical} />);
    fireEvent.click(screen.getByLabelText('Fixed stars near the ecliptic'));
    expect(screen.getByText(/Only stars within 10° of the ecliptic/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Find transits' }));
    await waitFor(() => expect(transitCalls).toHaveLength(1));
    const stars = transitCalls[0]!.targets.filter((x) => x.kind === 'star').map((x) => x.id);
    expect(stars).toContain('Regulus');
    expect(stars).not.toContain('Vega');
    expect(stars).not.toContain('Sirius');
  });
});
