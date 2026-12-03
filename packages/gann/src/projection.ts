/**
 * Planetary longitude projected onto a price axis.
 *
 * Both mappings take every factor as an input. Neither has a default, and
 * neither searches for the factor that best fits a series — that search is
 * what turns a drawing into a claim, and it belongs in `packages/research`
 * where it would come back with a p-value and a correction attached.
 *
 * docs/GANN_CONVENTIONS.md §5.
 */
import { norm360, type Degrees } from '@astro/engine';
import { DEGREES_PER_ROOT, ROOT_PER_TURN, valueAtAngle } from './angle.js';

export type ProjectionMethod = 'linear' | 'square';

export interface ZodiacContext {
  readonly kind: 'tropical' | 'sidereal';
  /** Present only when sidereal; the two differ by roughly 24°. */
  readonly ayanamsha?: string;
}

export interface LinearProjectionSettings {
  readonly method: 'linear';
  /** Price at the anchor longitude. */
  readonly basePrice: number;
  readonly baseLongitude: Degrees;
  /** Price units per degree of longitude. */
  readonly unitsPerDegree: number;
}

export interface SquareProjectionSettings {
  readonly method: 'square';
  readonly originValue: number;
  /** Which revolution of the square to read. Required; see the conventions. */
  readonly turns: number;
  /** Added to the root per turn. 2, one full turn of the square, unless the reader sets another. */
  readonly rootPerTurn?: number;
  /**
   * 0.65. Which way from the centre the square is read. `up` (the default)
   * adds the planet's degrees and the turns to the root, giving prices above
   * the centre; `down` takes both away, giving prices below it:
   * (√centre − longitude/180 − step × turns)².
   */
  readonly direction?: 'up' | 'down';
}

export type ProjectionSettings = LinearProjectionSettings | SquareProjectionSettings;

export interface ProjectedPrice {
  readonly body: string;
  readonly longitude: Degrees;
  readonly price: number;
  readonly method: ProjectionMethod;
  readonly zodiac: ZodiacContext;
  /** Human-checkable restatement of the arithmetic, shown in the UI. */
  readonly derivation: string;
}

/**
 * A number as a reader would write it.
 *
 * The derivation exists to be checked by hand, and real price feeds carry
 * float32 artifacts — a close of 1226.40 arrives as 1226.4000244140625 and
 * printed seventeen digits of it into a line of arithmetic whose result was
 * shown to two. Four decimals keeps anything a price can genuinely carry,
 * including forex, and drops the binary tail. The CALCULATION is untouched;
 * only the restatement of it is trimmed.
 */
function readable(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return String(Number(value.toFixed(4)));
}

export function projectLongitude(
  body: string,
  longitude: Degrees,
  settings: ProjectionSettings,
  zodiac: ZodiacContext,
): ProjectedPrice {
  const lon = norm360(longitude);

  if (settings.method === 'linear') {
    const delta = lon - settings.baseLongitude;
    const price = settings.basePrice + delta * settings.unitsPerDegree;
    return {
      body,
      longitude: lon,
      price,
      method: 'linear',
      zodiac,
      derivation:
        `${readable(settings.basePrice)} + (${lon.toFixed(4)}° − ${readable(settings.baseLongitude)}°)`
        + ` × ${readable(settings.unitsPerDegree)}`,
    };
  }

  const rootPerTurn = settings.rootPerTurn ?? ROOT_PER_TURN;
  if (settings.direction === 'down') {
    const price = valueBelow(lon, settings.turns, settings.originValue, rootPerTurn);
    return {
      body,
      longitude: lon,
      price,
      method: 'square',
      zodiac,
      derivation:
        `(√${readable(settings.originValue)} − ${lon.toFixed(4)}°/180°`
        + ` ${rootPerTurn < 0 ? '+' : '−'} ${readable(Math.abs(rootPerTurn))}×${settings.turns})²`,
    };
  }
  const price = valueAtAngle(lon, settings.turns, settings.originValue, rootPerTurn);
  return {
    body,
    longitude: lon,
    price,
    method: 'square',
    zodiac,
    derivation:
      `(√${readable(settings.originValue)} + ${lon.toFixed(4)}°/180°`
      + ` ${rootPerTurn < 0 ? '−' : '+'} ${readable(Math.abs(rootPerTurn))}×${settings.turns})²`,
  };
}

/** The root of a price read down the square (0.65); negative when it would pass below the centre of the square. */
function rootBelow(longitude: Degrees, turns: number, originValue: number, rootPerTurn: number): number {
  return Math.sqrt(originValue) - (norm360(longitude) / DEGREES_PER_ROOT + rootPerTurn * turns);
}

/** The price at a longitude read down the square from the centre value (0.65). */
export function valueBelow(longitude: Degrees, turns: number, originValue: number, rootPerTurn = ROOT_PER_TURN): number {
  if (originValue < 0) throw new RangeError('the centre of the square must be 0 or more');
  const root = rootBelow(longitude, turns, originValue, rootPerTurn);
  if (root < 0) throw new RangeError('that angle and turn count fall below the centre of the square');
  return root * root;
}

export interface BodyLongitude {
  readonly body: string;
  readonly longitude: Degrees;
}

export function projectAll(
  bodies: readonly BodyLongitude[],
  settings: ProjectionSettings,
  zodiac: ZodiacContext,
): readonly ProjectedPrice[] {
  return bodies.map((b) => projectLongitude(b.body, b.longitude, settings, zodiac));
}

/**
 * The turn whose price sits closest to a reference price.
 *
 * Offered as a NAVIGATION aid for the square method — without it a reader has
 * to guess which revolution is even on the chart — and returned separately
 * from `projectLongitude`, which still requires the turn to be chosen. Using
 * this to pick the turn and then presenting the result as a prediction is
 * fitting after the fact; the UI says so where it offers the button.
 */
export function nearestTurn(
  longitude: Degrees,
  referencePrice: number,
  originValue: number,
  maxTurns = 60,
  rootPerTurn = ROOT_PER_TURN,
  direction: 'up' | 'down' = 'up',
): number {
  let best = 0;
  let smallest = Infinity;
  for (let turns = 0; turns <= maxTurns; turns += 1) {
    // Reading ends where the root would pass below the centre.
    const down = direction === 'down';
    if (down ? rootBelow(longitude, turns, originValue, rootPerTurn) < 0
      : Math.sqrt(originValue) + norm360(longitude) / DEGREES_PER_ROOT + rootPerTurn * turns < 0) break;
    const value = down ? valueBelow(longitude, turns, originValue, rootPerTurn) : valueAtAngle(longitude, turns, originValue, rootPerTurn);
    const distance = Math.abs(value - referencePrice);
    if (distance < smallest) { smallest = distance; best = turns; }
  }
  return best;
}
