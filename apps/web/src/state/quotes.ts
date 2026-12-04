/**
 * The day's change for the rows of the index and stock picker (0.60).
 *
 * In memory only, like every price here. Asked for in calls of at most 20
 * symbols, only for the rows on screen, and not again within a minute.
 */
import { create } from 'zustand';
import { onPriceSourceChange, pricesFetch } from './priceSource.js';

export interface Quote {
  readonly price: number;
  readonly change: number;
  readonly changePct: number;
}

const BATCH = 20;
const FRESH_MS = 60_000;

interface State {
  readonly quotes: Readonly<Record<string, Quote>>;
  request(symbols: readonly string[]): void;
}

const askedAt = new Map<string, number>();

export const useQuotes = create<State>((set, get) => ({
  quotes: {},
  request(symbols) {
    const now = Date.now();
    const wanted = [...new Set(symbols)].filter((s) => now - (askedAt.get(s) ?? 0) > FRESH_MS);
    for (const s of wanted) askedAt.set(s, now);
    for (let i = 0; i < wanted.length; i += BATCH) {
      const batch = wanted.slice(i, i + BATCH);
      void (async () => {
        try {
          const res = await pricesFetch(`quotes=${batch.map(encodeURIComponent).join(',')}`);
          const body = (await res.json().catch(() => null)) as { quotes?: Record<string, Quote> } | null;
          if (!res.ok || !body?.quotes) throw new Error('quotes');
          set({ quotes: { ...get().quotes, ...body.quotes } });
        } catch {
          // A missing percentage is harmless; let the next look ask again.
          for (const s of batch) askedAt.delete(s);
        }
      })();
    }
  },
}));

/** Forget what was asked (for the tests). */
export function resetQuotes(): void {
  askedAt.clear();
  useQuotes.setState({ quotes: {} });
}

// A new price source or token: the percentages are asked for again (0.73).
onPriceSourceChange(resetQuotes);
