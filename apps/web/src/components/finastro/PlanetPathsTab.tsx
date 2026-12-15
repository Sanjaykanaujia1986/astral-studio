/**
 * Planet degrees over time (0.66): each planet's longitude, 0° to 360°, as a
 * line across the dates the reader chooses, one colour per planet.
 *
 * - The sky follows the Calculation moment: its zodiac, its Rahu/Ketu and its
 *   clock time at its place. A sample is taken every step from the From date's
 *   clock time to the To date's.
 * - About 1,200 samples a line whatever the range, so a long range has a long
 *   step. A planet that would move more than 45° between two samples is not
 *   drawn (joining such points would invent its path), and the page says so.
 * - A line reaching 360° goes on from 0°, cut where it crosses rather than
 *   joined across the plot; a line running downward is retrograde.
 * - Colour is never the only cue (dataviz rules): the eight validated chart
 *   hues go to the Sun to Uranus, the four further planets have their own
 *   colours AND a dotted or dashed line, every line is named at its end, and
 *   the hover readout, the table and the export give every value in text.
 */
import { useEffect, useId, useMemo, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { NODE_BODIES, type Body } from '@astro/engine';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { usePageMode } from '../../lib/chart-theme.js';
import type { Sheet } from '../../lib/exporter.js';
import { momentJd, momentJdOn, useMoment, validDate, type CalcMoment, type MomentPlace } from '../../state/moment.js';
import { useSticky, isBool, isDate } from '../../state/sticky.js';
import { useChartLink, type ChartView } from '../../state/chartLink.js';
import { useJy } from '../vedic/shared.js';
import { ExportBar, FIELD, BUTTON, TH, TD, CARD, daysBefore, msOfJd } from './shared.js';
import { GRAHAS, LINE, PLANET_IDS, SLOW, tooFast, type PlanetId } from './planetLines.js';

export { LINE, PLANET_IDS, tooFast, type PlanetId };

const TARGET_SAMPLES = 1200;
const STEP_HOURS = [1, 2, 3, 4, 6, 8, 12, 24, 48, 72, 96, 120, 168, 240, 336, 480, 720] as const;

/** The sampling step in hours for a span: the smallest that keeps a line near 1,200 points. */
export function stepHoursFor(spanDays: number): number {
  const hours = spanDays * 24;
  return STEP_HOURS.find((h) => hours / h <= TARGET_SAMPLES) ?? Math.ceil(hours / TARGET_SAMPLES / 24) * 24;
}


/**
 * One line as SVG path data. A step across 0°/360° is cut at the edge it crosses, where the
 * line is interpolated to meet it, and goes on from the other edge.
 */
export function linePath(lons: ArrayLike<number>, x: (i: number) => number, y: (deg: number) => number): string {
  const r = (v: number): string => (Math.round(v * 10) / 10).toString();
  let d = '';
  for (let i = 0; i < lons.length; i++) {
    const l = lons[i]!;
    if (i === 0) { d += `M${r(x(0))},${r(y(l))}`; continue; }
    const p = lons[i - 1]!;
    const delta = l - p;
    if (delta < -180) {
      // Forward through 360°.
      const xm = x(i - 1) + (x(i) - x(i - 1)) * ((360 - p) / (l + 360 - p));
      d += `L${r(xm)},${r(y(360))}M${r(xm)},${r(y(0))}L${r(x(i))},${r(y(l))}`;
    } else if (delta > 180) {
      // Backward (retrograde) through 0°.
      const xm = x(i - 1) + (x(i) - x(i - 1)) * (p / (p + 360 - l));
      d += `L${r(xm)},${r(y(0))}M${r(xm)},${r(y(360))}L${r(x(i))},${r(y(l))}`;
    } else {
      d += `L${r(x(i))},${r(y(l))}`;
    }
  }
  return d;
}

interface Paths {
  readonly key: string;
  readonly jds: Float64Array;
  readonly lon: Readonly<Record<PlanetId, Float64Array>>;
  readonly speed: Readonly<Record<PlanetId, Float64Array>>;
  readonly stepHours: number;
}

/** A Julian day as a time to the whole minute: a sample built by adding steps is a hair off the minute, and must not read 01:59 for 02:00. */
const msAt = (jd: number): number => Math.round(msOfJd(jd) / 60_000) * 60_000;
/** A local calendar date (YYYY-MM-DD) for a Julian day at a time zone. */
function dateIn(jd: number, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(msAt(jd)));
}
/** `YYYY-MM-DD HH:MM` on the place's clock, for the export. */
function stampIn(jd: number, zone: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(msAt(jd))).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

type TickKind = 'hour' | 'day' | 'month' | 'year';
/** Time-axis ticks on the place's calendar: at most about eight, on round hours, days, months or years. */
export function timeTicks(fromJd: number, toJd: number, place: Pick<MomentPlace, 'timezone' | 'label' | 'latitude' | 'longitude'>): { readonly jd: number; readonly kind: TickKind }[] {
  const span = toJd - fromJd;
  const zone = place.timezone;
  const start = dateIn(fromJd, zone);
  const midnight = (date: string): number => momentJdOn({ time: '00:00', place: place as MomentPlace }, date);
  const out: { jd: number; kind: TickKind }[] = [];
  const keep = (jd: number, kind: TickKind): void => { if (jd >= fromJd - 1e-9 && jd <= toJd + 1e-9) out.push({ jd, kind }); };
  if (span <= 3) {
    const h = [3, 6, 12].find((x) => (span * 24) / x <= 8) ?? 12;
    const base = midnight(start);
    for (let k = 0; base + (k * h) / 24 <= toJd + 1e-9 && k < 100; k++) keep(base + (k * h) / 24, 'hour');
  } else if (span <= 120) {
    const step = [1, 2, 7, 14].find((x) => span / x <= 8) ?? 14;
    for (let k = 0; k * step <= span + 1 && k < 100; k++) keep(midnight(addDays(start, k * step)), 'day');
  } else {
    const months = [1, 2, 3, 6, 12, 24, 60, 120, 240, 600].find((m) => span / 30.44 / m <= 8) ?? 600;
    const [y0, m0] = start.split('-').map(Number);
    let index = y0! * 12 + (m0! - 1);
    index += (months - (index % months)) % months;
    for (let k = 0; k < 100; k++, index += months) {
      const y = Math.floor(index / 12); const m = (index % 12) + 1;
      const jd = midnight(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`);
      if (jd > toJd + 1e-9) break;
      keep(jd, months >= 12 ? 'year' : 'month');
    }
  }
  return out;
}

const PRESETS = [['1d', 0], ['1w', 3], ['1m', 15], ['6m', 91], ['1y', 183], ['5y', 913], ['20y', 3652]] as const;

/** The step between points (0.68): chosen to suit the range, or fixed, down to five minutes. */
export const STEPS = ['auto', '5m', '15m', '1h', '1d'] as const;
export type StepChoice = (typeof STEPS)[number];
const FIXED_HOURS: Readonly<Record<Exclude<StepChoice, 'auto'>, number>> = { '5m': 5 / 60, '15m': 15 / 60, '1h': 1, '1d': 24 };
/** The most points one line may have: 5-minute points for about 41 days. */
export const MAX_POINTS = 12_000;

/**
 * Where the points fall (0.68). Points a day or more apart are taken at the
 * calculation moment's clock time on each date from From to To. Points closer
 * than a day fill whole days on the place's clock, 00:00 on From to 24:00 on
 * To, so five-minute points land on 09:15, 09:20 and so on; From and To may
 * then be the same date.
 */
export function rangeFor(moment: Pick<CalcMoment, 'time' | 'place'>, from: string, to: string, step: StepChoice): {
  readonly ok: boolean; readonly fromJd: number; readonly toJd: number; readonly stepHours: number; readonly subDay: boolean; readonly points: number;
} {
  const datesOk = validDate(from) && validDate(to) && from <= to;
  const days = datesOk ? Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) : 0;
  const stepHours = step === 'auto' ? stepHoursFor(Math.max(1, days)) : FIXED_HOURS[step];
  const subDay = stepHours < 24;
  const ok = datesOk && (subDay || from < to);
  if (!ok) return { ok, fromJd: 0, toJd: 0, stepHours, subDay, points: 0 };
  const midnight = { time: '00:00', place: moment.place };
  const fromJd = subDay ? momentJdOn(midnight, from) : momentJdOn(moment, from);
  const toJd = subDay ? momentJdOn(midnight, addDays(to, 1)) : momentJdOn(moment, to);
  // Points a day or more apart are counted in dates, not hours (0.89), so a change of clocks moves none of them.
  const points = subDay ? Math.floor((toJd - fromJd) / (stepHours / 24) + 1e-9) + 1 : Math.floor(days / (stepHours / 24) + 1e-9) + 1;
  return { ok, fromJd, toJd, stepHours, subDay, points };
}

/**
 * Each point's instant (0.89). Points closer than a day are a fixed number of
 * minutes apart. Points a day or more apart are taken at the clock time on
 * each date, as the note says: they used to be whole 24 hours apart, so where
 * clocks change they slipped an hour (London at 10:00 read 11:00 from 29 March
 * to 25 October 2026), and the last could fall an hour after To.
 */
export function sampleJds(moment: Pick<CalcMoment, 'time' | 'place'>, from: string, range: ReturnType<typeof rangeFor>): Float64Array {
  const jds = new Float64Array(range.ok ? range.points : 0);
  const stepDays = range.stepHours / 24;
  for (let i = 0; i < jds.length; i++) {
    jds[i] = range.subDay ? range.fromJd + i * stepDays : momentJdOn(moment, addDays(from, Math.round(i * stepDays)));
  }
  return jds;
}

/** Bins of a tenth of a degree, for finding the part of the circle no planet shown passes through. */
const BINS = 3600;
/** A fitted scale wider than this is not worth it: the whole circle is shown. */
const FIT_MAX = 300;

/**
 * The degree window that holds every line given (0.89), for a scale fitted to
 * the planets shown: the circle less its largest stretch no line passes
 * through, including between points, with a little room either side. Null
 * when the lines fill so much of the circle that 0° to 360° is as good.
 */
export function fitWindow(lines: readonly ArrayLike<number>[]): { lo: number; span: number } | null {
  if (lines.length === 0 || lines.every((l) => l.length === 0)) return null;
  const used = new Uint8Array(BINS);
  const mark = (deg: number): void => { used[Math.floor((((deg % 360) + 360) % 360) * (BINS / 360)) % BINS] = 1; };
  for (const l of lines) {
    for (let i = 0; i < l.length; i++) {
      mark(l[i]!);
      if (i === 0) continue;
      // The short way from the last point, a bin at a time.
      const delta = ((((l[i]! - l[i - 1]!) % 360) + 540) % 360) - 180;
      const steps = Math.floor(Math.abs(delta) * (BINS / 360));
      for (let k = 1; k <= steps; k++) mark(l[i - 1]! + (delta * k) / (steps + 1));
    }
  }
  // The longest run of empty bins, round the circle.
  let best = 0; let bestEnd = 0; let run = 0;
  for (let k = 0; k < 2 * BINS; k++) {
    if (used[k % BINS]) run = 0; else { run += 1; if (run > best && run <= BINS) { best = run; bestEnd = k % BINS; } }
  }
  if (best >= BINS) return null;
  const occupied = 360 - (best * 360) / BINS;
  const pad = Math.max(0.5, occupied * 0.06);
  const span = Math.max(2, occupied + 2 * pad);
  if (span > FIT_MAX) return null;
  const lo = (((((bestEnd + 1) * 360) / BINS - pad) % 360) + 360) % 360;
  return { lo, span };
}

/** Round degrees for a fitted scale: about six to ten of them, at most 30° apart, always on a sign's start. */
export function degreeTicks(lo: number, span: number): number[] {
  const step = [0.5, 1, 2, 5, 10, 15, 30].find((x) => span / x <= 10) ?? 30;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= lo + span + 1e-9 && out.length < 40; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** The index of the point nearest an instant, the points in time order. */
export function nearestIndex(jds: ArrayLike<number>, jd: number): number {
  let a = 0; let b = jds.length - 1;
  if (b < 0) return 0;
  while (b - a > 1) { const m = (a + b) >> 1; if (jds[m]! <= jd) a = m; else b = m; }
  return Math.abs(jds[a]! - jd) <= Math.abs(jds[b]! - jd) ? a : b;
}

/** The exchange's clock the Price chart reads its candles on (0.89): NSE and BSE, India Standard Time. */
export const EXCHANGE_ZONE = 'Asia/Kolkata';
/** The close, when the Price chart reads a day's (or a week's or a month's last day's) planets. */
export const EXCHANGE_CLOSE = '15:30';
/**
 * The clock this chart samples on while it follows the Price chart (0.89): the
 * close on the exchange's clock, so a date here is the same instant as that
 * date's candle there. It used to use the Calculation moment's time and place:
 * at 10:00 the Moon stood 3.0° (up to 3.5°) from where it was at the 15:30 close
 * in 2026, and a place outside India started each day at its own midnight.
 */
export function exchangeClock(moment: Pick<CalcMoment, 'place'>): Pick<CalcMoment, 'time' | 'place'> {
  return { time: EXCHANGE_CLOSE, place: { ...moment.place, timezone: EXCHANGE_ZONE } };
}

/**
 * Also shown in Gann Lab under the planetary projection (0.67), where its heading takes that page's style.
 * Both share the calculation moment and the remembered planets and dates.
 */
/** The finest step each candle size allows, then coarser ones should the finest pass the point cap (0.74). */
const FOLLOW_STEPS: Readonly<Record<ChartView['tf'], readonly StepChoice[]>> = {
  '5m': ['5m', '15m', '1h', '1d', 'auto'], '15m': ['15m', '1h', '1d', 'auto'], '1h': ['1h', '1d', 'auto'],
  '1D': ['1d', 'auto'], '1W': ['auto'], '1M': ['auto'],
};

/**
 * What the chart draws when it follows the Price chart (0.74): the days in
 * view there, at the step of its candles, or the next coarser step that keeps
 * a line within the point cap.
 */
export function followRange(moment: Pick<CalcMoment, 'time' | 'place'>, view: ChartView): { from: string; to: string; step: StepChoice } {
  const step = FOLLOW_STEPS[view.tf].find((s) => {
    const r = rangeFor(moment, view.from, view.to, s);
    return r.ok && r.points <= MAX_POINTS;
  }) ?? 'auto';
  return { from: view.from, to: view.to, step };
}

export function PlanetPathsTab({ headingClass = 'font-semibold', linkable = true }: { readonly headingClass?: string; readonly linkable?: boolean } = {}): JSX.Element {
  const { t, n, d } = useTranslator();
  const uid = useId();
  const ids = { h: `${uid}h`, range: `${uid}range`, planets: `${uid}planets`, chart: `${uid}chart` };
  const { gn, gshort, rshort, signDms } = useJy();
  const moment = useMoment((s) => s.moment);
  const mode = usePageMode();

  // What was last entered here is kept in this browser (0.63).
  const [ownFrom, setOwnFrom] = useSticky('planets.from', () => daysBefore(moment.date, 183), isDate);
  const [ownTo, setOwnTo] = useSticky('planets.to', () => addDays(moment.date, 183), isDate);
  const [shown, setShown] = useSticky<readonly PlanetId[]>('planets.shown', PLANET_IDS,
    (v) => Array.isArray(v) && v.every((x) => (PLANET_IDS as readonly unknown[]).includes(x)));
  const [focus, setFocus] = useState<PlanetId | null>(null);

  const [ownStep, setOwnStep] = useSticky<StepChoice>('planets.step', 'auto', (v) => (STEPS as readonly unknown[]).includes(v));

  // Following the Price chart (0.74): its days in view, until a date, step or range is chosen here.
  const view = useChartLink((s) => s.view);
  const [follow, setFollow] = useSticky('planets.follow', true, isBool);
  // The degree scale fitted to the planets shown (0.89), so slow planets' turns can be seen over a short range.
  const [fit, setFit] = useSticky('planets.fit', false, isBool);
  const linked = linkable && follow && view ? followRange(exchangeClock(moment), view) : null;
  // The clock the points are taken on: the exchange's while following the Price chart, else the Calculation moment's.
  const clock = linked ? exchangeClock(moment) : moment;
  const from = linked?.from ?? ownFrom;
  const to = linked?.to ?? ownTo;
  const step = linked?.step ?? ownStep;
  /** Stops following, starting from what is on screen now. */
  const unfollow = (): void => {
    if (linked) { setOwnFrom(linked.from); setOwnTo(linked.to); setOwnStep(linked.step); }
    if (follow) setFollow(false);
  };
  const setFrom = (v: string): void => { unfollow(); setOwnFrom(v); };
  const setTo = (v: string): void => { unfollow(); setOwnTo(v); };
  const setStep = (v: StepChoice): void => { unfollow(); setOwnStep(v); };

  const name = (id: PlanetId): string => (id === 'rahu' || id === 'ketu' ? gn(id) : t(`body.${id}` as MessageKey));
  const range = rangeFor(clock, from, to, step);
  const zone = clock.place.timezone;
  const { fromJd, toJd, stepHours, subDay } = range;
  const tooMany = range.ok && range.points > MAX_POINTS;
  // Below, "rangeOk" means there is something to work out.
  const rangeOk = range.ok && !tooMany;
  const key = JSON.stringify([fromJd, toJd, stepHours, moment.settings.zodiac, moment.settings.nodeType]);

  // The plot's width follows its container; nothing is drawn while the tab is hidden (width 0).
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const measure = (): void => setWidth(el.clientWidth);
    measure();
    // Without ResizeObserver (an old browser, a test page) the window's size is followed instead.
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The positions, worked out in slices so the page stays responsive.
  const [paths, setPaths] = useState<Paths | null>(null);
  const [failed, setFailed] = useState(false);
  // Worked out only once the chart has room on screen (0.67): not in a hidden tab, and not on a page that never shows it.
  const onScreen = width > 0;
  const done = useRef('');
  useEffect(() => {
    if (!rangeOk || !onScreen || done.current === key) return undefined;
    let live = true;
    setFailed(false);
    void (async () => {
      try {
        const provider = await getProvider();
        const [north, south] = NODE_BODIES[moment.settings.nodeType];
        const bodies: Body[] = PLANET_IDS.map((id) => (id === 'rahu' ? north : id === 'ketu' ? south : id));
        const jds = sampleJds(clock, from, range);
        const count = jds.length;
        const lon = Object.fromEntries(PLANET_IDS.map((id) => [id, new Float64Array(count)])) as Record<PlanetId, Float64Array>;
        const speed = Object.fromEntries(PLANET_IDS.map((id) => [id, new Float64Array(count)])) as Record<PlanetId, Float64Array>;
        for (let i = 0; i < count; i++) {
          const jd = jds[i]!;
          const pos = provider.calcMany(jd, bodies, { zodiac: moment.settings.zodiac });
          PLANET_IDS.forEach((id, k) => { lon[id][i] = pos[k]!.longitude; speed[id][i] = pos[k]!.longitudeSpeed; });
          if (i % 200 === 199) { await new Promise((r) => setTimeout(r, 0)); if (!live) return; }
        }
        if (live) { done.current = key; setPaths({ key, jds, lon, speed, stepHours }); }
      } catch (cause) {
        console.error('planet paths failed', cause);
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, [key, onScreen]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = paths?.key === key ? paths : null;


  const fitted = useMemo(() => (!data || !fit ? null
    : fitWindow(PLANET_IDS.filter((id) => shown.includes(id) && !tooFast(id, data.stepHours)).map((id) => data.lon[id]))),
  [data, fit, shown]);
  const narrow = width < 520;
  const H = narrow ? 320 : 440;
  const M = { left: fit ? (narrow ? 50 : 60) : (narrow ? 36 : 44), right: narrow ? 34 : 44, top: 10, bottom: 26 };
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const count = data?.jds.length ?? 0;
  const xOfJd = (jd: number): number => M.left + ((jd - fromJd) / (toJd - fromJd)) * plotW;
  // Each point where its instant falls (0.89): a day's points are not all 24 hours apart where clocks change.
  const x = (i: number): number => (data ? xOfJd(data.jds[i]!) : M.left);
  /*
   * The degree scale (0.89): 0° to 360°, or fitted to the planets shown. A fitted window starts at `lo` and
   * spans `span` degrees; a longitude is placed by how far past `lo` it is, the short way round.
   */
  const win = fit && fitted ? fitted : { lo: 0, span: 360 };
  const inWin = (lon: number): number => (win.span >= 360 ? lon : (((lon - win.lo) % 360) + 360) % 360);
  const y = (deg: number): number => M.top + plotH * (1 - deg / win.span);
  const yLon = (lon: number): number => y(inWin(lon));
  const color = (id: PlanetId): string => LINE[id][mode];

  const visible = PLANET_IDS.filter((id) => shown.includes(id));
  const fast = data ? visible.filter((id) => tooFast(id, data.stepHours)) : [];
  const drawn = visible.filter((id) => !fast.includes(id));

  const lines = useMemo(() => {
    if (!data || plotW <= 0) return [];
    return PLANET_IDS.filter((id) => !tooFast(id, data.stepHours)).map((id) => ({
      id, d: linePath(win.span >= 360 ? data.lon[id] : Float64Array.from(data.lon[id], inWin), x, y),
    }));
  }, [data, plotW, H, win.lo, win.span]); // eslint-disable-line react-hooks/exhaustive-deps

  const ticks = useMemo(() => (rangeOk ? timeTicks(fromJd, toJd, clock.place) : []), [fromJd, toJd, clock.place.timezone, rangeOk]); // eslint-disable-line react-hooks/exhaustive-deps
  const tickLabel = (jd: number, kind: TickKind): string => {
    const iso = new Date(msAt(jd)).toISOString();
    if (kind === 'hour') return d(iso, { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    if (kind === 'day') return d(iso, { timeZone: zone, day: 'numeric', month: 'short' });
    if (kind === 'month') return d(iso, { timeZone: zone, month: 'short', year: '2-digit' });
    return d(iso, { timeZone: zone, year: 'numeric' });
  };

  // Names at the line ends, nudged apart so none overlaps.
  const endLabels = useMemo(() => {
    if (!data || count === 0) return [];
    const items = drawn.map((id) => ({ id, y: yLon(data.lon[id][count - 1]!) })).sort((a, b) => a.y - b.y);
    const gap = 13;
    for (let i = 1; i < items.length; i++) if (items[i]!.y - items[i - 1]!.y < gap) items[i]!.y = items[i - 1]!.y + gap;
    const over = items.length ? items[items.length - 1]!.y - (M.top + plotH) : 0;
    if (over > 0) for (const it of items) it.y -= over;
    return items;
  }, [data, drawn.join(), count, H, win.lo, win.span]); // eslint-disable-line react-hooks/exhaustive-deps

  // The reading cursor: the pointer, or the arrow keys.
  const [rawCursor, setCursor] = useState<number | null>(null);
  const [spoken, setSpoken] = useState('');
  // A new range has other points: a cursor from the last one is dropped, never read past the end.
  useEffect(() => { setCursor(null); setSpoken(''); }, [key]);
  const cursor = rawCursor !== null && rawCursor < count ? rawCursor : null;
  const fromPointer = (e: ReactPointerEvent<SVGSVGElement>): void => {
    if (!data || count === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const jd = fromJd + ((e.clientX - rect.left - M.left) / Math.max(1, plotW)) * (toJd - fromJd);
    setCursor(nearestIndex(data.jds, jd));
  };
  const readout = (i: number): string => `${d(new Date(msAt(data!.jds[i]!)).toISOString(), { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })}: `
    + drawn.map((id) => `${name(id)} ${signDms(data!.lon[id][i]!)}${data!.speed[id][i]! < 0 ? ' ℞' : ''}`).join('; ');
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!data || count === 0) return;
    const jump = e.shiftKey ? 10 : 1;
    let next: number | null = cursor ?? 0;
    if (e.key === 'ArrowRight') next = Math.min(count - 1, (cursor ?? -1) + jump);
    else if (e.key === 'ArrowLeft') next = Math.max(0, (cursor ?? count) - jump);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    else if (e.key === 'Escape') next = null;
    else return;
    e.preventDefault();
    setCursor(next);
    setSpoken(next === null ? '' : readout(next));
  };

  const calcJd = momentJd(moment);
  const stepText = stepHours < 1 ? t('fa.pl.step.minutes', { n: Math.round(stepHours * 60) })
    : stepHours === 1 ? t('fa.pl.step.hour')
      : stepHours < 24 ? t('fa.pl.step.hours', { n: stepHours })
        : stepHours === 24 ? t('fa.pl.step.day') : t('fa.pl.step.days', { n: stepHours / 24 });
  const zodiacText = moment.settings.zodiac.kind === 'tropical' ? t('zodiac.tropical') : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${moment.settings.zodiac.ayanamsha}` as MessageKey)}`;

  const setRange = (half: number): void => { unfollow(); setOwnFrom(daysBefore(moment.date, half)); setOwnTo(addDays(moment.date, half)); };
  const toggle = (id: PlanetId): void => setShown((s) => (s.includes(id) ? s.filter((x) => x !== id) : PLANET_IDS.filter((x) => x === id || s.includes(x))));

  // The table and the export: every sample, every planet.
  const tableEvery = Math.max(1, Math.ceil(count / 300));
  /*
   * What the numbers are (0.89): the zodiac, Rahu/Ketu, the clock and the step, in every file and on the
   * printed page. The files used to hold only times and degrees, which do not say tropical or sidereal
   * (about 24° apart), and Print opened a page with the heading alone.
   */
  const settingsRows = useMemo(() => [
    { item: t('fa.pl.exp.zodiac'), value: zodiacText },
    { item: t('fa.pl.exp.node'), value: t(`nodeType.${moment.settings.nodeType}` as MessageKey) },
    { item: t('fa.pl.exp.range'), value: `${from} – ${to}` },
    { item: t('fa.pl.exp.sampling'), value: t(subDay ? 'fa.pl.sampledDay' : 'fa.pl.sampled', { step: stepText, time: clock.time, zone, zodiac: zodiacText, node: t(`nodeType.${moment.settings.nodeType}` as MessageKey) }) },
    { item: t('fa.pl.exp.clock'), value: linked ? t('fa.pl.exp.followed', { chart: view?.label ?? '' }) : `${moment.place.label} · ${zone}` },
    { item: t('fa.pl.exp.speed'), value: t('fa.pl.exp.speedNote') },
  ], [t, zodiacText, moment.settings.nodeType, moment.place.label, from, to, subDay, stepText, clock.time, zone, linked, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheets: readonly Sheet[] = useMemo(() => (!data ? [] : [{
    name: t('fa.pl.sheet'),
    columns: [
      { key: 'time', label: `${t('fa.pl.time')} (${zone})`, layer: 'input' as const },
      ...PLANET_IDS.map((id) => ({ key: id, label: `${id === 'rahu' || id === 'ketu' ? gn(id) : t(`body.${id}` as MessageKey)} (°)`, layer: 'measurement' as const })),
      // Speed in degrees a day: below zero is retrograde, as ℞ marks it in the table.
      ...PLANET_IDS.map((id) => ({ key: `${id}Speed`, label: t('fa.pl.exp.speedCol', { planet: id === 'rahu' || id === 'ketu' ? gn(id) : t(`body.${id}` as MessageKey) }), layer: 'measurement' as const })),
    ],
    rows: Array.from(data.jds, (jd, i) => ({
      time: stampIn(jd, zone),
      ...Object.fromEntries(PLANET_IDS.map((id) => [id, Number(data.lon[id][i]!.toFixed(4))])),
      ...Object.fromEntries(PLANET_IDS.map((id) => [`${id}Speed`, Number(data.speed[id][i]!.toFixed(4))])),
    })),
  }, {
    name: t('fa.pl.exp.settings'),
    columns: [{ key: 'item', label: t('fa.pl.exp.item'), layer: 'input' as const }, { key: 'value', label: t('fa.pl.exp.value'), layer: 'input' as const }],
    rows: settingsRows,
  }]), [data, t, gn, zone, settingsRows]);
  // The printed page: the settings, then the table as on screen (planets shown, at most about 300 rows).
  const sections = useMemo(() => (!data ? [] : [
    { heading: t('fa.pl.exp.settings'), paragraphs: settingsRows.map((r) => `${r.item}: ${r.value}`) },
    {
      heading: t('fa.pl.sheet'),
      ...(tableEvery > 1 ? { paragraphs: [t('fa.pl.tableCut', { k: tableEvery, n: count })] } : {}),
      sheet: {
        name: t('fa.pl.sheet'),
        columns: [
          { key: 'time', label: `${t('fa.pl.time')} (${zone})`, layer: 'input' as const },
          ...drawn.map((id) => ({ key: id, label: gshort(id), layer: 'measurement' as const })),
        ],
        rows: Array.from({ length: Math.ceil(count / tableEvery) }, (_, r) => r * tableEvery).map((i) => ({
          time: stampIn(data.jds[i]!, zone),
          ...Object.fromEntries(drawn.map((id) => [id, `${signDms(data.lon[id][i]!)}${data.speed[id][i]! < 0 ? ' ℞' : ''}`])),
        })),
      },
    },
  ]), [data, t, settingsRows, tableEvery, count, zone, drawn.join(), gshort, signDms]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby={ids.h}>
        <h2 id={ids.h} className={headingClass}>{t('fa.pl.heading')}</h2>
        <p className="max-w-prose text-sm leading-relaxed">{t('fa.pl.intro')}</p>

        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.pl.from')}</span>
            <input type="date" className={FIELD} value={from} aria-invalid={!range.ok} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.pl.to')}</span>
            <input type="date" className={FIELD} value={to} aria-invalid={!range.ok} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.pl.step')}</span>
            <select className={FIELD} value={step} aria-invalid={tooMany} onChange={(e) => setStep(e.target.value as StepChoice)}>
              {STEPS.map((s) => <option key={s} value={s}>{t(`fa.pl.step.${s}` as MessageKey)}</option>)}
            </select></label>
          <div className="flex flex-col gap-1">
            <span id={ids.range} className="text-xs as-text-muted">{t('fa.pl.range')}</span>
            <div role="group" aria-labelledby={ids.range} className="flex flex-wrap gap-1">
              {PRESETS.map(([k, half]) => (
                <button key={k} type="button" className={BUTTON} onClick={() => setRange(half)}>{t(`fa.pl.preset.${k}` as MessageKey)}</button>
              ))}
            </div>
          </div>
        </div>
        {linkable ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {/* A switch that names its state in words; the note says what is followed. */}
            <button type="button" role="switch" aria-checked={follow} aria-labelledby={`${uid}follow`} onClick={() => setFollow(!follow)}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full pr-2 font-medium">
              <span id={`${uid}follow`}>{t('fa.pl.follow')}</span>
              <span aria-hidden="true" className="relative inline-block h-6 w-11 shrink-0 rounded-full border transition-colors duration-150"
                style={{ background: follow ? 'var(--as-accent)' : 'var(--as-raised)', borderColor: follow ? 'var(--as-accent)' : 'var(--as-border-strong)' }}>
                <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full shadow transition-[left] duration-150"
                  style={{ left: follow ? 'calc(100% - 20px)' : '2px', background: follow ? 'var(--as-surface)' : 'var(--as-ink-muted)' }} />
              </span>
              <span className={`min-w-[2.5em] text-left ${follow ? '' : 'as-text-muted'}`}>{t(follow ? 'fa.ch.overlayOn' : 'fa.ch.overlayOff')}</span>
            </button>
            <p className="text-xs as-text-muted" aria-live="polite">
              {!follow ? t('fa.pl.followOff') : view
                ? t('fa.pl.following', { chart: view.label, from: d(`${view.from}T00:00:00Z`, { timeZone: 'UTC', dateStyle: 'medium' }), to: d(`${view.to}T00:00:00Z`, { timeZone: 'UTC', dateStyle: 'medium' }) })
                : t('fa.pl.followNone')}
            </p>
          </div>
        ) : null}
        {!range.ok ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.pl.badRange')}</p> : null}
        {tooMany ? (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {t('fa.pl.tooMany', { step: stepText, n: n(range.points), max: n(MAX_POINTS), days: n(Math.floor(((MAX_POINTS - 1) * stepHours) / 24)) })}
          </p>
        ) : null}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span id={ids.planets} className="text-xs as-text-muted">{t('fa.pl.planets')}</span>
            <button type="button" className={`${BUTTON} text-xs`} onClick={() => setShown(PLANET_IDS)}>{t('fa.pl.all')}</button>
            <button type="button" className={`${BUTTON} text-xs`} onClick={() => setShown(GRAHAS)}>{t('fa.pl.grahas')}</button>
            <button type="button" className={`${BUTTON} text-xs`} onClick={() => setShown(SLOW)}>{t('fa.pl.slow')}</button>
            <button type="button" className={`${BUTTON} text-xs`} onClick={() => setShown([])}>{t('fa.pl.none')}</button>
          </div>
          {/* The legend is also the switch: each chip shows its line's colour and pattern, and lights its line up on hover. */}
          <div role="group" aria-labelledby={ids.planets} className="flex flex-wrap gap-1.5">
            {PLANET_IDS.map((id) => {
              const on = shown.includes(id);
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)}
                  onPointerEnter={() => setFocus(id)} onPointerLeave={() => setFocus(null)} onFocus={() => setFocus(id)} onBlur={() => setFocus(null)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-3 text-sm transition-colors duration-150 ${on ? 'as-border-strong font-medium' : 'as-border-hair as-text-muted'}`}
                  style={on ? { background: 'var(--as-raised)' } : undefined}>
                  <svg width="22" height="10" aria-hidden="true" className="shrink-0" style={{ opacity: on ? 1 : 0.45 }}>
                    <line x1="1" y1="5" x2="21" y2="5" stroke={color(id)} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={LINE[id].dash} />
                  </svg>
                  {name(id)}
                </button>
              );
            })}
          </div>
          {/* The degree scale: the whole circle, or fitted to the planets shown (0.89). */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <button type="button" role="switch" aria-checked={fit} aria-labelledby={`${uid}fit`} onClick={() => setFit(!fit)} data-part="fit-switch"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full pr-2 font-medium">
              <span id={`${uid}fit`}>{t('fa.pl.fit')}</span>
              <span aria-hidden="true" className="relative inline-block h-6 w-11 shrink-0 rounded-full border transition-colors duration-150"
                style={{ background: fit ? 'var(--as-accent)' : 'var(--as-raised)', borderColor: fit ? 'var(--as-accent)' : 'var(--as-border-strong)' }}>
                <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full shadow transition-[left] duration-150"
                  style={{ left: fit ? 'calc(100% - 20px)' : '2px', background: fit ? 'var(--as-surface)' : 'var(--as-ink-muted)' }} />
              </span>
              <span className={`min-w-[2.5em] text-left ${fit ? '' : 'as-text-muted'}`}>{t(fit ? 'fa.ch.overlayOn' : 'fa.ch.overlayOff')}</span>
            </button>
            <p className="text-xs as-text-muted" aria-live="polite">
              {!fit ? t('fa.pl.fitOff') : fitted
                ? t('fa.pl.fitOn', { from: signDms(fitted.lo), to: signDms((fitted.lo + fitted.span) % 360), span: n(fitted.span, { maximumFractionDigits: 1 }) })
                : t('fa.pl.fitWhole')}
            </p>
          </div>
        </div>
      </section>

      <section className={CARD} aria-labelledby={ids.chart}>
        <h3 id={ids.chart} className="sr-only">{t('fa.pl.heading')}</h3>
        {rangeOk && data ? (
          <p className="text-xs as-text-muted">{t(subDay ? 'fa.pl.sampledDay' : 'fa.pl.sampled', { step: stepText, time: clock.time, zone, zodiac: zodiacText, node: t(`nodeType.${moment.settings.nodeType}` as MessageKey) })}</p>
        ) : null}
        {fast.length > 0 ? <p className="text-xs" role="status">{t('fa.pl.tooFast', { list: fast.map(name).join(', ') })}</p> : null}
        {failed ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.pl.failed')}</p> : null}
        {visible.length === 0 ? <p className="text-sm as-text-muted">{t('fa.pl.noneChosen')}</p> : null}

        <div ref={wrap} className="relative w-full" style={{ height: H }}>
          {!data && rangeOk && !failed ? (
            <div className="absolute inset-0 animate-pulse rounded-md" style={{ background: 'var(--as-raised)' }} aria-hidden="true" />
          ) : null}
          {!data && rangeOk && !failed ? <p className="absolute left-3 top-3 text-sm as-text-muted" role="status">{t('fa.pl.working')}</p> : null}
          {data && width > 0 ? (
            <div tabIndex={0} role="group" aria-label={t('fa.pl.chartLabel', { from, to })} onKeyDown={onKey}
              className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--as-accent)]">
              <svg width={width} height={H} className="block touch-pan-y select-none" onPointerMove={fromPointer} onPointerDown={fromPointer}
                onPointerLeave={(e) => { if (e.pointerType === 'mouse') setCursor(null); }} aria-hidden="true">
                <defs><clipPath id={`${uid}clip`}><rect x={M.left} y={M.top} width={plotW} height={plotH} /></clipPath></defs>
                {win.span >= 360 ? (
                  /* Sign bands: a hairline every 30°, the sign named at the left of its band. */
                  Array.from({ length: 13 }, (_, k) => (
                    <g key={k}>
                      <line x1={M.left} x2={M.left + plotW} y1={y(k * 30)} y2={y(k * 30)} stroke="var(--as-border)" strokeWidth={k % 3 === 0 ? 1 : 0.75} />
                      <text x={M.left - 6} y={y(k * 30)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--as-ink-muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>{k * 30}°</text>
                      {k < 12 && plotH / 12 >= 14 ? (
                        <text x={M.left + 4} y={y(k * 30 + 15)} dy="0.32em" fontSize="10" fill="var(--as-ink-muted)" opacity="0.8">{rshort(k)}</text>
                      ) : null}
                    </g>
                  ))
                ) : (
                  /* A fitted scale (0.89): round degrees, named by sign; a sign's start drawn stronger. */
                  degreeTicks(win.lo, win.span).map((v) => (
                    <g key={v} data-part="fit-tick">
                      <line x1={M.left} x2={M.left + plotW} y1={yLon(v)} y2={yLon(v)} stroke="var(--as-border)" strokeWidth={v % 30 === 0 ? 1.25 : 0.75} />
                      <text x={M.left - 6} y={yLon(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--as-ink-muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {`${n(((v % 30) + 30) % 30, { maximumFractionDigits: 1 })}° ${rshort(Math.floor((((v % 360) + 360) % 360) / 30))}`}
                      </text>
                    </g>
                  ))
                )}
                {ticks.map((tk) => (
                  <g key={tk.jd}>
                    <line x1={xOfJd(tk.jd)} x2={xOfJd(tk.jd)} y1={M.top} y2={M.top + plotH} stroke="var(--as-border)" strokeWidth="0.75" />
                    <text x={xOfJd(tk.jd)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--as-ink-muted)">{tickLabel(tk.jd, tk.kind)}</text>
                  </g>
                ))}
                {calcJd >= fromJd && calcJd <= toJd ? (
                  <g>
                    <line x1={xOfJd(calcJd)} x2={xOfJd(calcJd)} y1={M.top} y2={M.top + plotH} stroke="var(--as-ink-muted)" strokeWidth="1" strokeDasharray="3 3" />
                    <text x={xOfJd(calcJd) + 4} y={M.top + 10} fontSize="10" fill="var(--as-ink-muted)">{t('fa.pl.calcDate')}</text>
                  </g>
                ) : null}
                <g clipPath={`url(#${uid}clip)`}>
                {lines.filter((l) => drawn.includes(l.id)).map((l) => (
                  <path key={l.id} d={l.d} fill="none" stroke={color(l.id)} strokeWidth={focus === l.id ? 3 : 2} strokeLinejoin="round"
                    strokeLinecap="round" strokeDasharray={LINE[l.id].dash} opacity={focus && focus !== l.id ? 0.18 : 1}
                    style={{ transition: 'opacity 150ms ease-out' }} />
                ))}
                </g>
                {endLabels.map((it) => (
                  <g key={it.id} opacity={focus && focus !== it.id ? 0.3 : 1}>
                    <circle cx={M.left + plotW + 6} cy={it.y} r="3" fill={color(it.id)} />
                    <text x={M.left + plotW + 12} y={it.y} dy="0.32em" fontSize="11" fontWeight="600" fill="var(--as-ink)">{gshort(it.id)}</text>
                  </g>
                ))}
                {cursor !== null ? (
                  <g>
                    <line x1={x(cursor)} x2={x(cursor)} y1={M.top} y2={M.top + plotH} stroke="var(--as-ink)" strokeWidth="1" opacity="0.5" />
                    {drawn.map((id) => (
                      <circle key={id} cx={x(cursor)} cy={yLon(data.lon[id][cursor]!)} r="4" fill={color(id)} stroke="var(--as-raised)" strokeWidth="2" />
                    ))}
                  </g>
                ) : null}
              </svg>
              {cursor !== null && drawn.length > 0 ? (
                <div className="pointer-events-none absolute top-2 z-10 min-w-[12rem] rounded-md border as-border-strong p-2 text-xs shadow-lg"
                  style={{ background: 'var(--as-raised)', ...(x(cursor) > width / 2 ? { right: width - x(cursor) + 12 } : { left: x(cursor) + 12 }) }}>
                  <p className="mb-1 font-semibold tabular-nums">{d(new Date(msAt(data.jds[cursor]!)).toISOString(), { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })}</p>
                  <table className="tabular-nums"><tbody>
                    {drawn.map((id) => (
                      <tr key={id}>
                        <td className="pr-1.5"><svg width="16" height="8" aria-hidden="true"><line x1="1" y1="4" x2="15" y2="4" stroke={color(id)} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={LINE[id].dash} /></svg></td>
                        <td className="pr-2">{name(id)}</td>
                        <td className="whitespace-nowrap">{signDms(data.lon[id][cursor]!)}{data.speed[id][cursor]! < 0 ? ' ℞' : ''}</td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <p className="sr-only" aria-live="polite">{spoken}</p>
        <p className="text-xs as-text-muted">{t('fa.pl.read')}</p>

        {data ? (
          <>
            <ExportBar baseName={`planet-degrees-${from}-${to}`} sheets={sheets} title={t('fa.pl.heading')} sections={sections} />
            <details className="text-sm">
              <summary className="min-h-[40px] cursor-pointer py-2">{t('fa.pl.table')}</summary>
              {tableEvery > 1 ? <p className="text-xs as-text-muted">{t('fa.pl.tableCut', { k: tableEvery, n: count })}</p> : null}
              <div className="max-h-[28rem] overflow-auto">
                <table className="min-w-full text-sm">
                  <thead className="sticky top-0" style={{ background: 'var(--as-raised)' }}><tr>
                    <th className={TH}>{t('fa.pl.time')}</th>
                    {drawn.map((id) => <th key={id} className={TH}>{gshort(id)}</th>)}
                  </tr></thead>
                  <tbody>
                    {Array.from({ length: Math.ceil(count / tableEvery) }, (_, r) => r * tableEvery).map((i) => (
                      <tr key={i} className="border-t as-border-hair">
                        <th scope="row" className={`${TD} text-left font-normal`}>{stampIn(data.jds[i]!, zone)}</th>
                        {drawn.map((id) => <td key={id} className={TD}>{n(data.lon[id][i]!, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}°{data.speed[id][i]! < 0 ? ' ℞' : ''}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : null}
      </section>
    </div>
  );
}
