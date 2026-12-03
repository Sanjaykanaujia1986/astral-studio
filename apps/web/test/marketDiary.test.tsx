/**
 * The market diary page (0.58): one day by default, any divisional chart, and
 * prices that load without a button press, so the price at 15:15 and
 * "NIFTY · then" are filled in. Every price here is synthetic.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@astro/i18n';
import { SwissEphWasmProvider } from '@astro/engine';
import { DailySheetTab, stepWeekday } from '../src/components/finastro/DailySheetTab.js';
import { defaultMoment, useMoment } from '../src/state/moment.js';
import { useIntraday } from '../src/state/intraday.js';
import { useInstrumentData } from '../src/state/instrumentData.js';

let provider: SwissEphWasmProvider;

vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));

/** Synthetic 5-minute bars over the whole session: the open rises 0.5 a bar from `base` at 09:15. */
function fiveMinuteCsv(base: number, dates: readonly string[]): string {
  const rows = ['time,open,high,low,close,volume'];
  for (const date of dates) {
    for (let m = 9 * 60 + 15; m < 15 * 60 + 30; m += 5) {
      const open = base + ((m - 555) / 5) * 0.5;
      rows.push(`${date} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')},${open},${open + 1},${open - 1},${open + 0.25},0`);
    }
  }
  return rows.join('\n');
}

const SYNTHETIC: Readonly<Record<string, { base: number; daily: string }>> = {
  '^NSEI': { base: 20000, daily: 'date,close\n2026-10-07,20100\n2026-10-08,20050' },
  '^BSESN': { base: 70000, daily: 'date,close\n2026-10-07,70200\n2026-10-08,70100' },
};

const seen: string[] = [];

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
}, 60_000);

afterAll(() => provider.close());

beforeEach(() => {
  seen.length = 0;
  useMoment.setState({ moment: { ...defaultMoment(), date: '2026-10-08' } });
  useIntraday.setState({ bars: {}, busy: false, errors: {} });
  useInstrumentData.setState({ datasets: {}, errors: {}, busy: {} });
  vi.stubGlobal('fetch', async (url: string) => {
    seen.push(url);
    const q = new URL(url, 'http://localhost');
    const s = SYNTHETIC[q.searchParams.get('symbol') ?? ''];
    if (!s) return new Response(JSON.stringify({ error: 'SYMBOL_NOT_FOUND' }), { status: 404 });
    const csv = q.searchParams.get('interval') === '5m' ? fiveMinuteCsv(s.base, ['2026-10-07', '2026-10-08', '2026-10-09']) : s.daily;
    return new Response(JSON.stringify({ csv, provider: 'test' }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = () => render(<I18nProvider initialLocale="en"><DailySheetTab /></I18nProvider>);

describe('market diary: one day, any chart, prices on their own (0.58)', () => {
  it('steps over weekends', () => {
    expect(stepWeekday('2026-10-08', 1)).toBe('2026-10-09');
    expect(stepWeekday('2026-10-09', 1)).toBe('2026-10-12');
    expect(stepWeekday('2026-10-12', -1)).toBe('2026-10-09');
  });

  it('shows one day, fetches both kinds of prices without a click, and fills 15:15 and NIFTY then', async () => {
    show();
    const card = await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
    // One day by default, not a week of cards.
    expect(screen.getAllByRole('region', { name: /day, \w+ \d+, 2026$/ })).toHaveLength(1);
    await waitFor(() => expect(within(card).getByText('20,036.00')).toBeTruthy(), { timeout: 10_000 });
    expect(seen.some((u) => u.includes('interval=5m'))).toBe(true);
    expect(seen.some((u) => !u.includes('interval=') && u.includes('NSEI'))).toBe(true);
    // At 15:15 against the previous close, 20100: −64.00, −0.32%.
    expect(within(card).getByText('20,036.00').parentElement!.textContent).toContain('20,036.00−64.00 (−0.32%)');
    expect(within(card).getByText('70,036.00')).toBeTruthy();

    // Rows are grouped before the open, in market hours and after the close.
    expect(within(card).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(expect.arrayContaining(['Market hours · 09:15–15:30']));
    // Every row in market hours has its NIFTY price; none outside them.
    const events = within(card).getByRole('table', { name: /aspects/i });
    const rows = within(events).getAllByRole('row').slice(1);
    const bold = rows.filter((r) => r.dataset.session === 'true');
    expect(bold.length).toBeGreaterThan(0);
    for (const r of rows) {
      const cells = within(r).queryAllByRole('cell');
      if (cells.length < 3) continue;
      if (bold.includes(r)) expect(cells[2]!.textContent).toMatch(/^20,\d{3}\.\d{2}/);
      else expect(cells[2]!.textContent).toBe('');
    }
  }, 60_000);

  it('shows a day the daily series has not reached yet from its 5-minute prices, not as "no session"', async () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-10-09' } });
    show();
    const card = await screen.findByRole('region', { name: /October 9, 2026/ }, { timeout: 30_000 });
    // The last 5-minute bar, 15:25, closes at 20,037.25; the previous close is 20,050.
    await waitFor(() => expect(within(card).getByText('20,037.25')).toBeTruthy(), { timeout: 10_000 });
    expect(within(card).getAllByText('Latest, 15:25')).toHaveLength(2);
    expect(within(card).getByText('−12.75 (−0.06%)')).toBeTruthy();
    expect(within(card).queryByText(/No session/)).toBeNull();
  }, 60_000);

  it('draws any divisional chart, and the previous-day button moves the day', async () => {
    show();
    await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
    const select = screen.getByLabelText('Divisional chart') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(expect.arrayContaining(['D1', 'D9', 'D60']));
    await userEvent.selectOptions(select, 'D9');
    expect(document.querySelector('figcaption')!.textContent).toMatch(/^D9 · Nav/);
    await userEvent.click(screen.getByRole('button', { name: 'Previous trading day' }));
    expect(await screen.findByRole('region', { name: /October 7, 2026/ }, { timeout: 30_000 })).toBeTruthy();
  }, 60_000);
});
