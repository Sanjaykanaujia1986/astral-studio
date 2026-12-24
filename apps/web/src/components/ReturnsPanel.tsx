/**
 * Returns, progressions and directions for the displayed chart.
 *
 * All four techniques produce a chart for a different moment, so they share one
 * panel and one renderer. The differences that matter to the reader — that a
 * solar return is a solved instant rather than a birthday, that solar arc
 * positions are directed rather than observed — are stated on screen, not left
 * for them to infer.
 */
import { useCallback, useMemo, useState, type JSX } from 'react';
import {
  findNextReturn,
  natalLongitudeOf,
  secondaryProgression,
  solarArcDirections,
  julianDay,
  julianDayToIsoUtc,
  TROPICAL_YEAR_DAYS,
  JULIAN_YEAR_DAYS,
  MAJOR_ASPECTS,
  findProgressedHits,
  dropMirroredNodeHits,
  targetsFromChart,
  type Body,
  type ProgressedHit,
  type InstantChart,
  type NatalChart,
  type SolarArcChart,
} from '@astro/engine';
import { useTranslator } from '@astro/i18n';
import { ChartWheel, PlanetTable, TransitTable, formatAngle, SignPosition, BodyGlyph, perDegreeLabel } from '@astro/ui';
import { CsvButton } from './CsvButton.js';
import { getProvider } from '../lib/engine.js';
import { engineErrorKey } from '../lib/engineError.js';
import { useSettings } from '../lib/settings.js';

type Technique = 'solar' | 'lunar' | 'saturn' | 'progressed' | 'solarArc';

const TECHNIQUES: readonly Technique[] = ['solar', 'lunar', 'saturn', 'progressed', 'solarArc'];

export interface ReturnsPanelProps {
  readonly chart: NatalChart;
}

interface Outcome {
  readonly technique: Technique;
  readonly exactUtcIso: string;
  readonly ageYears: number;
  readonly chart?: InstantChart;
  readonly directed?: SolarArcChart;
  /** Progressed-to-natal aspects within five years either side of the date (0.99). */
  readonly progressedHits?: readonly ProgressedHit[];
}

/** The progressed bodies that move enough to matter; the outer planets barely shift in a lifetime. */
const PROGRESSED_BODIES: readonly Body[] = ['sun', 'moon', 'mercury', 'venus', 'mars'];
/** Half the span searched for progressed aspects, in years. */
const PROGRESSED_SPAN_YEARS = 5;

const FIELD =
  'rounded-md border as-border-strong px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--as-focus)]';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ReturnsPanel({ chart }: ReturnsPanelProps): JSX.Element {
  const { t, d, n } = useTranslator();
  const settings = useSettings();

  const [technique, setTechnique] = useState<Technique>('solar');
  const [dateText, setDateText] = useState(todayIsoDate);
  const [useJulianYear, setUseJulianYear] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetJd = useMemo(() => {
    const [year, month, day] = dateText.split('-').map(Number);
    if (!year || !month || !day) return null;
    return julianDay({ year, month, day }, 0);
  }, [dateText]);

  const run = useCallback(async () => {
    if (targetJd === null) return;
    setBusy(true);
    setError(null);
    try {
      const provider = await getProvider();
      const place = chart.place;
      const yearLengthDays = useJulianYear ? JULIAN_YEAR_DAYS : TROPICAL_YEAR_DAYS;

      // Progressions and directions count forward from birth; before it there is nothing to count (0.103).
      if ((technique === 'progressed' || technique === 'solarArc') && targetJd <= chart.jdUT) {
        setError(t('returns.beforeBirth'));
        setOutcome(null);
        return;
      }
      if (technique === 'progressed') {
        // The natal chart's own settings: a sidereal chart progresses in its sidereal zodiac.
        const progressed = secondaryProgression(provider, {
          natalJd: chart.jdUT, targetJd, place, yearLengthDays, settings: chart.settings,
        });
        // Progressed-to-natal aspects, as SE_Cycles lists them: every exact
        // aspect a progressed body makes to a natal body, the Ascendant or the
        // Midheaven within five years either side of the chosen date.
        const span = PROGRESSED_SPAN_YEARS * yearLengthDays;
        const progressedHits = dropMirroredNodeHits(findProgressedHits(provider, {
          natalJd: chart.jdUT,
          fromJd: Math.max(chart.jdUT + 1, targetJd - span),
          toJd: targetJd + span,
          bodies: PROGRESSED_BODIES,
          targets: targetsFromChart(chart).filter((x) => x.kind !== 'angle' || x.id === 'asc' || x.id === 'mc'),
          aspects: MAJOR_ASPECTS,
          yearLengthDays,
          zodiac: chart.settings.zodiac,
        }));
        setOutcome({
          technique,
          exactUtcIso: progressed.progressedUtcIso,
          ageYears: progressed.elapsedYears,
          chart: progressed.chart,
          progressedHits,
        });
      } else if (technique === 'solarArc') {
        const directed = solarArcDirections(provider, {
          natalJd: chart.jdUT, targetJd, place, yearLengthDays, natalChart: chart,
          // The arc is progressed Sun minus natal Sun, so both must be in one zodiac.
          settings: chart.settings,
        });
        setOutcome({
          technique,
          exactUtcIso: julianDayToIsoUtc(targetJd),
          ageYears: directed.elapsedYears,
          directed,
        });
      } else {
        const body = technique === 'solar' ? 'sun' : technique === 'lunar' ? 'moon' : 'saturn';
        // Search from just before the requested date so the return falling on
        // that very day is still found.
        const result = findNextReturn(provider, {
          body,
          natalLongitude: natalLongitudeOf(chart, body),
          fromJd: targetJd - 1,
          place,
          // The natal longitude is in the chart's zodiac; the search must be too,
          // or a sidereal chart's solar return lands about 24 days late.
          zodiac: chart.settings.zodiac,
          settings: chart.settings,
        });
        setOutcome({
          technique,
          exactUtcIso: result.exactUtcIso,
          ageYears: (result.exactJd - chart.jdUT) / TROPICAL_YEAR_DAYS,
          chart: result.chart,
        });
      }
    } catch (cause) {
      // A date past 3000 CE, or an asteroid past its files, is a reason the reader can act on.
      setError(t(engineErrorKey(cause, 'return/progression failed')));
      setOutcome(null);
    } finally {
      setBusy(false);
    }
  }, [technique, targetJd, chart, useJulianYear, t]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 px-3 pt-2">
        <label className="text-sm">
          <span className="block font-medium as-text">{t('returns.technique')}</span>
          <select
            value={technique}
            onChange={(e) => { setTechnique(e.target.value as Technique); setOutcome(null); }}
            className={`mt-1 ${FIELD}`}
          >
            {TECHNIQUES.map((option) => (
              <option key={option} value={option}>{t(`returns.${option}`)}</option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="block font-medium as-text">{t('returns.forDate')}</span>
          <input
            type="date"
            value={dateText}
            onChange={(e) => setDateText(e.target.value)}
            className={`mt-1 ${FIELD}`}
          />
        </label>

        {technique === 'progressed' || technique === 'solarArc' ? (
          <label className="text-sm">
            <span className="block font-medium as-text">{t('progression.yearLength')}</span>
            <select
              value={useJulianYear ? 'julian' : 'tropical'}
              onChange={(e) => setUseJulianYear(e.target.value === 'julian')}
              className={`mt-1 ${FIELD}`}
            >
              <option value="tropical">{t('progression.yearLength.tropical')}</option>
              <option value="julian">{t('progression.yearLength.julian')}</option>
            </select>
          </label>
        ) : null}

        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || targetJd === null}
          className="ml-auto rounded-md as-solid px-4 py-2 text-sm font-medium"
        >
          {busy ? t('transit.calculating') : t('returns.calculate')}
        </button>
      </div>

      {technique === 'solar' ? (
        <p className="px-3 text-xs as-text-muted">{t('returns.notBirthday')}</p>
      ) : null}
      {technique === 'solarArc' ? (
        <p className="px-3 text-xs as-text-muted">{t('progression.directedNote')}</p>
      ) : null}

      {error ? <p role="alert" className="px-3 text-sm as-text-danger">{error}</p> : null}

      {outcome ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide as-text-muted">
                {outcome.technique === 'progressed'
                  ? t('progression.progressedDate')
                  : t('returns.exactMoment')}
              </dt>
              <dd className="tabular-nums">
                {d(outcome.exactUtcIso, {
                  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
                })}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide as-text-muted">{t('returns.age')}</dt>
              <dd className="tabular-nums">
                {n(outcome.ageYears, { maximumFractionDigits: 2 })}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide as-text-muted">{t('returns.place')}</dt>
              <dd className="truncate">{chart.place.label ?? t('returns.place.birth')}</dd>
            </div>
            {outcome.directed ? (
              <div>
                <dt className="text-xs uppercase tracking-wide as-text-muted">{t('returns.arc')}</dt>
                <dd className="tabular-nums">{formatAngle(outcome.directed.arc, 'minute')}</dd>
              </div>
            ) : null}
          </dl>

          {outcome.chart ? (
            <>
              <p className="px-3 text-xs as-text-muted">{t('returns.place.note')}</p>
              <div className="rounded-lg border as-border-hair p-3">
                <ChartWheel
                  chart={outcome.chart}
                  size={760}
                  glyphStyle={settings.glyphStyle}
                  className="mx-auto max-w-[600px]"
                  title={t(`returns.${outcome.technique}`)}
                />
              </div>
              <PlanetTable chart={outcome.chart} precision={settings.precision} />
            </>
          ) : null}

          {outcome.progressedHits ? (
            <section className="space-y-2" data-part="progressed-hits">
              <div className="flex flex-wrap items-center gap-3 px-3">
                <h3 className="text-sm font-semibold as-text">{t('progression.hits.heading', { years: n(PROGRESSED_SPAN_YEARS) })}</h3>
                <CsvButton
                  fileName={`progressed-aspects-${dateText}.csv`}
                  columns={[
                    { key: 'utc', label: t('transit.column.date') }, { key: 'body', label: t('transit.column.transiting') },
                    { key: 'aspect', label: t('table.column.aspect') }, { key: 'target', label: t('transit.column.target') },
                    { key: 'speed', label: t('transit.column.speed') }, { key: 'perDegree', label: t('transit.column.perDegree') },
                  ]}
                  rows={outcome.progressedHits.map((h) => ({
                    utc: h.exactUtcIso, body: t(`body.${h.transitBody}`), aspect: t(`aspect.${h.aspect}`),
                    target: h.target.kind === 'natalBody' ? t(`body.${h.target.id as Body}`) : t(`angle.${h.target.id as 'asc' | 'mc'}`),
                    speed: h.speedPerYear, perDegree: perDegreeLabel(h.speedPerYear, 'year', t, h.nearStation),
                  }))}
                />
              </div>
              <p className="px-3 text-xs as-text-muted">{t('progression.hits.note')}</p>
              <TransitTable hits={outcome.progressedHits} speedPer="year" />
            </section>
          ) : null}

          {outcome.directed ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b as-border-strong">
                    <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide as-text-muted">
                      {t('table.column.body')}
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide as-text-muted">
                      {t('table.column.position')}
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide as-text-muted">
                      {t('returns.arc')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {outcome.directed.positions.map((position) => (
                    <tr key={position.body} className="border-b as-border-hair last:border-0">
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <span className="inline-flex items-center gap-1.5"><BodyGlyph body={position.body} tinted />{t(`body.${position.body}`)}</span>
                      </th>
                      <td className="px-3 py-2 tabular-nums">
                        <SignPosition longitude={position.longitude} precision={settings.precision} />
                      </td>
                      <td className="px-3 py-2 tabular-nums as-text-muted">
                        <SignPosition longitude={position.natalLongitude} precision="degree" /> →
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
