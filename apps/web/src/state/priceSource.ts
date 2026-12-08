/**
 * Where prices come from (0.73): Yahoo, or INDmoney with the reader's own
 * INDstocks access token.
 *
 * The token is kept in this browser only (localStorage), is sent only to this
 * app's /api/prices in a request header, and is never shown again once saved.
 * INDstocks ends every token at 07:00 IST, so a token saved before the last
 * 07:00 IST is dropped when the app loads: it would only be refused.
 *
 * Every price request goes through `pricesFetch`, which adds the source and
 * the header. Changing the source or the token empties the price caches, so
 * the next look fetches from the new source.
 */
import { create } from 'zustand';

export type PriceSource = 'yahoo' | 'indmoney';
/** What the last answer said about INDmoney: why it came from Yahoo instead, when it did. */
export type Fallback = 'TOKEN_MISSING' | 'TOKEN_REFUSED' | 'NOT_ON_INDMONEY' | 'INDMONEY_UNAVAILABLE';
export type CheckState = 'idle' | 'checking' | 'ok' | 'refused' | 'unreachable' | 'malformed';

const SOURCE_KEY = 'astro.prices.source';
const TOKEN_KEY = 'astro.prices.indmoney';
const IST_MS = 19_800_000;
const DAY_MS = 86_400_000;

/** The last 07:00 IST at or before `now`, in milliseconds. */
export function lastSevenIst(now: number): number {
  const seven = Math.floor((now + IST_MS - 7 * 3_600_000) / DAY_MS) * DAY_MS + 7 * 3_600_000 - IST_MS;
  return seven;
}

/** The pasted text as a token, or null: the same rule as the server's (20 to 8,192 printable characters, no spaces). */
export function cleanToken(raw: string): string | null {
  let t = raw.trim();
  if (/^bearer\s+/i.test(t)) t = t.replace(/^bearer\s+/i, '').trim();
  if (t.length < 20 || t.length > 8192 || !/^[\x21-\x7e]+$/.test(t)) return null;
  return t;
}

interface Saved { readonly token: string; readonly savedAt: number }

function readSource(): PriceSource {
  try { return localStorage.getItem(SOURCE_KEY) === 'indmoney' ? 'indmoney' : 'yahoo'; } catch { return 'yahoo'; }
}
function readToken(now = Date.now()): Saved | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    if (!v || typeof v.token !== 'string' || typeof v.savedAt !== 'number' || !cleanToken(v.token)) return null;
    if (v.savedAt < lastSevenIst(now)) { localStorage.removeItem(TOKEN_KEY); return null; }
    return { token: v.token, savedAt: v.savedAt };
  } catch { return null; }
}

interface State {
  readonly source: PriceSource;
  /** When the token was saved; the token itself is not in the store, so nothing renders it. */
  readonly savedAt: number | null;
  readonly check: CheckState;
  /** Why the latest INDmoney answer came from Yahoo instead, or null when INDmoney answered. */
  readonly fallback: Fallback | null;
  /** Bumped when the source or the token changes: views that keep prices fetch again. */
  readonly generation: number;
  /** When it last changed (ms), 0 before any change this visit: daily series fetched before it are refetched. */
  readonly changedAt: number;
  setSource(source: PriceSource): void;
  /** Checks the pasted token with INDmoney and keeps it only if it works. */
  saveToken(raw: string): Promise<CheckState>;
  removeToken(): void;
  noteFallback(fallback: unknown): void;
  /** Empties every price cache, as a change of source does: Fetch all market data (0.76). */
  refresh(): void;
}

const listeners = new Set<() => void>();
/** Runs when the source or token changes (each price store empties its cache). */
export function onPriceSourceChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const usePriceSource = create<State>((set, get) => {
  const changed = (): void => {
    set({ generation: get().generation + 1, changedAt: Date.now(), fallback: null });
    for (const fn of listeners) fn();
  };
  return {
    source: readSource(),
    savedAt: readToken()?.savedAt ?? null,
    check: 'idle',
    fallback: null,
    generation: 0,
    changedAt: 0,
    setSource(source) {
      if (source === get().source) return;
      try { localStorage.setItem(SOURCE_KEY, source); } catch { /* the choice lasts this visit */ }
      set({ source });
      changed();
    },
    async saveToken(raw) {
      const token = cleanToken(raw);
      if (!token) { set({ check: 'malformed' }); return 'malformed'; }
      set({ check: 'checking' });
      let result: CheckState;
      try {
        const res = await fetch('/api/prices?check=indmoney', { headers: { 'x-indmoney-token': token }, cache: 'no-store' });
        const body = (await res.json().catch(() => ({}))) as { ok?: unknown; error?: unknown };
        result = res.ok && body.ok === true ? 'ok'
          : body.error === 'TOKEN_REFUSED' || body.error === 'TOKEN_MISSING' ? 'refused' : 'unreachable';
      } catch { result = 'unreachable'; }
      if (result === 'ok') {
        const savedAt = Date.now();
        try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, savedAt })); } catch { /* blocked storage: kept for this visit below */ }
        memory = { token, savedAt };
        set({ savedAt, check: 'ok' });
        changed();
      } else set({ check: result });
      return result;
    },
    removeToken() {
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* nothing kept */ }
      memory = null;
      set({ savedAt: null, check: 'idle' });
      changed();
    },
    refresh() { changed(); },
    noteFallback(fallback) {
      const f = typeof fallback === 'string' && ['TOKEN_MISSING', 'TOKEN_REFUSED', 'NOT_ON_INDMONEY', 'INDMONEY_UNAVAILABLE'].includes(fallback)
        ? fallback as Fallback : null;
      // A symbol INDmoney does not carry says nothing about the token; keep showing a token problem over it.
      if (f === 'NOT_ON_INDMONEY' && get().fallback && get().fallback !== 'NOT_ON_INDMONEY') return;
      if (f !== get().fallback) set({ fallback: f });
    },
  };
});

/* The token for this visit when storage is blocked. */
let memory: Saved | null = null;

function currentToken(): string | null {
  const saved = readToken() ?? (memory && memory.savedAt >= lastSevenIst(Date.now()) ? memory : null);
  if (!saved && usePriceSource.getState().savedAt !== null) usePriceSource.setState({ savedAt: null });
  return saved?.token ?? null;
}

/**
 * A request to /api/prices with the chosen source. `query` is the query
 * string without `?`. A Yahoo request is exactly what it was before 0.73.
 */
export async function pricesFetch(query: string): Promise<Response> {
  if (usePriceSource.getState().source !== 'indmoney') return fetch(`/api/prices?${query}`);
  const token = currentToken();
  const res = await fetch(`/api/prices?${query}&source=indmoney`, {
    cache: 'no-store',
    ...(token ? { headers: { 'x-indmoney-token': token } } : {}),
  });
  // Read the fallback note without using up the body for the caller.
  void res.clone().json().then((b: { fallback?: unknown }) => usePriceSource.getState().noteFallback(b?.fallback ?? null)).catch(() => undefined);
  return res;
}
