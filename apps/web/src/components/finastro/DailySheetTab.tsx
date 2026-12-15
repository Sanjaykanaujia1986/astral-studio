/**
 * Financial Astrology → Market diary (0.57; one day, any chart and prices on
 * their own since 0.58).
 *
 * A day-by-day sheet in the shape of the handwritten market diary it copies:
 * the sky at a chosen clock time as any divisional chart, the pañcāṅga at
 * sunrise with the times its limbs change, every exact aspect and declination
 * parallel of the day, and SENSEX and NIFTY 50 at the close and at a chosen
 * time, each against the previous close.
 *
 * The rules (which aspects, which bodies, which day) are written down in
 * `marketDay` (packages/vedic/src/marketDay.ts) and were checked against the
 * diary's own entries. Nothing here reads an aspect as a signal: the prices
 * sit beside the sky and the reader draws the conclusions.
 *
 * An index or any NIFTY 500 stock can be followed (0.60): its prices fill
 * the first tile and the "then" column, with NIFTY 50 beside a stock for
 * reference.
 *
 * Prices load on their own when the tab opens (0.58): before, the 5-minute
 * prices waited for a button, and the price at 15:15 and "NIFTY then" stayed
 * empty for anyone who did not press it.
 */
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import type { Body } from '@astro/engine';
import { instrumentById, isShut, NSE_CALENDAR } from '@astro/research';
import {
  marketDay, vargaSignIndex, ASPECT_DEGREES, TITHI_NAMES, YOGA_NAMES, SEVEN, VARGAS,
  type MarketDay, type DayEvent, type VedicChart, type Varga,
} from '@astro/vedic';
import { VedicChartFigure, type VedicLayoutStyle } from '@astro/ui';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { useChartTheme } from '../../lib/chart-theme.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { useIntraday, priceAt, dayRange, type IntradayBars } from '../../state/intraday.js';
import { momentJdOn, useMoment, validTime } from '../../state/moment.js';
import { useSticky, isBool, isDate, isTime, oneOf } from '../../state/sticky.js';
import { usePriceSource } from '../../state/priceSource.js';
import type { Sheet } from '../../lib/exporter.js';
import { useJy } from '../vedic/shared.js';
import { DatasetCard, ExportBar, FIELD, BUTTON, TD, TH, CARD, daysBefore } from './shared.js';
import { InstrumentPicker, pickerCode } from './InstrumentPicker.js';

/** The two indices the diary keeps. */
const INDEX_IDS = ['sensex', 'nifty50'] as const;
const PICK_KEY = 'astro.fa.diaryPick';
/** The index or stock the diary follows, as last chosen in this browser. */
function readPick(): string {
  try {
    const v = localStorage.getItem(PICK_KEY);
    return v && instrumentById(v) ? v : 'nifty50';
  } catch { return 'nifty50'; }
}
/** The tiles for a choice: both indices for an index; the stock and NIFTY 50 for a stock. */
export function tilesFor(pick: string): readonly string[] {
  return (INDEX_IDS as readonly string[]).includes(pick) ? INDEX_IDS : [pick, 'nifty50'];
}
/** Days per run; a longer range is cut and the cut is said. */
const MAX_DAYS = 31;
/** The clock of NSE and BSE, and so of every time on this page (0.85). */
const EXCHANGE_ZONE = 'Asia/Kolkata';
/** NSE's regular session, on the exchange's clock. */
const SESSION = { open: 9 * 60 + 15, close: 15 * 60 + 30 };
const OUTER = ['uranus', 'neptune', 'pluto'] as const;
/** The figure draws `placements`; it reads nothing else from a chart then, but the prop is required. */
const NO_CHART = { placements: [], vargas: {} } as unknown as VedicChart;

interface DayView {
  readonly date: string;
  readonly midnightJd: number;
  readonly sheet: MarketDay;
  /** Sidereal longitudes at the chart time, so any varga can be drawn from them. */
  readonly lagnaLon: number;
  readonly bodies: readonly { readonly body: string; readonly longitude: number; readonly retrograde: boolean }[];
}

const addDays = (date: string, k: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
/** Before the open, in market hours, or after the close, for a clock time HH:MM. */
const phaseOf = (time: string): 'before' | 'session' | 'after' => {
  const [h, m] = time.split(':').map(Number);
  const minutes = h! * 60 + m!;
  return minutes < SESSION.open ? 'before' : minutes <= SESSION.close ? 'session' : 'after';
};
const weekend = (date: string): boolean => weekday(date) === 0 || weekday(date) === 6;
/** The next (or previous) weekday. */
export function stepWeekday(date: string, k: 1 | -1): string {
  let out = addDays(date, k);
  while (weekend(out)) out = addDays(out, k);
  return out;
}

/** Hours after the day's midnight as HH:MM; past 24:00 for the next morning, as a pañcāṅga writes it. */
export function clockAfter(jd: number, midnightJd: number): string {
  const minutes = Math.round((jd - midnightJd) * 1440);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function DailySheetTab(): JSX.Element {
  const { t, n, d } = useTranslator();
  const { gn, rn, nak } = useJy();
  const chartTheme = useChartTheme();
  const moment = useMoment((s) => s.moment);
  const datasets = useInstrumentData((s) => s.datasets);
  const intraday = useIntraday();
  const fetchDaily = useInstrumentData((s) => s.fetchFromProvider);
  const dailyBusy = useInstrumentData((s) => s.busy);

  // What was last entered here is kept in this browser (0.63).
  const [mode, setMode] = useSticky<'single' | 'range'>('diary.mode', 'single', oneOf(['single', 'range']));
  const [date, setDate] = useSticky('diary.date', moment.date, isDate);
  const [varga, setVarga] = useSticky<Varga>('diary.varga', 'D1', oneOf(VARGAS));
  const [style, setStyle] = useSticky<VedicLayoutStyle>('diary.style', 'north', oneOf(['north', 'south']));
  const [pick, setPickState] = useState(readPick);
  const setPick = (id: string): void => {
    setPickState(id);
    try { localStorage.setItem(PICK_KEY, id); } catch { /* kept for this visit */ }
  };
  const tiles = useMemo(() => tilesFor(pick), [pick]);
  const tileSymbols = useMemo(() => tiles.map((id) => instrumentById(id)!.symbol), [tiles]);
  const [from, setFrom] = useSticky('diary.from', () => daysBefore(moment.date, 6), isDate);
  const [to, setTo] = useSticky('diary.to', moment.date, isDate);
  const [chartTime, setChartTime] = useSticky('diary.chartTime', '15:15', isTime);
  const [priceTime, setPriceTime] = useSticky('diary.priceTime', '15:15', isTime);
  const [weekends, setWeekends] = useSticky('diary.weekends', false, isBool);
  const [days, setDays] = useState<readonly DayView[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);

  // The diary is sidereal: a tropical calculation moment is read in Lahiri, and the page says so.
  const tropical = moment.settings.zodiac.kind === 'tropical';
  const zodiac = tropical ? { kind: 'sidereal' as const, ayanamsha: 'lahiri' as const } : moment.settings.zodiac;
  const place = moment.place;
  /*
   * Every clock on this page is the exchange's, India Standard Time (0.85): the
   * day runs from midnight to midnight IST, events and the chart time are IST,
   * and so are the five-minute prices they are matched with. Before, they were
   * on the calculation moment's clock, so a moment in London listed an event
   * at 10:00 London (15:30 IST) as in session and showed the 10:00 IST price.
   * The place still gives sunrise, the pañcāṅga and the ascendant.
   */
  const exchangeClock = useMemo(() => ({ ...place, timezone: EXCHANGE_ZONE }), [place]);

  const dates = useMemo(() => {
    if (mode === 'single') return { list: [date], cut: false };
    const out: string[] = [];
    if (!(from <= to)) return { list: out, cut: false };
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (!weekends && weekend(day)) continue;
      out.push(day);
      if (out.length > MAX_DAYS) break;
    }
    return { list: out.slice(0, MAX_DAYS), cut: out.length > MAX_DAYS };
  }, [mode, date, from, to, weekends]);

  /** Daily closes and 5-minute prices for what the tiles show; Fetch all market data fetches them again (0.76). */
  const loadPrices = (force: boolean): void => {
    const daily = useInstrumentData.getState();
    for (const id of tiles) {
      if ((force || !daily.datasets[id]) && !daily.busy[id]) void fetchDaily(id, instrumentById(id)!.symbol);
    }
    const five = useIntraday.getState();
    const missing = force ? tileSymbols : tileSymbols.filter((s) => !five.bars[s]);
    // A request while another is running is no longer dropped (0.64); one already on its way is not repeated.
    if (missing.length > 0) void five.fetch(missing);
  };
  // The prices this page needs load without a button press: on opening, and for each new choice.
  // A new price source or token (0.73) fetches everything again from it.
  const generation = usePriceSource((s) => s.generation);
  const loadedFor = useRef({ pick: '', generation: -1 });
  useEffect(() => {
    const last = loadedFor.current;
    if (last.pick === pick && last.generation === generation) return;
    const fresh = last.generation !== -1 && last.generation !== generation;
    loadedFor.current = { pick, generation };
    loadPrices(fresh);
  }, [pick, generation]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadingPrices = intraday.busy || tiles.some((id) => dailyBusy[id]);
  /** The first and last day the 5-minute prices cover, for the status line and the too-old note. */
  const fiveSpan = useMemo(() => {
    const keys = tileSymbols.flatMap((s) => [...(intraday.bars[s]?.keys() ?? [])]).sort();
    return keys.length === 0 ? null : { first: keys[0]!.slice(0, 10), last: keys[keys.length - 1]!.slice(0, 10) };
  }, [intraday.bars, tileSymbols]);

  useEffect(() => {
    let live = true;
    setFailed(false);
    if (!validTime(chartTime) || dates.list.length === 0) { setDays([]); return undefined; }
    setDays(null);
    void (async () => {
      try {
        const provider = await getProvider();
        const out: DayView[] = [];
        for (const date of dates.list) {
          if (!live) return;
          setProgress({ done: out.length, total: dates.list.length });
          // One day at a time, yielding between them, so the page stays responsive.
          await new Promise((r) => setTimeout(r, 0));
          const midnightJd = momentJdOn({ time: '00:00', place: exchangeClock }, date);
          const nextMidnight = momentJdOn({ time: '00:00', place: exchangeClock }, addDays(date, 1));
          const [year, month] = date.split('-').map(Number);
          const sheet = marketDay(provider, {
            fromJd: midnightJd, toJd: nextMidnight, place, zodiac, nodeType: moment.settings.nodeType, civil: { year: year!, month: month! },
          });
          const chartJd = momentJdOn({ time: chartTime, place: exchangeClock }, date);
          const norm = (x: number): number => ((x % 360) + 360) % 360;
          const lagnaLon = norm(provider.houses(chartJd, place.latitude, place.longitude, 'wholeSign', { zodiac }).ascendant);
          const at = (body: Body): { longitude: number; retrograde: boolean } => {
            const p = provider.calc(chartJd, body, { zodiac });
            return { longitude: norm(p.longitude), retrograde: p.retrograde };
          };
          const node = at(moment.settings.nodeType === 'true' ? 'trueNode' : 'meanNode');
          const bodies = [
            ...SEVEN.map((b) => ({ body: b as string, ...at(b), ...(b === 'sun' || b === 'moon' ? { retrograde: false } : {}) })),
            { body: 'rahu', longitude: node.longitude, retrograde: false },
            { body: 'ketu', longitude: norm(node.longitude + 180), retrograde: false },
            ...OUTER.map((b) => ({ body: b as string, ...at(b) })),
          ];
          out.push({ date, midnightJd, sheet, lagnaLon, bodies });
        }
        if (live) { setDays(out); setProgress(null); }
      } catch (cause) {
        console.error('market diary failed', cause);
        if (live) { setFailed(true); setDays([]); setProgress(null); }
      }
    })();
    return () => { live = false; };
  }, [dates, chartTime, place, exchangeClock, zodiac.kind, (zodiac as { ayanamsha?: string }).ayanamsha, moment.settings.nodeType]);

  /** A body by the name the diary would use. */
  const bodyName = (id: string): string => (id === 'meanNode' || id === 'trueNode' || id === 'rahu' ? gn('rahu') : id === 'ketu' ? gn('ketu')
    : (SEVEN as readonly string[]).includes(id) ? gn(id) : t(`body.${id}` as MessageKey));
  const eventText = (e: DayEvent): { main: string; kind: string } => {
    if (e.kind === 'parallel' || e.kind === 'contraParallel') {
      return { main: `${bodyName(e.a)} ${e.kind === 'parallel' ? '∥' : '#'} ${bodyName(e.b)}`, kind: t(`fa.day.${e.kind}` as MessageKey) };
    }
    return { main: `${bodyName(e.a)} ${n(ASPECT_DEGREES[e.kind])}° ${bodyName(e.b)}`, kind: t(`aspect.${e.kind}` as MessageKey) };
  };

  /** Close, previous close and the price at the chosen time, for one index on one day. */
  const prices = (id: string, date: string) => {
    const bars = datasets[id]?.series.bars ?? [];
    const i = bars.findIndex((b) => b.date === date);
    const symbol = instrumentById(id)!.symbol;
    const five: IntradayBars | undefined = intraday.bars[symbol];
    const todays = five ? [...five.keys()].filter((k) => k.startsWith(`${date} `)).sort() : [];
    // The previous close: the daily bar before this day, even when this day is not in the daily series yet.
    let prevClose = i > 0 ? bars[i - 1]!.close : i < 0 ? bars.filter((b) => b.date < date).pop()?.close : undefined;
    if (prevClose === undefined && five) {
      // Without the daily series, the previous session's last five-minute close.
      const before = [...five.keys()].filter((k) => k < `${date} 00:00`).sort().pop();
      prevClose = before ? five.get(before)!.close : undefined;
    }
    const close = i >= 0 ? bars[i]!.close : undefined;
    // The day's open, high and low (0.64): the exchange's, from the daily bar, or else from the day's five-minute bars.
    const day = i >= 0 ? bars[i]! : undefined;
    const range = day && day.open !== undefined && day.high !== undefined && day.low !== undefined
      ? { open: day.open, high: day.high, low: day.low }
      : five ? dayRange(five, date) : null;
    // While the market is open the daily series stops at yesterday: today's price is the last 5-minute bar so far.
    const lastKey = todays[todays.length - 1];
    const latest = close === undefined && lastKey && five ? { value: five.get(lastKey)!.close, time: lastKey.slice(11) } : undefined;
    const at = five && validTime(priceTime) ? priceAt(five, date, priceTime) : null;
    return { loaded: bars.length > 0, close, latest, prevClose, at, five, range, traded: close !== undefined || todays.length > 0 };
  };
  /** The last day any loaded price reaches. */
  const knownUntil = useMemo(() => {
    const ends = [...tiles.map((id) => datasets[id]?.lastDate), fiveSpan?.last].filter((x): x is string => typeof x === 'string');
    return ends.length === 0 ? null : ends.sort()[ends.length - 1]!;
  }, [datasets, fiveSpan, tiles]);
  const signed = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const price = (v: number): string => n(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /** Why the exchange did not trade on a day (0.92): its own calendar first, else the loaded prices. Null when it traded. */
  const closedWhy = (date: string, traded: boolean, noSession: boolean): string | null => {
    if (traded) return null;
    if (isShut(NSE_CALENDAR, date)) {
      const holiday = NSE_CALENDAR.holidays[date];
      return holiday ? t('fa.day.phase.closedHoliday', { name: holiday }) : t('fa.day.phase.closedWeekend');
    }
    return noSession ? t('fa.day.phase.closedNoPrices') : null;
  };

  /** Everything one day's card shows, so the screen, the files and the printed page say the same (0.92). */
  const describe = (day: DayView) => {
    const s = day.sheet;
    const paksha = s.tithi.index < 15 ? 'shukla' : 'krishna';
    const tithiName = (i: number): string => (i === 29 ? t('tithi.amavasya') : t(`tithi.${TITHI_NAMES[i % 15]!}` as MessageKey));
    const limbLine = (name: string, next: number | undefined, at: number | undefined, nextName: (i: number) => string): string =>
      (next === undefined || at === undefined ? name : t('fa.day.until', { name, time: clockAfter(at, day.midnightJd), next: nextName(next) }));
    const rows = tiles.map((id) => ({ id, ...prices(id, day.date) }));
    const traded = rows.some((r) => r.traded);
    // Past the last day any price reaches: nothing is known yet, which is not the same as no session.
    const notYet = !traded && knownUntil !== null && day.date > knownUntil;
    const noSession = !traded && !notYet && knownUntil !== null;
    // Older than the provider's 5-minute history: say so, rather than a bare dash.
    const tooOld = fiveSpan !== null && day.date < fiveSpan.first;
    /*
     * A day with no session has no market hours (0.92): a weekend or an NSE holiday by the exchange's calendar,
     * or a day the loaded prices show untraded. Before, its events between 09:15 and 15:30 were still set in
     * bold under "Market hours", each with a dash for a price.
     */
    const closed = closedWhy(day.date, traded, noSession);
    const placements = {
      lagnaSignIndex: vargaSignIndex(day.lagnaLon, varga),
      bodies: day.bodies.map((b) => ({ body: b.body, signIndex: vargaSignIndex(b.longitude, varga), retrograde: b.retrograde })),
    };
    // The "then" column follows the choice.
    const lead = rows.find((r) => r.id === pick) ?? rows[0]!;
    const phases: readonly { phase: 'before' | 'session' | 'after' | 'closed'; events: readonly DayEvent[] }[] = closed !== null
      ? (s.events.length ? [{ phase: 'closed' as const, events: s.events }] : [])
      : (['before', 'session', 'after'] as const).map((phase) => ({
        phase,
        events: s.events.filter((e) => phaseOf(clockAfter(e.jd, day.midnightJd)) === phase),
      })).filter((p) => p.events.length > 0);
    return { s, paksha, tithiName, limbLine, rows, traded, notYet, noSession, tooOld, placements, lead, phases, closed };
  };

  /*
   * The files and the printed page (0.92). They used to hold the events alone, with no zodiac, Rāhu, place or
   * clock to say what the times and signs are, and Print opened a page with nothing but its heading.
   */
  const zodiacText = `${t('zodiac.sidereal')} · ${t(`ayanamsha.${(zodiac as { ayanamsha?: string }).ayanamsha ?? 'lahiri'}` as MessageKey)}${tropical ? ` (${t('fa.day.tropicalNote')})` : ''}`;
  const settingsRows = [
    { item: t('fa.pl.exp.zodiac'), value: zodiacText },
    { item: t('fa.pl.exp.node'), value: t(`nodeType.${moment.settings.nodeType}` as MessageKey) },
    { item: t('fa.day.exp.place'), value: `${place.label} (${n(place.latitude, { maximumFractionDigits: 4 })}°, ${n(place.longitude, { maximumFractionDigits: 4 })}°)` },
    { item: t('fa.pl.exp.clock'), value: t('fa.day.exp.ist') },
    { item: t('fa.day.chartTime'), value: `${chartTime} · ${varga} · ${t(`varga.sig.${varga}` as MessageKey)}` },
    { item: t('fa.day.priceTime'), value: priceTime },
    { item: t('fa.pick.label'), value: tiles.map((id) => `${pickerCode(id)} (${instrumentById(id)!.name})`).join(', ') },
    { item: t('fa.day.rulesTitle'), value: t('fa.day.rules') },
    { item: t('fa.day.exp.thenRule'), value: t('fa.day.boldNote') },
  ];
  const phaseText = (phase: 'before' | 'session' | 'after' | 'closed', closed: string | null): string =>
    (phase === 'closed' ? closed ?? '' : t(`fa.day.phase.${phase}` as MessageKey));
  const described = (days ?? []).map((day) => ({ day, v: describe(day) }));
  const pct = (value: number, base: number): string => `${signed(value)} (${signed((value / base) * 100)}%)`;
  const dayRow = ({ day, v }: (typeof described)[number]): Record<string, string | null> => ({
    date: day.date,
    status: v.closed ?? (v.notYet ? t('fa.day.notYet') : v.traded ? t('fa.day.exp.traded') : ''),
    month: `${t(`fa.day.masa.${v.s.masa}` as MessageKey)}${v.s.adhika ? ` (${t('fa.day.adhika')})` : ''} ${t(`fa.day.paksha.${v.paksha}` as MessageKey)} ${(v.s.tithi.index % 15) + 1}`,
    tithi: v.limbLine(v.tithiName(v.s.tithi.index), v.s.tithi.next, v.s.tithi.nextAtJd, v.tithiName),
    nakshatra: v.limbLine(nak(v.s.nakshatra.index), v.s.nakshatra.next, v.s.nakshatra.nextAtJd, nak),
    moonSign: v.limbLine(rn(v.s.moonSign.index), v.s.moonSign.next, v.s.moonSign.nextAtJd, rn),
    yoga: v.limbLine(t(`yoga.${YOGA_NAMES[v.s.yoga.index]!}` as MessageKey), v.s.yoga.next, v.s.yoga.nextAtJd, (i) => t(`yoga.${YOGA_NAMES[i]!}` as MessageKey)),
    sunrise: clockAfter(v.s.sunriseJd, day.midnightJd),
    sky: [`${t('fa.day.lagna')} ${rn(v.placements.lagnaSignIndex)}`,
      ...v.placements.bodies.map((b) => `${bodyName(b.body)} ${rn(b.signIndex)}${b.retrograde ? ' ℞' : ''}`)].join(', '),
    ...Object.fromEntries(v.rows.flatMap((r) => {
      const main = r.close ?? r.latest?.value;
      return [
        [`${r.id}Close`, main === undefined ? null : price(main)],
        [`${r.id}Change`, main !== undefined && r.prevClose !== undefined ? pct(main - r.prevClose, r.prevClose) : null],
        [`${r.id}At`, r.at === null ? null : price(r.at)],
      ];
    })),
  });
  const dayColumns = [
    { key: 'date', label: t('fa.day.date'), layer: 'input' as const },
    { key: 'status', label: t('fa.day.exp.status'), layer: 'outcome' as const },
    { key: 'month', label: t('fa.day.month'), layer: 'measurement' as const },
    { key: 'tithi', label: t('fa.day.tithi'), layer: 'measurement' as const },
    { key: 'nakshatra', label: t('fa.day.nakshatra'), layer: 'measurement' as const },
    { key: 'moonSign', label: t('fa.day.moonSign'), layer: 'measurement' as const },
    { key: 'yoga', label: t('fa.day.yoga'), layer: 'measurement' as const },
    { key: 'sunrise', label: t('fa.day.sunrise'), layer: 'measurement' as const },
    { key: 'sky', label: `${varga} · ${t('fa.day.chartAt', { time: chartTime })}`, layer: 'measurement' as const },
    ...tiles.flatMap((id) => [
      { key: `${id}Close`, label: `${pickerCode(id)} · ${t('fa.day.close')}`, layer: 'outcome' as const },
      { key: `${id}Change`, label: `${pickerCode(id)} · ${t('fa.day.exp.change')}`, layer: 'outcome' as const },
      { key: `${id}At`, label: `${pickerCode(id)} · ${t('fa.day.at', { time: priceTime })}`, layer: 'outcome' as const },
    ]),
  ];
  const eventRows = ({ day, v }: (typeof described)[number], ids: readonly string[]) => v.phases.flatMap(({ phase, events }) => events.map((e) => {
    const time = clockAfter(e.jd, day.midnightJd);
    const text = eventText(e);
    const then = Object.fromEntries(ids.map((id) => {
      const bars = intraday.bars[instrumentById(id)!.symbol];
      return [id, phase === 'session' && bars ? priceAt(bars, day.date, time) : null];
    }));
    return { date: day.date, time, phase: phaseText(phase, v.closed), event: text.main, kind: text.kind, ...then };
  }));
  const eventColumns = (ids: readonly string[], withDate: boolean) => [
    ...(withDate ? [{ key: 'date', label: t('fa.day.date'), layer: 'input' as const }] : []),
    { key: 'time', label: t('fa.day.time'), layer: 'measurement' as const },
    { key: 'phase', label: t('fa.day.exp.phase'), layer: 'measurement' as const },
    { key: 'event', label: t('fa.day.event'), layer: 'measurement' as const },
    { key: 'kind', label: t('fa.day.kind'), layer: 'measurement' as const },
    ...ids.map((id) => ({ key: id, label: `${pickerCode(id)} · ${t('fa.day.then')}`, layer: 'outcome' as const })),
  ];
  const sheets: readonly Sheet[] = described.length === 0 ? [] : [
    { name: t('fa.day.sheetName'), columns: eventColumns(tiles, true), rows: described.flatMap((x) => eventRows(x, tiles)) },
    { name: t('fa.day.exp.days'), columns: dayColumns, rows: described.map(dayRow) },
    { name: t('fa.pl.exp.settings'), columns: [{ key: 'item', label: t('fa.pl.exp.item'), layer: 'input' as const }, { key: 'value', label: t('fa.pl.exp.value'), layer: 'input' as const }], rows: settingsRows },
  ];
  // Printed: the settings, then each day as its card shows it, with its events table.
  const sections = described.length === 0 ? [] : [
    { heading: t('fa.pl.exp.settings'), paragraphs: settingsRows.map((r) => `${r.item}: ${r.value}`) },
    ...described.map((x) => {
      const r = dayRow(x);
      const lead = x.v.lead.id;
      return {
        heading: d(`${x.day.date}T00:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
        paragraphs: [
          ...(r.status ? [`${t('fa.day.exp.status')}: ${r.status}`] : []),
          ...tiles.map((id) => `${pickerCode(id)}: ${t('fa.day.close')} ${r[`${id}Close`] ?? '—'}${r[`${id}Change`] ? ` · ${r[`${id}Change`]}` : ''} · ${t('fa.day.at', { time: priceTime })} ${r[`${id}At`] ?? '—'}`),
          `${t('fa.day.month')}: ${r.month} · ${t('fa.day.tithi')}: ${r.tithi} · ${t('fa.day.nakshatra')}: ${r.nakshatra} · ${t('fa.day.moonSign')}: ${r.moonSign} · ${t('fa.day.yoga')}: ${r.yoga} · ${t('fa.day.sunrise')}: ${r.sunrise}`,
          `${varga} · ${t('fa.day.chartAt', { time: chartTime })}: ${r.sky}`,
          ...(x.v.phases.length === 0 ? [t('fa.day.noEvents')] : []),
        ],
        ...(x.v.phases.length ? { sheet: { name: t('fa.day.events'), columns: eventColumns([lead], false), rows: eventRows(x, [lead]) } } : {}),
      };
    }),
  ];

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby="day-about">
        <h3 id="day-about" className="font-semibold">{t('fa.tab.daily')}</h3>
        <p className="max-w-3xl text-sm">{t('fa.day.intro')}</p>
        {tropical ? <p role="status" className="text-xs as-text-muted">{t('fa.day.tropicalNote')}</p> : null}
        <details className="text-xs">
          <summary className="cursor-pointer py-3 font-medium">{t('fa.day.rulesTitle')}</summary>
          <p className="max-w-3xl as-text-muted">{t('fa.day.rules')}</p>
        </details>
      </section>

      <section className={CARD} aria-labelledby="day-settings">
        <h3 id="day-settings" className="sr-only">{t('fa.settings')}</h3>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label={t('fa.day.mode.label')} className="inline-flex rounded-md border as-border-strong text-sm">
            {(['single', 'range'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                className={`min-h-[44px] cursor-pointer px-4 transition-colors duration-150 first:rounded-l-md last:rounded-r-md ${mode === m ? 'font-semibold' : 'as-hover-inset as-text-muted'}`}
                style={mode === m ? { background: 'var(--as-accent)', color: 'var(--as-on-accent)' } : undefined}>
                {t(`fa.day.mode.${m}` as MessageKey)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="text-xs as-text-muted">
              {loadingPrices ? t('fa.day.loadingPrices') : fiveSpan ? t('fa.day.intradayUpTo', { from: fiveSpan.first, to: fiveSpan.last }) : ''}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm sm:flex sm:flex-wrap sm:items-end">
          {mode === 'single' ? (
            <div className="col-span-2 flex flex-col gap-1">
              <label htmlFor="day-date" className="text-xs as-text-muted">{t('fa.day.date')}</label>
              <div className="flex items-stretch gap-1">
                <button type="button" className={`${BUTTON} min-h-[44px] min-w-[44px] cursor-pointer`} aria-label={t('fa.day.prevDay')} title={t('fa.day.prevDay')} onClick={() => setDate(stepWeekday(date, -1))}>‹</button>
                <input id="day-date" type="date" className={`${FIELD} min-h-[44px] flex-1 sm:flex-none`} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
                <button type="button" className={`${BUTTON} min-h-[44px] min-w-[44px] cursor-pointer`} aria-label={t('fa.day.nextDay')} title={t('fa.day.nextDay')} onClick={() => setDate(stepWeekday(date, 1))}>›</button>
              </div>
            </div>
          ) : (
            <>
              <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.from')}</span>
                <input type="date" className={`${FIELD} min-h-[44px] w-full`} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
              <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.to')}</span>
                <input type="date" className={`${FIELD} min-h-[44px] w-full`} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
            </>
          )}
          <label className="col-span-2 flex min-w-0 max-w-full flex-col gap-1 sm:col-span-1"><span className="text-xs as-text-muted">{t('vedic.varga.label')}</span>
            {/* The options' long names would otherwise widen the select past a phone's screen. */}
            <select className={`${FIELD} min-h-[44px] w-full max-w-full cursor-pointer sm:w-auto`} value={varga} onChange={(e) => setVarga(e.target.value as Varga)}>
              {VARGAS.map((v) => <option key={v} value={v}>{v} · {t(`varga.sig.${v}` as MessageKey)}</option>)}
            </select></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('vedic.layout.label')}</span>
            <select className={`${FIELD} min-h-[44px] w-full cursor-pointer`} value={style} onChange={(e) => setStyle(e.target.value as VedicLayoutStyle)}>
              <option value="north">{t('vedic.layout.north')}</option>
              <option value="south">{t('vedic.layout.south')}</option>
            </select></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.chartTime')}</span>
            <input type="time" className={`${FIELD} min-h-[44px] w-full`} value={chartTime} onChange={(e) => validTime(e.target.value) && setChartTime(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.priceTime')}</span>
            <input type="time" className={`${FIELD} min-h-[44px] w-full`} value={priceTime} onChange={(e) => validTime(e.target.value) && setPriceTime(e.target.value)} /></label>
          <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
            <span id="day-pick-label" className="text-xs as-text-muted">{t('fa.pick.label')}</span>
            <InstrumentPicker value={pick} onChange={setPick} labelId="day-pick-label" />
          </div>
          {mode === 'range' ? <label className="col-span-2 flex min-h-[44px] cursor-pointer items-center gap-2"><input type="checkbox" checked={weekends} onChange={(e) => setWeekends(e.target.checked)} />{t('fa.day.weekends')}</label> : null}
        </div>
        <p className="text-xs as-text-muted">{t('fa.day.placeNote', { place: place.label })} {t('fa.day.after24')}</p>
        {mode === 'range' && from > to ? <p role="alert" className="text-sm" style={{ color: 'var(--as-danger-ink)' }}>{t('fa.day.badRange')}</p> : null}
        {dates.cut ? <p role="status" className="text-sm">{t('fa.day.cut', { n: n(MAX_DAYS) })}</p> : null}
        {Object.entries(intraday.errors).map(([symbol, code]) => (
          <p key={symbol} role="alert" className="text-xs" style={{ color: 'var(--as-danger-ink)' }}>{t('fa.day.intradayFailed', { symbol, code })}</p>
        ))}
        <div className="border-t as-border-hair pt-3">
          <ExportBar baseName={mode === 'single' ? `market-diary-${date}` : `market-diary-${from}-${to}`} sheets={sheets} title={t('fa.tab.daily')} sections={sections} disabled={!days || days.length === 0} />
        </div>
      </section>

      {failed ? <p role="alert" className="text-sm" style={{ color: 'var(--as-danger-ink)' }}>{t('fa.day.failed')}</p> : null}
      {days === null ? (
        // Space held for the card that is coming, so the page does not jump when it arrives.
        <div className={CARD} aria-busy="true">
          <p role="status" className="text-sm as-text-muted">{progress ? t('fa.day.computing', { done: n(progress.done), total: n(progress.total) }) : t('fa.status.running')}</p>
          <div className="h-72 animate-pulse rounded-lg motion-reduce:animate-none" style={{ background: 'var(--as-raised)' }} />
        </div>
      ) : null}

      {(days ?? []).map((day) => {
        const { s, paksha, tithiName, limbLine, rows, traded, notYet, tooOld, placements, lead, phases, closed } = describe(day);
        return (
          <section key={day.date} className={`${CARD} space-y-4`} aria-label={d(`${day.date}T00:00:00Z`, { dateStyle: 'full', timeZone: 'UTC' })}>
            <h3 className="text-base font-semibold">{d(`${day.date}T00:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>

            <div>
              <h4 className="sr-only">{t('fa.day.prices')}</h4>
              {!traded && !rows.some((r) => r.loaded || r.five) ? <p className="text-sm as-text-muted">{loadingPrices ? t('fa.day.loadingPrices') : t('fa.day.noData')}</p>
                : closed !== null ? <p className="text-sm" data-part="diary-closed">{closed}</p>
                  : notYet ? <p className="text-sm as-text-muted">{t('fa.day.notYet')}</p> : (
                    <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                      {rows.map((r) => {
                        const main = r.close ?? r.latest?.value;
                        return (
                          <div key={r.id} className="@container min-w-0 rounded-lg border as-border-hair p-3" style={{ background: 'var(--as-raised)' }}>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs as-text-muted">
                              <span className="font-semibold tracking-wide" title={instrumentById(r.id)!.name}>{pickerCode(r.id)}</span>
                              <span>{r.close !== undefined ? t('fa.day.close') : r.latest ? (r.latest.time >= '15:25' ? t('fa.day.closeFive') : t('fa.day.latest', { time: r.latest.time })) : t('fa.day.close')}</span>
                            </div>
                            <p className="mt-1 text-2xl font-semibold tabular-nums" style={{ fontFamily: 'var(--as-font-numeric)' }}>{main === undefined ? '—' : price(main)}</p>
                            {main !== undefined && r.prevClose !== undefined ? <Change value={main - r.prevClose} base={r.prevClose} signed={signed} n={n} /> : null}
                            {main !== undefined && r.range ? <DayRange range={r.range} close={main} price={price} t={t} /> : null}
                            <div className="mt-2 flex flex-wrap items-baseline gap-x-2 border-t as-border-hair pt-2 text-sm">
                              <span className="text-xs as-text-muted">{t('fa.day.at', { time: priceTime })}</span>
                              <span className="font-medium tabular-nums">{r.at === null ? '—' : price(r.at)}</span>
                              {r.at !== null && r.prevClose !== undefined ? <Change value={r.at - r.prevClose} base={r.prevClose} signed={signed} n={n} small /> : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
              {tooOld && traded ? <p className="mt-1 text-xs as-text-muted">{t('fa.day.tooOld')}</p> : null}
            </div>

            <div className="grid gap-4 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:items-start">
              <figure className="mx-auto w-full max-w-[300px] space-y-1 md:mx-0">
                <VedicChartFigure chart={NO_CHART} style={style} varga={varga} size={300} theme={chartTheme} tinted className="w-full"
                  label={`${varga} · ${t('fa.day.chartAt', { time: chartTime })}`}
                  placements={placements} />
                <figcaption className="text-xs as-text-muted">{varga} · {t(`varga.sig.${varga}` as MessageKey)} · {t('fa.day.chartAt', { time: chartTime })} · {t('fa.day.lagna')}: {rn(placements.lagnaSignIndex)}</figcaption>
              </figure>

              <div className="min-w-0">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide as-text-muted">{t('fa.day.panchang')}</h4>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  <dt className="as-text-muted">{t('fa.day.month')}</dt>
                  <dd>{t(`fa.day.masa.${s.masa}` as MessageKey)}{s.adhika ? ` (${t('fa.day.adhika')})` : ''} {t(`fa.day.paksha.${paksha}` as MessageKey)} {n((s.tithi.index % 15) + 1)}</dd>
                  <dt className="as-text-muted">{t('fa.day.tithi')}</dt>
                  <dd>{limbLine(tithiName(s.tithi.index), s.tithi.next, s.tithi.nextAtJd, tithiName)}</dd>
                  <dt className="as-text-muted">{t('fa.day.nakshatra')}</dt>
                  <dd>{limbLine(nak(s.nakshatra.index), s.nakshatra.next, s.nakshatra.nextAtJd, nak)}</dd>
                  <dt className="as-text-muted">{t('fa.day.moonSign')}</dt>
                  <dd>{limbLine(rn(s.moonSign.index), s.moonSign.next, s.moonSign.nextAtJd, rn)}</dd>
                  <dt className="as-text-muted">{t('fa.day.yoga')}</dt>
                  <dd>{limbLine(t(`yoga.${YOGA_NAMES[s.yoga.index]!}` as MessageKey), s.yoga.next, s.yoga.nextAtJd, (i) => t(`yoga.${YOGA_NAMES[i]!}` as MessageKey))}</dd>
                  <dt className="as-text-muted">{t('fa.day.sunrise')}</dt>
                  <dd className="tabular-nums">{clockAfter(s.sunriseJd, day.midnightJd)}</dd>
                </dl>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-1 text-left text-xs font-semibold uppercase tracking-wide as-text-muted">{t('fa.day.events')}</caption>
                <thead><tr className="border-b as-border-hair">
                  <th scope="col" className={`${TH} w-16`}>{t('fa.day.time')}</th>
                  <th scope="col" className={TH}>{t('fa.day.event')}</th>
                  <th scope="col" className={`${TH} text-right`}>{pickerCode(lead.id)} · {t('fa.day.then')}</th>
                </tr></thead>
                {phases.length === 0 ? <tbody><tr><td className={TD} colSpan={3}>{t('fa.day.noEvents')}</td></tr></tbody> : phases.map(({ phase, events }) => (
                  <tbody key={phase}>
                    <tr><th scope="colgroup" colSpan={3} className="px-2 pb-1 pt-3 text-left text-xs font-medium as-text-muted">{phaseText(phase, closed)}</th></tr>
                    {events.map((e) => {
                      const time = clockAfter(e.jd, day.midnightJd);
                      const inSession = phase === 'session';
                      const then = lead.five && inSession ? priceAt(lead.five, day.date, time) : null;
                      const text = eventText(e);
                      return (
                        <tr key={`${e.jd}-${e.a}-${e.b}-${e.kind}`} data-session={inSession ? 'true' : undefined}
                          className={`border-t as-border-hair ${inSession ? 'font-medium' : ''}`}
                          style={inSession ? { background: 'color-mix(in srgb, var(--as-accent) 10%, transparent)' } : undefined}>
                          <td className={TD}>{time}</td>
                          <td className="px-2 py-1.5 align-top">{text.main} <span className="text-xs font-normal as-text-muted">· {text.kind}</span></td>
                          <td className={`${TD} text-right`}>{then === null ? (inSession ? <span className="as-text-muted">—</span> : '') : (
                            <>{price(then)}{lead.prevClose !== undefined ? <span className="block"><Change value={then - lead.prevClose} base={lead.prevClose} signed={signed} n={n} small /></span> : null}</>
                          )}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
              <p className="mt-2 text-xs as-text-muted">{t('fa.day.boldNote')}</p>
            </div>
          </section>
        );
      })}

      <details className={CARD}>
        <summary className="cursor-pointer py-3 font-semibold">{t('fa.day.prices')}</summary>
        <p className="text-xs as-text-muted">{t('fa.day.intradayNote')}</p>
        <div className="grid gap-2 md:grid-cols-2">{tiles.map((id) => <DatasetCard key={id} instrumentId={id} compact />)}</div>
      </details>
    </div>
  );
}

/** A change from the previous close: its sign and percentage carry the meaning; the colour only repeats it. */
/**
 * The day's open, high and low under the close (0.64): three columns in a wide
 * tile, label-and-value rows in a narrow one, and a bar from low to high with
 * the move from open to close drawn on it. The bar repeats the numbers above
 * it, so it is hidden from screen readers.
 */
function DayRange({ range, close, price, t }: {
  range: { readonly open: number; readonly high: number; readonly low: number }; close: number;
  price: (v: number) => string; t: ReturnType<typeof useTranslator>['t'];
}): JSX.Element {
  const high = Math.max(range.high, close, range.open);
  const low = Math.min(range.low, close, range.open);
  const span = high - low;
  const at = (v: number): number => (span > 0 ? ((v - low) / span) * 100 : 50);
  const up = close >= range.open;
  const cells = [['open', range.open], ['high', high], ['low', low]] as const;
  return (
    <div className="mt-2" role="group" aria-label={t('fa.day.range')}>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 @[15rem]:grid-cols-3">
        {cells.map(([k, v]) => (
          <div key={k} className="flex min-w-0 items-baseline justify-between gap-2 @[15rem]:block">
            <dt className="text-xs as-text-muted">{t(`fa.day.${k}` as MessageKey)}</dt>
            <dd className="text-sm font-medium tabular-nums" style={{ fontFamily: 'var(--as-font-numeric)' }}>{price(v)}</dd>
          </div>
        ))}
      </dl>
      <div aria-hidden="true" className="relative mt-2 h-1.5 rounded-full" style={{ background: 'var(--as-border-strong)' }}>
        <div className="absolute inset-y-0 rounded-full" style={{
          left: `${Math.min(at(range.open), at(close))}%`, width: `max(2px, ${Math.abs(at(close) - at(range.open))}%)`,
          background: up ? 'var(--as-success-ink)' : 'var(--as-danger-ink)',
        }} />
        <div className="absolute -top-1 h-3.5 w-0.5 rounded-full" style={{ left: `calc(${at(close)}% - 1px)`, background: 'var(--as-ink)' }} />
      </div>
    </div>
  );
}

function Change({ value, base, signed, n, small }: {
  value: number; base: number; signed: (v: number) => string;
  n: (v: number, o?: Intl.NumberFormatOptions) => string; small?: boolean;
}): JSX.Element {
  const pct = base === 0 ? 0 : (value / base) * 100;
  const color = value > 0 ? 'var(--as-success-ink)' : value < 0 ? 'var(--as-danger-ink)' : undefined;
  return (
    <span className={`tabular-nums ${small ? 'text-xs' : 'text-sm font-medium'}`} style={color ? { color } : undefined}>
      {signed(value)} ({value > 0 ? '+' : value < 0 ? '−' : ''}{n(Math.abs(pct), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)
    </span>
  );
}
