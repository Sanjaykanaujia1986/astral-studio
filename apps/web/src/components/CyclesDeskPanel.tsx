/**
 * Cycles desk (0.100): a page of its own laid out for cycle work the way
 * SE_Cycles is (P1 and P2 planet lists, each geocentric or heliocentric, an
 * aspect list with an orb per angle, numbered calculations, a time zone and a
 * date format), driven by `runDesk` in @astro/engine. Implemented
 * independently; nothing of SE_Cycles is copied.
 *
 * The choices are kept on this device, so the page opens the way it was left.
 * Natal planets come from the desk's own person (0.105), typed or picked here;
 * the chart open in Chart Studio is left alone.
 */
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import {
  calculateNatalChart,
  natalDeskPoints,
  degreeDeskPoint,
  cycleDays,
  julianDay,
  DESK_ANGLES,
  type DeskAction,
  type DeskAspect,
  type DeskBody,
  type DeskEvent,
  type DeskMover,
  type DeskPoint,
  type ZodiacMode,
  type BirthData,
  type ChartSettings,
  type NatalChart,
} from '@astro/engine';
import { BodyGlyph, formatLongitude, splitForDisplay } from '@astro/ui';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../lib/engine.js';
import { engineErrorCode, engineErrorKey } from '../lib/engineError.js';
import { searchDesk, cancelSearches } from '../lib/search.js';
import { useChartStore } from '../state/chart.js';
import { CsvButton, type CsvRow } from './CsvButton.js';
import { BirthForm } from './BirthForm.js';
import { PartnerPicker } from './PartnerPicker.js';

const BODIES: readonly DeskBody[] = [
  'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
  'meanNode', 'trueNode', 'lilith', 'trueLilith', 'earth', 'chiron', 'pholus', 'ceres', 'pallas', 'juno', 'vesta',
];
/** No place seen from the Sun. */
const GEO_ONLY: ReadonlySet<DeskBody> = new Set(['sun', 'moon', 'meanNode', 'trueNode', 'lilith', 'trueLilith']);
const ZODIAC_CHOICES = ['tropical', 'lahiri', 'krishnamurti', 'raman'] as const;
type ZodiacChoice = (typeof ZODIAC_CHOICES)[number];
type DateFormat = 'locale' | 'dmy' | 'ymd';
const MAX_ROWS = 2000;
const STORAGE_KEY = 'astro.desk.settings';

interface AngleSetting { readonly on: boolean; readonly orb: number }

interface Settings {
  readonly fromDate: string;
  readonly toDate: string;
  /**
   * A place's time zone (Asia/Kolkata, America/New_York), which follows its
   * summer time, or a fixed offset such as "UTC+5:30" (0.100.1; it was a fixed
   * number of hours, an hour wrong for half the year where clocks change).
   */
  readonly zone: string;
  readonly dateFormat: DateFormat;
  readonly angles: Readonly<Record<string, AngleSetting>>;
  readonly custom: { readonly on: boolean; readonly angle: number; readonly orb: number };
  readonly parallel: AngleSetting;
  readonly contraParallel: AngleSetting;
  readonly p1: readonly DeskBody[];
  readonly p2: readonly DeskBody[];
  readonly p1Helio: boolean;
  readonly p2Helio: boolean;
  readonly mode: 'transit' | 'natal';
  readonly ignoreDuplicates: boolean;
  readonly zodiac: ZodiacChoice;
  readonly useLatitudes: boolean;
  readonly checkEclipses: boolean;
  readonly degree: number;
  /** The desk's own person (0.105): natal searches and the printout use it. */
  readonly person?: { readonly birth: BirthData; readonly settings: Partial<ChartSettings> } | null;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function defaults(): Settings {
  const now = Date.now();
  const on = new Set(['000', '060', '090', '120', '180']);
  return {
    fromDate: isoDay(now),
    toDate: isoDay(now + 365 * 86_400_000),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    dateFormat: 'locale',
    angles: Object.fromEntries(DESK_ANGLES.map((a) => [a.code, { on: on.has(a.code), orb: a.angle === 0 ? 3 : 2 }])),
    custom: { on: false, angle: 20, orb: 2 },
    parallel: { on: true, orb: 1 },
    contraParallel: { on: true, orb: 1 },
    p1: ['sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'],
    p2: ['sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'],
    p1Helio: false,
    p2Helio: false,
    mode: 'transit',
    ignoreDuplicates: true,
    // A fresh desk starts in the open chart's zodiac.
    zodiac: choiceOf(useChartStore.getState().chart?.settings.zodiac),
    useLatitudes: false,
    checkEclipses: false,
    degree: 0,
  };
}

function load(): Settings {
  const base = defaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<Settings> & { tzHours?: number };
    // Kept before 0.100.1 as hours from UTC: keep it as that fixed offset.
    const zone = saved.zone ?? (typeof saved.tzHours === 'number' ? zoneLabel(saved.tzHours) : base.zone);
    const { tzHours: _old, ...rest } = saved;
    return { ...base, ...rest, zone, angles: { ...base.angles, ...(saved.angles ?? {}) } };
  } catch {
    return base;
  }
}

function choiceOf(zodiac: ZodiacMode | undefined): ZodiacChoice {
  if (!zodiac || zodiac.kind !== 'sidereal') return 'tropical';
  return (ZODIAC_CHOICES as readonly string[]).includes(zodiac.ayanamsha) ? zodiac.ayanamsha as ZodiacChoice : 'lahiri';
}

const zodiacOf = (choice: ZodiacChoice): ZodiacMode => (choice === 'tropical'
  ? { kind: 'tropical' }
  : { kind: 'sidereal', ayanamsha: choice });

const FIELD = 'rounded-md border px-2 py-1 text-sm';
const fieldStyle = { borderColor: 'var(--as-border-strong)', background: 'var(--as-surface)', color: 'var(--as-ink)' };
const mutedStyle = { color: 'var(--as-ink-muted)' };
const TH = 'px-2 py-1.5 text-left align-bottom font-medium as-label';
const TD = 'px-2 py-1.5 whitespace-nowrap tabular-nums';

/** "UTC+5:30". */
export function zoneLabel(hours: number): string {
  const sign = hours < 0 ? '−' : '+';
  const minutes = Math.round(Math.abs(hours) * 60);
  return `UTC${sign}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

const FIXED = /^UTC\s*([+\-−])\s*(\d{1,2})(?::(\d{2}))?$/i;
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Minutes a zone is ahead of UTC at an instant, or null for an unknown zone.
 * A place's zone gives the offset in force then, summer time included.
 */
export function zoneOffsetMinutes(zone: string, ms: number): number | null {
  const fixed = FIXED.exec(zone.trim());
  if (fixed) {
    const minutes = Number(fixed[2]) * 60 + Number(fixed[3] ?? 0);
    return minutes > 14 * 60 ? null : (fixed[1] === '+' ? minutes : -minutes);
  }
  if (zone.trim().toUpperCase() === 'UTC') return 0;
  let format = formatters.get(zone);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch {
      return null;
    }
    formatters.set(zone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
  return Math.round((wall - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** The UTC instant of local midnight starting a calendar day in a zone. */
export function zoneMidnightMs(zone: string, year: number, month: number, day: number): number | null {
  const guess = Date.UTC(year, month - 1, day);
  const first = zoneOffsetMinutes(zone, guess);
  if (first === null) return null;
  const second = zoneOffsetMinutes(zone, guess - first * 60_000)!;
  return guess - second * 60_000;
}

const ZONE_NAMES: readonly string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    return [];
  }
})();

export function CyclesDeskPanel(): JSX.Element {
  const { t, n, d } = useTranslator();
  const [s, setS] = useState<Settings>(load);
  const [chart, setChart] = useState<NatalChart | null>(null);
  const [editingPerson, setEditingPerson] = useState(false);
  const [personError, setPersonError] = useState<string | null>(null);
  const [events, setEvents] = useState<readonly DeskEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: not kept */ }
  }, [s]);

  // The person is kept as typed and cast here, so a reload brings the same chart back.
  const person = s.person;
  useEffect(() => {
    if (!person) { setChart(null); return; }
    let live = true;
    setPersonError(null);
    getProvider()
      .then((provider) => { if (live) setChart(calculateNatalChart(provider, person.birth, { settings: person.settings })); })
      .catch((cause: unknown) => { if (live) { setChart(null); setPersonError(t(engineErrorKey(cause, 'desk person failed'))); } });
    return () => { live = false; };
  }, [person, t]);

  const usePerson = (birth: BirthData, settings: Partial<ChartSettings>) => {
    setS((prev) => ({ ...prev, person: { birth, settings }, mode: 'natal' }));
    setEditingPerson(false);
    setEvents(null);
  };

  const pad2 = (v: number) => String(v).padStart(2, '0');
  const personLine = (b: BirthData): string => [
    b.name,
    `${d(`${String(b.date.year).padStart(4, '0')}-${pad2(b.date.month)}-${pad2(b.date.day)}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' })}${b.time ? ` ${pad2(b.time.hour)}:${pad2(b.time.minute)}` : ''}`,
    b.place.label ?? `${n(b.place.latitude, { maximumFractionDigits: 4 })}°, ${n(b.place.longitude, { maximumFractionDigits: 4 })}°`,
  ].filter(Boolean).join(' · ');

  // Paper is light whatever the screen is: the page prints in the light theme, then goes back.
  const printDesk = () => {
    const root = document.documentElement;
    const before = root.dataset.theme;
    root.dataset.theme = 'light';
    const restore = () => {
      if (before === undefined) delete root.dataset.theme; else root.dataset.theme = before;
      globalThis.removeEventListener('afterprint', restore);
    };
    globalThis.addEventListener('afterprint', restore);
    void (document.fonts?.ready ?? Promise.resolve()).then(() => globalThis.print());
  };

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const toggleBody = (list: 'p1' | 'p2', body: DeskBody) => setS((prev) => ({
    ...prev, [list]: prev[list].includes(body) ? prev[list].filter((b) => b !== body) : [...prev[list], body],
  }));
  /**
   * Natal searches use the open chart's zodiac (0.100.1): a sidereal chart's
   * solar return differs from the tropical one by about 12 hours, because the
   * ayanamsha has grown since birth.
   */
  const natalZodiac: ZodiacMode | null = s.mode === 'natal' && chart ? chart.settings.zodiac : null;
  const zodiacInUse: ZodiacMode = natalZodiac ?? zodiacOf(s.zodiac);
  const zodiacName = (zodiac: ZodiacMode): string => (zodiac.kind === 'tropical'
    ? t('zodiac.tropical')
    : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${zodiac.ayanamsha}` as MessageKey)}`);
  const coordinate = t(s.useLatitudes ? 'desk.coordinate.latitude' : 'desk.coordinate.declination');
  const bodyName = (body: DeskBody) => t(`body.${body}` as MessageKey);

  const usable = (body: DeskBody, helio: boolean) => (helio ? !GEO_ONLY.has(body) : body !== 'earth');
  const movers = (list: readonly DeskBody[], helio: boolean): DeskMover[] => list
    .filter((b) => usable(b, helio))
    .map((body) => ({ kind: 'moving', body, frame: helio ? 'heliocentric' : 'geocentric' }));

  const aspects = (): DeskAspect[] => {
    const out: DeskAspect[] = DESK_ANGLES.filter((a) => s.angles[a.code]?.on).map((a) => ({
      code: a.code, angle: a.angle, orb: s.angles[a.code]!.orb, ...(a.name ? { name: a.name } : {}),
    }));
    // A custom angle equal to a ticked one would list every hit twice (0.100.1).
    if (s.custom.on && s.custom.angle >= 0 && s.custom.angle <= 180 && !out.some((a) => Math.abs(a.angle - s.custom.angle) < 1e-6)) {
      out.push({ code: n(s.custom.angle, { maximumFractionDigits: 2 }), angle: s.custom.angle, orb: s.custom.orb });
    }
    return out;
  };

  const run = async (action: DeskAction, toDegree = false) => {
    setError(null);
    // A cleared date field is '' (0.103: it reached Intl as an invalid time and crashed).
    const whole = (d: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (!whole(s.fromDate) || !whole(s.toDate)) { setError(t('desk.needDates')); return; }
    const [fy, fm, fd] = s.fromDate.split('-').map(Number);
    const [ty, tm, td] = s.toDate.split('-').map(Number);
    const startMs = zoneMidnightMs(s.zone, fy!, fm!, fd!);
    const endMs = zoneMidnightMs(s.zone, ty!, tm!, td! + 1);
    if (startMs === null || endMs === null) { setError(t('desk.badZone', { zone: s.zone })); return; }
    const fromJd = julianDay({ year: 1970, month: 1, day: 1 }, 0) + startMs / 86_400_000;
    const toJd = julianDay({ year: 1970, month: 1, day: 1 }, 0) + endMs / 86_400_000;
    if (!(toJd > fromJd)) { setError(t('desk.badRange')); return; }
    if (toJd - fromJd > 50 * 365.25) { setError(t('desk.tooLong')); return; }
    const p1 = movers(s.p1, s.p1Helio);
    const zodiac = zodiacInUse;
    const provider = await getProvider();
    let p2: DeskPoint[];
    if (toDegree) p2 = [degreeDeskPoint(((s.degree % 360) + 360) % 360)];
    else if (s.mode === 'natal' && chart) p2 = natalDeskPoints(provider, chart.jdUT, movers(s.p2, s.p2Helio), zodiac);
    else p2 = movers(s.p2, s.p2Helio);
    const pairs = action === 'aspects' || action === 'influence' || action === 'parallels' || action === 'aspectsAndParallels';
    const list = aspects();
    const anyParallel = s.parallel.on || s.contraParallel.on;
    if (p1.length === 0 || (pairs && p2.length === 0)) { setError(t('desk.nothingChosen')); return; }
    // Say what is missing rather than search for nothing and report "no events" (0.100.1).
    if ((action === 'aspects' || action === 'influence') && list.length === 0) { setError(t('desk.noAngles')); return; }
    if (action === 'parallels' && !anyParallel) { setError(t('desk.noParallels')); return; }
    if (action === 'aspectsAndParallels' && list.length === 0 && !anyParallel) { setError(t('desk.noAngles')); return; }
    const withParallels = action === 'parallels' || action === 'aspectsAndParallels';
    const mine = ++generation.current;
    setBusy(true);
    setEvents(null);
    try {
      // Off the page's thread: a long search no longer freezes the page, and Stop ends it.
      const found = await searchDesk({
        action, fromJd, toJd, p1, p2,
        aspects: action === 'parallels' ? [] : list,
        ...(withParallels && s.parallel.on ? { parallel: s.parallel.orb } : {}),
        ...(withParallels && s.contraParallel.on ? { contraParallel: s.contraParallel.orb } : {}),
        zodiac,
        coordinate: s.useLatitudes ? 'latitude' : 'declination',
        ignoreDuplicates: s.ignoreDuplicates,
        checkEclipses: s.checkEclipses,
      });
      if (mine === generation.current) setEvents(found);
    } catch (caught) {
      const code = (caught as { code?: string }).code;
      // A coded engine error in the reader's language; anything else as the worker said it.
      const coded = engineErrorCode(caught);
      if (mine === generation.current && code !== 'CANCELLED') setError(coded ? t(`error.${coded}` as MessageKey) : caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (mine === generation.current) setBusy(false);
    }
  };

  const stop = () => {
    generation.current += 1;
    cancelSearches();
    setBusy(false);
  };

  const when = (jd: number | null | undefined): string => {
    if (jd === null || jd === undefined) return t('desk.outside');
    const utcMs = (jd - 2440587.5) * 86_400_000;
    const local = new Date(utcMs + (zoneOffsetMinutes(s.zone, utcMs) ?? 0) * 60_000);
    const p = (v: number) => String(v).padStart(2, '0');
    const time = `${p(local.getUTCHours())}:${p(local.getUTCMinutes())}`;
    if (s.dateFormat === 'ymd') return `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())} ${time}`;
    if (s.dateFormat === 'dmy') return `${p(local.getUTCDate())}/${p(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ${time}`;
    return d(local.toISOString(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  };

  const pointName = (point: DeskPoint | undefined): string => {
    if (!point) return '';
    if (point.kind === 'fixed') {
      if (point.id === 'degree') return position(point.longitude);
      const name = bodyName(point.body!);
      return t('desk.natalMark', { body: point.frame === 'heliocentric' ? t('desk.helioMark', { body: name }) : name });
    }
    const name = bodyName(point.body);
    return point.frame === 'heliocentric' ? t('desk.helioMark', { body: name }) : name;
  };

  function position(longitude: number): string {
    return formatLongitude(longitude, { precision: 'minute', signLabel: t(`sign.${splitForDisplay(longitude, 'minute').sign}` as MessageKey) });
  }

  const cycleText = (speed: number, nearStation = false): string => {
    if (nearStation) return t('transit.nearStation');
    const days = cycleDays(speed);
    if (!Number.isFinite(days)) return '—';
    const f = (v: number) => n(v, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    if (days < 60) return t('desk.cycle.days', { value: f(days) });
    if (days < 730) return t('desk.cycle.months', { value: f(days / 30.4375) });
    return t('desk.cycle.years', { value: f(days / 365.25) });
  };

  const describe = (e: DeskEvent): string => {
    const body = pointName(e.a);
    switch (e.kind) {
      case 'aspect':
      case 'parallel': return `${body} ${e.code} ${pointName(e.b)}`;
      case 'ingress': return t(e.direction === 'retrograde' ? 'desk.ingressBack' : 'desk.ingress', {
        body, sign: t(`sign.${['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'][e.value!]}` as MessageKey),
      });
      case 'station': return t(e.direction === 'retrograde' ? 'desk.station.retrograde' : 'desk.station.direct', { body, position: position(e.value!) });
      case 'zeroCross': return t(e.direction === 'north' ? 'desk.zero.north' : 'desk.zero.south', { body, coordinate });
      case 'extreme': return t(e.direction === 'maximum' ? 'desk.extreme.maximum' : 'desk.extreme.minimum', {
        body, coordinate, value: `${n(e.value!, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}°`,
      });
      default: return body;
    }
  };

  const note = (e: DeskEvent): string => {
    if (e.eclipse) return t('desk.eclipse', { type: t(`skyEvents.eclipseType.${e.eclipse}` as MessageKey) });
    // Where a parallel meets (0.100.2): the first body's declination or latitude.
    if (e.kind === 'parallel' && e.value !== undefined) {
      return t('desk.parallelAt', {
        body: pointName(e.a),
        value: t(e.value >= 0 ? 'skyEvents.latitude.north' : 'skyEvents.latitude.south', { value: n(Math.abs(e.value), { maximumFractionDigits: 2, minimumFractionDigits: 2 }) }),
      });
    }
    return '';
  };

  const anyInfluence = events?.some((e) => e.startJd !== undefined) ?? false;
  const anyPass = events?.some((e) => e.totalPasses !== undefined) ?? false;
  const zone = s.zone;

  const csvRows = useMemo<CsvRow[]>(() => (events ?? []).map((e) => ({
    time: when(e.jd), utc: e.utcIso, event: describe(e), speed: Number(e.speed.toFixed(6)),
    cycle: e.kind === 'aspect' ? cycleText(e.speed, e.nearStation) : '',
    pass: e.totalPasses ? `${e.passIndex}/${e.totalPasses}` : '',
    start: e.startJd !== undefined ? when(e.startJd) : '', end: e.endJd !== undefined ? when(e.endJd) : '',
    note: note(e),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [events, s.zone, s.dateFormat, s.useLatitudes, t]);

  const actions: { action: DeskAction; label: string }[] = [
    { action: 'aspects', label: t('desk.action.aspects') },
    { action: 'ingresses', label: t('desk.action.ingresses') },
    { action: 'stations', label: t('desk.action.stations') },
    { action: 'parallels', label: t('desk.action.parallels', { coordinate }) },
    { action: 'zeroCross', label: t('desk.action.zeroCross', { coordinate }) },
    { action: 'extremes', label: t('desk.action.extremes', { coordinate }) },
    { action: 'influence', label: t('desk.action.influence') },
    { action: 'aspectsAndParallels', label: t('desk.action.aspectsAndParallels') },
  ];

  const planetList = (list: 'p1' | 'p2', helioKey: 'p1Helio' | 'p2Helio') => (
    <fieldset className="min-w-0" data-part={`desk-${list}`}>
      <legend className="text-sm font-medium">{t(list === 'p1' ? 'desk.p1' : 'desk.p2')}</legend>
      <label className="mt-1 flex items-center gap-2 text-xs as-text-muted">
          <input type="checkbox" className="h-4 w-4" checked={s[helioKey]} onChange={(ev) => set(helioKey, ev.target.checked)}
            aria-label={`${t(list === 'p1' ? 'desk.p1' : 'desk.p2')}: ${t('desk.helio')}`} />
          {t('desk.helio')}
      </label>
      <div className="mt-2 grid grid-cols-1 gap-y-0.5 border-t pt-2" style={{ borderColor: 'var(--as-border)' }}>
        {BODIES.map((body) => {
          const ok = usable(body, s[helioKey]);
          return (
            <label key={body} className="flex items-center gap-2 text-sm" style={ok ? undefined : { opacity: 0.45 }}>
              <input type="checkbox" className="h-4 w-4" disabled={!ok} checked={ok && s[list].includes(body)}
                onChange={() => toggleBody(list, body)} aria-label={`${t(list === 'p1' ? 'desk.p1' : 'desk.p2')}: ${bodyName(body)}`} />
              <BodyGlyph body={body} tinted />
              <span>{bodyName(body)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
        <section className="as-card space-y-3 no-print xl:col-span-2" aria-labelledby="desk-h-person" data-part="desk-person">
          <h2 className="as-h2" id="desk-h-person">{t('desk.h.person')}</h2>
          <p className="as-fineprint">{t('desk.person.hint')}</p>
          {person && !editingPerson ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="as-body as-name" data-part="desk-person-line">{personLine(person.birth)}</p>
              <button type="button" className="as-button-secondary !mt-0" onClick={() => setEditingPerson(true)}>{t('desk.person.change')}</button>
            </div>
          ) : (
            <div className="max-w-md">
              <PartnerPicker onPick={(birth) => usePerson(birth, {})} />
              <BirthForm onSubmit={usePerson} submitLabel={t('desk.person.use')} initial={person ?? null} />
            </div>
          )}
          {personError ? <p role="alert" className="as-body as-text-danger">{personError}</p> : null}
        </section>

        {/* Each block is named (0.102): three unlabelled cards read as one long form. */}
        <section className="as-card min-w-0 space-y-3 no-print" aria-labelledby="desk-h-search">
          <h2 className="as-h2" id="desk-h-search">{t('desk.h.search')}</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm"><span className="block font-medium">{t('desk.from')}</span>
              <input type="date" className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.fromDate} onChange={(ev) => set('fromDate', ev.target.value)} />
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.to')}</span>
              <input type="date" className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.toDate} onChange={(ev) => set('toDate', ev.target.value)} />
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.timeZone')}</span>
              <input type="text" list="desk-zones" spellCheck={false} className={`mt-1 w-48 ${FIELD}`} style={fieldStyle}
                aria-describedby="desk-zone-hint" aria-invalid={zoneOffsetMinutes(s.zone, Date.now()) === null}
                value={s.zone} onChange={(ev) => set('zone', ev.target.value)} />
              <datalist id="desk-zones">
                {['UTC+5:30', 'UTC', ...ZONE_NAMES].map((z) => <option key={z} value={z} />)}
              </datalist>
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.dateFormat')}</span>
              <select className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.dateFormat} onChange={(ev) => set('dateFormat', ev.target.value as DateFormat)}>
                <option value="locale">{t('desk.dateFormat.locale')}</option>
                <option value="dmy">{t('desk.dateFormat.dmy')}</option>
                <option value="ymd">{t('desk.dateFormat.ymd')}</option>
              </select>
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.zodiac')}</span>
              <select className={`mt-1 ${FIELD}`} style={fieldStyle} value={natalZodiac ? 'chart' : s.zodiac} disabled={natalZodiac !== null}
                onChange={(ev) => set('zodiac', ev.target.value as ZodiacChoice)}>
                {natalZodiac ? <option value="chart">{t('desk.zodiacFromChart', { zodiac: zodiacName(natalZodiac) })}</option> : null}
                {ZODIAC_CHOICES.map((c) => (
                  <option key={c} value={c}>{c === 'tropical' ? t('zodiac.tropical') : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${c}` as MessageKey)}`}</option>
                ))}
              </select>
            </label>
          </div>

          <p id="desk-zone-hint" className="as-fineprint">{t('desk.timeZone.hint')}</p>

          <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <legend className="sr-only">{t('desk.mode')}</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="desk-mode" checked={s.mode === 'transit'} onChange={() => set('mode', 'transit')} />{t('desk.mode.transit')}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="desk-mode" checked={s.mode === 'natal'} onChange={() => set('mode', 'natal')} />{t('desk.mode.natal')}
            </label>
            <label className="flex items-center gap-2" title={t('desk.ignoreDuplicates.hint')}>
              <input type="checkbox" className="h-4 w-4" checked={s.ignoreDuplicates} onChange={(ev) => set('ignoreDuplicates', ev.target.checked)} />{t('desk.ignoreDuplicates')}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={s.useLatitudes} onChange={(ev) => set('useLatitudes', ev.target.checked)} />{t('desk.useLatitudes')}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={s.checkEclipses} onChange={(ev) => set('checkEclipses', ev.target.checked)} />{t('desk.checkEclipses')}
            </label>
          </fieldset>
          {s.mode === 'natal' ? (
            <p className="as-fineprint" data-part="desk-natal">
              {chart
                ? t('desk.natalFrom', { name: chart.input.name ?? '', date: d(chart.utcIso, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) })
                : t('desk.natalNone')}
            </p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={t('desk.actions')}>
            {busy ? (
              <button type="button" className="as-button-primary sm:col-span-2" onClick={stop} data-action="stop">{t('desk.stop')}</button>
            ) : null}
            {actions.map((a) => (
              <button key={a.action} type="button" className="as-button-secondary justify-start text-left" disabled={busy || (s.mode === 'natal' && !chart)}
                data-action={a.action} onClick={() => void run(a.action)}>
                {a.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm"><span className="block font-medium">{t('desk.degree')}</span>
              <input type="number" min={0} max={359.99} step={0.01} className={`mt-1 w-28 ${FIELD}`} style={fieldStyle}
                value={s.degree} onChange={(ev) => { const v = Number(ev.target.value); if (Number.isFinite(v)) set('degree', v); }} />
            </label>
            <button type="button" className="as-button-secondary" disabled={busy} data-action="degree" onClick={() => void run('aspects', true)}>
              {t('desk.degreeRun')}
            </button>
            <span className="as-fineprint" data-part="desk-degree">{position(((s.degree % 360) + 360) % 360)} · {zodiacName(zodiacInUse)}</span>
          </div>
          <p className="as-fineprint">{t('desk.kept')}</p>
        </section>

        <section className="as-card space-y-3 xl:col-span-2 xl:order-last" aria-labelledby="desk-h-results" data-part="desk-results">
          <h2 className="as-h2" id="desk-h-results">{t('desk.h.results')}</h2>
          <div className="hidden print:block" data-part="desk-print-head">
            {s.mode === 'natal' && chart ? <p className="as-name text-lg">{personLine(chart.input)}</p> : null}
            <p className="as-fineprint">{t('desk.print.searched', { from: s.fromDate, to: s.toDate, zone, zodiac: zodiacName(zodiacInUse) })}</p>
          </div>
          <div aria-live="polite" className="space-y-3">
          {events === null && !busy && !error ? <p className="as-body as-text-muted">{t('desk.h.resultsEmpty')}</p> : null}
          {busy ? <p className="as-body">{t('skyEvents.searching')}</p> : null}
          {error ? <p role="alert" className="as-body" style={{ color: 'var(--as-danger)' }}>{error}</p> : null}
          {events === null ? null : events.length === 0 ? <p className="as-body">{t('skyEvents.none')}</p> : (
            <>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                      <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.time', { zone })}</th>
                      <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.event')}</th>
                      <th scope="col" className={`${TH} text-right`} style={mutedStyle}>{t('desk.column.speed')}</th>
                      <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.cycle')}</th>
                      {anyPass ? <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.pass')}</th> : null}
                      {anyInfluence ? <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.orb')}</th> : null}
                      <th scope="col" className={TH} style={mutedStyle}>{t('desk.column.note')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.slice(0, MAX_ROWS).map((e, i) => (
                      <tr key={`${e.jd}-${i}`} style={{ borderBottom: '1px solid var(--as-border)' }}>
                        <td className={TD}>{when(e.jd)}</td>
                        <td className="px-2 py-1.5">{describe(e)}</td>
                        <td className={`${TD} text-right`}>{e.kind === 'station' || e.kind === 'extreme' ? '0' : n(e.speed, { maximumFractionDigits: 4, minimumFractionDigits: 4 })}</td>
                        {/* A parallel has no cycle: 360° over a declination rate means nothing (0.100.1). */}
                        <td className={TD}>{e.kind === 'aspect' ? cycleText(e.speed, e.nearStation) : ''}</td>
                        {anyPass ? <td className={TD}>{e.totalPasses ? t('desk.pass', { index: n(e.passIndex!), total: n(e.totalPasses) }) : ''}</td> : null}
                        {anyInfluence ? <td className={TD}>{e.startJd !== undefined ? `${when(e.startJd)} – ${when(e.endJd)}` : ''}</td> : null}
                        <td className="px-2 py-1.5">{note(e)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="as-fineprint">{t('skyEvents.count', { count: n(events.length) })}</p>
                {events.length > MAX_ROWS ? <p className="as-fineprint">{t('desk.shown', { shown: n(MAX_ROWS) })}</p> : null}
                <CsvButton
                  fileName={`cycles-desk-${s.fromDate}-${s.toDate}.csv`}
                  columns={[
                    { key: 'time', label: t('desk.column.time', { zone }) }, { key: 'utc', label: 'UTC' },
                    { key: 'event', label: t('desk.column.event') }, { key: 'speed', label: t('desk.column.speed') },
                    { key: 'cycle', label: t('desk.column.cycle') }, { key: 'pass', label: t('desk.column.pass') },
                    { key: 'start', label: t('desk.column.orbFrom') }, { key: 'end', label: t('desk.column.orbTo') },
                    { key: 'note', label: t('desk.column.note') },
                  ]}
                  rows={csvRows}
                />
                <button type="button" className="as-button-secondary !mt-0 no-print" onClick={printDesk} data-action="print">{t('report.print')}</button>
              </div>
            </>
          )}
          </div>
          <p className="as-fineprint">{t('desk.method')}</p>
        </section>

      <aside className="as-card grid min-w-0 content-start gap-x-4 gap-y-3 sm:grid-cols-3 xl:w-[36rem] no-print" aria-labelledby="desk-h-setup">
        <h2 className="as-h2 sm:col-span-3" id="desk-h-setup">{t('desk.h.setup')}</h2>
        <fieldset className="min-w-0" data-part="desk-aspects">
          <legend className="text-sm font-medium">{t('desk.aspects')} · {t('desk.orb')}</legend>
          <div className="mt-1 grid gap-y-0.5">
            {DESK_ANGLES.map((a) => {
              const v = s.angles[a.code]!;
              return (
                <div key={a.code} className="flex items-center gap-2 text-sm tabular-nums">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="h-4 w-4" checked={v.on} aria-label={a.code}
                      onChange={(ev) => set('angles', { ...s.angles, [a.code]: { ...v, on: ev.target.checked } })} />
                    <span className="w-16">{a.code}</span>
                  </label>
                  <input type="number" min={0} max={15} step={0.5} className={`w-14 ${FIELD}`} style={fieldStyle} value={v.orb}
                    aria-label={t('desk.orbFor', { angle: a.code })}
                    onChange={(ev) => { const o = Number(ev.target.value); if (o >= 0 && o <= 15) set('angles', { ...s.angles, [a.code]: { ...v, orb: o } }); }} />
                </div>
              );
            })}
            <div className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={s.custom.on} aria-label={t('desk.custom')}
                onChange={(ev) => set('custom', { ...s.custom, on: ev.target.checked })} />
              <input type="number" min={0} max={180} step={0.01} className={`w-16 ${FIELD}`} style={fieldStyle} value={s.custom.angle}
                aria-label={t('desk.custom')} onChange={(ev) => { const v = Number(ev.target.value); if (v >= 0 && v <= 180) set('custom', { ...s.custom, angle: v }); }} />
              <input type="number" min={0} max={15} step={0.5} className={`w-14 ${FIELD}`} style={fieldStyle} value={s.custom.orb}
                aria-label={t('desk.orbFor', { angle: t('desk.custom') })} onChange={(ev) => { const o = Number(ev.target.value); if (o >= 0 && o <= 15) set('custom', { ...s.custom, orb: o }); }} />
            </div>
            {(['parallel', 'contraParallel'] as const).map((key) => (
              <div key={key} className="flex items-center gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4" checked={s[key].on} onChange={(ev) => set(key, { ...s[key], on: ev.target.checked })} />
                  <span className="w-16">{key === 'parallel' ? 'par' : 'c.p'}</span>
                </label>
                <input type="number" min={0} max={5} step={0.25} className={`w-14 ${FIELD}`} style={fieldStyle} value={s[key].orb}
                  aria-label={t('desk.orbFor', { angle: t(key === 'parallel' ? 'desk.parallel' : 'desk.contraParallel') })}
                  onChange={(ev) => { const o = Number(ev.target.value); if (o >= 0 && o <= 5) set(key, { ...s[key], orb: o }); }} />
              </div>
            ))}
          </div>
        </fieldset>
        {planetList('p1', 'p1Helio')}
        {planetList('p2', 'p2Helio')}
        <p className="as-fineprint sm:col-span-3">{t('desk.helio.note')}</p>
      </aside>
    </div>
  );
}
