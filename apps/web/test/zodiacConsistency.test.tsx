/**
 * Full-system review (0.98): every panel that measures the sky against an
 * open chart must do it in that chart's zodiac.
 *
 * Before 0.98 a sidereal chart's natal longitudes were compared with tropical
 * transits in Returns, Solar arc, Transits, the dashboard and Alerts, and a
 * second person in Relationships was cast tropical. Each answer was then out
 * by the ayanāṁśa, about 24°: a solar return roughly 24 days late, a Saturn
 * transit years off.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { I18nProvider } from '@astro/i18n';
import {
  SwissEphWasmProvider,
  calculateNatalChart,
  type BirthData,
  type NatalChart,
} from '@astro/engine';

const MUMBAI: BirthData = {
  name: 'Test Subject',
  date: { year: 1990, month: 1, day: 15 },
  time: { hour: 14, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 18.9667, longitude: 72.8333, label: 'Mumbai, India' },
};

let provider: SwissEphWasmProvider;
let sidereal: NatalChart;

const searchCalls: unknown[] = [];

vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));
vi.mock('../src/lib/search.js', () => ({
  searchTransits: (options: unknown) => { searchCalls.push(options); return Promise.resolve([]); },
}));

const { ReturnsPanel } = await import('../src/components/ReturnsPanel.js');
const { TransitsPanel } = await import('../src/components/TransitsPanel.js');
const { SkyEventsPanel } = await import('../src/components/SkyEventsPanel.js');
const { useChartStore } = await import('../src/state/chart.js');

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
  sidereal = calculateNatalChart(provider, MUMBAI, {
    settings: { zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' }, nodeType: 'mean' },
  });
}, 60_000);

afterAll(() => provider.close());
afterEach(() => { cleanup(); useChartStore.setState({ chart: null }); });

const wrap = (node: JSX.Element) => render(<I18nProvider initialLocale="en">{node}</I18nProvider>);

describe('panels follow the open chart’s zodiac (0.98)', () => {
  it('finds a sidereal chart’s solar return on its birthday, not 24 days later', async () => {
    wrap(<ReturnsPanel chart={sidereal} />);
    fireEvent.change(screen.getByLabelText('For date'), { target: { value: '2030-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    // 14 or 15 January 2030 (UTC) is the return; the tropical search gave early February.
    await waitFor(() => expect(screen.getByText(/Jan 1[45], 2030/)).toBeTruthy(), { timeout: 20_000 });
  }, 30_000);

  it('searches transits in the chart’s zodiac', async () => {
    searchCalls.length = 0;
    wrap(<TransitsPanel chart={sidereal} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find transits' }));
    await waitFor(() => expect(searchCalls).toHaveLength(1));
    expect((searchCalls[0] as { zodiac: unknown }).zodiac).toEqual({ kind: 'sidereal', ayanamsha: 'lahiri' });
  });

  it('starts sign ingresses in the open chart’s zodiac and lets the reader change it', () => {
    wrap(<SkyEventsPanel />);
    const select = screen.getByLabelText('Zodiac') as HTMLSelectElement;
    expect(select.value).toBe('tropical');
    // The stored chart arrives after the first paint; the choice follows it.
    act(() => { useChartStore.setState({ chart: sidereal }); });
    expect(select.value).toBe('lahiri');
    fireEvent.change(select, { target: { value: 'tropical' } });
    expect(select.value).toBe('tropical');
  });
});
