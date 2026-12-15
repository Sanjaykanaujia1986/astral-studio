/**
 * The planets drawn as lines (0.66; shared since 0.71 by Planet degrees and the
 * price chart): their order, their colours in each theme, and when one moves
 * too fast between two points to be drawn as a line at all.
 */
export const PLANET_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu', 'uranus', 'neptune', 'pluto'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];
export const GRAHAS: readonly PlanetId[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];
export const SLOW: readonly PlanetId[] = ['jupiter', 'saturn', 'rahu', 'ketu', 'uranus', 'neptune', 'pluto'];

/**
 * Line colours by planet, never by rank: a planet keeps its colour whatever else is shown.
 * The first eight are the dataviz skill's validated categorical hues (light / dark steps), given
 * by tradition where one exists (Sun orange, Moon blue, Mercury green, Jupiter yellow). The last
 * four sit outside that set and so always carry a dotted or dashed line as well.
 */
export const LINE: Readonly<Record<PlanetId, { readonly light: string; readonly dark: string; readonly dash?: string }>> = {
  sun: { light: '#f47230', dark: '#e76624' },
  moon: { light: '#257de0', dark: '#338ced' },
  mercury: { light: '#008a17', dark: '#0aac23' },
  venus: { light: '#ee7fac', dark: '#e24d8b' },
  mars: { light: '#ec4647', dark: '#eb6263' },
  jupiter: { light: '#f2a600', dark: '#d28e05' },
  saturn: { light: '#6a4ce2', dark: '#9887ef' },
  uranus: { light: '#00b894', dark: '#00a888', dash: '7 4' },
  rahu: { light: '#5c677d', dark: '#a5b4c8', dash: '0.5 4.5' },
  ketu: { light: '#9c6644', dark: '#d0a17a', dash: '0.5 4.5' },
  neptune: { light: '#3b5bdb', dark: '#7b8cff', dash: '7 4' },
  pluto: { light: '#862e9c', dark: '#cc5de8', dash: '7 4' },
};

/** The most a planet moves in a day, about; used only to decide whether a range is too coarse to draw it. */
const MAX_SPEED: Readonly<Record<PlanetId, number>> = {
  sun: 1.02, moon: 15.4, mercury: 2.2, venus: 1.26, mars: 0.8, jupiter: 0.25, saturn: 0.13,
  uranus: 0.07, neptune: 0.04, pluto: 0.04, rahu: 0.3, ketu: 0.3,
};
export const MAX_STEP_DEGREES = 45;

/** Whether a planet moves too far between two samples to be drawn as a line. */
export const tooFast = (id: PlanetId, stepHours: number): boolean => MAX_SPEED[id] * (stepHours / 24) > MAX_STEP_DEGREES;

/** A label on the degrees scale: whole degrees, and nothing past 0° or 360°, where the scale only runs on into the margins. */
export function degreeLabel(v: number): string {
  return v < -0.5 || v > 360.5 ? '' : `${Math.round(v)}°`;
}

/** No colour at all: the segment after a point painted with it is not seen. */
export const HIDDEN = 'rgba(0,0,0,0)';

/**
 * A planet's points for a line series, cut where it passes 0°/360° (0.71).
 * The chart joins every point to the next and takes each segment's colour
 * from the point it starts at, so the point just before a jump of over 180°
 * is given no colour and the jump is not drawn. A gap point would not do:
 * the chart draws straight over it.
 */
export function degreeLineData<T>(times: readonly T[], lon: ArrayLike<number>): { time: T; value: number; color?: string }[] {
  return times.map((time, i) => (i + 1 < times.length && Math.abs(lon[i + 1]! - lon[i]!) > 180
    ? { time, value: lon[i]!, color: HIDDEN }
    : { time, value: lon[i]! }));
}
