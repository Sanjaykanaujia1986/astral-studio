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
  /** The start price, whose root the degrees and turns are added to or taken from (0.84: no longer the drawn square's centre). */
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
   * 0.65. Which way from the start price the square is read. `up` (the default)
   * adds the planet's degrees and the turns to the root, giving prices above
   * it; `down` gives prices below it on the SAME degree (0.84): the first value
   * at or below the start on that degree is turn 0, each turn one step lower,
   * (√start − step × (turns + (360° − longitude)/360°))². Before 0.84 `down`
   * took the degrees away as well, which read 90° at 270° and 232° at 128°.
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
    /*
     * Degrees travelled forward from the base longitude, 0° to 360° (0.83). Before, a planet that had
     * passed 0° Aries since the base (base 300°, planet 10°) counted 290° backwards instead of 70°
     * forwards. With the base at 0° nothing changes.
     */
    const base = norm360(settings.baseLongitude);
    const passedZero = lon < base;
    const delta = lon - base + (passedZero ? 360 : 0);
    const price = settings.basePrice + delta * settings.unitsPerDegree;
    return {
      body,
      longitude: lon,
      price,
      method: 'linear',
      zodiac,
      derivation:
        `${readable(settings.basePrice)} + (${lon.toFixed(4)}°${passedZero ? ' + 360°' : ''} − ${readable(base)}°)`
        + ` × ${readable(settings.unitsPerDegree)}`,
    };
  }

  const rootPerTurn = settings.rootPerTurn ?? ROOT_PER_TURN;
  const direction = settings.direction ?? 'up';
  const price = squareValue(lon, settings.turns, settings.originValue, rootPerTurn, direction);
  return {
    body,
    longitude: lon,
    price,
    method: 'square',
    zodiac,
    derivation: squareDerivation(lon, settings.turns, settings.originValue, rootPerTurn, direction),
  };
}

/**
 * The root of a projected price: the centre's root moved by the step for each
 * whole turn and for the planet's part of a turn (0.77). Negative when it would
 * pass below the centre of the square.
 */
function squareRoot(longitude: Degrees, turns: number, originValue: number, rootPerTurn: number, direction: 'up' | 'down'): number {
  // A negative step reads the other way; the size of a step is its magnitude.
  const down = (direction === 'down') !== (rootPerTurn < 0);
  const step = Math.abs(rootPerTurn);
  const part = norm360(longitude) / 360;
  // Down keeps the planet's degree (0.84): what is left of the turn below, not the degrees themselves.
  const move = down ? step * (turns + (part === 0 ? 0 : 1 - part)) : step * (part + turns);
  return Math.sqrt(originValue) + (down ? -move : move);
}

/** The arithmetic of a square-method price, as the reader checks it by hand (0.84: one place for it). */
export function squareDerivation(longitude: Degrees, turns: number, originValue: number, rootPerTurn = ROOT_PER_TURN, direction: 'up' | 'down' = 'up'): string {
  const down = (direction === 'down') !== (rootPerTurn < 0);
  const step = readable(Math.abs(rootPerTurn));
  const lon = norm360(longitude).toFixed(4);
  if (!down) return `(√${readable(originValue)} + ${step}×(${lon}°/360° + ${turns}))²`;
  if (norm360(longitude) === 0) return `(√${readable(originValue)} − ${step}×${turns})²`;
  return `(√${readable(originValue)} − ${step}×(${turns} + (360° − ${lon}°)/360°))²`;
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
 * One body's turn nearest a price, and how far its price there is from it; null when no turn has a price.
 *
 * The root moves by the same amount every turn, so the price is a square of a straight line in the
 * turn number: the nearest turn is one of the two either side of where the root equals √price, kept
 * within the turns that have a price at all. Worked out, not searched: until 0.82 the search stopped
 * at 60 turns, so with a centre of 1 every index price above about 14,900 jumped to turn 60.
 */
function closestTurn(
  longitude: Degrees, referencePrice: number, originValue: number, maxTurns: number, rootPerTurn: number, direction: 'up' | 'down',
): { turn: number; distance: number } | null {
  const a = squareRoot(longitude, 0, originValue, rootPerTurn, direction);
  const b = squareRoot(longitude, 1, originValue, rootPerTurn, direction) - a;
  // The turns with a price: the root must not be below the centre.
  let lo = 0; let hi = Math.max(0, Math.floor(maxTurns));
  if (b > 0) { if (a < 0) lo = Math.ceil(-a / b - 1e-9); }
  else if (b < 0) { if (a < 0) return null; hi = Math.min(hi, Math.floor(a / -b + 1e-9)); }
  else if (a < 0) return null; else hi = 0;
  if (lo > hi) return null;
  const at = b === 0 ? lo : (Math.sqrt(Math.max(referencePrice, 0)) - a) / b;
  const candidates = [...new Set([lo, hi, Math.floor(at), Math.ceil(at)]
    .map((n) => Math.min(hi, Math.max(lo, n)))
    .filter(Number.isFinite))].sort((x, y) => x - y);
  let best: { turn: number; distance: number } | null = null;
  for (const turn of candidates) {
    const root = squareRoot(longitude, turn, originValue, rootPerTurn, direction);
    if (root < 0) continue;
    const distance = Math.abs(root * root - referencePrice);
    if (best === null || distance < best.distance) best = { turn, distance };
  }
  return best;
}

/**
 * The turn whose price sits closest to a reference price.
 *
 * Offered as a NAVIGATION aid for the square method — without it a reader has
 * to guess which revolution is even on the chart — and returned separately
 * from `projectLongitude`, which still requires the turn to be chosen. Using
 * this to pick the turn and then presenting the result as a prediction is
 * fitting after the fact; the UI says so where it offers the button.
 * Any number of turns since 0.82 (`maxTurns` only limits it when given).
 */
export function nearestTurn(
  longitude: Degrees,
  referencePrice: number,
  originValue: number,
  maxTurns = Infinity,
  rootPerTurn = ROOT_PER_TURN,
  direction: 'up' | 'down' = 'up',
): number {
  return closestTurn(longitude, referencePrice, originValue, maxTurns, rootPerTurn, direction)?.turn ?? 0;
}

/**
 * The one turn, shared by every body, on which some body's price comes closest to the reference price
 * (0.82; before, only the first body, the Sun, was looked at). Ties go to the lower turn.
 */
export function nearestTurnOfAny(
  longitudes: readonly Degrees[],
  referencePrice: number,
  originValue: number,
  rootPerTurn = ROOT_PER_TURN,
  direction: 'up' | 'down' = 'up',
): number {
  let best: { turn: number; distance: number } | null = null;
  for (const longitude of longitudes) {
    const c = closestTurn(longitude, referencePrice, originValue, Infinity, rootPerTurn, direction);
    if (c && (best === null || c.distance < best.distance || (c.distance === best.distance && c.turn < best.turn))) best = c;
  }
  return best?.turn ?? 0;
}

/** The whole 360s below a price, and each body's longitude either side of it (0.106). */
export interface CycleBand {
  /** start ÷ 360, before the decimals are dropped. */
  readonly ratio: number;
  /** The ratio with its decimals dropped. */
  readonly whole: number;
  /** whole × 360. */
  readonly base: number;
}

/**
 * start ÷ 360, decimals dropped, × 360: the last full circle of 360 at or
 * below the price. A body's upper limit is base + longitude, its lower limit
 * base − longitude.
 */
export function cycleBand(startPrice: number): CycleBand {
  if (!Number.isFinite(startPrice) || startPrice < 0) throw new RangeError('start price must be 0 or more');
  const ratio = startPrice / 360;
  const whole = Math.trunc(ratio);
  return { ratio, whole, base: whole * 360 };
}
