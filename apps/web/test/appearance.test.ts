/**
 * The page theme (0.70): Light or Dark set by the reader wins over the
 * device's preference, through `data-theme` on the root, and Automatic hands
 * the choice back. Every chart that follows the page reads the same attribute.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { applyAppearance, DEFAULT_DISPLAY_SETTINGS, useSettings } from '../src/lib/settings.js';
import { resolvePageMode } from '../src/lib/chart-theme.js';

afterEach(() => { useSettings.getState().reset(); localStorage.clear(); });

describe('the page theme (0.70)', () => {
  it('follows the device until the reader chooses', () => {
    expect(DEFAULT_DISPLAY_SETTINGS.appearance).toBe('auto');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
  it('sets light or dark on the page, keeps it in this browser, and Automatic clears it', () => {
    useSettings.getState().set('appearance', 'light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(resolvePageMode()).toBe('light');
    expect(JSON.parse(localStorage.getItem('astro.display')!).appearance).toBe('light');
    useSettings.getState().set('appearance', 'dark');
    expect(resolvePageMode()).toBe('dark');
    useSettings.getState().set('appearance', 'auto');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
  it('is undone by Reset', () => {
    applyAppearance('dark');
    useSettings.getState().reset();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
});
