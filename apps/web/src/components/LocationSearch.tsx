/**
 * Birthplace picker.
 *
 * Results are labelled "City, State, Country" because same-name cities are
 * common — there are dozens of Springfields — and a bare city name is not
 * selectable. Selecting a city fixes latitude, longitude AND the IANA time
 * zone together, since a chart needs all three and mixing a city from one
 * place with a zone from another is a silent source of wrong charts.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CityRecord } from '@astro/locations';
import { useTranslator } from '@astro/i18n';
import { getLocations } from '../lib/engine.js';

export interface LocationSearchProps {
  readonly value: CityRecord | null;
  readonly onChange: (city: CityRecord | null) => void;
  readonly error?: string | undefined;
  /** "Birthplace" unless the caller is asking for another kind of place. */
  readonly label?: string;
  /**
   * A field among other form fields (0.62): a small muted label like theirs and a
   * one-line, 40 px chosen place, so it lines up with the date and time beside it.
   */
  readonly dense?: boolean;
}

/** Long enough to avoid searching on every keystroke, short enough to feel live. */
const DEBOUNCE_MS = 140;
const MIN_QUERY_LENGTH = 2;

export function LocationSearch({ value, onChange, error, label, dense = false }: LocationSearchProps) {
  const { t } = useTranslator();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CityRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  /*
   * "Change" searches for a new place WITHOUT dropping the chosen one (0.102):
   * it used to clear the place at once, so a reader who only looked lost it,
   * and a form behind it then cast with no birthplace. The old place stays
   * the value until a new one is picked; "Keep" goes back to it.
   */
  const [editing, setEditing] = useState(false);

  const listId = useId();
  const inputId = useId();
  const errorId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // A new error moves focus to the search box, so the reader lands where the fix is,
  // unless an earlier field of the form is already wrong and already has it.
  useEffect(() => {
    if (!error) return;
    const active = globalThis.document?.activeElement as HTMLElement | null;
    if (active && active !== inputRef.current && active.getAttribute('aria-invalid') === 'true') return;
    inputRef.current?.focus();
  }, [error]);

  // Opening the search from "Change" puts the cursor in it.
  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const runSearch = useCallback(async (text: string) => {
    if (text.trim().length < MIN_QUERY_LENGTH) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const db = await getLocations();
      setResults(db.search(text, { limit: 12 }));
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void runSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  // Close when focus or a click leaves the widget.
  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  function select(city: CityRecord) {
    onChange(city);
    setQuery('');
    setOpen(false);
    setResults([]);
    setEditing(false);
  }

  function keep() {
    setQuery('');
    setOpen(false);
    setResults([]);
    setEditing(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (!open && editing) keep();
      setOpen(false);
      return;
    }
    if (!open) return;

    if (event.key === 'Enter') {
      // Swallow Enter whenever the picker is open, even before results have
      // arrived. Otherwise a fast typist presses Enter during the search debounce,
      // the keystroke falls through to the form, and it submits with no
      // birthplace chosen — losing what they typed.
      event.preventDefault();
      const city = results[highlighted];
      if (city) select(city);
      return;
    }

    if (results.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlighted((i) => (i + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((i) => (i - 1 + results.length) % results.length);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={inputId} className={dense ? 'block text-xs as-text-muted' : 'block text-sm font-medium as-text'}>
        {label ?? t('form.birthplace')}
      </label>

      {value && !editing && dense ? (
        <div className="mt-1 flex min-h-[44px] items-center gap-2 rounded-md border as-border-strong pl-2 pr-1 text-sm">
          <span className="min-w-0 flex-1 truncate" title={`${value.label} · ${value.latitude.toFixed(4)}°, ${value.longitude.toFixed(4)}° · ${value.timezone}`}>
            <span className="font-medium as-text">{value.label}</span>
            <span className="ml-2 hidden text-xs as-text-muted tabular-nums md:inline">
              {value.latitude.toFixed(2)}°, {value.longitude.toFixed(2)}°
            </span>
          </span>
          <button type="button" onClick={() => setEditing(true)}
            className="min-h-[32px] shrink-0 rounded px-2 text-xs as-text-accent as-hover-tint">
            {t('form.birthplace.change')}
          </button>
        </div>
      ) : value && !editing ? (
        <div className="mt-1 flex items-center justify-between gap-2 rounded-md border as-border-strong as-surface-inset px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium as-text">{value.label}</div>
            <div className="truncate text-xs as-text-muted tabular-nums">
              {value.latitude.toFixed(4)}°, {value.longitude.toFixed(4)}° · {value.timezone}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            // min-h-6 rather than more padding: the target grows to the 24 px
            // WCAG 2.5.8 minimum without the label looking oversized.
            className="min-h-6 shrink-0 rounded px-3 py-1 text-xs as-text-muted as-hover-tint"
          >
            {t('form.birthplace.change')}
          </button>
        </div>
      ) : (
        <>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={t('form.birthplace.placeholder')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setHighlighted(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className={`mt-1 w-full rounded-md border as-border-strong text-sm focus:outline-none focus:ring-1 focus:ring-[var(--as-focus)] ${dense ? 'min-h-[44px] bg-transparent px-2 py-1.5' : 'px-3 py-2'}`}
          />

          {editing && value ? (
            <button type="button" onClick={keep} data-part="place-keep"
              className="mt-1 min-h-6 rounded px-2 py-1 text-xs as-text-accent as-hover-tint">
              {t('form.birthplace.keep', { place: value.label })}
            </button>
          ) : null}

          {open && query.trim().length >= MIN_QUERY_LENGTH ? (
            <ul
              id={listId}
              role="listbox"
              className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border as-border-strong as-surface-solid shadow-lg"
            >
              {searching && results.length === 0 ? (
                <li className="px-3 py-2 text-sm as-text-muted">{t('form.birthplace.searching')}</li>
              ) : null}
              {!searching && results.length === 0 ? (
                <li className="px-3 py-2 text-sm as-text-muted">
                  {t('form.birthplace.noMatch')}
                </li>
              ) : null}
              {results.map((city, index) => (
                <li key={`${city.name}-${city.countryCode}-${city.latitude}-${city.longitude}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === highlighted}
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => select(city)}
                    className={`block w-full px-3 py-2 text-left text-sm ${
                      index === highlighted ? 'as-surface-inset' : ''
                    }`}
                  >
                    <span className="font-medium as-text">{city.name}</span>
                    <span className="as-text-muted">
                      {city.admin1 ? `, ${city.admin1}` : ''}, {city.countryName}
                    </span>
                    <span className="ml-2 text-xs as-text-muted tabular-nums">
                      {city.timezone}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}

      {loadError ? <p className="mt-1 text-xs as-text-danger">{loadError}</p> : null}
      {error ? <p id={errorId} role="alert" className="mt-1 text-xs as-text-danger">{error}</p> : null}
    </div>
  );
}
