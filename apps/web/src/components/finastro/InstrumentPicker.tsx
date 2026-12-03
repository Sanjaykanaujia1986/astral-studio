/**
 * Index or stock picker (0.60): a search field that opens a command-palette
 * list of the two indices and every NIFTY 500 stock, each row with its
 * symbol, its name and the day's change, chosen by mouse, touch or keyboard
 * (↑ ↓ to move, Enter to choose, Esc to close).
 *
 * The stock list is NSE's own NIFTY 500 file, loaded when the picker first
 * opens and kept in this browser like the Instruments tab keeps it. The
 * percentages are fetched for the rows on screen only, twenty at a time.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import { instrumentById, nseStockId, builtInForNseSymbol } from '@astro/research';
import { createPortal } from 'react-dom';
import { useTranslator } from '@astro/i18n';
import { useStocks } from '../../state/stocks.js';
import { useQuotes } from '../../state/quotes.js';

/** The indices the diary can follow, first in the list. */
export const PICKER_INDICES = ['nifty50', 'niftybank', 'sensex'] as const;
/** What people type for an index besides its name (0.61: Bank Nifty). */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  nifty50: ['NIFTY', 'NIFTY 50'],
  niftybank: ['BANK NIFTY', 'BANKNIFTY', 'NIFTY BANK'],
  sensex: ['SENSEX', 'BSE'],
};
/** Rows drawn at once; the rest wait for a narrower search. */
const LIMIT = 100;
const ROW_PX = 60;

export interface PickerRow {
  /** The instrument id the diary stores. */
  readonly id: string;
  /** What the reader types and sees in bold: NSE's symbol, or the index's short name. */
  readonly code: string;
  readonly name: string;
  /** Yahoo's symbol, for the day's change. */
  readonly quote: string;
  readonly kind: 'index' | 'stock';
  /** Other names it is searched by. */
  readonly aliases?: readonly string[];
}

/** A short code for an instrument id: TCS, NIFTY 50, SENSEX. */
export function pickerCode(id: string): string {
  if (id === 'nifty50') return 'NIFTY 50';
  if (id === 'niftybank') return 'NIFTY BANK';
  if (id === 'sensex') return 'SENSEX';
  const inst = instrumentById(id);
  return inst ? inst.symbol.replace(/\.NS$/, '') : id;
}

/**
 * Rows matching a search, best first: the code starting with it, then the
 * code containing it, then the name containing it. An empty search lists
 * everything in order.
 */
export function rankRows(rows: readonly PickerRow[], query: string): PickerRow[] {
  const q = query.trim().toUpperCase();
  if (!q) return [...rows];
  const score = (r: PickerRow): number => {
    const code = r.code.toUpperCase();
    const name = r.name.toUpperCase();
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (code.includes(q)) return 2;
    const squash = (x: string): string => x.replace(/\s+/g, '');
    if ((r.aliases ?? []).some((a) => a.startsWith(q) || squash(a).startsWith(squash(q)))) return 1;
    if (name.split(/\s+/).some((w) => w.startsWith(q))) return 3;
    if (name.includes(q)) return 4;
    return 9;
  };
  return rows.map((r, i) => ({ r, i, s: score(r) })).filter((x) => x.s < 9)
    .sort((a, b) => a.s - b.s || (a.r.kind === b.r.kind ? a.i - b.i : a.r.kind === 'index' ? -1 : 1))
    .map((x) => x.r);
}

function ChartIcon({ kind }: { kind: 'index' | 'stock' }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'index'
        ? <><path d="M4 20h16" /><path d="M7 16v-5" /><path d="M12 16V7" /><path d="M17 16v-8" /></>
        : <><path d="M3 3v18h18" /><path d="m7 14 4-4 3 3 5-6" /></>}
    </svg>
  );
}

function SearchIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function Kbd({ children }: { children: string }): JSX.Element {
  return <kbd className="rounded border as-border-hair px-1.5 py-0.5 font-mono text-[11px] as-text-muted">{children}</kbd>;
}

export function InstrumentPicker({ value, onChange, labelId }: {
  value: string; onChange: (id: string) => void; labelId: string;
}): JSX.Element {
  const { t, n } = useTranslator();
  const { list, loading, error, loadList, added } = useStocks();
  const quotes = useQuotes((s) => s.quotes);
  const requestQuotes = useQuotes((s) => s.request);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const listId = `${uid}-list`;

  const rows = useMemo((): PickerRow[] => {
    const indices = PICKER_INDICES.map((id): PickerRow => ({
      id, code: pickerCode(id), name: id === 'niftybank' ? 'NIFTY BANK (Bank Nifty)' : instrumentById(id)!.name,
      quote: instrumentById(id)!.symbol, kind: 'index', aliases: ALIASES[id] ?? [],
    }));
    const seen = new Set<string>();
    const stocks: PickerRow[] = [];
    for (const s of [...(list?.stocks ?? []), ...added]) {
      if (seen.has(s.symbol)) continue;
      seen.add(s.symbol);
      stocks.push({ id: builtInForNseSymbol(s.symbol)?.id ?? nseStockId(s.symbol), code: s.symbol, name: s.name, quote: `${s.symbol}.NS`, kind: 'stock' });
    }
    return [...indices, ...stocks];
  }, [list, added]);

  const matches = useMemo(() => {
    const ranked = rankRows(rows, query);
    if (query.trim()) return ranked;
    // With nothing typed, the current choice leads its group, so it is on screen however far down the list it sits.
    const at = ranked.findIndex((r) => r.id === value);
    return at > 0 ? [ranked[at]!, ...ranked.slice(0, at), ...ranked.slice(at + 1)] : ranked;
  }, [rows, query, value]);
  const shown = matches.slice(0, LIMIT);
  const groups = (['index', 'stock'] as const).map((kind) => ({ kind, rows: shown.filter((r) => r.kind === kind) })).filter((g) => g.rows.length > 0);
  // The flat order the keyboard moves through, the same as on screen.
  const order = groups.flatMap((g) => g.rows);

  // The NIFTY 500 list, the first time the picker opens without it.
  useEffect(() => { if (open && !list && !loading && !error) void loadList('nifty500'); }, [open, list, loading, error, loadList]);
  useEffect(() => { setActive(0); }, [query]);
  // Opening with nothing typed starts on the current choice, so Enter keeps it and the list shows where it is.
  useEffect(() => {
    if (!open || query) return;
    const at = order.findIndex((r) => r.id === value);
    if (at > 0) setActive(at);
  }, [open, list]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (open) input.current?.focus(); }, [open]);

  /** The day's change for the rows in view. */
  const askVisible = (): void => {
    const el = listRef.current;
    const first = el ? Math.max(0, Math.floor(el.scrollTop / ROW_PX) - 2) : 0;
    requestQuotes(order.slice(first, first + 20).map((r) => r.quote));
  };
  useEffect(() => { if (open) askVisible(); }, [open, query, list]); // eslint-disable-line react-hooks/exhaustive-deps

  // The active row stays in view as the keyboard moves it.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open, uid]);

  // Focus goes back to the field once the dialog has gone.
  const close = (): void => { setOpen(false); setQuery(''); requestAnimationFrame(() => trigger.current?.focus()); };
  const choose = (row: PickerRow | undefined): void => { if (row) { onChange(row.id); close(); } };
  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(order.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(Math.max(0, order.length - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(order[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  const current = rows.find((r) => r.id === value) ?? {
    id: value, code: pickerCode(value), name: instrumentById(value)?.name ?? value, quote: '',
    kind: (PICKER_INDICES as readonly string[]).includes(value) ? 'index' as const : 'stock' as const,
  };
  const pct = (symbol: string): JSX.Element | null => {
    const q = quotes[symbol];
    if (!q) return <span className="h-3 w-12 rounded motion-safe:animate-pulse" style={{ background: 'var(--as-border)' }} aria-hidden="true" />;
    const color = q.changePct > 0 ? 'var(--as-success-ink)' : q.changePct < 0 ? 'var(--as-danger-ink)' : undefined;
    return (
      <span className="font-mono text-sm tabular-nums" style={color ? { color } : undefined}>
        <span className="sr-only">{t('fa.pick.change')} </span>
        {q.changePct > 0 ? '+' : q.changePct < 0 ? '−' : ''}{n(Math.abs(q.changePct), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
      </span>
    );
  };

  let index = -1;
  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${labelId} ${uid}-value`}
        onClick={() => setOpen(true)}
        className="flex min-h-[44px] w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border as-border-strong px-2 text-left text-sm as-hover-inset sm:w-64">
        <span className="as-text-muted"><ChartIcon kind={current.kind} /></span>
        <span id={`${uid}-value`} className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="font-mono font-semibold">{current.code}</span>
          <span className="truncate text-xs as-text-muted">{current.kind === 'stock' ? current.name : ''}</span>
        </span>
        <span className="as-text-muted" aria-hidden="true"><SearchIcon /></span>
      </button>

      {/* At the page's root: a card's backdrop blur would otherwise hold a fixed overlay inside the card. */}
      {open ? createPortal(
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-3 pt-[8vh] sm:pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div role="dialog" aria-modal="true" aria-label={t('fa.pick.label')}
            className="as-surface-solid flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border as-border-hair shadow-2xl">
            <div className="flex items-center gap-3 border-b as-border-hair px-4">
              <span className="as-text-muted"><SearchIcon /></span>
              <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey}
                role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={order.length > 0 ? `${uid}-opt-${active}` : undefined}
                aria-label={t('fa.pick.search')} placeholder={t('fa.pick.placeholder')}
                autoComplete="off" spellCheck={false} autoCapitalize="characters" enterKeyHint="go"
                className="min-h-[56px] min-w-0 flex-1 bg-transparent text-base focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
              <button type="button" onClick={close} className="cursor-pointer rounded-md border as-border-hair px-2 py-1 text-xs as-text-muted as-hover-inset" aria-label={t('fa.pick.close')}>Esc</button>
            </div>

            <div ref={listRef} id={listId} role="listbox" aria-label={t('fa.pick.label')} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
              onScroll={() => requestAnimationFrame(askVisible)}>
              {groups.map((g) => (
                <div key={g.kind} role="group" aria-labelledby={`${uid}-${g.kind}`}>
                  <p id={`${uid}-${g.kind}`} className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider as-text-muted">{t(g.kind === 'index' ? 'fa.pick.indices' : 'fa.pick.stocks')}</p>
                  {g.rows.map((row) => {
                    index += 1;
                    const i = index;
                    const isActive = i === active;
                    return (
                      <div key={row.id} id={`${uid}-opt-${i}`} role="option" aria-selected={isActive}
                        onMouseMove={() => { if (!isActive) setActive(i); }} onClick={() => choose(row)}
                        className="flex cursor-pointer items-center gap-3 rounded-lg px-2 transition-colors duration-150"
                        style={{ minHeight: ROW_PX - 4, background: isActive ? 'color-mix(in srgb, var(--as-accent) 16%, transparent)' : undefined }}>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border as-border-hair as-text-muted"><ChartIcon kind={row.kind} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-sm font-semibold">{row.code}{row.id === value ? <span className="ml-2 font-sans text-xs font-normal as-text-accent">✓ {t('fa.pick.current')}</span> : null}</span>
                          <span className="block truncate text-xs as-text-muted">{row.name}</span>
                        </span>
                        {pct(row.quote)}
                      </div>
                    );
                  })}
                </div>
              ))}
              {loading ? <p role="status" className="px-2 py-3 text-sm as-text-muted">{t('fa.pick.loading')}</p> : null}
              {error && !loading ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 px-2 py-3 text-sm">
                  <span style={{ color: 'var(--as-danger-ink)' }}>{t('fa.pick.failed', { code: error })}</span>
                  <button type="button" className="min-h-[40px] cursor-pointer rounded-md border as-border-strong px-3 as-hover-inset" onClick={() => void loadList('nifty500')}>{t('fa.pick.retry')}</button>
                </div>
              ) : null}
              {order.length === 0 && !loading ? <p className="px-2 py-6 text-center text-sm as-text-muted">{t('fa.pick.none', { q: query.trim() })}</p> : null}
              {matches.length > LIMIT ? <p className="px-2 py-2 text-xs as-text-muted">{t('fa.pick.more', { shown: n(LIMIT), total: n(matches.length) })}</p> : null}
            </div>

            <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t as-border-hair px-4 py-2 text-xs as-text-muted sm:flex">
              <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> {t('fa.pick.move')}</span>
              <span className="flex items-center gap-1"><Kbd>Enter</Kbd> {t('fa.pick.choose')}</span>
              <span className="flex items-center gap-1"><Kbd>Esc</Kbd> {t('fa.pick.close')}</span>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
