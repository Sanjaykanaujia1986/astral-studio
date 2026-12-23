/**
 * Cycles desk (0.100): a page of its own laid out for cycle work the way
 * SE_Cycles is (P1 and P2 planet lists, each geocentric or heliocentric, an
 * aspect list with an orb per angle, numbered calculations, a time zone and a
 * date format), driven by `runDesk` in @astro/engine. Implemented
 * independently; nothing of SE_Cycles is copied.
 *
 * The choices are kept on this device, so the page opens the way it was left.
 * Natal planets come from the open chart, never typed in here.
 */
import { useEffect, useMemo, useState, type JSX } from 'react';
import {
  runDesk,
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
} from '@astro/engine';
import { BodyGlyph, formatLongitude, splitForDisplay } from '@astro/ui';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../lib/engine.js';
import { useChartStore } from '../state/chart.js';
import { CsvButton, type CsvRow } from './CsvButton.js';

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
  readonly tzHours: number;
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
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function defaults(): Settings {
  const now = Date.now();
  const on = new Set(['000', '060', '090', '120', '180']);
  return {
    fromDate: isoDay(now),
    toDate: isoDay(now + 365 * 86_400_000),
    tzHours: -new Date().getTimezoneOffset() / 60,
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
    zodiac: 'tropical',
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
    const saved = JSON.parse(raw) as Partial<Settings>;
    return { ...base, ...saved, angles: { ...base.angles, ...(saved.angles ?? {}) } };
  } catch {
    return base;
  }
}

const zodiacOf = (choice: ZodiacChoice): ZodiacMode => (choice === 'tropical'
  ? { kind: 'tropical' }
  : { kind: 'sidereal', ayanamsha: choice });

const FIELD = 'rounded-md border px-2 py-1 text-sm';
const fieldStyle = { borderColor: 'var(--as-border-strong)', background: 'var(--as-surface)', color: 'var(--as-ink)' };
const mutedStyle = { color: 'var(--as-ink-muted)' };
const TH = 'px-2 py-1.5 text-left text-xs font-medium uppercase tracking-wide';
const TD = 'px-2 py-1.5 whitespace-nowrap tabular-nums';

/** "UTC+5:30". */
export function zoneLabel(hours: number): string {
  const sign = hours < 0 ? '−' : '+';
  const minutes = Math.round(Math.abs(hours) * 60);
  return `UTC${sign}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

export function CyclesDeskPanel(): JSX.Element {
  const { t, n, d } = useTranslator();
  const chart = useChartStore((state) => state.chart);
  const [s, setS] = useState<Settings>(load);
  const [events, setEvents] = useState<readonly DeskEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: not kept */ }
  }, [s]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const toggleBody = (list: 'p1' | 'p2', body: DeskBody) => setS((prev) => ({
    ...prev, [list]: prev[list].includes(body) ? prev[list].filter((b) => b !== body) : [...prev[list], body],
  }));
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
    if (s.custom.on && s.custom.angle >= 0 && s.custom.angle <= 180) {
      out.push({ code: n(s.custom.angle, { maximumFractionDigits: 2 }), angle: s.custom.angle, orb: s.custom.orb });
    }
    return out;
  };

  const run = async (action: DeskAction, toDegree = false) => {
    setError(null);
    const [fy, fm, fd] = s.fromDate.split('-').map(Number);
    const [ty, tm, td] = s.toDate.split('-').map(Number);
    const fromJd = julianDay({ year: fy!, month: fm!, day: fd! }, 0) - s.tzHours / 24;
    const toJd = julianDay({ year: ty!, month: tm!, day: td! }, 0) - s.tzHours / 24 + 1;
    if (!(toJd > fromJd)) { setError(t('desk.badRange')); return; }
    if (toJd - fromJd > 50 * 365.25) { setError(t('desk.tooLong')); return; }
    const p1 = movers(s.p1, s.p1Helio);
    const zodiac = zodiacOf(s.zodiac);
    const provider = await getProvider();
    let p2: DeskPoint[];
    if (toDegree) p2 = [degreeDeskPoint(((s.degree % 360) + 360) % 360)];
    else if (s.mode === 'natal' && chart) p2 = natalDeskPoints(provider, chart.jdUT, movers(s.p2, s.p2Helio), zodiac);
    else p2 = movers(s.p2, s.p2Helio);
    const pairs = action === 'aspects' || action === 'influence' || action === 'parallels' || action === 'aspectsAndParallels';
    const list = toDegree ? aspects().filter((a) => a.angle === 0).concat(aspects().filter((a) => a.angle !== 0)) : aspects();
    if (p1.length === 0 || (pairs && (p2.length === 0 || (action !== 'parallels' && list.length === 0 && !s.parallel.on)))) {
      setError(t('desk.nothingChosen'));
      return;
    }
    setBusy(true);
    setEvents(null);
    // Let the busy state paint before a long search.
    setTimeout(() => {
      try {
        setEvents(runDesk(provider, {
          action, fromJd, toJd, p1, p2,
          aspects: action === 'parallels' ? [] : list,
          ...(s.parallel.on && action !== 'aspects' && action !== 'influence' ? { parallel: s.parallel.orb } : {}),
          ...(s.contraParallel.on && action !== 'aspects' && action !== 'influence' ? { contraParallel: s.contraParallel.orb } : {}),
          zodiac,
          coordinate: s.useLatitudes ? 'latitude' : 'declination',
          ignoreDuplicates: s.ignoreDuplicates,
          checkEclipses: s.checkEclipses,
        }));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
      } finally {
        setBusy(false);
      }
    }, 20);
  };

  const when = (jd: number | null | undefined): string => {
    if (jd === null || jd === undefined) return t('desk.outside');
    const ms = (jd - 2440587.5) * 86_400_000 + s.tzHours * 3_600_000;
    const local = new Date(ms);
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

  const cycleText = (speed: number): string => {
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

  const note = (e: DeskEvent): string => (e.eclipse
    ? t('desk.eclipse', { type: t(`skyEvents.eclipseType.${e.eclipse}` as MessageKey) })
    : '');

  const anyInfluence = events?.some((e) => e.startJd !== undefined) ?? false;
  const anyPass = events?.some((e) => e.totalPasses !== undefined) ?? false;
  const zone = zoneLabel(s.tzHours);

  const csvRows = useMemo<CsvRow[]>(() => (events ?? []).map((e) => ({
    time: when(e.jd), utc: e.utcIso, event: describe(e), speed: Number(e.speed.toFixed(6)),
    cycle: e.kind === 'aspect' || e.kind === 'parallel' ? cycleText(e.speed) : '',
    pass: e.totalPasses ? `${e.passIndex}/${e.totalPasses}` : '',
    start: e.startJd !== undefined ? when(e.startJd) : '', end: e.endJd !== undefined ? when(e.endJd) : '',
    note: note(e),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [events, s.tzHours, s.dateFormat, s.useLatitudes]);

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
      <legend className="flex w-full items-center justify-between gap-2 text-sm font-medium">
        <span>{t(list === 'p1' ? 'desk.p1' : 'desk.p2')}</span>
        <label className="flex items-center gap-1 text-xs font-normal">
          <input type="checkbox" className="h-4 w-4" checked={s[helioKey]} onChange={(ev) => set(helioKey, ev.target.checked)}
            aria-label={`${t(list === 'p1' ? 'desk.p1' : 'desk.p2')}: ${t('desk.helio')}`} />
          {t('desk.helio')}
        </label>
      </legend>
      <div className="mt-1 grid grid-cols-1 gap-y-0.5">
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
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-4">
        <section className="as-card space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm"><span className="block font-medium">{t('desk.from')}</span>
              <input type="date" className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.fromDate} onChange={(ev) => set('fromDate', ev.target.value)} />
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.to')}</span>
              <input type="date" className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.toDate} onChange={(ev) => set('toDate', ev.target.value)} />
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.timeZone')}</span>
              <input type="number" step={0.25} min={-12} max={14} className={`mt-1 w-24 ${FIELD}`} style={fieldStyle}
                value={s.tzHours} onChange={(ev) => { const v = Number(ev.target.value); if (Number.isFinite(v) && v >= -12 && v <= 14) set('tzHours', v); }} />
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.dateFormat')}</span>
              <select className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.dateFormat} onChange={(ev) => set('dateFormat', ev.target.value as DateFormat)}>
                <option value="locale">{t('desk.dateFormat.locale')}</option>
                <option value="dmy">{t('desk.dateFormat.dmy')}</option>
                <option value="ymd">{t('desk.dateFormat.ymd')}</option>
              </select>
            </label>
            <label className="text-sm"><span className="block font-medium">{t('desk.zodiac')}</span>
              <select className={`mt-1 ${FIELD}`} style={fieldStyle} value={s.zodiac} onChange={(ev) => set('zodiac', ev.target.value as ZodiacChoice)}>
                {ZODIAC_CHOICES.map((c) => (
                  <option key={c} value={c}>{c === 'tropical' ? t('zodiac.tropical') : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${c}` as MessageKey)}`}</option>
                ))}
              </select>
            </label>
          </div>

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

          <div className="flex flex-wrap gap-2" role="group" aria-label={t('desk.actions')}>
            {actions.map((a) => (
              <button key={a.action} type="button" className="as-button-secondary" disabled={busy || (s.mode === 'natal' && !chart)}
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
            <span className="as-fineprint">{position(((s.degree % 360) + 360) % 360)}</span>
          </div>
          <p className="as-fineprint">{t('desk.kept')}</p>
        </section>

        <section className="as-card space-y-3" aria-live="polite" data-part="desk-results">
          {busy ? <p className="as-body">{t('skyEvents.searching')}</p> : null}
          {error ? <p role="alert" className="as-body" style={{ color: 'var(--as-danger)' }}>{error}</p> : null}
          {events === null ? null : events.length === 0 ? <p className="as-body">{t('skyEvents.none')}</p> : (
            <>
              <div className="overflow-x-auto">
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
                        <td className={TD}>{e.kind === 'aspect' || e.kind === 'parallel' ? cycleText(e.speed) : ''}</td>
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
                    { key: 'start', label: `${t('desk.column.orb')} (1)` }, { key: 'end', label: `${t('desk.column.orb')} (2)` },
                    { key: 'note', label: t('desk.column.note') },
                  ]}
                  rows={csvRows}
                />
              </div>
            </>
          )}
          <p className="as-fineprint">{t('desk.method')}</p>
        </section>
      </div>

      <aside className="as-card grid min-w-0 gap-4 sm:grid-cols-3 xl:w-[34rem]">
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
                    <span className="w-14">{a.code}</span>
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
              <input type="number" min={0} max={180} step={0.01} className={`w-14 ${FIELD}`} style={fieldStyle} value={s.custom.angle}
                aria-label={t('desk.custom')} onChange={(ev) => { const v = Number(ev.target.value); if (v >= 0 && v <= 180) set('custom', { ...s.custom, angle: v }); }} />
              <input type="number" min={0} max={15} step={0.5} className={`w-14 ${FIELD}`} style={fieldStyle} value={s.custom.orb}
                aria-label={t('desk.orbFor', { angle: t('desk.custom') })} onChange={(ev) => { const o = Number(ev.target.value); if (o >= 0 && o <= 15) set('custom', { ...s.custom, orb: o }); }} />
            </div>
            {(['parallel', 'contraParallel'] as const).map((key) => (
              <div key={key} className="flex items-center gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4" checked={s[key].on} onChange={(ev) => set(key, { ...s[key], on: ev.target.checked })} />
                  <span className="w-14">{key === 'parallel' ? 'par' : 'c.p'}</span>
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
