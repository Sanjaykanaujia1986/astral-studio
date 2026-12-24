/**
 * Sky events: ingresses, stations and declination.
 *
 * These are the things the sky does on its own, as opposed to aspects between
 * a moving body and a chart. They need no chart at all, which is why this
 * panel stands apart from the transit search above it and works before any
 * chart has been cast.
 *
 * The search runs on demand rather than on mount: a year of declination
 * events costs two ephemeris calls per sample per body, and spending that on
 * a reader who only came to look at transits would be rude.
 */
import { useCallback, useMemo, useState, type JSX } from 'react';
import {
  findIngresses,
  findStations,
  findDeclinationEvents,
  findLatitudeEvents,
  findDistanceEvents,
  findEclipses,
  EXTRA_BODIES,
  julianDay,
  NoStationsError,
  type Body,
  type DeclinationEvent,
  type DistanceEvent,
  type EclipseEvent,
  type IngressEvent,
  type LatitudeEvent,
  type SkyEvent,
  type StationEvent,
  type ZodiacMode,
} from '@astro/engine';
import { BodyGlyph, formatLongitude, splitForDisplay } from '@astro/ui';
import { useTranslator } from '@astro/i18n';
import { getProvider } from '../lib/engine.js';
import { engineErrorKey } from '../lib/engineError.js';
import { useSettings } from '../lib/settings.js';
import { useChartStore } from '../state/chart.js';
import { CsvButton } from './CsvButton.js';

type Kind = 'ingress' | 'station' | 'declination' | 'latitude' | 'distance' | 'eclipse';

const KINDS: readonly Kind[] = ['ingress', 'station', 'declination', 'latitude', 'distance', 'eclipse'];

/** Searches whose result names a zodiac position, so the zodiac select applies. */
const ZODIAC_KINDS: ReadonlySet<Kind> = new Set(['ingress', 'latitude', 'eclipse']);

/**
 * Zodiacs a sign ingress can be read in. A sidereal sign starts about 24°
 * later than the tropical one, so the same planet changes sign weeks (for the
 * Sun) or years (for Saturn) apart; the reader picks, and the open chart's
 * zodiac is the starting choice.
 */
const ZODIAC_CHOICES = ['tropical', 'lahiri', 'krishnamurti', 'raman'] as const;
type ZodiacChoice = (typeof ZODIAC_CHOICES)[number];
const zodiacOf = (choice: ZodiacChoice): ZodiacMode => (choice === 'tropical'
  ? { kind: 'tropical' }
  : { kind: 'sidereal', ayanamsha: choice });
function choiceOf(zodiac: ZodiacMode | undefined): ZodiacChoice {
  if (!zodiac || zodiac.kind !== 'sidereal') return 'tropical';
  return (ZODIAC_CHOICES as readonly string[]).includes(zodiac.ayanamsha)
    ? zodiac.ayanamsha as ZodiacChoice
    : 'lahiri';
}

/**
 * Bodies offered per search.
 *
 * The Moon is absent from ingresses on purpose: it changes sign every two and
 * a half days, so a year of lunar ingresses is 160 rows that bury everything
 * else. It is absent from stations because it never stations.
 */
// 0.99: Chiron, the asteroids and Pholus ingress, station and change latitude too.
const MINOR_BODIES: readonly Body[] = ['chiron', ...EXTRA_BODIES.filter((b) => b !== 'trueLilith')];
const INGRESS_BODIES: readonly Body[] = [
  'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', ...MINOR_BODIES,
];
const STATION_BODIES: readonly Body[] = [
  'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', ...MINOR_BODIES,
];
const LATITUDE_BODIES: readonly Body[] = [
  'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', ...MINOR_BODIES,
];
/** Perihelion and aphelion: bodies that orbit the Sun. */
const SUN_DISTANCE_BODIES: readonly Body[] = [
  'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', ...MINOR_BODIES,
];
/** Perigee and apogee: the Moon, and the Sun (the Earth's own perihelion and aphelion). */
const EARTH_DISTANCE_BODIES: readonly Body[] = ['moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
const DECLINATION_BODIES: readonly Body[] = [
  'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn',
];

const FIELD = 'w-full max-w-full rounded-md border px-3 py-1.5 text-sm';
const LABEL = 'min-w-0 max-w-full text-sm';
const TH = 'px-2 py-1.5 text-left text-xs font-medium uppercase tracking-wide';
const TD = 'px-2 py-1.5 whitespace-nowrap tabular-nums';

const fieldStyle = {
  borderColor: 'var(--as-border-strong)',
  background: 'var(--as-surface)',
  color: 'var(--as-ink)',
};
const mutedStyle = { color: 'var(--as-ink-muted)' };

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Julian Day at 00:00 UT on an ISO date, or null if the date is unusable. */
function jdFromIso(iso: string): number | null {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  try {
    return julianDay({ year, month, day }, 0);
  } catch {
    return null;
  }
}

export function SkyEventsPanel(): JSX.Element {
  const { t, n, d } = useTranslator();

  const [kind, setKind] = useState<Kind>('ingress');
  const [distanceFrom, setDistanceFrom] = useState<'sun' | 'earth'>('sun');
  const chartZodiac = useChartStore((state) => state.chart?.settings.zodiac);
  const [picked, setPicked] = useState<ZodiacChoice | null>(null);
  // The stored chart is recast a moment after the page opens, so follow it
  // until the reader picks a zodiac themselves.
  // With no chart open, the zodiac new charts start with (0.102).
  const defaults = useSettings();
  const fallbackZodiac: ZodiacMode = defaults.defaultZodiac === 'sidereal'
    ? { kind: 'sidereal', ayanamsha: defaults.defaultAyanamsha as never } : { kind: 'tropical' };
  const zodiac = picked ?? choiceOf(chartZodiac ?? fallbackZodiac);
  const [fromDate, setFromDate] = useState(todayIsoDate);
  const [months, setMonths] = useState(12);
  const [selected, setSelected] = useState<readonly Body[]>(['sun', 'mercury', 'venus', 'mars']);
  const [events, setEvents] = useState<readonly SkyEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const available = kind === 'ingress' ? INGRESS_BODIES
    : kind === 'station' ? STATION_BODIES
      : kind === 'latitude' ? LATITUDE_BODIES
        : kind === 'distance' ? (distanceFrom === 'sun' ? SUN_DISTANCE_BODIES : EARTH_DISTANCE_BODIES)
          : kind === 'eclipse' ? [] : DECLINATION_BODIES;

  // A body offered for one search may not exist in another: switching from
  // ingresses to stations must not leave the Sun selected and then fail.
  const chosen = useMemo(
    () => selected.filter((body) => available.includes(body)),
    [selected, available],
  );

  const run = useCallback(async () => {
    const fromJd = jdFromIso(fromDate);
    if (fromJd === null || (chosen.length === 0 && kind !== 'eclipse')) return;
    const toJd = fromJd + months * 30.436875;

    setBusy(true);
    setError(null);
    setEvents(null);
    // Yield so the busy state paints before the synchronous search stalls.
    await new Promise((resolve) => { setTimeout(resolve, 0); });

    try {
      const provider = await getProvider();
      const common = { fromJd, toJd, bodies: chosen };

      if (kind === 'ingress') {
        setEvents(findIngresses(provider, { ...common, zodiac: zodiacOf(zodiac) }));
      } else if (kind === 'latitude') {
        setEvents(findLatitudeEvents(provider, { ...common, zodiac: zodiacOf(zodiac) }));
      } else if (kind === 'distance') {
        setEvents(findDistanceEvents(provider, { ...common, from: distanceFrom }));
      } else if (kind === 'eclipse') {
        setEvents(findEclipses(provider, { fromJd, toJd, zodiac: zodiacOf(zodiac) }));
      } else if (kind === 'station') {
        // Non-strict: the picker already excludes bodies that never station,
        // and a mixed list should not fail because of one of them.
        setEvents(findStations(provider, { ...common, strict: false }));
      } else {
        setEvents(findDeclinationEvents(provider, {
          ...common,
          include: ['equatorCrossing', 'maximum', 'minimum'],
          // Pairs are every chosen body against every other, which is what
          // "parallels among these" means; n is small by construction.
          pairs: chosen.flatMap((a, i) => chosen.slice(i + 1).map((b) => [a, b] as const)),
        }));
      }
    } catch (cause) {
      setError(cause instanceof NoStationsError
        ? t('skyEvents.error.neverStations')
        : t(engineErrorKey(cause, 'sky event search failed')));
    } finally {
      setBusy(false);
    }
  }, [kind, fromDate, months, chosen, zodiac, distanceFrom, t]);

  const toggle = (body: Body) => {
    setSelected((current) => (current.includes(body)
      ? current.filter((b) => b !== body)
      : [...current, body]));
  };

  const position = (longitude: number): string => formatLongitude(longitude, {
    precision: 'minute', signLabel: t(`sign.${splitForDisplay(longitude, 'minute').sign}`),
  });
  // The Moon is a quarter of a million miles away, not 0.0027 AU.
  const distanceText = (au: number): string => (au < 0.01
    ? t('skyEvents.distance.km', { value: n(Math.round(au * 149_597_870.7)) })
    : t('skyEvents.distance.au', { value: n(au, { maximumFractionDigits: 4 }) }));

  const describe = (event: SkyEvent): string => {
    if (event.kind === 'latitude') {
      const e = event as LatitudeEvent;
      return t(`skyEvents.latitude.${e.type}`, {
        body: t(`body.${e.body}`), position: position(e.longitude),
        latitude: t(e.latitude >= 0 ? 'skyEvents.latitude.north' : 'skyEvents.latitude.south', {
          value: n(Math.abs(e.latitude), { maximumFractionDigits: 2 }),
        }),
      });
    }
    if (event.kind === 'distance') {
      const e = event as DistanceEvent;
      return t(`skyEvents.distance.${e.type}`, { body: t(`body.${e.body}`), distance: distanceText(e.distanceAu) });
    }
    if (event.kind === 'eclipse') {
      const e = event as EclipseEvent;
      return t(`skyEvents.eclipse.${e.eclipse}`, { type: t(`skyEvents.eclipseType.${e.type}`), position: position(e.longitude) });
    }
    if (event.kind === 'ingress') {
      const e = event as IngressEvent;
      return t(e.retrograde ? 'skyEvents.ingress.back' : 'skyEvents.ingress.into', {
        body: t(`body.${e.body}` as 'body.sun'),
        sign: t(`sign.${e.sign}` as 'sign.aries'),
        from: t(`sign.${e.fromSign}` as 'sign.aries'),
      });
    }
    if (event.kind === 'station') {
      const e = event as StationEvent;
      return t(`skyEvents.station.${e.direction}` as 'skyEvents.station.direct', {
        body: t(`body.${e.body}` as 'body.sun'),
        sign: t(`sign.${e.sign}` as 'sign.aries'),
        degrees: n(e.longitude - e.signIndex * 30, { maximumFractionDigits: 2 }),
      });
    }
    const e = event as DeclinationEvent;
    return t(`skyEvents.declination.${e.type}` as 'skyEvents.declination.maximum', {
      body: t(`body.${e.body}` as 'body.sun'),
      other: e.otherBody ? t(`body.${e.otherBody}` as 'body.sun') : '',
      declination: n(e.declination, { maximumFractionDigits: 2 }),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={LABEL}>
          <span className="block font-medium">{t('skyEvents.kind')}</span>
          <select
            className={`mt-1 ${FIELD}`}
            style={fieldStyle}
            value={kind}
            onChange={(event) => { setKind(event.target.value as Kind); setEvents(null); }}
          >
            {KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`skyEvents.kind.${option}` as 'skyEvents.kind.ingress')}
              </option>
            ))}
          </select>
        </label>

        {kind === 'distance' ? (
          <label className={LABEL}>
            <span className="block font-medium">{t('skyEvents.distance.from')}</span>
            <select
              data-part="distance-from"
              className={`mt-1 ${FIELD}`}
              style={fieldStyle}
              value={distanceFrom}
              onChange={(event) => { setDistanceFrom(event.target.value as 'sun' | 'earth'); setEvents(null); }}
            >
              <option value="sun">{t('skyEvents.distance.fromSun')}</option>
              <option value="earth">{t('skyEvents.distance.fromEarth')}</option>
            </select>
          </label>
        ) : null}

        {ZODIAC_KINDS.has(kind) ? (
          <label className={LABEL}>
            <span className="block font-medium">{t('form.zodiac')}</span>
            <select
              data-part="ingress-zodiac"
              className={`mt-1 ${FIELD}`}
              style={fieldStyle}
              value={zodiac}
              onChange={(event) => { setPicked(event.target.value as ZodiacChoice); setEvents(null); }}
            >
              {ZODIAC_CHOICES.map((option) => (
                <option key={option} value={option}>
                  {option === 'tropical'
                    ? t('zodiac.tropical')
                    : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${option}`)}`}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className={LABEL}>
          <span className="block font-medium">{t('skyEvents.from')}</span>
          <input
            type="date"
            className={`mt-1 ${FIELD}`}
            style={fieldStyle}
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </label>

        <label className={LABEL}>
          <span className="block font-medium">{t('skyEvents.months')}</span>
          <select
            className={`mt-1 ${FIELD}`}
            style={fieldStyle}
            value={months}
            onChange={(event) => setMonths(Number(event.target.value))}
          >
            {[3, 6, 12, 24, 60].map((count) => (
              <option key={count} value={count}>{n(count)}</option>
            ))}
          </select>
        </label>
      </div>

      {kind === 'eclipse' ? <p className="as-fineprint">{t('skyEvents.eclipse.note')}</p> : (
      <fieldset>
        <legend className="text-sm font-medium">{t('skyEvents.bodies')}</legend>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {available.map((body) => (
            <label key={body} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={chosen.includes(body)}
                onChange={() => toggle(body)}
              />
              <BodyGlyph body={body} tinted />
              {t(`body.${body}` as 'body.sun')}
            </label>
          ))}
        </div>
      </fieldset>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="as-button-primary"
          onClick={() => void run()}
          disabled={busy || (chosen.length === 0 && kind !== 'eclipse')}
          aria-describedby={chosen.length === 0 && kind !== 'eclipse' ? 'sky-search-why' : undefined}
        >
          {busy ? t('skyEvents.searching') : t('skyEvents.search')}
        </button>
        {/* Say why the button is dead (0.102): a greyed button alone reads as broken. */}
        {chosen.length === 0 && kind !== 'eclipse' ? (
          <p id="sky-search-why" className="text-sm as-text-muted" data-part="sky-search-why">{t('skyEvents.pickBody')}</p>
        ) : null}
      </div>

      {error ? <p role="alert" className="as-body" style={{ color: 'var(--as-danger)' }}>{error}</p> : null}

      {events === null ? null : events.length === 0 ? (
        <p className="as-body">{t('skyEvents.none')}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                  <th className={TH} style={mutedStyle}>{t('transit.column.date')}</th>
                  <th className={TH} style={mutedStyle}>{t('skyEvents.column.event')}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr
                    key={`${event.kind}-${event.jd}-${describe(event)}`}
                    style={{ borderBottom: '1px solid var(--as-border)' }}
                  >
                    <td className={TD}>
                      {d(event.utcIso, {
                        dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
                      })}
                    </td>
                    <td className="px-2 py-1.5">{describe(event)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="as-fineprint">{t('skyEvents.count', { count: n(events.length) })}</p>
            <CsvButton
              fileName={`sky-events-${kind}-${fromDate}.csv`}
              columns={[{ key: 'utc', label: t('transit.column.date') }, { key: 'event', label: t('skyEvents.column.event') }]}
              rows={events.map((event) => ({ utc: event.utcIso, event: describe(event) }))}
            />
          </div>
        </>
      )}

      <p className="as-fineprint">{t('skyEvents.note')}</p>
    </div>
  );
}
