/**
 * What the reader last entered on a Financial astrology tab, kept in this
 * browser so it is still there after another tab, another page or a reload
 * (0.63).
 *
 * - Nothing is stored until the reader changes a value, so an untouched field
 *   keeps following its default (today's date, say).
 * - A stored value is used only if it still passes its check; anything else
 *   (an old shape, a name no longer offered) falls back to the default.
 * - Sign-in, registration and sign-out wipe it, as they wipe the open chart:
 *   a Vedha name syllable belongs to whoever typed it.
 */
import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';

const PREFIX = 'astro.sticky.';

function read(key: string): unknown {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key);
    return raw == null ? undefined : JSON.parse(raw);
  } catch { return undefined; }
}

function write(key: string, value: unknown): void {
  try { globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* kept for this visit */ }
}

/** useState that remembers the reader's last value under `key`. */
export function useSticky<T>(key: string, initial: T | (() => T), accept: (v: unknown) => boolean): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const stored = read(key);
    if (stored !== undefined && accept(stored)) return stored as T;
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const set = useCallback<Dispatch<SetStateAction<T>>>((action) => {
    setValue((prev) => {
      const next = typeof action === 'function' ? (action as (p: T) => T)(prev) : action;
      write(key, next);
      return next;
    });
  }, [key]);
  return [value, set];
}

/**
 * A whole form remembered under `key`: each stored field that has the same
 * kind as its default (text, number, true/false; text or nothing where the
 * default is nothing) replaces it. Fields whose default is an object are never
 * taken from storage, so a versioned rule set always comes from the code.
 */
export function useStickyForm<T extends object>(key: string, defaults: T, check?: (merged: T) => boolean): [T, Dispatch<SetStateAction<T>>] {
  return useSticky<T>(key, () => {
    const stored = read(key);
    if (!stored || typeof stored !== 'object') return defaults;
    const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
    for (const [k, d] of Object.entries(defaults)) {
      const v = (stored as Record<string, unknown>)[k];
      if (v === undefined || (d !== null && typeof d === 'object')) continue;
      if (d === null ? v === null || typeof v === 'string' : typeof v === typeof d) out[k] = v;
    }
    const merged = out as T;
    return check && !check(merged) ? defaults : merged;
  }, () => false);
}

/** Forget every remembered field (sign-in, registration, sign-out). */
export function clearSticky(): void {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(PREFIX)) keys.push(k); }
    for (const k of keys) ls.removeItem(k);
  } catch { /* nothing stored */ }
}

export const isDate = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isTime = (v: unknown): boolean => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
export const isBool = (v: unknown): boolean => typeof v === 'boolean';
export const isText = (v: unknown): boolean => typeof v === 'string';
export const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
export const oneOf = (list: readonly unknown[]) => (v: unknown): boolean => list.includes(v);
