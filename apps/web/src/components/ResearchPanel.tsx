/**
 * Financial astrology research.
 *
 * The disclosure sits at the top and is not dismissible. A tool that measures
 * historical alignment reads as a forecasting tool unless it says otherwise
 * where the reader cannot miss it, and every number below is easy to over-read.
 *
 * The corrected columns are shown beside the raw ones rather than instead of
 * them, because the GAP between the two is the finding most readers need: it is
 * the clearest possible statement of how much of an apparent result was the
 * cost of having asked many questions.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type JSX } from 'react';
import {
  profileSeries,
  inferPeriodsPerYear,
  logReturns,
  runStudy,
  runBacktestParts,
  backtestRotation,
  evaluateSignal,
  returnMask,
  MINIMUM_ACTIVE_BARS,
  describeSignal,
  truncatedHistory,
  listInstruments,
  calendarForSymbol,
  closeJdOn,
  NSE_CALENDAR,
  type SignalSpec,
  type StudyResult,
  type BacktestResult,
  type BacktestParts,
  type BacktestRotation,
  type StudyWarning,
  type SignalJudgement,
  type PriorTest,
  type Series,
} from '@astro/research';
import { useTranslator, type Translator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../lib/engine.js';
import { useSeriesStore } from '../state/series.js';
import { useStocks } from '../state/stocks.js';
import { momentJdOn, useMoment } from '../state/moment.js';
import { useSticky, isNum, isText, oneOf } from '../state/sticky.js';
import { apiProvider } from '../lib/prices.js';

/** Plain names for the Moon-phase windows; the degrees follow in brackets. */
const PHASE_NAMES: Readonly<Record<string, MessageKey>> = {
  'new-moon': 'research.signal.name.newMoon',
  'full-moon': 'research.signal.name.fullMoon',
  waxing: 'research.signal.name.waxing',
};

/**
 * A signal in the reader's language, in every language (0.47). English used
 * to show the engine's compact id ("moon/sun phase 350–10°") in a code font;
 * that form is still the tooltip and the export, via `describeSignal`.
 */
function signalLabel(spec: SignalSpec, t: Translator['t']): string {
  const b = (x: string): string => t(`body.${x}` as MessageKey);
  const named = PHASE_NAMES[spec.id];
  if (named && spec.kind === 'phase-range') {
    return `${t(named)} (${t('research.signal.phase', { fast: b(spec.fast), slow: b(spec.slow), from: spec.fromDegrees, to: spec.toDegrees })})`;
  }
  switch (spec.kind) {
    case 'retrograde': return t('research.signal.retrograde', { body: b(spec.body) });
    // A sign names its zodiac (0.86): Leo is a month apart in the two.
    case 'sign-occupancy': return t('research.signal.sign', {
      body: b(spec.body), sign: t(`sign.${spec.sign}` as MessageKey),
      zodiac: spec.zodiac.kind === 'tropical' ? t('zodiac.tropical') : `${t('zodiac.sidereal')} · ${t(`ayanamsha.${spec.zodiac.ayanamsha}` as MessageKey)}`,
    });
    // The aspect is a common noun mid-sentence: "Sun conjunction Saturn", not "Sun Conjunction Saturn".
    case 'aspect-window': return t('research.signal.aspect', { a: b(spec.bodyA), aspect: t(`aspect.${spec.aspect}` as MessageKey).toLocaleLowerCase(), b: b(spec.bodyB), days: spec.windowDays });
    case 'phase-range': return t('research.signal.phase', { fast: b(spec.fast), slow: b(spec.slow), from: spec.fromDegrees, to: spec.toDegrees });
    case 'declination': return t('research.signal.declination', { body: b(spec.body), min: spec.minimumAbsolute, hemisphere: t(`research.hemisphere.${spec.hemisphere}` as MessageKey) });
  }
}

/**
 * The signals offered.
 *
 * A fixed, enumerable menu rather than a free-form builder, deliberately. The
 * multiple-comparison correction is only honest if the number of tests is
 * known, and a builder that let a reader try definitions until one worked would
 * make the true test count unknowable.
 */
const AVAILABLE_SIGNALS: readonly SignalSpec[] = [
  { id: 'mercury-rx', kind: 'retrograde', body: 'mercury' },
  { id: 'venus-rx', kind: 'retrograde', body: 'venus' },
  { id: 'mars-rx', kind: 'retrograde', body: 'mars' },
  { id: 'jupiter-rx', kind: 'retrograde', body: 'jupiter' },
  { id: 'saturn-rx', kind: 'retrograde', body: 'saturn' },
  { id: 'new-moon', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 350, toDegrees: 10 },
  { id: 'full-moon', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 170, toDegrees: 190 },
  { id: 'waxing', kind: 'phase-range', fast: 'moon', slow: 'sun', fromDegrees: 0, toDegrees: 180 },
  { id: 'sun-saturn', kind: 'aspect-window', bodyA: 'sun', bodyB: 'saturn', aspect: 'conjunction', windowDays: 3 },
  { id: 'sun-jupiter', kind: 'aspect-window', bodyA: 'sun', bodyB: 'jupiter', aspect: 'conjunction', windowDays: 3 },
  { id: 'mars-saturn-sq', kind: 'aspect-window', bodyA: 'mars', bodyB: 'saturn', aspect: 'square', windowDays: 3 },
];

const FIELD =
  'rounded-md border as-border-strong px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--as-focus)]';
const TH = 'px-2 py-2 text-left text-xs font-medium uppercase tracking-wide as-text-muted';
const TD = 'px-2 py-2 whitespace-nowrap tabular-nums';

/*
 * Every signal tested on one series with one set of settings, kept in this
 * browser (0.96), so the corrections count them all: running a signal again on
 * its own after seeing it among eleven would otherwise correct it as one test.
 */
const FAMILY_KEY = 'astro.fa.signalFamilies';
const FAMILY_LIMIT = 40;
type Family = { at: number; tests: Record<string, { p: number; held?: number }> };

function familyId(series: Series, sampling: string, judge: SignalJudgement, holdout: number): string {
  return [series.symbol, series.firstDate, series.lastDate, series.bars.length, sampling, judge, holdout].join('|');
}

function readFamilies(): Record<string, Family> {
  try {
    const raw = localStorage.getItem(FAMILY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Family>) : {};
  } catch {
    return {};
  }
}

function priorTestsOf(id: string): PriorTest[] {
  const family = readFamilies()[id];
  if (!family) return [];
  return Object.entries(family.tests)
    .filter(([sid, v]) => AVAILABLE_SIGNALS.some((x) => x.id === sid) && Number.isFinite(v.p) && v.p >= 0 && v.p <= 1)
    .map(([sid, v]) => ({ id: sid, pValue: v.p, ...(typeof v.held === 'number' && v.held >= 0 && v.held <= 1 ? { heldPValue: v.held } : {}) }));
}

function rememberFamily(id: string, result: StudyResult): void {
  try {
    const all = readFamilies();
    const tests = { ...(all[id]?.tests ?? {}) };
    for (const st of result.signals) {
      const held = st.outOfSample && !st.outOfSample.tooFew ? st.outOfSample.rotationPValue : undefined;
      tests[st.signalId] = { p: st.rotation?.pValue ?? 1, ...(held === undefined ? {} : { held }) };
    }
    all[id] = { at: Date.now(), tests };
    const kept = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, FAMILY_LIMIT);
    localStorage.setItem(FAMILY_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage full or blocked: the run still stands, uncounted later.
  }
}

function warningText(warning: StudyWarning, t: Translator['t'], n: Translator['n']): string {
  // Percentages and probabilities are formatted HERE, not in the engine: the
  // engine emits raw numbers so no rounding decision is baked into a code.
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(warning.params ?? {})) {
    params[key] = typeof value !== 'number'
      ? value
      : key === 'share' || key === 'overlap'
        ? n(value, { style: 'percent', maximumFractionDigits: 0 })
        : key === 'floor' || key === 'alpha' || key === 'expected'
          ? n(value, { maximumFractionDigits: 3 })
          : n(value);
  }
  return t(`studyWarning.${warning.code}` as 'studyWarning.MULTIPLE_TESTS', params);
}

export function ResearchPanel(): JSX.Element {
  const { t, n } = useTranslator();

  /*
   * The series lives in a store rather than here: Gann Lab anchors its fans
   * to the same file, and importing it twice would let the two workspaces
   * disagree about the data they are both describing.
   */
  const {
    series, rejected, suspect, firstTrade, choices, errorCode: importErrorCode, source, providerName,
    busy: fetching, setChoices, importCsv: ingest,
    descriptor, remember, setRemember, tooLargeToRemember,
  } = useSeriesStore();
  const [symbol, setSymbol] = useSticky('signals.symbol', '', isText);
  const nseList = useStocks((st) => st.list);
  const addedStocks = useStocks((st) => st.added);
  const symbolChoices = useMemo(() => {
    const seen = new Map<string, string>();
    for (const i of listInstruments()) seen.set(i.symbol, i.name);
    for (const st of nseList?.stocks ?? []) if (!seen.has(`${st.symbol}.NS`)) seen.set(`${st.symbol}.NS`, st.name);
    return [...seen].map(([sym, name]) => ({ symbol: sym, name }));
  }, [nseList, addedStocks]);
  const { dayFirst, decimalComma } = choices;
  // What was last entered here is kept in this browser (0.63).
  const [selected, setSelected] = useSticky<readonly string[]>('signals.selected', ['mercury-rx', 'full-moon'],
    (v) => Array.isArray(v) && v.every((x) => AVAILABLE_SIGNALS.some((s) => s.id === x)));
  const [holdoutPercent, setHoldoutPercent] = useSticky('signals.holdout', 30, (v) => isNum(v) && (v as number) >= 0 && (v as number) < 100);
  // The box keeps what is typed, so clearing it to type a new number does not snap to 0; the value in use is shown again on leaving (0.48).
  const [holdoutText, setHoldoutText] = useState(() => String(holdoutPercent));
  const [alpha, setAlpha] = useSticky('signals.alpha', 0.05, (v) => isNum(v) && (v as number) > 0 && (v as number) < 1);
  /*
   * Each day's return runs from the previous close to that day's close, so by
   * default the day's sky is read at that close, on the exchange's own clock
   * (0.85). Before, every day was read at the calculation moment's clock time
   * (0.50), which for a chart cast at 20:00 read each day after its price had
   * already settled; that is still a choice. The signals active "now" are read
   * at the moment itself either way.
   */
  const moment = useMoment((s) => s.moment);
  const [sampleAt, setSampleAt] = useSticky<'close' | 'moment'>('signals.sampleAt', 'close', oneOf(['close', 'moment']));
  // Any day since the previous bar by default (0.96): a weekend new moon belongs to Monday's return.
  const [judgeBy, setJudgeBy] = useSticky<SignalJudgement>('signals.judgeBy', 'span', oneOf(['span', 'close']));
  const seriesCalendar = useMemo(() => (series ? calendarForSymbol(series.symbol) : null), [series]);
  const closeCalendar = seriesCalendar ?? NSE_CALENDAR;
  const momentClock = useMemo(() => {
    const clock = { time: moment.time, place: moment.place };
    return (date: string): number => momentJdOn(clock, date);
  }, [moment.time, moment.place]);
  const jdOf = useMemo(
    () => (sampleAt === 'close' ? (date: string): number => closeJdOn(date, closeCalendar) : momentClock),
    [sampleAt, closeCalendar, momentClock],
  );
  const samplingKey = sampleAt === 'close' ? `close:${closeCalendar.name}` : `moment:${moment.time}@${moment.place.timezone}`;
  /** The moment's clock time falls outside the hours that make up its own day's return. */
  const momentOutsideDay = useMemo(() => {
    const at = momentClock(moment.date);
    const close = closeJdOn(moment.date, closeCalendar);
    return at > close || at <= close - 1;
  }, [momentClock, moment.date, closeCalendar]);
  const [activeNow, setActiveNow] = useState<{ readonly jdOf: unknown; readonly date: string; readonly ids: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const provider = await getProvider();
        const ids = new Set(AVAILABLE_SIGNALS.filter((spec) => evaluateSignal(provider, spec, [moment.date], momentClock).active[0]).map((spec) => spec.id));
        if (live) setActiveNow({ jdOf: momentClock, date: moment.date, ids });
      } catch (cause) {
        console.error('signals at the moment failed', cause);
        if (live) setActiveNow(null);
      }
    })();
    return () => { live = false; };
  }, [moment.date, momentClock]);
  const nowIds = activeNow && activeNow.jdOf === momentClock && activeNow.date === moment.date ? activeNow.ids : null;
  const [result, setResult] = useState<StudyResult | null>(null);
  const [backtest, setBacktest] = useState<{ spec: SignalSpec; parts: BacktestParts; rotation: BacktestRotation | null } | null>(null);
  // Cost per side, % of the amount traded (0.97): shown and changeable, since it can outweigh a signal's whole result.
  const [costPct, setCostPct] = useSticky('signals.costPct', 0.1, (v) => isNum(v) && (v as number) >= 0 && (v as number) <= 5);
  const [costText, setCostText] = useState(() => String(costPct));
  const backtestSpec = useRef<SignalSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profile = useMemo(() => (series ? profileSeries(series) : null), [series]);
  const frequency = useMemo(
    () => (profile ? inferPeriodsPerYear(profile) : null),
    [profile],
  );

  const importCsv = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      setError(null);
      setResult(null);
      setBacktest(null);
      ingest(file.name, await file.text());
    },
    [ingest],
  );

  // The store reports a parse failure as a CODE; the wording stays here, with
  // the catalogue, exactly as the engine's errors do.
  const PROVIDER_CODES = [
    'PROVIDER_NOT_CONFIGURED', 'PROVIDER_UNKNOWN', 'PROVIDER_KEY_MISSING',
    'INVALID_SYMBOL', 'SYMBOL_NOT_FOUND', 'PROVIDER_UNAVAILABLE',
    'PROVIDER_TIMEOUT', 'MALFORMED_RESPONSE', 'SIGN_IN_REQUIRED',
  ];
  const csvError = importErrorCode === null
    ? null
    : importErrorCode === 'unknown'
      ? t('error.unknown')
      : PROVIDER_CODES.includes(importErrorCode)
        ? t(`provider.error.${importErrorCode}` as 'provider.error.SYMBOL_NOT_FOUND')
        : t(`csvError.${importErrorCode}` as 'csvError.EMPTY_FILE');

  const run = useCallback(async () => {
    if (!series || selected.length === 0) return;
    setBusy(true);
    setError(null);
    setBacktest(null);
    // Yield so the busy state paints before the synchronous search stalls.
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const provider = await getProvider();
      const specs = AVAILABLE_SIGNALS.filter((spec) => selected.includes(spec.id));
      const family = familyId(series, samplingKey, judgeBy, holdoutPercent);
      const study = runStudy(provider, series, specs, {
        alpha,
        iterations: 2000,
        outOfSampleFraction: holdoutPercent / 100,
        jdOf,
        judgeBy,
        priorTests: priorTestsOf(family),
      });
      rememberFamily(family, study);
      setResult(study);
    } catch (cause) {
      console.error('study failed', cause);
      setError(t('error.unknown'));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }, [series, selected, alpha, holdoutPercent, jdOf, judgeBy, samplingKey, t]);

  /*
   * Results sampled at another time or place, judged another way, or run on
   * another series are not these: they go, rather than stay under them. Before
   * 0.96 a new NSE stock kept the last stock's table (same close, same sampler).
   */
  useEffect(() => { setResult(null); setBacktest(null); }, [jdOf, judgeBy, series]);

  const runBacktestFor = useCallback(
    async (spec: SignalSpec) => {
      if (!series || !frequency) return;
      setBusy(true);
      await new Promise((resolve) => setTimeout(resolve, 0));
      try {
        const provider = await getProvider();
        const returns = logReturns(series);
        // The same mask as the study, judged the same way (0.96).
        const active = returnMask(provider, spec, returns, jdOf, judgeBy);
        /*
         * The study compares each day's signal with that day's return; the
         * backtest trades the same days (0.85). Annual figures come from the
         * calendar time the bars cover (0.97), not 252 a year; the parts are
         * split where the study splits them.
         */
        const options = { signalLag: 0 as const, costBasisPoints: costPct * 100 };
        backtestSpec.current = spec;
        setBacktest({
          spec,
          parts: runBacktestParts(returns, active, options, holdoutPercent / 100),
          rotation: returns.length >= 3 ? backtestRotation(returns, active, options, { iterations: 2000 }) : null,
        });
      } catch (cause) {
        console.error('backtest failed', cause);
        setError(t('error.unknown'));
      } finally {
        setBusy(false);
      }
    },
    [series, frequency, jdOf, judgeBy, costPct, holdoutPercent, t],
  );

  // A changed cost or holdout recomputes the backtest on screen rather than leaving the old figures (0.97).
  useEffect(() => {
    if (backtestSpec.current) void runBacktestFor(backtestSpec.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costPct, holdoutPercent]);
  useEffect(() => { if (!backtest) backtestSpec.current = null; }, [backtest]);

  const percent = (value: number) =>
    n(value, { style: 'percent', maximumFractionDigits: 2 });
  /*
   * Mean daily returns are around a hundredth of a percent, so two decimal
   * places of a percentage renders every one of them as "0%" or "-0%" — which
   * reads as "nothing here" regardless of what the number actually is. Three
   * decimals give a tenth of a basis point, which is finer than the difference
   * between any two of these means.
   *
   * The negative-zero guard is not cosmetic either: -0.0000001 formats as
   * "-0.000%", and a minus sign in front of a zero implies a direction the
   * number does not have.
   */
  const meanPercent = (value: number) =>
    n(Object.is(value, -0) || Math.abs(value) < 5e-6 ? 0 : value, {
      style: 'percent',
      maximumFractionDigits: 3,
    });
  const pValue = (value: number) => n(value, { maximumFractionDigits: 4 });

  return (
    <div className="space-y-4 px-3 pt-2">
      <section
        role="note"
        className="rounded-lg as-note-warning p-3"
      >
        <h3 className="text-sm font-semibold as-text-warning">
          {t('research.disclaimer.heading')}
        </h3>
        <p className="mt-1 text-xs leading-relaxed">
          {t('research.disclaimer.body')}
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold as-text">{t('research.import')}</h3>
        <p className="text-xs as-text-muted">{t('research.import.hint')}</p>
        <div className="flex flex-wrap items-center gap-4">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void importCsv(event)}
            aria-label={t('research.import.choose')}
            className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[var(--as-accent)] file:px-3 file:py-1.5 file:text-sm file:text-[var(--as-on-accent)] file:cursor-pointer"
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={dayFirst}
              onChange={() => setChoices({ dayFirst: !dayFirst })}
              className="h-4 w-4 rounded as-border-strong"
            />
            {t('research.import.dayFirst')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={decimalComma}
              onChange={() => setChoices({ decimalComma: !decimalComma })}
              className="h-4 w-4 rounded as-border-strong"
            />
            {t('research.import.decimalComma')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={remember}
              onChange={() => setRemember(!remember)}
              className="h-4 w-4 rounded as-border-strong"
            />
            {t('research.remember')}
          </label>
        </div>
        {/*
          Said in full, next to the control. The asymmetry with the chart is
          the thing a reader notices, so it is the thing explained.
        */}
        <p className="text-xs as-text-muted">{t('research.remember.hint')}</p>
        {tooLargeToRemember ? (
          <p role="alert" className="text-xs as-text-warning">
            {t('research.remember.tooLarge')}
          </p>
        ) : null}

        {/*
          After a reload with nothing remembered: name what was open instead
          of showing the same blank import box as a first visit, which read
          as though the import had failed.
        */}
        {!series && descriptor ? (
          <p className="text-sm as-text">
            {t('series.wasLoaded', {
              symbol: descriptor.symbol,
              bars: n(descriptor.bars),
              first: descriptor.firstDate,
              last: descriptor.lastDate,
            })}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">
            <span className="block font-medium as-text">
              {t('provider.symbol')}
            </span>
            <input
              type="text"
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
              placeholder="^NSEI"
              list="research-symbols"
              autoCapitalize="characters"
              spellCheck={false}
              className={FIELD}
            />
            {/* Suggestions: the built-in instruments, added stocks and any NSE list loaded in Instruments and charts (0.47). */}
            <datalist id="research-symbols">
              {symbolChoices.map((c) => <option key={c.symbol} value={c.symbol}>{c.name}</option>)}
            </datalist>
          </label>
          {/*
            Its own button again (0.102): the study is often the only thing
            being worked on, and fetching every instrument to get one symbol
            was slow and hid which fetch had failed. Fetch all, above, still
            includes it.
          */}
          <button type="button" data-part="signals-fetch"
            disabled={fetching || symbol.trim() === ''}
            onClick={() => void useSeriesStore.getState().fetchSymbol(apiProvider, symbol.trim())}
            className="min-h-[44px] rounded-md as-solid px-4 text-sm font-medium">
            {t('research.fetchSymbol')}
          </button>
          <p className="pb-2 text-xs as-text-muted" role="status">
            {fetching ? t('provider.fetching') : t('provider.fetchAllHint')}
          </p>
        </div>

        <p className="mt-2 text-xs as-text-muted">
          {t('provider.sendsSymbol', { provider: apiProvider.describe.name === 'the configured provider' ? t('provider.configured') : apiProvider.describe.name })}
          {' '}
          {t('provider.configuration')}
        </p>

        {csvError ? <p role="alert" className="text-sm as-text-danger">{csvError}</p> : null}
        {error ? <p role="alert" className="text-sm as-text-danger">{error}</p> : null}

        {series && profile && frequency ? (
          <p className="text-sm as-text">
            {t('research.loaded', {
              symbol: series.symbol,
              bars: n(profile.bars),
              first: profile.firstDate,
              last: profile.lastDate,
              frequency: frequency.label,
            })}
            {source === 'provider' && providerName ? (
              <span className="ml-2 text-xs as-text-muted">
                {t('provider.loadedFrom', { provider: providerName })}
              </span>
            ) : null}
            {rejected > 0 ? (
              <span className="ml-2 as-text-warning">
                {t('research.rejected', { count: n(rejected) })}
              </span>
            ) : null}
            {suspect.length > 0 ? (
              <span className="ml-2 as-text-warning">
                {t('fa.data.suspectCount', { count: suspect.length })} {t('fa.data.suspect')}{' '}
                <span className="tabular-nums">{suspect.slice(0, 6).map((x) => x.date).join(', ')}{suspect.length > 6 ? ', …' : ''}</span>
              </span>
            ) : null}
            {source === 'provider' && truncatedHistory(firstTrade, series.firstDate) !== null ? (
              <span role="alert" className="block as-text-warning">
                {t('provider.truncated', { provider: providerName ?? '', firstTrade: firstTrade ?? '', firstBar: series.firstDate })}
              </span>
            ) : null}
          </p>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold as-text">{t('research.signals')}</h3>
        <p className="text-xs as-text-muted">{t('research.signals.hint')}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm" data-part="sample-at">
          <label htmlFor="signals-sample-at" className="font-medium as-text">{t('research.sampleAt.label')}</label>
          <select id="signals-sample-at" value={sampleAt} onChange={(e) => setSampleAt(e.target.value as 'close' | 'moment')} className={`min-h-[40px] ${FIELD}`}>
            <option value="close">{t('research.sampleAt.close', { time: closeCalendar.closeLocal, exchange: closeCalendar.name })}</option>
            <option value="moment">{t('research.sampleAt.moment', { time: moment.time, zone: moment.place.timezone })}</option>
          </select>
        </div>
        {sampleAt === 'close' ? (
          <p className="text-xs as-text-muted">
            {t('research.sampleAt.closeNote', { time: closeCalendar.closeLocal, zone: closeCalendar.timeZone, exchange: closeCalendar.name })}
            {series && !seriesCalendar ? <span className="block as-text-warning">{t('research.sampleAt.unknown', { symbol: series.symbol })}</span> : null}
          </p>
        ) : (
          <p className="text-xs as-text-muted">
            {t('research.sampledAt', { time: moment.time, zone: moment.place.timezone })}
            {momentOutsideDay ? <span role="alert" className="block as-text-warning">{t('research.sampleAt.outside', { time: closeCalendar.closeLocal, zone: closeCalendar.timeZone })}</span> : null}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm" data-part="judge-by">
          <label htmlFor="signals-judge-by" className="font-medium as-text">{t('research.judgeBy.label')}</label>
          <select id="signals-judge-by" value={judgeBy} onChange={(e) => setJudgeBy(e.target.value as SignalJudgement)} className={`min-h-[40px] ${FIELD}`}>
            <option value="span">{t('research.judgeBy.span')}</option>
            <option value="close">{t('research.judgeBy.close')}</option>
          </select>
        </div>
        <p className="text-xs as-text-muted">{t(judgeBy === 'span' ? 'research.judgeBy.spanNote' : 'research.judgeBy.closeNote')}</p>
        {nowIds ? (
          <p role="status" className="text-sm">
            {nowIds.size > 0
              ? t('research.activeAt', { date: moment.date, time: moment.time, list: AVAILABLE_SIGNALS.filter((x) => nowIds.has(x.id)).map((x) => signalLabel(x, t)).join('; ') })
              : t('research.noneActiveAt', { date: moment.date, time: moment.time })}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {AVAILABLE_SIGNALS.map((spec) => (
            <label key={spec.id} className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm" title={describeSignal(spec)}>
              <input
                type="checkbox"
                checked={selected.includes(spec.id)}
                onChange={() =>
                  setSelected((current) =>
                    current.includes(spec.id)
                      ? current.filter((id) => id !== spec.id)
                      : [...current, spec.id],
                  )
                }
                className="h-4 w-4 rounded as-border-strong"
              />
              <span>{signalLabel(spec, t)}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2">
          <label className="text-sm">
            <span className="block font-medium as-text">{t('research.holdout')}</span>
            <input
              type="number"
              min={0}
              max={50}
              inputMode="numeric"
              value={holdoutText}
              onChange={(e) => {
                setHoldoutText(e.target.value);
                const v = Number(e.target.value);
                if (e.target.value.trim() !== '' && Number.isFinite(v)) setHoldoutPercent(Math.max(0, Math.min(50, Math.round(v))));
              }}
              onBlur={() => setHoldoutText(String(holdoutPercent))}
              className={`mt-1 w-24 ${FIELD}`}
            />
          </label>
          <label className="text-sm">
            <span className="block font-medium as-text">{t('research.alpha')}</span>
            <select
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className={`mt-1 ${FIELD}`}
            >
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void run()}
            disabled={busy || !series || selected.length === 0}
            className="ml-auto rounded-md as-solid px-4 py-2 text-sm font-medium"
          >
            {busy ? t('research.running') : t('research.run')}
          </button>
        </div>
      </section>

      {!series || selected.length === 0 ? (
        <p className="py-6 text-sm as-text-muted">{t('research.empty')}</p>
      ) : null}

      {result ? (
        <section className="space-y-3">
          <div className="rounded-lg border as-border-strong as-surface-inset p-3">
            <p className="text-sm font-medium as-text" data-part="result-for">
              {t('research.resultFor', { symbol: result.symbol, first: result.firstDate, last: result.lastDate, bars: n(result.bars) })}
            </p>
            <h4 className="mt-2 text-sm font-semibold as-text">
              {t('research.correction.heading')}
            </h4>
            <p className="mt-1 text-xs leading-relaxed as-text">
              {t('research.correction.body', {
                tested: n(result.correction.tested),
                expected: n(result.correction.expectedByChance, { maximumFractionDigits: 2 }),
                alpha: n(result.alpha, { maximumFractionDigits: 3 }),
                raw: n(result.correction.rawBelowAlpha),
                fdr: n(result.correction.fdrBelowAlpha),
                holm: n(result.correction.holmBelowAlpha),
              })}
            </p>
            {result.earlierTests.length > 0 ? (
              <p className="mt-1 text-xs leading-relaxed as-text" data-part="earlier-tests">
                {t('research.earlier', {
                  count: result.earlierTests.length,
                  list: AVAILABLE_SIGNALS.filter((x) => result.earlierTests.includes(x.id)).map((x) => signalLabel(x, t)).join('; '),
                })}
              </p>
            ) : null}
            {result.split ? (
              <p className="mt-1 text-xs leading-relaxed as-text">{t('research.split', { ...result.split })}</p>
            ) : null}
          </div>

          {result.warnings.length > 0 ? (
            <ul className="list-disc space-y-1 rounded-lg as-note-warning p-3 pl-7 text-xs">
              {result.warnings.map((warning) => (
                <li key={warning.code}>{warningText(warning, t, n)}</li>
              ))}
            </ul>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">{t('research.title')}</caption>
              <thead>
                <tr className="border-b as-border-strong">
                  <th className={TH}>{t('research.column.signal')}</th>
                  <th className={TH}>{t('research.column.activeBars')}</th>
                  <th className={TH}>{t('research.column.meanIn')}</th>
                  <th className={TH}>{t('research.column.meanOut')}</th>
                  <th className={TH}>{t('research.column.pRotation')}</th>
                  <th className={TH}>{t('research.column.floor')}</th>
                  <th className={TH}>{t('research.column.fdr')}</th>
                  <th className={TH}>{t('research.column.holm')}</th>
                  <th className={TH}>{t('research.column.outOfSample')}</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody>
                {result.signals.map((study) => {
                  const survives = (study.falseDiscoveryRate ?? 1) <= result.alpha;
                  return (
                    <tr key={study.signalId} className="border-b as-border-hair last:border-0">
                      <th scope="row" className={`${TD} text-left font-normal`}>
                        <span title={describeSignal(study.spec)}>{signalLabel(study.spec, t)}</span>
                        {study.warnings.length > 0 ? (
                          <span
                            className="ml-1 cursor-help as-text-warning"
                            title={study.warnings.map((w) => warningText(w, t, n)).join('\n')}
                          >
                            ⚠
                          </span>
                        ) : null}
                      </th>
                      <td className={TD}>{n(study.activeBars)}</td>
                      <td className={TD}>{meanPercent(Math.expm1(study.inSignal.mean))}</td>
                      <td className={TD}>{meanPercent(Math.expm1(study.outOfSignal.mean))}</td>
                      <td className={TD}>
                        {study.rotation ? pValue(study.rotation.pValue) : '—'}
                        {/* The parametric cross-check, in small type: its assumptions are false here (0.96). */}
                        {Number.isFinite(study.welch.t) ? (
                          <span className="block text-xs as-text-muted" data-part="welch">{t('research.welch', { p: pValue(study.welch.pValue) })}</span>
                        ) : null}
                      </td>
                      {/*
                        The floor is shown next to the p-value on purpose: a
                        p-value sitting on its own floor carries no information,
                        and the two numbers only mean something together.
                      */}
                      <td className={`${TD} as-text-muted`}>{pValue(study.rotationFloor)}</td>
                      <td className={`${TD} ${survives ? 'font-semibold as-text' : 'as-text-muted'}`}>
                        {study.falseDiscoveryRate === undefined
                          ? '—'
                          : pValue(study.falseDiscoveryRate)}
                      </td>
                      <td className={`${TD} as-text-muted`}>
                        {study.familyWiseAdjusted === undefined
                          ? '—'
                          : pValue(study.familyWiseAdjusted)}
                      </td>
                      <td className={TD}>
                        {study.outOfSample ? (
                          // A matching sign alone happens half the time by chance: the verdict needs the training pass and a corrected p (0.85).
                          <span data-part="oos" data-verdict={study.outOfSample.verdict} title={t('research.oos.raw', { p: pValue(study.outOfSample.rotationPValue), active: n(study.outOfSample.activeBars) })}>
                            <span className={study.outOfSample.verdict === 'confirmed' ? 'font-semibold as-text' : 'as-text-muted'}>
                              {meanPercent(Math.expm1(study.outOfSample.difference))}
                            </span>
                            <span className="block text-xs as-text-muted">
                              {study.outOfSample.verdict === 'not-tested'
                                ? t('research.oos.notTested')
                                : study.outOfSample.verdict === 'too-few'
                                ? t('research.oos.tooFew', { active: n(study.outOfSample.activeBars), minimum: n(MINIMUM_ACTIVE_BARS) })
                                : t(study.outOfSample.verdict === 'confirmed' ? 'research.oos.confirmed' : 'research.oos.notConfirmed', { p: pValue(study.outOfSample.adjustedPValue ?? 1) })}
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={TD}>
                        <button
                          type="button"
                          onClick={() => void runBacktestFor(study.spec)}
                          disabled={busy}
                          className="rounded border as-border-strong px-2 py-1 text-xs as-hover-inset disabled:opacity-50"
                        >
                          {t('research.backtest')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {result.split ? (
            <p className="text-xs leading-relaxed as-text-muted" data-part="oos-note">{t('research.oos.note', { alpha: n(result.alpha) })}</p>
          ) : null}
          <p className="text-xs leading-relaxed as-text-muted">
            {t('research.method.rotation')}
          </p>
          <p className="text-xs as-text-muted">{t('research.seed', { seed: n(result.seed) })}</p>
        </section>
      ) : null}

      {backtest ? (
        <section className="space-y-2 rounded-lg border as-border-hair p-3">
          <h4 className="text-sm font-semibold as-text">
            {t('research.backtest')} — <span title={describeSignal(backtest.spec)}>{signalLabel(backtest.spec, t)}</span>
          </h4>
          <p className="text-xs leading-relaxed as-text-muted">{t('research.backtest.note')}</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="block font-medium as-text">{t('research.backtest.cost')}</span>
              <input
                type="number"
                min={0}
                max={5}
                step={0.01}
                inputMode="decimal"
                value={costText}
                data-part="backtest-cost"
                onChange={(e) => {
                  setCostText(e.target.value);
                  const v = Number(e.target.value);
                  if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= 0 && v <= 5) setCostPct(v);
                }}
                onBlur={() => setCostText(String(costPct))}
                className={`mt-1 w-24 ${FIELD}`}
              />
            </label>
            <p className="pb-1 text-xs as-text-muted">{t('research.backtest.costNote')}</p>
          </div>
          <BacktestTable parts={backtest.parts} t={t} n={n} />
          {backtest.rotation ? (
            <p className="text-xs leading-relaxed as-text" data-part="backtest-rotation">
              {t('research.backtest.rotation', {
                iterations: n(backtest.rotation.iterations),
                share: n(backtest.rotation.share, { style: 'percent', maximumFractionDigits: 1 }),
                floor: n(backtest.rotation.floor, { style: 'percent', maximumFractionDigits: 1 }),
              })}
            </p>
          ) : null}
          <p className="text-xs leading-relaxed as-text-muted" data-part="backtest-limits">
            {t('research.backtest.annualisedBy', { perYear: n(backtest.parts.whole.periodsPerYear, { maximumFractionDigits: 1 }) })}
            {' '}
            {t('research.backtest.limits')}
          </p>
        </section>
      ) : null}
    </div>
  );
}

/**
 * The backtest by part (0.97): the whole series, then the training and
 * held-back parts on their own when the study holds a part back, each with
 * buy-and-hold beside it.
 */
function BacktestTable({ parts, t, n }: { parts: BacktestParts; t: Translator['t']; n: Translator['n'] }): JSX.Element {
  const percent = (value: number): string => n(value, { style: 'percent', maximumFractionDigits: 2 });
  const two = (value: number): string => n(value, { maximumFractionDigits: 2 });
  const one = (value: number): string => n(value, { maximumFractionDigits: 1 });
  const candidates: readonly (readonly [MessageKey, BacktestResult | undefined])[] = [
    ['research.backtest.part.whole', parts.whole],
    ['research.backtest.part.training', parts.training],
    ['research.backtest.part.heldBack', parts.heldBack],
  ];
  const columns = candidates.flatMap(([key, r]) => (r ? [[key, r] as const] : []));
  const holdGross = (r: BacktestResult): number => Math.expm1((r.buyAndHold.totalLogReturn + r.buyAndHold.costPaidLogReturn) / r.years);
  const rows: readonly (readonly [MessageKey, (r: BacktestResult) => readonly [string, string]])[] = [
    ['research.backtest.annualised', (r) => [percent(r.annualisedReturn), percent(r.buyAndHold.annualisedReturn)]],
    ['research.backtest.beforeCosts', (r) => [percent(r.beforeCosts.annualisedReturn), percent(holdGross(r))]],
    ['research.backtest.costPerYear', (r) => [percent(r.costPerYear), percent(-Math.expm1(-r.buyAndHold.costPaidLogReturn / r.years))]],
    ['research.backtest.turnover', (r) => [one(r.turnover), one(2 / r.years)]],
    ['research.backtest.volatility', (r) => [percent(r.annualisedVolatility), percent(r.buyAndHold.annualisedVolatility)]],
    ['research.backtest.maxDrawdown', (r) => [percent(r.maxDrawdown), percent(r.buyAndHold.maxDrawdown)]],
    ['research.backtest.sharpe', (r) => [two(r.sharpe), two(r.buyAndHold.sharpe)]],
    ['research.backtest.exposure', (r) => [percent(r.exposure), percent(1)]],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" data-part="backtest-table">
        <thead>
          <tr className="border-b as-border-hair">
            <th className={TH} />
            {columns.map(([key, r]) => (
              <th key={key} colSpan={2} className={`${TH} border-l as-border-hair`} scope="colgroup">
                {t(key)}
                <span className="block whitespace-nowrap font-normal normal-case tracking-normal tabular-nums">{r.firstDate} – {r.lastDate}</span>
              </th>
            ))}
          </tr>
          <tr className="border-b as-border-strong">
            <th className={TH} />
            {columns.map(([key]) => [
              <th key={`${key}-s`} className={`${TH} border-l as-border-hair`}>{t('research.backtest.strategy')}</th>,
              <th key={`${key}-h`} className={TH}>{t('research.backtest.buyHold')}</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, values]) => (
            <tr key={key} className="border-b as-border-hair last:border-0">
              <th scope="row" className={`${TD} text-left font-normal`}>{t(key)}</th>
              {columns.map(([part, r]) => {
                const [strategy, hold] = values(r);
                return [
                  <td key={`${part}-s`} className={`${TD} border-l as-border-hair`}>{strategy}</td>,
                  <td key={`${part}-h`} className={`${TD} as-text-muted`}>{hold}</td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
