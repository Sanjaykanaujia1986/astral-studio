/**
 * Astral Studio design tokens.
 *
 * Almanac (0.104): ivory paper and warm black ink, with one rust red kept
 * for the marks that matter: the primary action, retrograde, the hard
 * aspects and the selection. Dark mode is the same page in charcoal with
 * ivory ink, not a night sky. It replaces the midnight and gold of 0.101.
 *
 * Glyphs are ink, as in a printed ephemeris. The element and planet tokens
 * stay, so a colour can come back per glyph, but they all hold the ink now.
 *
 * Three roles are kept apart on purpose so no two states look alike:
 *   - accent (rust): the primary action, the selected item, emphasis;
 *   - focus (blue): the keyboard focus ring only;
 *   - warning (ochre) and danger (crimson): status, held well away from the
 *     rust in hue so a warning cannot be mistaken for a highlight.
 *
 * ## Why these are literal values in TypeScript
 *
 * The same reason the chart theme is: a token that only resolves inside a live
 * browser cascade renders as nothing in a standalone rasteriser, and this
 * product prints. The tokens are plain data, emitted as CSS custom properties
 * for the app and readable directly by anything that cannot wait for a cascade.
 *
 * ## Why contrast is computed, not asserted
 *
 * "Accessible contrast" is a measurable property, so `theme.test.ts` computes
 * the WCAG ratio for every foreground/background pair these tokens put
 * together and fails below 4.5:1 for body text, 3:1 for large text and UI
 * boundaries. The 0.101 values were measured before they were written: body
 * ink clears 7:1 (AAA) on every ground in both modes.
 */

export type ThemeMode = 'light' | 'dark';

export interface ColorTokens {
  /** Page background. */
  readonly canvas: string;
  /** Raised surface: cards, panels, the chart mount. */
  readonly surface: string;
  /** A surface one step above `surface` — menus, popovers. */
  readonly raised: string;
  /** Primary body text. */
  readonly ink: string;
  /** Secondary text: labels, captions, hints. */
  readonly inkMuted: string;
  /** Text on top of `accent`. */
  readonly onAccent: string;
  /** Hairlines and table rules. */
  readonly border: string;
  /**
   * Stronger border: focused fields, active edges, control outlines.
   *
   * Held to 3:1 against canvas, surface AND raised, because WCAG 1.4.11 covers
   * boundaries that identify a control. The first values chosen here looked
   * right and measured 2.1-2.5:1 — the contrast test caught them. `border` is
   * the decorative hairline and is deliberately exempt.
   */
  readonly borderStrong: string;
  /** Rust. Used for emphasis, selection and the primary action, never as body text. */
  readonly accent: string;
  /** Accent on a surface, darkened enough to read as text. */
  readonly accentInk: string;
  /** The deepest tone, for the nav rail and headers. */
  readonly brand: string;
  readonly onBrand: string;
  /**
   * The accent, lightened to read on `brand`.
   *
   * The rail is a dark ground in BOTH modes, while `accent` flips with the
   * page. Using `accent` for the wordmark therefore measured 3.68:1 in light
   * mode — a dark violet on a dark rail. This token is held to 4.5:1 against
   * `brand` in both themes instead.
   */
  readonly accentOnBrand: string;
  /** Status colours. `*Ink` variants are the readable-on-surface forms. */
  readonly danger: string;
  readonly dangerInk: string;
  readonly warning: string;
  readonly warningInk: string;
  readonly success: string;
  readonly successInk: string;
  /** Focus ring. Must clear 3:1 against both canvas and surface. */
  readonly focus: string;
  /**
   * Element colours for the zodiac glyphs: fire, earth, air, water. The same
   * hues as the chart wheel's sign ring, so a sign reads the same colour in a
   * table as on the wheel. Glyphs are graphics, held to 3:1 against every
   * ground; the light values were darkened until they clear it.
   */
  readonly elFire: string;
  readonly elEarth: string;
  readonly elAir: string;
  readonly elWater: string;
  /**
   * One colour per planet for the planet glyphs (`as-pl-*`). Since 0.104
   * every one holds the ink; the slots stay so a palette can come back
   * without touching the glyph code. `plPoint` is for the nodes, Chiron
   * and Lilith.
   * Held to 3:1 on every ground, like the element colours.
   */
  readonly plSun: string;
  readonly plMoon: string;
  readonly plMercury: string;
  readonly plVenus: string;
  readonly plMars: string;
  readonly plJupiter: string;
  readonly plSaturn: string;
  readonly plUranus: string;
  readonly plNeptune: string;
  readonly plPluto: string;
  readonly plPoint: string;
  readonly plEarth: string;
}

/**
 * Light theme: ivory paper, warm black ink, rust accent.
 *
 * Cards are a shade darker than the page, as a printed panel is, and carry
 * no shadow. Values measured before they were written (theme.test.ts).
 */
export const LIGHT_TOKENS: ColorTokens = {
  canvas: '#faf7f1',
  surface: '#f4f0e7',
  raised: '#fdfbf6',
  ink: '#1c1a16',
  inkMuted: '#625c52',
  onAccent: '#ffffff',
  border: '#e2dbcd',
  borderStrong: '#8a8274',
  accent: '#a4553c',
  accentInk: '#934630',
  brand: '#f4f0e7',
  onBrand: '#1c1a16',
  accentOnBrand: '#934630',
  danger: '#a3123a',
  dangerInk: '#8a0f31',
  warning: '#8a6100',
  warningInk: '#6e4d00',
  success: '#2f6b3f',
  successInk: '#245533',
  focus: '#2f4fc4',
  elFire: '#1c1a16',
  elEarth: '#1c1a16',
  elAir: '#1c1a16',
  elWater: '#1c1a16',
  plSun: '#1c1a16',
  plMoon: '#1c1a16',
  plMercury: '#1c1a16',
  plVenus: '#1c1a16',
  plMars: '#1c1a16',
  plJupiter: '#1c1a16',
  plSaturn: '#1c1a16',
  plUranus: '#1c1a16',
  plNeptune: '#1c1a16',
  plPluto: '#1c1a16',
  plPoint: '#1c1a16',
  plEarth: '#1c1a16',
};

/**
 * Dark theme: the same page in charcoal, ivory ink, a lighter rust.
 *
 * Not a mechanical inversion: the rust lightens to read as text, and the
 * status colours have their own dark-ground values.
 */
export const DARK_TOKENS: ColorTokens = {
  canvas: '#151411',
  surface: '#1d1b17',
  raised: '#26241f',
  ink: '#ede7db',
  inkMuted: '#aaa294',
  onAccent: '#1d1009',
  border: '#312e28',
  borderStrong: '#7a7364',
  accent: '#d98a6c',
  accentInk: '#e8a68b',
  brand: '#1d1b17',
  onBrand: '#ede7db',
  accentOnBrand: '#e8a68b',
  danger: '#f08aa3',
  dangerInk: '#f6a9bb',
  warning: '#d9b25a',
  warningInk: '#e6c67e',
  success: '#80cf98',
  successInk: '#9edcb0',
  focus: '#9aa8ff',
  elFire: '#ede7db',
  elEarth: '#ede7db',
  elAir: '#ede7db',
  elWater: '#ede7db',
  plSun: '#ede7db',
  plMoon: '#ede7db',
  plMercury: '#ede7db',
  plVenus: '#ede7db',
  plMars: '#ede7db',
  plJupiter: '#ede7db',
  plSaturn: '#ede7db',
  plUranus: '#ede7db',
  plNeptune: '#ede7db',
  plPluto: '#ede7db',
  plPoint: '#ede7db',
  plEarth: '#ede7db',
};

/** Spacing scale, in rem. A 4px base at the default root size. */
export const SPACE = {
  '0': '0',
  '1': '0.25rem',
  '2': '0.5rem',
  '3': '0.75rem',
  '4': '1rem',
  '5': '1.5rem',
  '6': '2rem',
  '7': '3rem',
  '8': '4rem',
} as const;

export const RADIUS = {
  sm: '0.25rem',
  md: '0.5rem',
  lg: '0.75rem',
  full: '9999px',
} as const;

/**
 * Type stacks.
 *
 * `numeric` is a tabular-figure stack: a column of degrees that does not align
 * is harder to scan than one in a less handsome typeface. `glyph` keeps the
 * astrological-symbol fallback chain the chart wheel already relies on.
 */
export const FONTS = {
  // Bundled in apps/web/src/fonts.css. 'Astro Sans' is Noto; 'Astro Serif' is
  // Source Serif 4 for Latin and IAST with Noto Serif for Devanagari and
  // Gujarati; 'Astro Mono' is IBM Plex Mono, for degrees and small labels.
  sans: "'Astro Sans', 'Noto Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "'Astro Serif', 'Noto Serif', Georgia, 'Times New Roman', serif",
  numeric: "'Astro Mono', 'IBM Plex Mono', ui-monospace, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, monospace",
} as const;

export const TOKENS: Readonly<Record<ThemeMode, ColorTokens>> = {
  light: LIGHT_TOKENS,
  dark: DARK_TOKENS,
};

/** Token name -> CSS custom property name. */
/**
 * How opaque the nav rail is over the page behind it.
 *
 * It lives here, beside the tokens, because it is part of what decides
 * whether the text on the rail is readable. The rail shipped at 0.72 and the
 * contrast test passed the whole time — the test measured `accentOnBrand`
 * against the pure `brand` token at 8.35:1, while the rail a reader actually
 * saw composited to 3.59:1 over the light canvas.
 *
 * So the stylesheet reads it from `--as-rail-opacity` and the test composites
 * with the same number. One value, or the two drift again.
 */
// 1 since 0.104: the rail is paper like the page, with nothing behind it to show through.
export const RAIL_OPACITY = 1;

/** `base` laid over `behind` at `alpha`, the way CSS composites in sRGB. */
export function compositeOver(base: string, behind: string, alpha: number): string {
  const channels = (h: string): number[] =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = channels(base);
  const b = channels(behind);
  return `#${a
    .map((v, i) => Math.round(v * alpha + b[i]! * (1 - alpha)).toString(16).padStart(2, '0'))
    .join('')}`;
}

export function cssVariableName(token: keyof ColorTokens): string {
  return `--as-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/**
 * The tokens as a CSS rule set for both modes.
 *
 * Dark is delivered three ways on purpose, matching how a theme is actually
 * chosen: an explicit `[data-theme]` choice wins in both directions, and the
 * system preference applies only when no explicit choice is stamped.
 */
export function themeCss(): string {
  const declarations = (tokens: ColorTokens, indent: string): string =>
    (Object.keys(tokens) as (keyof ColorTokens)[])
      .map((key) => `${indent}${cssVariableName(key)}: ${tokens[key]};`)
      .join('\n');

  return [
    ':root {',
    declarations(LIGHT_TOKENS, '  '),
    `  --as-font-sans: ${FONTS.sans};`,
    `  --as-font-serif: ${FONTS.serif};`,
    `  --as-font-numeric: ${FONTS.numeric};`,
    `  --as-rail-opacity: ${RAIL_OPACITY};`,
    '  color-scheme: light;',
    '}',
    '',
    '@media (prefers-color-scheme: dark) {',
    '  :root:not([data-theme="light"]) {',
    declarations(DARK_TOKENS, '    '),
    '    color-scheme: dark;',
    '  }',
    '}',
    '',
    ':root[data-theme="dark"] {',
    declarations(DARK_TOKENS, '  '),
    '  color-scheme: dark;',
    '}',
    '',
    ':root[data-theme="light"] {',
    declarations(LIGHT_TOKENS, '  '),
    '  color-scheme: light;',
    '}',
    '',
    /*
     * Paper.
     *
     * A printed document is on white whatever the screen is doing, and the
     * report reuses the SAME table components as the app. Without this the
     * tables would inherit the dark theme's near-white ink onto paper. The
     * light tokens are redeclared on the subtree rather than on the root, so
     * the document is light while the page around it stays as the reader set
     * it.
     */
    '.as-paper {',
    declarations(LIGHT_TOKENS, '  '),
    '  color-scheme: light;',
    '}',
    '',
    /*
     * Utilities named after a ROLE, not a swatch.
     *
     * Emitted beside the tokens so they cannot drift from them, and so the
     * report document gets them too. The palette classes they replace
     * (`text-slate-700`, `text-rose-700`, ...) were chosen against the
     * original ivory theme and never re-measured after the redesign: on the
     * dark theme they came out at 1.84:1 and 3.16:1.
     */
    '.as-text { color: var(--as-ink); }',
    '.as-text-muted { color: var(--as-ink-muted); }',
    '.as-text-danger { color: var(--as-danger-ink); }',
    '.as-text-warning { color: var(--as-warning-ink); }',
    '.as-text-success { color: var(--as-success-ink); }',
    '.as-text-accent { color: var(--as-accent-ink); }',
    '.as-el-fire { color: var(--as-el-fire); }',
    '.as-el-earth { color: var(--as-el-earth); }',
    '.as-el-air { color: var(--as-el-air); }',
    '.as-el-water { color: var(--as-el-water); }',
    '.as-pl-sun { color: var(--as-pl-sun); }',
    '.as-pl-moon { color: var(--as-pl-moon); }',
    '.as-pl-mercury { color: var(--as-pl-mercury); }',
    '.as-pl-venus { color: var(--as-pl-venus); }',
    '.as-pl-mars { color: var(--as-pl-mars); }',
    '.as-pl-jupiter { color: var(--as-pl-jupiter); }',
    '.as-pl-saturn { color: var(--as-pl-saturn); }',
    '.as-pl-uranus { color: var(--as-pl-uranus); }',
    '.as-pl-neptune { color: var(--as-pl-neptune); }',
    '.as-pl-pluto { color: var(--as-pl-pluto); }',
    '.as-pl-point { color: var(--as-pl-point); }',
    '.as-pl-earth { color: var(--as-pl-earth); }',
    /*
     * The almanac type roles (0.104). A small spaced mono label over each
     * list, names in the serif, the connecting word ("in", "square") in
     * muted italic, and degrees in the mono.
     */
    '.as-label {',
    '  font-family: var(--as-font-numeric);',
    '  font-size: 0.6875rem;',
    '  font-weight: 500;',
    '  letter-spacing: 0.14em;',
    '  text-transform: uppercase;',
    '  color: var(--as-ink-muted);',
    '}',
    '.as-name { font-family: var(--as-font-serif); }',
    '.as-conn { font-family: var(--as-font-serif); font-style: italic; color: var(--as-ink-muted); }',
    '.as-deg { font-family: var(--as-font-numeric); font-variant-numeric: tabular-nums; }',
    '.as-border-strong { border-color: var(--as-border-strong); }',
    '.as-border-hair { border-color: var(--as-border); }',
    '.as-surface-solid { background-color: var(--as-raised); }',
    // A panel set INTO a card, and the hover tint. Both derive from the ink,
    // so they darken a light theme and lighten a dark one without naming a
    // colour for either.
    '.as-surface-inset {',
    '  background-color: color-mix(in srgb, var(--as-ink) 7%, transparent);',
    '}',
    /*
     * Calendar density bands. Three steps of accent mixed INTO an opaque
     * surface, rather than three fixed pale blues — those were chosen for the
     * ivory theme and left a near-white cell on the night sky, with themed
     * ink on top of it at 1.06:1.
     */
    '.as-density-1 {',
    '  background-color: color-mix(in srgb, var(--as-accent) 14%, var(--as-raised));',
    '}',
    '.as-density-2 {',
    '  background-color: color-mix(in srgb, var(--as-accent) 26%, var(--as-raised));',
    '}',
    '.as-density-3 {',
    '  background-color: color-mix(in srgb, var(--as-accent) 40%, var(--as-raised));',
    '}',
    '.as-hover-inset:hover {',
    '  background-color: color-mix(in srgb, var(--as-ink) 10%, transparent);',
    '}',
    '.as-hover-tint:hover {',
    '  background-color: color-mix(in srgb, var(--as-ink) 12%, transparent);',
    '}',
    /*
     * Roles that replaced raw Tailwind palette classes (0.101). `bg-slate-900`
     * buttons were a dark fill on the dark theme, `bg-amber-50` notes a cream
     * box on the night sky, and `dark:text-amber-400` followed the device, not
     * the theme the reader picked. These follow the tokens in both modes.
     */
    // The solid action: rust fill, white ink (dark ink on the lighter rust in dark mode).
    '.as-solid {',
    '  background-color: var(--as-accent);',
    '  color: var(--as-on-accent);',
    '  transition: background-color 150ms ease-out, opacity 150ms ease-out;',
    '}',
    '.as-solid:hover:not(:disabled) {',
    '  background-color: color-mix(in srgb, var(--as-accent) 88%, var(--as-ink));',
    '}',
    '.as-solid:disabled { opacity: 0.5; cursor: not-allowed; }',
    // The chosen option of a segmented control: tinted, with a rust edge, so
    // it is told apart by more than colour.
    '.as-selected {',
    '  background-color: color-mix(in srgb, var(--as-accent) 20%, transparent);',
    '  color: var(--as-ink);',
    '  box-shadow: inset 0 0 0 1px var(--as-accent);',
    '  font-weight: 600;',
    '}',
    '.as-row-selected { background-color: color-mix(in srgb, var(--as-accent) 14%, transparent); }',
    '.as-tint-success { background-color: color-mix(in srgb, var(--as-success) 14%, transparent); }',
    '.as-hover-danger:hover { background-color: color-mix(in srgb, var(--as-danger) 14%, transparent); }',
    // Notes: a tinted box with a coloured edge and body ink, readable in both themes.
    '.as-note-warning, .as-note-danger, .as-note-success, .as-note-info {',
    '  border-width: 1px;',
    '  border-style: solid;',
    '  color: var(--as-ink);',
    '}',
    '.as-note-warning {',
    '  border-color: color-mix(in srgb, var(--as-warning) 55%, transparent);',
    '  background-color: color-mix(in srgb, var(--as-warning) 10%, var(--as-raised));',
    '}',
    '.as-note-danger {',
    '  border-color: color-mix(in srgb, var(--as-danger) 55%, transparent);',
    '  background-color: color-mix(in srgb, var(--as-danger) 10%, var(--as-raised));',
    '}',
    '.as-note-success {',
    '  border-color: color-mix(in srgb, var(--as-success) 55%, transparent);',
    '  background-color: color-mix(in srgb, var(--as-success) 10%, var(--as-raised));',
    '}',
    '.as-note-info {',
    '  border-color: color-mix(in srgb, var(--as-focus) 55%, transparent);',
    '  background-color: color-mix(in srgb, var(--as-focus) 10%, var(--as-raised));',
    '}',
  ].join('\n');
}

// --------------------------------------------------------------------------
// Contrast
// --------------------------------------------------------------------------

/** Parse `#rrggbb` into 0-255 channels. */
export function parseHex(hex: string): readonly [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) throw new RangeError(`expected #rrggbb, received ${hex}`);
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** Relative luminance, per WCAG 2.x. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1..21. Symmetric in its arguments. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [lighter, darker] = la > lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}
