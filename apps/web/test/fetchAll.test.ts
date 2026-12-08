/**
 * Fetch all market data (0.76): one press fetches every instrument's daily
 * prices and the Signal study / Gann Lab series, and empties the intraday caches.
 * The fetches are faked; nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listInstruments } from '@astro/research';
import { seriesSymbol, useFetchAll } from '../src/state/fetchAll.js';
import { useInstrumentData } from '../src/state/instrumentData.js';
import { usePriceSource } from '../src/state/priceSource.js';
import { useSeriesStore } from '../src/state/series.js';

const realDaily = useInstrumentData.getState().fetchFromProvider;
const realSeries = useSeriesStore.getState().fetchSymbol;

describe('Fetch all market data (0.76)', () => {
  let daily: string[];
  let series: string[];
  let busyWhenStarted: boolean[];
  beforeEach(() => {
    localStorage.clear();
    daily = []; series = []; busyWhenStarted = [];
    useFetchAll.setState({ running: false, done: 0, total: 0, failed: [], finishedAt: null });
    useSeriesStore.setState({ series: null, source: null, descriptor: null, errorCode: null });
    useInstrumentData.setState({
      errors: {},
      busy: {},
      async fetchFromProvider(id) {
        busyWhenStarted.push(useInstrumentData.getState().busy[id] === true);
        daily.push(id);
        await Promise.resolve();
        if (id === 'gold') useInstrumentData.setState({ errors: { ...useInstrumentData.getState().errors, gold: 'NO_ROWS' } });
        useInstrumentData.setState({ busy: { ...useInstrumentData.getState().busy, [id]: false } });
      },
    });
    useSeriesStore.setState({ async fetchSymbol(_p, symbol) { series.push(symbol); } });
  });
  afterEach(() => {
    useInstrumentData.setState({ fetchFromProvider: realDaily });
    useSeriesStore.setState({ fetchSymbol: realSeries });
  });

  it('fetches every instrument once, and the series, in one press', async () => {
    const generation = usePriceSource.getState().generation;
    await useFetchAll.getState().run();
    const ids = listInstruments().map((i) => i.id);
    expect([...daily].sort()).toEqual([...ids].sort());
    expect(series).toEqual(['^NSEI']);
    // Each was marked busy before the refresh, so a tab reacting to it does not fetch it a second time.
    expect(busyWhenStarted.every(Boolean)).toBe(true);
    expect(usePriceSource.getState().generation).toBe(generation + 1);
    const s = useFetchAll.getState();
    expect(s.running).toBe(false);
    expect(s.done).toBe(ids.length + 1);
    expect(s.total).toBe(ids.length + 1);
  });

  it('names what could not be fetched', async () => {
    await useFetchAll.getState().run();
    const gold = listInstruments().find((i) => i.id === 'gold');
    expect(useFetchAll.getState().failed).toEqual(gold ? [gold.name] : []);
  });

  it('fetches the symbol typed in Signal study, and leaves an imported file alone when none is typed', () => {
    localStorage.setItem('astro.sticky.signals.symbol', JSON.stringify(' infy.ns '));
    expect(seriesSymbol()).toBe('infy.ns');
    localStorage.clear();
    useSeriesStore.setState({ source: 'file' });
    expect(seriesSymbol()).toBeNull();
    useSeriesStore.setState({ source: 'provider', series: { symbol: 'TCS.NS' } as never });
    expect(seriesSymbol()).toBe('TCS.NS');
  });

  it('does not start a second run while one is going', async () => {
    const a = useFetchAll.getState().run();
    const b = useFetchAll.getState().run();
    await Promise.all([a, b]);
    expect(daily.length).toBe(listInstruments().length);
  });
});
