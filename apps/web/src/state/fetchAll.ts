/**
 * One button for every price (0.76): Fetch all market data.
 *
 * Financial astrology and Gann Lab had a fetch or refresh button on each tab
 * and each instrument's card. Now one press, from the source chosen in the
 * price-source bar, fetches:
 *   - the daily prices of every instrument, built-in and added stocks;
 *   - the Signal study's series, which Gann Lab's fans also use: the symbol
 *     typed in Signal study, else the one already loaded, else ^NSEI. A series
 *     imported from a file is left alone unless a symbol is typed;
 *   - the intraday prices and quotes on screen: their caches are emptied, as
 *     on a change of source, and the open tabs fetch what they show again.
 *
 * Two requests at a time: INDmoney allows five calls a second, and a daily
 * series there takes several.
 */
import { create } from 'zustand';
import { listInstruments } from '@astro/research';
import { apiProvider } from '../lib/prices.js';
import { useInstrumentData } from './instrumentData.js';
import { usePriceSource } from './priceSource.js';
import { useSeriesStore } from './series.js';

const AT_ONCE = 2;
const DEFAULT_SERIES = '^NSEI';

/** The symbol the Signal study (and Gann Lab) series is fetched for, or null to leave it alone. */
export function seriesSymbol(): string | null {
  let typed = '';
  try {
    const raw = globalThis.localStorage?.getItem('astro.sticky.signals.symbol');
    const v: unknown = raw == null ? '' : JSON.parse(raw);
    if (typeof v === 'string') typed = v.trim();
  } catch { /* nothing typed */ }
  if (typed) return typed;
  const { series, source, descriptor } = useSeriesStore.getState();
  const from = source ?? descriptor?.source ?? null;
  if (from === 'file') return null;
  return series?.symbol ?? descriptor?.symbol ?? DEFAULT_SERIES;
}

interface State {
  readonly running: boolean;
  readonly done: number;
  readonly total: number;
  /** Names of what could not be fetched in the last run. */
  readonly failed: readonly string[];
  readonly finishedAt: number | null;
  run(): Promise<void>;
}

export const useFetchAll = create<State>((set, get) => ({
  running: false,
  done: 0,
  total: 0,
  failed: [],
  finishedAt: null,
  async run() {
    if (get().running) return;
    const instruments = listInstruments();
    const symbol = seriesSymbol();
    const jobs: Array<{ name: string; go: () => Promise<boolean> }> = instruments.map((i) => ({
      name: i.name,
      go: async () => {
        await useInstrumentData.getState().fetchFromProvider(i.id, i.symbol);
        return !useInstrumentData.getState().errors[i.id];
      },
    }));
    if (symbol) {
      jobs.push({
        name: symbol.toUpperCase(),
        go: async () => {
          await useSeriesStore.getState().fetchSymbol(apiProvider, symbol);
          return useSeriesStore.getState().errorCode === null;
        },
      });
    }
    set({ running: true, done: 0, total: jobs.length, failed: [], finishedAt: null });
    // Marked busy first, so a tab reacting to the refresh below does not fetch the same series again.
    const busy = { ...useInstrumentData.getState().busy };
    for (const i of instruments) busy[i.id] = true;
    useInstrumentData.setState({ busy });
    usePriceSource.getState().refresh();

    const failed: string[] = [];
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < jobs.length) {
        const job = jobs[next++]!;
        let ok = false;
        try { ok = await job.go(); } catch { ok = false; }
        if (!ok) failed.push(job.name);
        set({ done: get().done + 1 });
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, worker));
    set({ running: false, failed, finishedAt: Date.now() });
  },
}));
