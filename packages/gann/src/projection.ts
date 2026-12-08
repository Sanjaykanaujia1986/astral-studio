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
import { ROOT_PER_TURN } from './angle.js';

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
  /**
   * What one turn of 360° adds to the root: 2, one full turn of the square,
   * unless the reader sets another. Since 0.77 it scales the planet's own part
   * of a turn as well as the whole turns, (√centre ± step × (longitude/360° +
   * turns))², so a new step changes every price, at turn 0 too. At 2 this is
   * the square's own (√centre ± longitude/180° ± 2 × turns)², as before.
   */
  readonly rootPerTurn?: number;
  /**
   * 0.65. Which way from the centre the square is read. `up` (the default)
   * adds the planet's degrees and the turns to the root, giving prices above
   * the centre; `down` takes both away, giving prices below it.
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
  const direction = settings.direction ?? 'up';
  const price = squareValue(lon, settings.turns, settings.originValue, rootPerTurn, direction);
  // The sign the reader sees: + up the square, − down it, flipped by a negative step.
  const adds = (direction === 'up') === (rootPerTurn >= 0);
  return {
    body,
    longitude: lon,
    price,
    method: 'square',
    zodiac,
    derivation:
      `(√${readable(settings.originValue)} ${adds ? '+' : '−'} ${readable(Math.abs(rootPerTurn))}`
      + `×(${lon.toFixed(4)}°/360° + ${settings.turns}))²`,
  };
}

/**
 * The root of a projected price: the centre's root moved by the step for each
 * whole turn and for the planet's part of a turn (0.77). Negative when it would
 * pass below the centre of the square.
 */
function squareRoot(longitude: Degrees, turns: number, originValue: number, rootPerTurn: number, direction: 'up' | 'down'): number {
  const move = rootPerTurn * (norm360(longitude) / 360 + turns);
  return Math.sqrt(originValue) + (direction === 'down' ? -move : move);
}

/** The price at a longitude on the given turn, read up or down the square from the centre value. */
export function squareValue(longitude: Degrees, turns: number, originValue: number, rootPerTurn = ROOT_PER_TURN, direction: 'up' | 'down' = 'up'): number {
  if (originValue < 0) throw new RangeError('the centre of the square must be 0 or more');
  const root = squareRoot(longitude, turns, originValue, rootPerTurn, direction);
  if (root < 0) throw new RangeError('that angle and turn count fall below the centre of the square');
  return root * root;
}

/** The price at a longitude read down the square from the centre value (0.65). */
export function valueBelow(longitude: Degrees, turns: number, originValue: number, rootPerTurn = ROOT_PER_TURN): number {
  return squareValue(longitude, turns, originValue, rootPerTurn, 'down');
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
    if (squareRoot(longitude, turns, originValue, rootPerTurn, direction) < 0) break;
    const value = squareValue(longitude, turns, originValue, rootPerTurn, direction);
    const distance = Math.abs(value - referencePrice);
    if (distance < smallest) { smallest = distance; best = turns; }
  }
  return best;
}
