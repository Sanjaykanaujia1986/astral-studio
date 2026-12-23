/**
 * Transit search for the displayed chart.
 *
 * Run on demand rather than automatically. A year of transits for every body is
 * roughly a second of synchronous ephemeris work, which would freeze the page
 * on every chart cast — and most of the time the reader has not asked for it.
 *
 * The default body set is Mars outward. Transits from the Moon and the inner
 * planets are numerous and short-lived; leading with them buries the slow
 * transits that people actually plan around.
 *
 * 0.99 adds, after SE_Cycles: the harmonic aspects, Chiron and the asteroids
 * as transiting bodies, fixed stars and a chosen zodiac degree as targets, each
 * hit's speed and the time it takes to move one degree, and a CSV download.
 */
import { useCallback, useMemo, useState, type JSX } from 'react';
import {
  targetsFromChart,
  julianDay,
  MAJOR_ASPECTS,
  ALL_ASPECTS,
  HARMONIC_ASPECTS,
  EXTRA_BODIES,
  FIXED_STARS,
  fixedStarTargets,
  degreeTarget,
  type AspectName,
  type Body,
  type NatalChart,
  type TransitHit,
  type TransitTarget,
} from '@astro/engine';
import { useTranslator } from '@astro/i18n';
import { TransitTable, BodyGlyph, perDegreeLabel, formatLongitude, splitForDisplay } from '@astro/ui';
import { searchTransits } from '../lib/search.js';
import { getProvider } from '../lib/engine.js';
import { CsvButton } from './CsvButton.js';

export interface TransitsPanelProps {
  readonly chart: NatalChart;
}

const SLOW_BODIES: readonly Body[] = [
  'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
];
const FAST_BODIES: readonly Body[] = ['sun', 'mercury', 'venus'];
/** Chiron, the asteroids and Pholus; the true Black Moon swings too fast to transit usefully. */
const MINOR_BODIES: readonly Body[] = ['chiron', ...EXTRA_BODIES.filter((b) => b !== 'trueLilith')];

type AspectSet = 'major' | 'classical' | 'harmonic';
const ASPECT_SETS: Readonly<Record<AspectSet, readonly AspectName[]>> = {
  major: MAJOR_ASPECTS,
  classical: ALL_ASPECTS,
  harmonic: [...ALL_ASPECTS, ...HARMONIC_ASPECTS],
};

const RANGES = [
  { months: 3, key: 'months' as const, count: 3 },
  { months: 6, key: 'months' as const, count: 6 },
  { months: 12, key: 'years' as const, count: 1 },
  { months: 24, key: 'years' as const, count: 2 },
];

const FIELD =
  'rounded-md border as-border-strong px-3 py-1.5 text-sm focus:as-border-strong focus:outline-none focus:ring-1 focus:ring-slate-500';

export function TransitsPanel({ chart }: TransitsPanelProps): JSX.Element {
  const { t } = useTranslator();
  const [months, setMonths] = useState(12);
  const [includeFast, setIncludeFast] = useState(false);
  const [includeMinor, setIncludeMinor] = useState(false);
  const [aspectSet, setAspectSet] = useState<AspectSet>('major');
  const [includeStars, setIncludeStars] = useState(false);
  const [degreeText, setDegreeText] = useState('');
  const [hits, setHits] = useState<readonly TransitHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const natalTargets = useMemo(() => targetsFromChart(chart), [chart]);
  const degree = degreeText.trim() === '' ? null : Number(degreeText);
  const degreeInvalid = degree !== null && !(Number.isFinite(degree) && degree >= 0 && degree < 360);

  const run = useCallback(async () => {
    if (degreeInvalid) return;
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const fromJd = julianDay(
        { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() },
        0,
      );
      // Approximating a month as 30.44 days is fine for a search window;
      // the exact times inside it are solved, not stepped.
      const toJd = fromJd + months * 30.4375;
      const targets: TransitTarget[] = [...natalTargets];
      if (includeStars) {
        // Placed once, at the window's middle, in the chart's zodiac: see fixedStarTargets.
        targets.push(...fixedStarTargets(await getProvider(), FIXED_STARS, (fromJd + toJd) / 2, chart.settings.zodiac));
      }
      if (degree !== null) targets.push(degreeTarget(degree));
      // Off the main thread: a year of transits against a natal chart takes
      // roughly four seconds, which the UI cannot spend frozen.
      setHits(
        await searchTransits({
          fromJd,
          toJd,
          transitBodies: [...(includeFast ? FAST_BODIES : []), ...SLOW_BODIES, ...(includeMinor ? MINOR_BODIES : [])],
          targets,
          aspects: ASPECT_SETS[aspectSet],
          // The targets are in the chart's zodiac, so the transits must be too.
          zodiac: chart.settings.zodiac,
        }),
      );
    } catch (cause) {
      console.error('transit search failed', cause);
      setError(t('error.unknown'));
      setHits(null);
    } finally {
      setBusy(false);
    }
  }, [months, includeFast, includeMinor, includeStars, aspectSet, degree, degreeInvalid, natalTargets, chart.settings.zodiac, t]);

  const targetText = (target: TransitTarget): string => {
    if (target.kind === 'natalBody') return t(`body.${target.id as Body}`);
    if (target.kind === 'angle') return t(`angle.${target.id as 'asc' | 'mc' | 'dsc' | 'ic'}`);
    if (target.kind === 'star') return t('transit.target.star', { name: target.id });
    return formatLongitude(target.longitude, { precision: 'minute', signLabel: t(`sign.${splitForDisplay(target.longitude, 'minute').sign}`) });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 px-3 pt-2">
        <label className="text-sm">
          <span className="block font-medium as-text">{t('transit.range')}</span>
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className={`mt-1 ${FIELD}`}
          >
            {RANGES.map((range) => (
              <option key={range.months} value={range.months}>
                {range.key === 'months'
                  ? t('transit.range.months', { count: range.count })
                  : t('transit.range.years', { count: range.count })}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="block font-medium as-text">{t('transit.aspects')}</span>
          <select
            data-part="transit-aspects"
            value={aspectSet}
            onChange={(e) => setAspectSet(e.target.value as AspectSet)}
            className={`mt-1 ${FIELD}`}
          >
            <option value="major">{t('transit.aspects.major')}</option>
            <option value="classical">{t('transit.aspects.classical')}</option>
            <option value="harmonic">{t('transit.aspects.harmonic')}</option>
          </select>
        </label>

        <label className="text-sm">
          <span className="block font-medium as-text">{t('transit.degree')}</span>
          <input
            type="number" step={0.5} min={0} max={359.99}
            inputMode="decimal"
            data-part="transit-degree"
            placeholder="0"
            value={degreeText}
            onChange={(e) => setDegreeText(e.target.value)}
            aria-invalid={degreeInvalid}
            aria-describedby="transit-degree-hint"
            className={`mt-1 w-28 ${FIELD}`}
          />
        </label>

        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || degreeInvalid}
          className="ml-auto rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {busy ? t('transit.calculating') : t('transit.calculate')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 text-sm as-text">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={includeFast}
            onChange={(e) => setIncludeFast(e.target.checked)}
          />
          {t('transit.bodies')}:
          <span className="inline-flex items-center gap-1">
            <BodyGlyph body="sun" tinted /><BodyGlyph body="mercury" tinted /><BodyGlyph body="venus" tinted />
          </span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={includeMinor} onChange={(e) => setIncludeMinor(e.target.checked)} data-part="transit-minor" />
          {t('transit.extraBodies')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={includeStars} onChange={(e) => setIncludeStars(e.target.checked)} data-part="transit-stars" />
          {t('transit.stars')}
        </label>
      </div>
      {includeStars ? <p className="px-3 text-xs as-text-muted" data-part="star-hint">{t('transit.stars.hint')}</p> : null}
      <p id="transit-degree-hint" className={`px-3 text-xs ${degreeInvalid ? 'as-text-danger' : 'as-text-muted'}`}>
        {degreeInvalid ? t('transit.degree.invalid') : t('transit.degree.hint')}
      </p>

      {error ? (
        <p role="alert" className="px-3 text-sm as-text-danger">{error}</p>
      ) : null}

      {hits && hits.length > 0 ? (
        <div className="px-3">
          <CsvButton
            fileName={`transits-${new Date().toISOString().slice(0, 10)}.csv`}
            columns={[
              { key: 'utc', label: t('transit.column.date') }, { key: 'body', label: t('transit.column.transiting') },
              { key: 'aspect', label: t('table.column.aspect') }, { key: 'target', label: t('transit.column.targetAny') },
              { key: 'targetLongitude', label: `${t('transit.column.targetAny')} (°)` },
              { key: 'motion', label: t('table.column.motion') }, { key: 'pass', label: t('transit.column.pass') },
              { key: 'speed', label: t('transit.column.speed') }, { key: 'perDegree', label: t('transit.column.perDegree') },
            ]}
            rows={hits.map((h) => ({
              utc: h.exactUtcIso, body: t(`body.${h.transitBody}`), aspect: t(`aspect.${h.aspect}`),
              target: targetText(h.target), targetLongitude: Math.round(h.target.longitude * 1e4) / 1e4,
              motion: h.direction === 'retrograde' ? t('motion.retrograde') : t('motion.direct'),
              pass: `${h.passIndex}/${h.totalPasses}`, speed: h.speed, perDegree: perDegreeLabel(h.speed, 'day', t, h.nearStation),
            }))}
          />
        </div>
      ) : null}

      {hits ? <TransitTable hits={hits} /> : null}
    </div>
  );
}
