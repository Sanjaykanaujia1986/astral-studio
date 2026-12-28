/**
 * Chart wheel colour theme.
 *
 * Colours are resolved to LITERAL values in JavaScript rather than emitted as
 * CSS custom properties.
 *
 * The reason is portability. `var(--x, fallback)` resolves only inside a
 * browser with a live cascade; a standalone SVG rasteriser — the kind used for
 * PDF export, print output and server-side thumbnails — has no cascade and
 * renders every such value as black. Since this chart must survive being
 * printed at A3 and embedded in a report, the theme is plain data and the SVG
 * is self-contained.
 *
 * Retheming stays easy: pass a partial theme, or one of the presets.
 */
import type { AspectName, Element } from '@astro/engine';

export type AspectClass = 'hard' | 'soft' | 'neutral' | 'minor';

/**
 * Planet colour keys: the ten bodies, `point` for the nodes, Chiron and
 * Lilith, and `earth` for the Earth symbol at the centre of the wheel.
 */
export type PlanetColourKey =
  | 'sun' | 'moon' | 'mercury' | 'venus' | 'mars'
  | 'jupiter' | 'saturn' | 'uranus' | 'neptune' | 'pluto' | 'point' | 'earth';

const PLANET_KEYS = new Set<string>(['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'earth']);

/** The colour key for any body: itself for the ten planets and Earth, `point` otherwise. */
export function planetColourKey(body: string): PlanetColourKey {
  return (PLANET_KEYS.has(body) ? body : 'point') as PlanetColourKey;
}

export interface ChartTheme {
  readonly surface: string;
  readonly ink: string;
  readonly muted: string;
  readonly faint: string;
  readonly elements: Readonly<Record<Element, string>>;
  readonly aspects: Readonly<Record<AspectClass, string>>;
  /** Planet glyph colours, the same values as the `pl*` design tokens. */
  readonly planets: Readonly<Record<PlanetColourKey, string>>;
  /** Opacity of the element tint behind each zodiac sector. */
  readonly signTintOpacity: number;
}

const PLANETS_LIGHT: ChartTheme['planets'] = {
    sun: '#1c1a16', moon: '#1c1a16', mercury: '#1c1a16', venus: '#1c1a16', mars: '#1c1a16', jupiter: '#1c1a16',
    saturn: '#1c1a16', uranus: '#1c1a16', neptune: '#1c1a16', pluto: '#1c1a16', point: '#1c1a16', earth: '#1c1a16',
  };
const PLANETS_DARK: ChartTheme['planets'] = {
    sun: '#ede7db', moon: '#ede7db', mercury: '#ede7db', venus: '#ede7db', mars: '#ede7db', jupiter: '#ede7db',
    saturn: '#ede7db', uranus: '#ede7db', neptune: '#ede7db', pluto: '#ede7db', point: '#ede7db', earth: '#ede7db',
  };

/*
 * Almanac (0.104): an engraved plate. Ink rings and glyphs on the card's
 * ivory, no element tint, and two inks for the aspects: rust for the hard
 * ones, a warm grey for the soft, so the distinction a reader scans for is
 * still there without a rainbow. Matches the app tokens (theme/tokens.ts).
 */
export const LIGHT_THEME: ChartTheme = {
  surface: '#f4f0e7',
  ink: '#1c1a16',
  muted: '#625c52',
  faint: '#e2dbcd',
  elements: { fire: '#1c1a16', earth: '#1c1a16', air: '#1c1a16', water: '#1c1a16' },
  aspects: {
    hard: '#a4553c',
    soft: '#7d7668',
    neutral: '#1c1a16',
    minor: '#b9b1a2',
  },
  planets: PLANETS_LIGHT,
  signTintOpacity: 0,
};

/* The same plate in charcoal, matching the dark tokens. */
export const DARK_THEME: ChartTheme = {
  surface: '#1d1b17',
  ink: '#ede7db',
  muted: '#aaa294',
  faint: '#3a362f',
  elements: { fire: '#ede7db', earth: '#ede7db', air: '#ede7db', water: '#ede7db' },
  aspects: {
    hard: '#d98a6c',
    soft: '#9c9484',
    neutral: '#ede7db',
    minor: '#5e584c',
  },
  planets: PLANETS_DARK,
  signTintOpacity: 0,
};

/*
 * The light plate on the report's paper. Its surface IS the sheet colour
 * (pageCss reads it), so the wheel never sits in a square of another tone.
 */
export const PAPER_THEME: ChartTheme = { ...LIGHT_THEME, surface: '#faf7f1' };

/** Pure black on white, for laser printing and fax-grade reproduction. */
export const PRINT_THEME: ChartTheme = {
  surface: '#ffffff',
  ink: '#000000',
  muted: '#555555',
  // Lightened from #bbbbbb, where `muted` came out at 3.88:1. Raising the
  // wash rather than darkening the ink keeps the lagna mark a mark and not
  // a block of grey.
  faint: '#d0d0d0',
  elements: { fire: '#000000', earth: '#000000', air: '#000000', water: '#000000' },
  aspects: { hard: '#000000', soft: '#666666', neutral: '#333333', minor: '#999999' },
  planets: {
    sun: '#000000', moon: '#000000', mercury: '#000000', venus: '#000000', mars: '#000000', jupiter: '#000000',
    saturn: '#000000', uranus: '#000000', neptune: '#000000', pluto: '#000000', point: '#000000', earth: '#000000',
  },
  signTintOpacity: 0.06,
};

export function resolveTheme(theme?: Partial<ChartTheme>): ChartTheme {
  if (!theme) return LIGHT_THEME;
  return {
    ...LIGHT_THEME,
    ...theme,
    elements: { ...LIGHT_THEME.elements, ...theme.elements },
    aspects: { ...LIGHT_THEME.aspects, ...theme.aspects },
    planets: { ...LIGHT_THEME.planets, ...theme.planets },
  };
}

/**
 * How aspects are coloured: by the traditional hard/soft division, which is
 * the distinction a reader scans the wheel for.
 */
export const ASPECT_CLASSES: Readonly<Record<AspectName, AspectClass>> = {
  conjunction: 'neutral',
  opposition: 'hard',
  square: 'hard',
  trine: 'soft',
  sextile: 'soft',
  quincunx: 'minor',
  semisextile: 'minor',
  semisquare: 'minor',
  sesquiquadrate: 'minor',
  quintile: 'minor',
  biquintile: 'minor',
  decile: 'minor',
  novile: 'minor',
  septile: 'minor',
  tridecile: 'minor',
  quindecile: 'minor',
};
