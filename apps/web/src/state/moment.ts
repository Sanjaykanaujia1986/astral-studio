/**
 * The calculation moment: one date, time, place and node (mean or true Rāhu),
 * shared by Gann Lab and Financial astrology (0.50).
 *
 * Before it, each tab chose for itself: Gann Lab read whichever chart was open
 * in Chart Studio, the signal study sampled at 00:00 UTC, the Venus study at
 * the exchange's close, the vedha at its own clock time. None took a place.
 * Now every one of them reads this store and nothing else, so two tabs can
 * never describe two different skies.
 *
 * - The single-moment results use the instant itself.
 * - A study over many days uses the same clock time at the same place on each
 *   of its days (`momentJdOn`).
 *
 * Until the reader changes something nothing is stored, and the date is today
 * at the default place. After that their moment survives a reload.
 */
import { create } from 'zustand';
import {
  calculateNatalChart, resolveCivilTime,
  type BirthData, type EphemerisProvider, type HouseSystem, type NatalChart, type NodeType, type ZodiacMode,
} from '@astro/engine';

export interface CalcSettingsValue {
  readonly zodiac: ZodiacMode;
  readonly nodeType: NodeType;
  readonly houseSystem: HouseSystem;
}

export interface MomentPlace {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
  /** IANA zone: the clock the time is read on. */
  readonly timezone: string;
}

export interface CalcMoment {
  /** `YYYY-MM-DD`, local to the place. */
  readonly date: string;
  /** `HH:MM`, local to the place. */
  readonly time: string;
  readonly place: MomentPlace;
  readonly settings: CalcSettingsValue;
}

export const DEFAULT_SIDEREAL: CalcSettingsValue = { zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' }, nodeType: 'mean', houseSystem: 'wholeSign' };
export const MUMBAI_PLACE: MomentPlace = { label: 'Mumbai, Maharashtra, India', latitude: 18.9388, longitude: 72.8354, timezone: 'Asia/Kolkata' };

const KEY = 'astro.calc.moment';
/** The years the bundled ephemeris files cover well, and a guard against a half-typed year such as 0020. */
const MIN_YEAR = 1800;
const MAX_YEAR = 2399;

/** Date and clock time now at a zone. */
export function nowIn(timezone: string, at: Date = new Date()): { date: string; time: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const year = Number(date.slice(0, 4));
  if (year < MIN_YEAR || year > MAX_YEAR) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  // Date.parse rolls 30 February over; the round trip refuses it.
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}
export const validTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

function validZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.trim() === '') return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
}

function validSettings(s: unknown): s is CalcSettingsValue {
  if (typeof s !== 'object' || s === null) return false;
  const v = s as Partial<CalcSettingsValue>;
  return (v.nodeType === 'mean' || v.nodeType === 'true') && typeof v.houseSystem === 'string'
    && typeof v.zodiac === 'object' && v.zodiac !== null && (v.zodiac.kind === 'tropical' || v.zodiac.kind === 'sidereal');
}

/** A stored or saved moment, or null: validated, never trusted. */
export function asMoment(x: unknown): CalcMoment | null {
  if (typeof x !== 'object' || x === null) return null;
  const m = x as Partial<CalcMoment>;
  if (typeof m.date !== 'string' || !validDate(m.date) || typeof m.time !== 'string' || !validTime(m.time)) return null;
  const p = m.place as Partial<MomentPlace> | undefined;
  if (!p || typeof p.label !== 'string' || !validZone(p.timezone)) return null;
  if (typeof p.latitude !== 'number' || !(Math.abs(p.latitude) <= 90) || typeof p.longitude !== 'number' || !(Math.abs(p.longitude) <= 180)) return null;
  if (!validSettings(m.settings)) return null;
  return {
    date: m.date, time: m.time, settings: m.settings,
    place: { label: p.label, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone },
  };
}

/** Today at 10:00 in Mumbai: the clock time the daily vedha used before 0.50. */
export function defaultMoment(): CalcMoment {
  return { date: nowIn(MUMBAI_PLACE.timezone).date, time: '10:00', place: MUMBAI_PLACE, settings: DEFAULT_SIDEREAL };
}

function load(): CalcMoment | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? asMoment(JSON.parse(raw)) : null;
  } catch { return null; }
}

interface MomentState {
  readonly moment: CalcMoment;
  /** Replace part of the moment. A patch that would make it invalid is ignored. */
  update: (patch: Partial<CalcMoment>) => void;
  /** Now, on the place's clock. */
  setNow: () => void;
  /** Back to the default moment, forgetting the stored one (sign-out, 0.102). */
  reset: () => void;
}

export const useMoment = create<MomentState>((set, get) => ({
  moment: load() ?? defaultMoment(),
  update(patch) {
    const next = asMoment({ ...get().moment, ...patch });
    if (!next) return;
    set({ moment: next });
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(next)); } catch { /* it still works; it will not outlive the tab */ }
  },
  setNow() { get().update(nowIn(get().moment.place.timezone)); },
  reset() {
    try { globalThis.localStorage?.removeItem(KEY); } catch { /* already gone */ }
    set({ moment: defaultMoment() });
  },
}));

/** The UT Julian Day of the moment's clock time, at its place, on another date. */
export function momentJdOn(m: Pick<CalcMoment, 'time' | 'place'>, date: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [hh, mm] = m.time.split(':').map(Number);
  return resolveCivilTime({ year: y!, month: mo!, day: d! }, { hour: hh!, minute: mm!, second: 0 }, m.place.timezone, { onNonexistent: 'shift-forward' }).jdUT;
}
export const momentJd = (m: CalcMoment): number => momentJdOn(m, m.date);

/** The sky at the moment: every body, the chosen node, and the place's angles. */
export function momentChart(provider: EphemerisProvider, m: CalcMoment): NatalChart {
  const [year, month, day] = m.date.split('-').map(Number);
  const [hour, minute] = m.time.split(':').map(Number);
  const birth: BirthData = {
    date: { year: year!, month: month!, day: day! }, time: { hour: hour!, minute: minute!, second: 0 },
    zone: { kind: 'iana', zone: m.place.timezone },
    place: { latitude: m.place.latitude, longitude: m.place.longitude, label: m.place.label },
  };
  return calculateNatalChart(provider, birth, { settings: { ...m.settings }, resolve: { onNonexistent: 'shift-forward' } });
}

/** The calendar date an instant falls on, on the place's own clock. */
export function localDateOf(utcIso: string, timezone: string): string {
  return nowIn(timezone, new Date(utcIso)).date;
}
