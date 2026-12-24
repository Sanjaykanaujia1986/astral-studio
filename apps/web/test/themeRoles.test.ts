/**
 * Components colour through the theme roles, not raw Tailwind palette classes
 * (0.101). `bg-slate-900` buttons were dark-on-dark on the night theme,
 * `bg-amber-50` notes were cream boxes on it, and `dark:` followed the device
 * rather than the theme chosen in Settings.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RAW = /\b(?:bg|text|border|ring|divide|from|to|via|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|rose|amber|yellow|green|emerald|blue|sky|indigo|violet|purple|orange)-\d{2,3}\b/g;
// The four layer tints of the method diagram are translucent and read in both themes.
const ALLOWED = new Set(['bg-slate-500', 'bg-sky-500', 'bg-amber-500', 'bg-emerald-500']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : [];
  });
}

describe('theme roles', () => {
  it('uses no raw palette colour classes in the app components', () => {
    const found: string[] = [];
    for (const file of files(join(__dirname, '../src'))) {
      for (const match of readFileSync(file, 'utf8').matchAll(RAW)) {
        if (!ALLOWED.has(match[0])) found.push(`${file.split(/[\\/]src[\\/]/)[1]}: ${match[0]}`);
      }
    }
    expect(found).toEqual([]);
  });
});
