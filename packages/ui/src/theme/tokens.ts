/**
 * Astral Studio design tokens.
 *
 * Midnight and gold (0.101): a deep indigo night with a warm gold accent, and
 * an ivory day mode with bronze. The neon violet of 0.4x read as a generic
 * "AI product" purple and fought the planet colours; gold is the classical
 * colour of the chart and of the market, and it leaves the violet end of the
 * spectrum to Neptune.
 *
 * Three roles are kept apart on purpose so no two states look alike:
 *   - accent (gold): the primary action, the selected item, emphasis;
 *   - focus (periwinkle): the keyboard focus ring only;
 *   - warning (orange): status, never gold, so a warning cannot be mistaken
 *     for a highlight.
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
  /** Gold. Used for emphasis, selection and the primary action, never as body text. */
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
   * One colour per planet for the planet glyphs (`as-pl-*`), the classical
   * astronomical-chart palette: Sun orange, Moon blue, Mercury purple, Venus
   * olive-gold, Mars red, Jupiter coral, Saturn amber, Uranus cyan, Neptune
   * violet, Pluto crimson, Earth green. `plPoint` is for the nodes, Chiron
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
 * Light theme — warm ivory ground, navy ink, bronze accent.
 *
 * Tinted rather than pure white on purpose: a chart wheel printed on pure
 * white has no visual containment, and long tables of degrees are easier on
 * an off-white. The navy rail and the gold keep the two modes one product.
 */
export const LIGHT_TOKENS: ColorTokens = {
  canvas: '#f6f3ec',
  surface: '#fffdf8',
  raised: '#ffffff',
  ink: '#131834',
  inkMuted: '#545a74',
  onAccent: '#ffffff',
  border: '#e3ddcf',
  borderStrong: '#878170',
  accent: '#8a5f0c',
  accentInk: '#765005',
  brand: '#0b0f24',
  onBrand: '#eef0fa',
  accentOnBrand: '#f0cb80',
  danger: '#b3261e',
  dangerInk: '#8c1d17',
  warning: '#a3440b',
  warningInk: '#843508',
  success: '#1c6b45',
  successInk: '#145235',
  focus: '#3d4fd1',
  elFire: '#c2381f',
  elEarth: '#1f7a4d',
  elAir: '#9a6a0e',
  elWater: '#1d6fa5',
  plSun: '#c2530f',
  plMoon: '#2463a8',
  plMercury: '#9a2fb0',
  plVenus: '#7d7110',
  plMars: '#c22a20',
  plJupiter: '#c0453e',
  plSaturn: '#a35f00',
  plUranus: '#0b7a93',
  plNeptune: '#5b3fd6',
  plPluto: '#b02a55',
  plPoint: '#545a74',
  plEarth: '#2e8540',
};

/**
 * Dark theme — midnight indigo ground. The primary mode: the references
 * this was designed against are all night skies.
 *
 * Not a mechanical inversion. The gold has to lighten considerably to read
 * as text, which is why `accentInk` exists and differs from `accent`,
 * and the status colours need their own dark-ground values; swapping the
 * light ones would put several below 4.5:1.
 */
export const DARK_TOKENS: ColorTokens = {
  canvas: '#070915',
  surface: '#0f1327',
  raised: '#181e38',
  ink: '#eef0fa',
  inkMuted: '#a7aecb',
  onAccent: '#1a1204',
  border: '#252b48',
  borderStrong: '#69719a',
  accent: '#e8b85a',
  accentInk: '#f0cb80',
  brand: '#05070f',
  onBrand: '#eef0fa',
  accentOnBrand: '#f0cb80',
  danger: '#ff8f8a',
  dangerInk: '#ffaba6',
  warning: '#ff9f66',
  warningInk: '#ffbb92',
  success: '#6fe0a8',
  successInk: '#93ebc0',
  focus: '#9aa8ff',
  elFire: '#f0785f',
  elEarth: '#4cb583',
  elAir: '#e0b44a',
  elWater: '#5aa9dd',
  plSun: '#f7853a',
  plMoon: '#5ea8f0',
  plMercury: '#d062e6',
  plVenus: '#d9c94a',
  plMars: '#ef5a4c',
  plJupiter: '#f2817a',
  plSaturn: '#eba13c',
  plUranus: '#36c3df',
  plNeptune: '#957cff',
  plPluto: '#e2557f',
  plPoint: '#a7aecb',
  plEarth: '#5cc46a',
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
  // 'Astro Sans' / 'Astro Serif' are the bundled Noto faces (apps/web/src/fonts.css):
  // one family per role covering Latin with IAST, Devanagari and Gujarati.
  sans: "'Astro Sans', 'Noto Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "'Astro Serif', 'Noto Serif', Georgia, 'Times New Roman', serif",
  numeric: "ui-monospace, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, monospace",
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
export const RAIL_OPACITY = 0.88;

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
    // The solid action: gold fill, dark ink (bronze with white in light mode).
    '.as-solid {',
    '  background-color: var(--as-accent);',
    '  color: var(--as-on-accent);',
    '  transition: background-color 150ms ease-out, opacity 150ms ease-out;',
    '}',
    '.as-solid:hover:not(:disabled) {',
    '  background-color: color-mix(in srgb, var(--as-accent) 88%, var(--as-ink));',
    '}',
    '.as-solid:disabled { opacity: 0.5; cursor: not-allowed; }',
    // The chosen option of a segmented control: tinted, with a gold edge, so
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
