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
import { useStocks } from '../src/state/stocks.js';
import { resetQuotes } from '../src/state/quotes.js';
import { clearSticky } from '../src/state/sticky.js';
import { rankRows, type PickerRow } from '../src/components/finastro/InstrumentPicker.js';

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
  'AAAX.NS': { base: 500, daily: 'date,close\n2026-10-07,510\n2026-10-08,505' },
};
/** A made-up two-stock list in the shape of NSE's NIFTY 500 file. */
const LIST = {
  list: 'nifty500' as const, name: 'NIFTY 500', readOn: '2026-10-01', sources: [], listingDatesUnavailable: false,
  stocks: [{ symbol: 'AAAX', name: 'Aaax Industries Ltd.' }, { symbol: 'JAYX', name: 'Jayx Cement Ltd.' }],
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
  useStocks.setState({ list: LIST, loading: false, error: null });
  localStorage.removeItem('astro.fa.diaryPick');
  clearSticky();
  resetQuotes();
  vi.stubGlobal('fetch', async (url: string) => {
    seen.push(url);
    const q = new URL(url, 'http://localhost');
    if (q.searchParams.has('quotes')) {
      return new Response(JSON.stringify({ quotes: { 'AAAX.NS': { price: 505, change: -5, changePct: -0.98 }, '^NSEI': { price: 20050, change: -50, changePct: -0.25 } } }), { status: 200 });
    }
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

  it('keeps every time on India time when the calculation moment is elsewhere (0.85)', async () => {
    // Before 0.85 the day ran midnight to midnight at the moment's place and its
    // times were that place's, while the prices and the session are IST.
    const timesAndEvents = async (): Promise<string[]> => {
      show();
      const card = await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
      const events = within(card).getByRole('table', { name: /aspects/i });
      const out = within(events).getAllByRole('row').flatMap((r) => {
        const cells = within(r).queryAllByRole('cell');
        return cells.length < 2 ? [] : [`${cells[0]!.textContent} ${cells[1]!.textContent}`];
      });
      cleanup();
      return out;
    };
    const india = await timesAndEvents();
    const base = defaultMoment();
    useMoment.setState({ moment: { ...base, date: '2026-10-08', place: { ...base.place, label: 'London', latitude: 51.5, longitude: -0.12, timezone: 'Europe/London' } } });
    const london = await timesAndEvents();
    expect(india.length).toBeGreaterThan(0);
    expect(london).toEqual(india);
  }, 90_000);

  it('shows a day the daily series has not reached yet from its 5-minute prices, not as "no session"', async () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-10-09' } });
    show();
    const card = await screen.findByRole('region', { name: /October 9, 2026/ }, { timeout: 30_000 });
    // The last 5-minute bar, 15:25, closes at 20,037.25; the previous close is 20,050.
    await waitFor(() => expect(within(card).getByText('20,037.25')).toBeTruthy(), { timeout: 10_000 });
    // A finished session read from 5-minute prices is its close, and says where it came from.
    expect(within(card).getAllByText('Close (5-minute prices)')).toHaveLength(2);
    expect(within(card).getByText('−12.75 (−0.06%)')).toBeTruthy();
    expect(within(card).queryByText(/No session/)).toBeNull();
    // The day's open, high and low from its 5-minute bars (0.64): 09:15 opens at 20,000, the highest high is 20,038, the lowest low 19,999.
    const ranges = within(card).getAllByRole('group', { name: 'Open, high and low of the day' });
    expect(ranges).toHaveLength(2);
    const values = ranges.map((r) => within(r).getAllByRole('definition').map((d) => d.textContent));
    expect(values).toEqual(expect.arrayContaining([['20,000.00', '20,038.00', '19,999.00'], ['70,000.00', '70,038.00', '69,999.00']]));
    expect(within(ranges[0]!).getAllByRole('term').map((d) => d.textContent)).toEqual(['Open', 'High', 'Low']);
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

describe('days with no session, and what the files and print carry (0.92)', () => {
  const eventRows = (card: HTMLElement): HTMLElement[] => within(within(card).getByRole('table', { name: /aspects/i })).getAllByRole('row').slice(1);

  it('names an NSE holiday and puts none of its events in market hours', async () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-10-02' } });
    show();
    const card = await screen.findByRole('region', { name: /October 2, 2026/ }, { timeout: 30_000 });
    expect(within(card).getAllByText('No session: Mahatma Gandhi Jayanti, an NSE holiday').length).toBeGreaterThan(0);
    expect(within(card).queryByText(/Market hours/)).toBeNull();
    expect(eventRows(card).some((r) => r.dataset.session === 'true')).toBe(false);
  }, 60_000);

  it('says a Saturday is a weekend, even with no prices for it', async () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-10-10' } });
    show();
    const card = await screen.findByRole('region', { name: /October 10, 2026/ }, { timeout: 30_000 });
    expect(within(card).getAllByText('No session: weekend').length).toBeGreaterThan(0);
    expect(eventRows(card).some((r) => r.dataset.session === 'true')).toBe(false);
  }, 60_000);

  it('prints the settings and the day as its card shows it, not a bare heading', async () => {
    show();
    const card = await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
    await waitFor(() => expect(within(card).getByText('20,036.00')).toBeTruthy(), { timeout: 10_000 });
    let html = '';
    vi.stubGlobal('open', () => ({ document: { open() {}, write(h: string) { html += h; }, close() {} }, focus() {}, print() {} }));
    await userEvent.click(screen.getByRole('button', { name: 'Printable report' }));
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const headings = [...doc.querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Settings', 'Thursday, October 8, 2026']);
    const text = doc.body.textContent ?? '';
    expect(text).toContain('Zodiac: Sidereal');
    expect(text).toContain('India Standard Time (IST)');
    // The day's prices and pañcāṅga, and its events with the price then.
    expect(text).toContain('NIFTY 50: Close 20,050.00 · −50.00 (−0.25%) · At 15:15 20,036.00');
    expect(text).toMatch(/Tithi: /);
    // The sky in the chosen varga, every graha named (Rāhu and Ketu too).
    expect(text).toMatch(/Sky at 15:15: Lagna \S+, /);
    expect(text).not.toContain('body.');
    expect(doc.querySelectorAll('table')).toHaveLength(1);
    expect([...doc.querySelectorAll('th')].map((h) => h.firstChild?.textContent)).toEqual(['Time', 'Part of the day', 'Event', 'Kind', 'NIFTY 50 · then']);
  }, 60_000);
});

describe('index or stock picker (0.60)', () => {
  const rows: PickerRow[] = [
    { id: 'nifty50', code: 'NIFTY 50', name: 'NIFTY 50', quote: '^NSEI', kind: 'index' },
    { id: 'nse:BAJX', code: 'BAJX', name: 'Bajx Auto Ltd.', quote: 'BAJX.NS', kind: 'stock' },
    { id: 'nse:JAYX', code: 'JAYX', name: 'Jayx Cement Ltd.', quote: 'JAYX.NS', kind: 'stock' },
    { id: 'nse:AJX', code: 'AJX', name: 'Ajx Pharma Ltd.', quote: 'AJX.NS', kind: 'stock' },
  ];
  it('ranks a symbol that starts with the search first, then one containing it, then a name', () => {
    expect(rankRows(rows, 'j').map((r) => r.code)).toEqual(['JAYX', 'BAJX', 'AJX']);
    expect(rankRows(rows, 'pharma').map((r) => r.code)).toEqual(['AJX']);
    expect(rankRows(rows, 'zzz')).toEqual([]);
    expect(rankRows(rows, '')).toHaveLength(4);
  });

  it('finds NIFTY BANK as Bank Nifty, with or without the space (0.61)', () => {
    const bank: PickerRow = { id: 'niftybank', code: 'NIFTY BANK', name: 'NIFTY BANK (Bank Nifty)', quote: '^NSEBANK', kind: 'index', aliases: ['BANK NIFTY', 'BANKNIFTY', 'NIFTY BANK'] };
    const all = [bank, ...rows];
    for (const q of ['bank', 'bank nifty', 'banknifty', 'nifty bank']) expect(rankRows(all, q)[0]!.id).toBe('niftybank');
  });

  it('finds a stock by keyboard and the diary follows it, NIFTY 50 beside it', async () => {
    show();
    await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
    await userEvent.click(screen.getByRole('button', { name: /Index or stock/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Index or stock' });
    expect(within(dialog).getAllByRole('option').slice(0, 3).map((o) => o.textContent)).toEqual([
      expect.stringContaining('NIFTY 50'), expect.stringContaining('NIFTY BANK'), expect.stringContaining('SENSEX'),
    ]);
    // The day's change beside each row, from the quotes route.
    await waitFor(() => expect(within(dialog).getByText('−0.98%')).toBeTruthy());
    await userEvent.type(within(dialog).getByRole('combobox'), 'aaa{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('astro.fa.diaryPick')).toBe('nse:AAAX');
    const card = screen.getByRole('region', { name: /October 8, 2026/ });
    // AAAX at 15:15: 500 + 72 x 0.5 = 536, against 510 the day before.
    await waitFor(() => expect(within(card).getByText('536.00')).toBeTruthy(), { timeout: 10_000 });
    expect(within(card).getByText('AAAX')).toBeTruthy();
    expect(within(card).getByText('NIFTY 50')).toBeTruthy();
    expect(within(card).getByRole('columnheader', { name: 'AAAX · then' })).toBeTruthy();
  }, 60_000);

  it('closes on Esc without changing the choice, and says when nothing matches', async () => {
    show();
    await screen.findByRole('region', { name: /October 8, 2026/ }, { timeout: 30_000 });
    await userEvent.click(screen.getByRole('button', { name: /Index or stock/ }));
    const box = within(await screen.findByRole('dialog')).getByRole('combobox');
    await userEvent.type(box, 'qqq');
    expect(screen.getByText(/Nothing matches “qqq”/)).toBeTruthy();
    await userEvent.type(box, '{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('astro.fa.diaryPick')).toBeNull();
  }, 60_000);
});
