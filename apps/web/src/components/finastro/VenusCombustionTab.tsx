/**
 * Financial Astrology → Venus Combustion.
 *
 * instrument and date range → calculate → inspect episodes and events → run
 * the historical study (episode or daily-state) → orb sweep with a frozen
 * train/holdout split → export. Measurements (geocentric Sun and Venus),
 * the rule (the versioned band preset and its research scores) and outcomes
 * (forward returns) are shown and exported as separate layers.
 *
 * Since 0.50 the sky comes from the calculation moment: the state at that
 * instant first, then the study. Since 0.94 each session is read at the
 * exchange's close by default (the instant its return is measured from), or
 * at the moment's clock time by choice; the distance from the Sun is the
 * true one in the sky by default, or the longitude arc of the tables; the
 * sweep follows the study shown (episodes or sessions), runs to the preset's
 * widest bound and counts its minimum in episodes; the baseline is the
 * sessions outside every episode.
 */
import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import {
  VENUS_COMBUSTION_V1, COMBUSTION_PRESETS, validatePreset, bandFor, windowOrb, instrumentById, closeJdOn,
  episodeObservations, dailyStateObservations, sweepOrbs, sweepCandidates, episodeSweepCandidates, inEpisodeDates,
  runEventStudy, sweepParameter, DEFAULT_HORIZONS,
  type CombustionPreset, type CombustionEpisode, type CombustionEvent, type CombustionBand, type EpisodeEventChoice, type SweepObjective, type SeparationMeasure,
} from '@astro/research';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { searchCombustion, cancelSearches, SearchError } from '../../lib/search.js';
import { runCombustionJob, type CombustionJobResult } from '../../lib/search-worker-jobs.js';
import { getProvider } from '../../lib/engine.js';
import { asMoment, momentJd, momentJdOn, useMoment, type CalcMoment, type CalcSettingsValue } from '../../state/moment.js';
import { useStickyForm, isDate } from '../../state/sticky.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { saveStudy, listStudies, removeStudy, datasetMismatches, RunCache, type RunStatus, type SavedStudy } from '../../state/studies.js';
import type { Sheet } from '../../lib/exporter.js';
import {
  DatasetCard, InstrumentSelect, StatsTable, ExportBar, LayerBadge, statsSheet, useInstant, msOfJd, fmtDeg,
  daysBefore, FIELD, BUTTON, PRIMARY, TH, TD, CARD,
} from './shared.js';

type Mode = 'episode' | 'daily';

interface Config {
  readonly instrumentId: string;
  readonly from: string;
  readonly to: string;
  readonly settings: CalcSettingsValue;
  readonly moment: CalcMoment;
  readonly preset: CombustionPreset;
  readonly mode: Mode;
  readonly choice: EpisodeEventChoice;
  readonly splitDate: string;
  readonly sweepHorizon: number;
  readonly objective: SweepObjective;
  readonly minTrain: number;
  /** How the distance from the Sun is measured (0.94). */
  readonly measure: SeparationMeasure;
  /** When each session's sky is read (0.94): its close, or the moment's clock time. */
  readonly sampleAt: 'close' | 'moment';
}

/** What the reader sets on this tab; the sky comes from the moment. A null date follows the moment's. */
type Form = Omit<Config, 'from' | 'to' | 'settings' | 'moment'> & { readonly from: string | null; readonly to: string | null };

const DEFAULT_FORM: Form = {
  instrumentId: 'nifty50', from: null, to: null, preset: VENUS_COMBUSTION_V1,
  mode: 'episode', choice: 'exact', splitDate: '2021-01-01', sweepHorizon: 5, objective: 'highest-bearish-hit-rate', minTrain: 10,
  measure: 'sky', sampleAt: 'close',
};

interface Run {
  readonly result: CombustionJobResult;
  readonly sampleDates: readonly string[];
  /** The orbs the episode crossings were found for: the sweep's. */
  readonly orbs: readonly number[];
  readonly fingerprint: string | null;
  readonly config: Config;
}

/** The study ends at the calculation date and starts in 2011, or ten years earlier for an older date. */
const defaultFrom = (date: string): string => (date > '2012-01-01' ? '2011-01-01' : daysBefore(date, 3653));
/** What of the moment a run over sessions depends on: the clock and the place when sessions are read at it, nothing when read at the close. */
const clockKey = (c: Pick<Config, 'moment' | 'sampleAt'>): string => (c.sampleAt === 'close' ? 'close' : JSON.stringify([c.moment.time, c.moment.place.timezone]));

const cache = new RunCache<Run>(6);

export function VenusCombustionTab(): JSX.Element {
  const { t, n } = useTranslator();
  const instant = useInstant();
  const datasets = useInstrumentData((s) => s.datasets);
  const moment = useMoment((s) => s.moment);
  // The last settings entered here, kept in this browser (0.63); the rule set always comes from the code.
  const [form, setForm] = useStickyForm<Form>('venus.form', DEFAULT_FORM, (f) => instrumentById(f.instrumentId) !== undefined
    && ['episode', 'daily'].includes(f.mode) && ['entry', 'exact', 'exit'].includes(f.choice)
    && ['highest-bearish-hit-rate', 'lowest-mean', 'highest-mean', 'highest-positive-rate'].includes(f.objective)
    && DEFAULT_HORIZONS.includes(f.sweepHorizon) && isDate(f.splitDate) && f.minTrain > 0
    && (f.from === null || isDate(f.from)) && (f.to === null || isDate(f.to))
    && ['sky', 'longitude'].includes(f.measure) && ['close', 'moment'].includes(f.sampleAt));
  const config: Config = useMemo(() => ({
    ...form, from: form.from ?? defaultFrom(moment.date), to: form.to ?? moment.date, settings: moment.settings, moment,
  }), [form, moment]);
  const [status, setStatus] = useState<RunStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [inspect, setInspect] = useState<string | null>(null);
  const [saved, setSaved] = useState<readonly SavedStudy[]>(() => listStudies().filter((s) => s.kind === 'venus-combustion'));
  const [notice, setNotice] = useState<string | null>(null);
  const generation = useRef(0);

  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setForm((c) => ({ ...c, [k]: v }));
  const inst = instrumentById(config.instrumentId)!;
  const dataset = datasets[config.instrumentId];
  const problems = validatePreset(config.preset);
  // A blank or reversed range is refused here, in words, rather than reaching the engine (0.45).
  const rangeOk = /^\d{4}-\d{2}-\d{2}$/.test(config.from) && /^\d{4}-\d{2}-\d{2}$/.test(config.to) && config.from <= config.to;
  const profile = useMemo(() => ({ zodiac: config.settings.zodiac, preset: config.preset, measure: config.measure }), [config.settings.zodiac, config.preset, config.measure]);
  const stale = run !== null && (run.config.from !== config.from || run.config.to !== config.to || run.config.instrumentId !== config.instrumentId
    || clockKey(run.config) !== clockKey(config) || run.config.measure !== config.measure || JSON.stringify(run.config.settings.zodiac) !== JSON.stringify(config.settings.zodiac) || JSON.stringify(run.config.preset) !== JSON.stringify(config.preset)
    || run.fingerprint !== (dataset?.fingerprint ?? null));
  /*
   * Each session's return runs forward from its close, so by default its sky
   * is read at that close, on the exchange's clock (0.94). Read at a moment's
   * clock after the close, every observation slid to the next session.
   */
  const momentOutsideDay = useMemo(() => {
    const at = momentJdOn(moment, moment.date);
    const close = closeJdOn(moment.date, inst.calendar);
    return at > close || at <= close - 1;
  }, [moment, inst.calendar]);

  const calculate = async (): Promise<void> => {
    if (problems.length || config.from > config.to) return;
    const my = ++generation.current;
    const key = { kind: 'venus', from: config.from, to: config.to, zodiac: config.settings.zodiac, clock: clockKey(config), measure: config.measure, preset: config.preset, data: dataset?.fingerprint ?? null, instrument: config.instrumentId };
    const hit = cache.get(key);
    if (hit) { setRun({ ...hit, config }); setStatus('complete'); setError(null); return; }
    setStatus('running'); setError(null); setNotice(null);
    const dates = dataset ? dataset.series.bars.map((b) => b.date).filter((d) => d >= config.from && d <= config.to) : [];
    const orbs = sweepOrbs(profile);
    try {
      const result = await searchCombustion({
        // Whole days on the place's own clock.
        fromJd: momentJdOn({ ...moment, time: '00:00' }, config.from), toJd: momentJdOn({ ...moment, time: '00:00' }, daysBefore(config.to, -1)), profile,
        sampleJds: dates.map((date) => (config.sampleAt === 'close' ? closeJdOn(date, inst.calendar) : momentJdOn(moment, date))),
        sweepOrbs: orbs,
      });
      if (my !== generation.current) return;
      const r: Run = { result, sampleDates: dates, orbs, fingerprint: dataset?.fingerprint ?? null, config };
      cache.set(key, r);
      setRun(r); setStatus('complete'); setInspect(result.episodes[0]?.id ?? null);
    } catch (cause) {
      if (my !== generation.current) return;
      if (cause instanceof SearchError && cause.code === 'CANCELLED') { setStatus('cancelled'); return; }
      setStatus('failed'); setError((cause as Error).message);
    }
  };
  const cancel = (): void => { generation.current += 1; cancelSearches(); setStatus('cancelled'); };
  useEffect(() => () => { generation.current += 1; }, []);

  // ------------------------------------------------------------ the study
  const study = useMemo(() => {
    if (!run || !dataset || status !== 'complete' || run.fingerprint !== dataset.fingerprint) return null;
    const { episodes, samples } = run.result;
    const observations = config.mode === 'episode'
      ? episodeObservations(episodes, config.choice)
      : dailyStateObservations(run.sampleDates, samples, episodes);
    // The baseline is the rest of the period: sessions inside an episode are what it is compared with (0.94).
    const opts = { horizons: DEFAULT_HORIZONS, baselineExcludeDates: inEpisodeDates(run.sampleDates, samples) };
    const overall = runEventStudy(dataset.series, inst.calendar, observations, opts);
    // A daily study is shown by conjunction too (0.94): its sessions are mostly superior ones.
    const groupKeys = config.mode === 'episode' ? ['conjunction'] : ['conjunction', 'band'];
    const grouped = groupKeys.map((key) => ({ key, result: runEventStudy(dataset.series, inst.calendar, observations, { ...opts, groupBy: [key] }) }));
    const { orbs } = run;
    // The sweep tests the study shown: episodes in an episode study, sessions in a daily one (0.94).
    const candidates = config.mode === 'episode'
      ? episodeSweepCandidates(episodes, run.result.crossings, orbs, config.choice)
      : sweepCandidates(run.sampleDates, samples, orbs);
    const sweep = sweepParameter(dataset.series, inst.calendar, candidates, {
      horizon: config.sweepHorizon, splitDate: config.splitDate, objective: config.objective, minimumTrainingSample: config.minTrain, minimumBy: 'episodes',
    });
    return { observations, overall, grouped, sweep, orbs };
  }, [run, dataset, status, config.mode, config.choice, config.sweepHorizon, config.splitDate, config.objective, config.minTrain, inst.calendar]);

  // ------------------------------------------------------------ save / reopen
  const save = (): void => {
    if (!run) return;
    try {
      const s = saveStudy({
        kind: 'venus-combustion', name: `${inst.name} · ${config.from} – ${config.to}`, config: { ...config },
        calc: { zodiac: config.settings.zodiac, nodeType: config.settings.nodeType, houseSystem: config.settings.houseSystem, ephemerisVersion: run.result.ephemerisVersion, ruleSet: { id: config.preset.id, version: config.preset.version } },
        datasets: dataset ? [{ instrumentId: dataset.instrumentId, fingerprint: dataset.fingerprint, sourceLabel: dataset.sourceLabel, firstDate: dataset.firstDate, lastDate: dataset.lastDate, rows: dataset.rows }] : [],
        summary: { episodes: run.result.episodes.length, observations: study?.observations.length ?? 0 },
      }, status);
      setSaved((x) => [s, ...x]);
      setNotice(t('fa.saved'));
    } catch { setNotice(t('fa.saveRefused')); }
  };
  const reopen = (s: SavedStudy): void => {
    const { settings, moment: savedMoment, ...rest } = s.config as Partial<Config>;
    // A study saved before 0.94 measured in longitude and read sessions at the moment's clock: it reopens as it was.
    setForm({ ...DEFAULT_FORM, measure: 'longitude', sampleAt: 'moment', ...rest });
    const at = asMoment(savedMoment);
    if (at) useMoment.getState().update(at);
    else if (settings) useMoment.getState().update({ settings });
    const mism = datasetMismatches(s, datasets);
    const older = at ? '' : ` ${t('fa.reopen.olderSampling')}`;
    setNotice((mism.length ? t('fa.reopen.mismatch', { list: mism.map((m) => `${m.instrumentId}: ${t(`fa.reopen.${m.problem}` as MessageKey)}`).join('; ') }) : t('fa.reopen.ok')) + older);
    setRun(null); setStatus('idle');
  };

  // ------------------------------------------------------------ export
  const episode = run?.result.episodes.find((e) => e.id === inspect) ?? null;
  const sheets = useMemo<Sheet[]>(() => {
    if (!run) return [];
    const { episodes, samples } = run.result;
    const measured = run.config.measure === 'sky' ? 'true distance in the sky' : 'arc in longitude';
    const sampledAt = run.config.sampleAt === 'close'
      ? `${inst.calendar.closeLocal} ${inst.calendar.timeZone} (${inst.calendar.name} close)`
      : `${run.config.moment.time} ${run.config.moment.place.timezone} (calculation clock time)`;
    const out: Sheet[] = [
      {
        name: 'Episodes',
        columns: [
          { key: 'id', label: 'Episode id', layer: 'measurement' }, { key: 'conjunction', label: 'Conjunction', layer: 'measurement' },
          { key: 'entry', label: 'Entry (UTC)', layer: 'measurement' }, { key: 'exact', label: 'Exact (UTC, refined)', layer: 'measurement' },
          { key: 'exit', label: 'Exit (UTC)', layer: 'measurement' }, { key: 'closest', label: `Closest distance from the Sun (°, ${measured})`, layer: 'measurement' },
        ],
        rows: episodes.map((e) => ({ id: e.id, conjunction: e.conjunction ?? '', entry: e.entryJd === null ? 'before range' : iso(e.entryJd), exact: e.exactJds.map(iso).join(' | '), exit: e.exitJd === null ? 'after range' : iso(e.exitJd), closest: e.closestSeparation })),
      },
      {
        name: 'Events',
        columns: [
          { key: 'episode', label: 'Episode id', layer: 'measurement' }, { key: 'kind', label: 'Event', layer: 'measurement' }, { key: 'kindOf', label: 'Observation type', layer: 'measurement' },
          { key: 'utc', label: 'Time (UTC)', layer: 'measurement' }, { key: 'sun', label: 'Sun longitude (°)', layer: 'measurement' }, { key: 'venus', label: 'Venus longitude (°)', layer: 'measurement' },
          { key: 'sunSpeed', label: 'Sun speed (°/day)', layer: 'measurement' }, { key: 'venusSpeed', label: 'Venus speed (°/day)', layer: 'measurement' },
          { key: 'sunLat', label: 'Sun latitude (°)', layer: 'measurement' }, { key: 'venusLat', label: 'Venus latitude (°)', layer: 'measurement' },
          { key: 'lonSep', label: 'Arc in longitude (°)', layer: 'measurement' }, { key: 'skySep', label: 'True distance in the sky (°)', layer: 'measurement' },
          { key: 'sep', label: `Separation used (°, ${measured})`, layer: 'measurement' }, { key: 'phase', label: 'Phase', layer: 'measurement' },
          { key: 'band', label: `Band (${config.preset.id} ${config.preset.version})`, layer: 'rule' }, { key: 'score', label: 'Research score (weight)', layer: 'rule' },
        ],
        rows: episodes.flatMap((e) => e.events.map((x) => ({
          episode: e.id, kind: x.kind, kindOf: 'refined (root-found)', utc: x.utcIso, sun: x.state.longitudeA, venus: x.state.longitudeB,
          sunSpeed: x.state.speedA, venusSpeed: x.state.speedB, sunLat: x.state.latitudeA, venusLat: x.state.latitudeB,
          lonSep: x.state.longitudeSeparation, skySep: x.state.skySeparation, sep: x.state.separation, phase: x.state.phase,
          band: eventBand(x, config.preset).id, score: x.kind === 'exit' ? 0 : eventBand(x, config.preset).score,
        }))),
      },
      {
        name: 'Samples',
        columns: [
          { key: 'date', label: 'Session', layer: 'input' }, { key: 'utc', label: `Sampled at (UTC; ${sampledAt} on that date)`, layer: 'input' }, { key: 'kindOf', label: 'Observation type', layer: 'measurement' },
          { key: 'venusLat', label: 'Venus latitude (°)', layer: 'measurement' }, { key: 'lonSep', label: 'Arc in longitude (°)', layer: 'measurement' }, { key: 'skySep', label: 'True distance in the sky (°)', layer: 'measurement' },
          { key: 'sep', label: `Separation used (°, ${measured})`, layer: 'measurement' }, { key: 'phase', label: 'Phase', layer: 'measurement' }, { key: 'episode', label: 'Episode id', layer: 'measurement' },
          { key: 'conjunction', label: 'Conjunction', layer: 'measurement' },
          { key: 'band', label: 'Band', layer: 'rule' }, { key: 'score', label: 'Research score (weight)', layer: 'rule' },
        ],
        rows: samples.map((s, i) => ({
          date: run.sampleDates[i], utc: s.utcIso, kindOf: 'sampled', venusLat: s.state.latitudeB, lonSep: s.state.longitudeSeparation, skySep: s.state.skySeparation,
          sep: s.state.separation, phase: s.state.phase, episode: s.episodeId ?? '', conjunction: episodes.find((e) => e.id === s.episodeId)?.conjunction ?? '', band: s.band.id, score: s.band.score,
        })),
      },
    ];
    if (study) {
      out.push({
        name: 'Observations',
        columns: [
          { key: 'id', label: 'Observation', layer: 'input' }, { key: 'episode', label: 'Episode id', layer: 'measurement' },
          { key: 'ref', label: 'Reference session', layer: 'outcome' }, { key: 'rule', label: 'Reference rule', layer: 'outcome' }, { key: 'close', label: 'Reference close', layer: 'outcome' },
          ...DEFAULT_HORIZONS.map((h, i) => ({ key: `r${i}`, label: `Return +${h} (%)`, layer: 'outcome' as const })),
        ],
        rows: study.overall.rows.map((r) => ({ id: r.observation.id, episode: r.observation.episodeId, ref: r.reference.date, rule: r.reference.rule, close: r.referenceClose, ...Object.fromEntries(r.returns.map((x, i) => [`r${i}`, x])) })),
      });
      out.push(statsSheet('Statistics', [
        ...study.overall.groups.map((g) => ({ group: 'all observations', horizon: g.horizon, stats: g.stats, episodes: g.episodes, incomplete: g.incomplete })),
        ...study.grouped.flatMap(({ key, result }) => result.groups.map((g) => ({ group: `${key}=${g.keys[key]}`, horizon: g.horizon, stats: g.stats, episodes: g.episodes, incomplete: g.incomplete }))),
        ...study.overall.baseline.map((g) => ({ group: `baseline: sessions outside every episode (${study.overall.baselineExcluded} inside left out)`, horizon: g.horizon, stats: g.stats, episodes: null, incomplete: g.incomplete })),
      ]));
      out.push({
        name: 'Orb sweep',
        columns: [
          { key: 'value', label: 'Orb (°)', layer: 'rule' }, { key: 'n', label: 'Training n', layer: 'outcome' }, { key: 'episodes', label: 'Training episodes', layer: 'outcome' },
          { key: 'dropped', label: 'Dropped at split', layer: 'outcome' }, { key: 'eligible', label: 'Eligible', layer: 'outcome' },
          { key: 'mean', label: 'Training mean (%)', layer: 'outcome' }, { key: 'hit', label: 'Training bearish hit rate', layer: 'outcome' }, { key: 'chosen', label: 'Chosen', layer: 'outcome' },
        ],
        rows: study.sweep.rows.map((r) => ({ value: r.value, n: r.training.n, episodes: r.trainingEpisodes, dropped: r.droppedAtSplit, eligible: r.eligible ? 'yes' : 'no', mean: r.training.mean, hit: r.training.bearishHitRate, chosen: r.value === study.sweep.chosen ? 'yes' : '' })),
      });
    }
    out.push({
      name: 'Config',
      columns: [{ key: 'k', label: 'Setting', layer: 'input' }, { key: 'v', label: 'Value', layer: 'input' }],
      rows: [
        ['instrument', `${inst.name} (${inst.symbol}, ${inst.currency}, ${inst.priceBasis})`], ['range', `${run.config.from} – ${run.config.to}`],
        ['calculation moment', `${run.config.moment.date} ${run.config.moment.time} ${run.config.moment.place.timezone}, ${run.config.moment.place.label} (${run.config.moment.place.latitude}, ${run.config.moment.place.longitude})`],
        ['sampling', `each session at ${sampledAt}`],
        ['separation', run.config.measure === 'sky' ? 'true (great-circle) distance between Sun and Venus, ecliptic longitude and latitude' : 'arc between the ecliptic longitudes (latitude ignored)'],
        ['zodiac', JSON.stringify(run.config.settings.zodiac)], ['node (does not enter Sun-Venus)', run.config.settings.nodeType], ['houses', run.config.settings.houseSystem],
        ['ephemeris', `Swiss Ephemeris ${run.result.ephemerisVersion}, geocentric apparent`],
        ['rule set', `${run.config.preset.id} ${run.config.preset.version}: ${run.config.preset.bands.map((b) => `${b.id} ≤${b.upTo ?? '∞'}° ${b.score}`).join('; ')}${run.config.preset.retrogradeOrb !== undefined ? `; Venus retrograde ≤${run.config.preset.retrogradeOrb}°` : ''}`],
        ['scores', 'Proposed research weights, not measurements and not returns'],
        ['dataset', dataset ? `${dataset.sourceLabel}, ${dataset.firstDate} – ${dataset.lastDate}, ${dataset.rows} rows, fingerprint ${dataset.fingerprint}` : 'none'],
        ['study mode', config.mode === 'episode' ? `episode study at ${config.choice}` : `daily-state study (sampled at ${sampledAt}), shown by conjunction and by band`],
        ['baseline', 'sessions of the period outside every episode'],
        ['reference close', 'first session close at or after the event in the exchange zone; after the close → next session'],
        ['horizons', DEFAULT_HORIZONS.join(', ') + ' sessions; incomplete horizons excluded and counted'],
        ['sweep', `orbs ${study?.orbs[0] ?? ''}–${study?.orbs.at(-1) ?? ''}° on the ${config.mode === 'episode' ? `episode study at ${config.choice} (entry and exit at each orb's crossing)` : 'daily-state sessions'}, inferior conjunctions up to their own bound, split ${config.splitDate}, horizon +${config.sweepHorizon}, objective ${config.objective}, minimum ${config.minTrain} distinct training episodes`],
        ['tolerances', 'time 1e-6 day, angle 1e-4°'],
      ].map(([k, v]) => ({ k, v })),
    });
    return out;
  }, [run, study, config, dataset, inst]);

  const busy = status === 'running';
  const tz = moment.place.timezone;
  const fmt = (jd: number | null): string => (jd === null ? '—' : instant(msOfJd(jd), tz));

  return (
    <div className="space-y-4">
      <MomentState moment={moment} preset={config.preset} measure={config.measure} usable={problems.length === 0} />
      <section className={CARD} aria-labelledby="venus-setup">
        <h3 id="venus-setup" className="font-semibold">{t('fa.venus.setup')}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <InstrumentSelect value={config.instrumentId} onChange={(id) => set('instrumentId', id)} />
          <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.from')}</span><input type="date" className={FIELD} value={config.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.to')}</span><input type="date" className={FIELD} value={config.to} onChange={(e) => set('to', e.target.value)} /></label>
        </div>
        <DatasetCard instrumentId={config.instrumentId} />
        <PresetEditor preset={config.preset} onChange={(p) => set('preset', p)} />
        <div className="flex flex-wrap items-end gap-3 text-sm" data-part="venus-measure">
          <label className="flex min-w-0 max-w-full flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.venus.measure.label')}</span>
            <select className={`${FIELD} max-w-full`} value={config.measure} onChange={(e) => set('measure', e.target.value as SeparationMeasure)}>
              <option value="sky">{t('fa.venus.measure.sky')}</option><option value="longitude">{t('fa.venus.measure.longitude')}</option>
            </select></label>
          <label className="flex min-w-0 max-w-full flex-col gap-1"><span className="text-xs as-text-muted">{t('research.sampleAt.label')}</span>
            <select className={`${FIELD} max-w-full`} value={config.sampleAt} onChange={(e) => set('sampleAt', e.target.value as 'close' | 'moment')} data-part="venus-sample-at">
              <option value="close">{t('research.sampleAt.close', { time: inst.calendar.closeLocal, exchange: inst.calendar.name })}</option>
              <option value="moment">{t('research.sampleAt.moment', { time: moment.time, zone: moment.place.timezone })}</option>
            </select></label>
        </div>
        <p className="text-xs as-text-muted">{t('fa.venus.measure.note')}
          {config.sampleAt === 'moment' && momentOutsideDay ? <span role="alert" className="block as-text-warning">{t('research.sampleAt.outside', { time: inst.calendar.closeLocal, zone: inst.calendar.timeZone })}</span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={PRIMARY} disabled={busy || problems.length > 0 || !rangeOk} onClick={() => void calculate()}>{t('fa.calculate')}</button>
          {busy ? <button type="button" className={BUTTON} onClick={cancel}>{t('fa.cancel')}</button> : null}
          <span role="status" className="text-sm as-text-muted">{t(`fa.status.${status}` as MessageKey)}{error ? ` — ${error}` : ''}</span>
          {stale ? <span className="text-xs text-amber-700 dark:text-amber-400">{t('fa.stale')}</span> : null}
          {!dataset ? <span className="text-xs as-text-muted">{t('fa.venus.noData')}</span> : null}
        </div>
        {rangeOk ? null : <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.vedha.badRange')}</p>}
        {notice ? <p role="status" className="text-sm">{notice}</p> : null}
      </section>

      {run ? (
        <section className={CARD} aria-labelledby="venus-episodes">
          <h3 id="venus-episodes" className="font-semibold">{t('fa.venus.episodes', { count: run.result.episodes.length })}</h3>
          <p className="text-xs as-text-muted">{t('fa.venus.episodesNote', { version: run.result.ephemerisVersion })}</p>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr>
                <th className={TH}>{t('fa.venus.episode')}</th><th className={TH}>{t('fa.venus.kind')}</th>
                <th className={TH}>{t('fa.event.entry')}</th><th className={TH}>{t('fa.event.exact')}</th><th className={TH}>{t('fa.event.exit')}</th>
                <th className={TH}>{t('fa.venus.closest')}<LayerBadge layer="measurement" /></th>
              </tr></thead>
              <tbody>
                {run.result.episodes.map((e) => (
                  <tr key={e.id} className={`border-t as-border-hair cursor-pointer ${e.id === inspect ? 'bg-slate-500/10' : ''}`} onClick={() => setInspect(e.id)}>
                    <td className={TD}><button type="button" className="underline" aria-pressed={e.id === inspect} onClick={() => setInspect(e.id)}>{e.id}</button></td>
                    <td className={TD}>{e.conjunction ? t(`fa.venus.${e.conjunction}` as MessageKey) : '—'}</td>
                    <td className={TD}>{e.entryJd === null ? t('fa.beforeRange') : fmt(e.entryJd)}</td>
                    <td className={TD}>{e.exactJds.length ? e.exactJds.map((x) => fmt(x)).join(' · ') : t('fa.venus.notExact')}</td>
                    <td className={TD}>{e.exitJd === null ? t('fa.afterRange') : fmt(e.exitJd)}</td>
                    <td className={TD}>{fmtDeg(e.closestSeparation)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {episode ? <EpisodeEvents episode={episode} preset={config.preset} tz={tz} /> : null}
        </section>
      ) : null}

      {run ? (
        <section className={CARD} aria-labelledby="venus-study">
          <h3 id="venus-study" className="font-semibold">{t('fa.study')}</h3>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.study.mode')}</span>
              <select className={FIELD} value={config.mode} onChange={(e) => set('mode', e.target.value as Mode)}>
                <option value="episode">{t('fa.study.episode')}</option><option value="daily">{t('fa.study.daily')}</option>
              </select></label>
            {config.mode === 'episode' ? (
              <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.study.event')}</span>
                <select className={FIELD} value={config.choice} onChange={(e) => set('choice', e.target.value as EpisodeEventChoice)}>
                  {(['entry', 'exact', 'exit'] as const).map((c) => <option key={c} value={c}>{t(`fa.event.${c}` as MessageKey)}</option>)}
                </select></label>
            ) : null}
          </div>
          <p className="text-xs as-text-muted">{config.mode === 'episode' ? t('fa.study.episodeNote') : t('fa.study.dailyNote', run.config.sampleAt === 'close' ? { time: inst.calendar.closeLocal, zone: inst.calendar.timeZone } : { time: run.config.moment.time, zone: run.config.moment.place.timezone })} {t('fa.study.referenceNote', { close: inst.calendar.closeLocal, zone: inst.calendar.timeZone })}</p>
          {!dataset ? <p className="text-sm">{t('fa.study.needData')}</p> : run.fingerprint !== dataset.fingerprint ? <p className="text-sm">{t('fa.stale')}</p> : study ? (
            <>
              <p className="text-sm">{t('fa.study.counts', { observations: study.overall.rows.length, episodes: new Set(study.overall.rows.map((r) => r.observation.episodeId)).size, unmapped: study.overall.unmapped.length, collapsed: study.overall.collapsed })}</p>
              <StatsTable rows={[
                ...study.overall.groups.map((g) => ({ label: t('fa.stats.all'), horizon: g.horizon, stats: g.stats, episodes: g.episodes, incomplete: g.incomplete })),
                ...study.grouped.flatMap(({ key, result }) => result.groups.map((g) => ({ label: `${t(`fa.group.${key}` as MessageKey)}: ${key === 'band' ? bandText(t, g.keys.band ?? '', run?.config.preset ?? config.preset) : g.keys.conjunction === 'none' ? '—' : t(`fa.venus.${g.keys.conjunction}` as MessageKey)}`, horizon: g.horizon, stats: g.stats, episodes: g.episodes, incomplete: g.incomplete }))),
                ...study.overall.baseline.map((g) => ({ label: t('fa.stats.baseline', { from: study.overall.period?.from ?? '—', to: study.overall.period?.to ?? '—', excluded: study.overall.baselineExcluded }), horizon: g.horizon, stats: g.stats, episodes: null, incomplete: g.incomplete, baseline: true })),
              ]} />

              <h4 className="pt-2 font-semibold">{t('fa.sweep')}</h4>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.sweep.split')}</span><input type="date" className={FIELD} value={config.splitDate} onChange={(e) => set('splitDate', e.target.value)} /></label>
                <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.stats.horizon')}</span>
                  <select className={FIELD} value={config.sweepHorizon} onChange={(e) => set('sweepHorizon', Number(e.target.value))}>{DEFAULT_HORIZONS.map((h) => <option key={h} value={h}>+{h}</option>)}</select></label>
                <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.sweep.objective')}</span>
                  <select className={FIELD} value={config.objective} onChange={(e) => set('objective', e.target.value as SweepObjective)}>
                    {(['highest-bearish-hit-rate', 'lowest-mean', 'highest-mean', 'highest-positive-rate'] as const).map((o) => <option key={o} value={o}>{t(`fa.sweep.${o}` as MessageKey)}</option>)}
                  </select></label>
                <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.sweep.minTrain')}</span><input type="number" min={1} className={`${FIELD} w-24`} value={config.minTrain} onChange={(e) => set('minTrain', Math.max(1, Number(e.target.value) || 1))} /></label>
              </div>
              <p className="text-xs as-text-muted">{t('fa.sweep.note', { from: study.orbs[0] ?? 0, to: study.orbs.at(-1) ?? 0, count: study.orbs.length, split: config.splitDate })}</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead><tr>
                    <th className={TH}>{t('fa.sweep.orb')}<LayerBadge layer="rule" /></th><th className={TH}>{t('fa.sweep.trainN')}</th><th className={TH}>{t('fa.stats.episodes')}</th>
                    <th className={TH}>{t('fa.sweep.dropped')}</th><th className={TH}>{t('fa.stats.mean')}</th><th className={TH}>{t('fa.stats.bearishHit')}</th><th className={TH}>{t('fa.stats.positiveRate')}<LayerBadge layer="outcome" /></th>
                  </tr></thead>
                  <tbody>
                    {study.sweep.rows.map((r) => (
                      <tr key={r.value} className={`border-t as-border-hair ${r.value === study.sweep.chosen ? 'font-semibold bg-emerald-500/10' : ''} ${r.eligible ? '' : 'as-text-muted'}`}>
                        <td className={TD}>{r.value}°{r.value === study.sweep.chosen ? ` ← ${t('fa.sweep.chosen')}` : ''}</td>
                        <td className={TD}>{r.training.n}</td><td className={TD}>{r.trainingEpisodes}</td><td className={TD}>{r.droppedAtSplit}</td>
                        <td className={TD}>{r.training.mean === null ? '—' : n(r.training.mean, { maximumFractionDigits: 3 })}</td>
                        <td className={TD}>{r.training.bearishHitRate === null ? '—' : n(r.training.bearishHitRate, { style: 'percent', maximumFractionDigits: 1 })}</td>
                        <td className={TD}>{r.training.positiveRate === null ? '—' : n(r.training.positiveRate, { style: 'percent', maximumFractionDigits: 1 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {study.sweep.holdout && study.sweep.chosen !== null ? (
                <StatsTable rows={[{ label: t('fa.sweep.holdout', { orb: study.sweep.chosen, split: config.splitDate }), horizon: config.sweepHorizon, stats: study.sweep.holdout.stats, episodes: study.sweep.holdout.episodes, incomplete: study.sweep.holdout.incomplete }]} />
              ) : <p className="text-sm">{t('fa.sweep.none')}</p>}
            </>
          ) : null}
        </section>
      ) : null}

      <section className={CARD} aria-labelledby="venus-export">
        <h3 id="venus-export" className="font-semibold">{t('fa.exportSave')}</h3>
        <ExportBar baseName={`venus-combustion-${config.instrumentId}-${config.from}-${config.to}`} sheets={sheets} disabled={!run || status !== 'complete'}
          title={`${t('fa.venus.title')} · ${inst.name} · ${config.from} – ${config.to}`}
          sections={sheets.map((s) => ({ heading: s.name, sheet: s.name === 'Samples' || s.name === 'Observations' ? { ...s, rows: s.rows.slice(0, 400) } : s, ...(s.name === 'Samples' || s.name === 'Observations' ? { paragraphs: [t('fa.export.truncated', { count: s.rows.length })] } : {}) }))} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BUTTON} disabled={!run || status !== 'complete' || stale} onClick={save}>{t('fa.save')}</button>
          <span className="text-xs as-text-muted">{t('fa.saveNote')}</span>
        </div>
        {saved.length ? (
          <ul className="space-y-1 text-sm">
            {saved.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <span>{s.name}</span>
                <span className="text-xs as-text-muted">{s.savedAt.slice(0, 16).replace('T', ' ')} · {s.calc.ruleSet.id} {s.calc.ruleSet.version} · SE {s.calc.ephemerisVersion}{s.datasets[0] ? ` · ${s.datasets[0].fingerprint}` : ''}</span>
                <button type="button" className={BUTTON} onClick={() => reopen(s)}>{t('fa.reopen')}</button>
                <button type="button" className={BUTTON} onClick={() => { removeStudy(s.id); setSaved((x) => x.filter((y) => y.id !== s.id)); }}>{t('fa.remove')}</button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

const iso = (jd: number): string => new Date(msOfJd(jd)).toISOString();

/**
 * The band an event stands in. An entry or band entry lies on its band's
 * outer bound, where a root found to 1e-6 day can read a millionth of a
 * degree past it; the band entered is what the event means (0.94).
 */
function eventBand(x: CombustionEvent, preset: CombustionPreset): CombustionBand {
  if ((x.kind === 'entry' || x.kind === 'band-entry') && x.band) return preset.bands.find((b) => b.id === x.band) ?? bandFor(x.state.separation, preset);
  return bandFor(x.state.separation, preset);
}

/** The Sun-Venus state at the calculation moment, and the episode it falls in or lies between. */
function MomentState({ moment, preset, measure, usable }: { moment: CalcMoment; preset: CombustionPreset; measure: SeparationMeasure; usable: boolean }): JSX.Element {
  const { t } = useTranslator();
  const instant = useInstant();
  const [state, setState] = useState<{ readonly moment: CalcMoment; readonly preset: CombustionPreset; readonly measure: SeparationMeasure; readonly result: CombustionJobResult | null } | null>(null);
  useEffect(() => {
    if (!usable) return undefined;
    let live = true;
    void (async () => {
      const jd = momentJd(moment);
      let result: CombustionJobResult | null = null;
      try {
        // Venus meets the Sun about every 292 days, so a year either side always holds the one before and the one after.
        result = runCombustionJob(await getProvider(), { fromJd: jd - 365, toJd: jd + 365, profile: { zodiac: moment.settings.zodiac, preset, measure }, sampleJds: [jd] });
      } catch (cause) { console.error('combustion at the moment failed', cause); }
      if (live) setState({ moment, preset, measure, result });
    })();
    return () => { live = false; };
  }, [moment, preset, measure, usable]);
  const current = state?.moment === moment && state.preset === preset && state.measure === measure ? state : null;
  const sample = current?.result?.samples[0] ?? null;
  const tz = moment.place.timezone;
  const jd = momentJd(moment);
  const at = (x: number | null): string => (x === null ? '—' : instant(msOfJd(x), tz));
  const episodes = current?.result?.episodes ?? [];
  const inside = sample?.episodeId ? episodes.find((e) => e.id === sample.episodeId) ?? null : null;
  const before = [...episodes].reverse().find((e) => e.exitJd !== null && e.exitJd < jd) ?? null;
  const after = episodes.find((e) => e.entryJd !== null && e.entryJd > jd) ?? null;
  return (
    <section className={CARD} aria-labelledby="venus-moment">
      <h3 id="venus-moment" className="font-semibold">{t('fa.venus.atMoment')}</h3>
      {sample ? (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm md:grid-cols-4">
            <dt className="as-text-muted">{t('body.sun')}</dt><dd className="tabular-nums">{fmtDeg(sample.state.longitudeA)}</dd>
            <dt className="as-text-muted">{t('body.venus')}</dt><dd className="tabular-nums">{fmtDeg(sample.state.longitudeB)}</dd>
            <dt className="as-text-muted">{t('fa.separation')}<LayerBadge layer="measurement" /></dt><dd className="tabular-nums">{fmtDeg(sample.state.separation)} ({t(`fa.phase.${sample.state.phase}` as MessageKey)})</dd>
            <dt className="as-text-muted">{t('fa.band')}<LayerBadge layer="rule" /></dt><dd>{bandText(t, sample.band.id, preset)}</dd>
          </dl>
          <p className="text-xs as-text-muted tabular-nums" data-part="venus-distances">{t('fa.venus.momentDistances', { lon: fmtDeg(sample.state.longitudeSeparation), sky: fmtDeg(sample.state.skySeparation), lat: `${sample.state.latitudeB >= 0 ? '+' : '−'}${fmtDeg(Math.abs(sample.state.latitudeB))}` })}</p>
          <p className="text-sm">
            {inside ? t('fa.venus.momentInside', { from: at(inside.entryJd), to: at(inside.exitJd) })
              : t('fa.venus.momentOutside', { last: at(before?.exitJd ?? null), next: at(after?.entryJd ?? null) })}
          </p>
        </>
      ) : <p role="status" className="text-sm as-text-muted">{current ? t('fa.moment.failed') : usable ? t('fa.status.running') : ''}</p>}
      <p className="text-xs as-text-muted">{t('fa.venus.momentNote')}</p>
    </section>
  );
}

function EpisodeEvents({ episode, preset, tz }: { episode: CombustionEpisode; preset: CombustionPreset; tz: string }): JSX.Element {
  const { t, n } = useTranslator();
  const instant = useInstant();
  return (
    <div className="space-y-1">
      <h4 className="font-semibold">{t('fa.venus.events', { id: episode.id })}</h4>
      <p className="text-xs as-text-muted">{t('fa.venus.eventsNote')}</p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead><tr>
            <th className={TH}>{t('fa.event')}</th><th className={TH}>{t('fa.time')}</th>
            <th className={TH}>{t('body.sun')}<LayerBadge layer="measurement" /></th><th className={TH}>{t('body.venus')}</th>
            <th className={TH}>{t('fa.speeds')}</th><th className={TH}>{t('fa.venus.latitude')}</th><th className={TH}>{t('fa.separation')}</th><th className={TH}>{t('fa.phase')}</th>
            <th className={TH}>{t('fa.band')}<LayerBadge layer="rule" /></th><th className={TH}>{t('fa.score')}<LayerBadge layer="rule" /></th>
          </tr></thead>
          <tbody>
            {episode.events.map((x, i) => {
              const band = eventBand(x, preset);
              return (
                <tr key={i} className="border-t as-border-hair">
                  <td className={TD}>{t(`fa.event.${x.kind}` as MessageKey)}{x.band ? ` · ${bandText(t, x.band, preset)}` : ''}</td>
                  <td className={TD}>{instant(msOfJd(x.jd), tz)}</td>
                  <td className={TD}>{fmtDeg(x.state.longitudeA)}</td><td className={TD}>{fmtDeg(x.state.longitudeB)}</td>
                  <td className={TD}>{n(x.state.speedA, { maximumFractionDigits: 4 })} / {n(x.state.speedB, { maximumFractionDigits: 4 })}</td>
                  <td className={TD}>{x.state.latitudeB >= 0 ? '+' : '−'}{fmtDeg(Math.abs(x.state.latitudeB))}</td>
                  <td className={TD}>{fmtDeg(x.state.separation)}</td>
                  <td className={TD}>{t(`fa.phase.${x.state.phase}` as MessageKey)}</td>
                  <td className={TD}>{bandText(t, band.id, preset)}</td>
                  <td className={TD}>{x.kind === 'exit' ? `0 (${t('fa.band.outside')})` : band.score}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs as-text-muted">{preset.retrogradeOrb !== undefined && preset.retrogradeOrb !== windowOrb(preset)
        ? t('fa.venus.windowOrbTwo', { direct: windowOrb(preset), retro: preset.retrogradeOrb })
        : t('fa.venus.windowOrb', { orb: windowOrb(preset) })}</p>
    </div>
  );
}

/**
 * A band's name with its bounds in the preset in use (0.86). The bounds used
 * to be written into the names, so an edited preset, or the classical one
 * with its 5–10° transition, showed the research preset's numbers.
 */
function bandText(t: ReturnType<typeof useTranslator>['t'], id: string, preset: CombustionPreset): string {
  const name = t(`fa.band.${id}` as MessageKey);
  const i = preset.bands.findIndex((b) => b.id === id);
  const band = preset.bands[i];
  if (!band || band.upTo === null) return name;
  const lower = i > 0 ? preset.bands[i - 1]!.upTo : null;
  return `${name} (${lower === null ? '0' : `>${lower}`}–${band.upTo}°)`;
}

/** The band preset, editable, versioned and validated before anything runs. */
function PresetEditor({ preset, onChange }: { preset: CombustionPreset; onChange: (p: CombustionPreset) => void }): JSX.Element {
  const { t } = useTranslator();
  const problems = validatePreset(preset);
  // Edits are measured against the named preset they started from (0.86: there are two).
  const base = COMBUSTION_PRESETS.find((p) => p.id === preset.id) ?? VENUS_COMBUSTION_V1;
  const edited = JSON.stringify(preset) !== JSON.stringify(base);
  const setBand = (i: number, patch: Partial<{ upTo: number | null; score: number }>): void =>
    onChange({ ...preset, bands: preset.bands.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  return (
    <div className="space-y-2" data-part="venus-preset">
    <label className="flex flex-wrap items-center gap-2 text-sm"><span className="text-xs as-text-muted">{t('fa.preset.choose')}</span>
      <select className={`${FIELD} max-w-full`} value={base.id} onChange={(e) => onChange(COMBUSTION_PRESETS.find((p) => p.id === e.target.value) ?? VENUS_COMBUSTION_V1)}>
        {COMBUSTION_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
    <p className="text-xs as-text-muted">{t('fa.preset.classicalNote')}</p>
    <details className="rounded-md border as-border-hair p-2 text-sm" open={edited || problems.length > 0}>
      <summary className="cursor-pointer">{t('fa.preset')}: <strong>{preset.name}</strong> · {preset.id} {preset.version}<LayerBadge layer="rule" /></summary>
      <p className="mt-1 text-xs as-text-muted">{t('fa.preset.note')}</p>
      <div className="overflow-x-auto">
        <table className="mt-2 text-sm">
          <thead><tr><th className={TH}>{t('fa.band')}</th><th className={TH}>{t('fa.preset.upTo')}</th><th className={TH}>{t('fa.score')}</th></tr></thead>
          <tbody>
            {preset.bands.map((b, i) => (
              <tr key={b.id}>
                <td className={TD}>{t(`fa.band.${b.id}` as MessageKey)}</td>
                <td className={TD}>{b.upTo === null ? '>' + String(preset.bands[i - 1]?.upTo ?? 0) + '°' : <input aria-label={t('fa.preset.upTo')} type="number" step="0.1" className={`${FIELD} w-24`} value={b.upTo} onChange={(e) => setBand(i, { upTo: Number(e.target.value) })} />}</td>
                <td className={TD}><input aria-label={t('fa.score')} type="number" step="1" className={`${FIELD} w-24`} value={b.score} onChange={(e) => setBand(i, { score: Number(e.target.value) })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="mt-2 flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.preset.retrogradeOrb')}</span>
        <input type="number" step="0.1" className={`${FIELD} w-24`} value={preset.retrogradeOrb ?? ''} aria-describedby="venus-retro-hint"
          onChange={(e) => {
            const { retrogradeOrb: _, ...rest } = preset;
            onChange(e.target.value.trim() === '' ? rest : { ...rest, retrogradeOrb: Number(e.target.value) });
          }} />
        <span id="venus-retro-hint" className="text-xs as-text-muted">{t('fa.preset.retrogradeSame')}</span></label>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.preset.version')}</span><input className={`${FIELD} w-32`} value={preset.version} onChange={(e) => onChange({ ...preset, version: e.target.value })} /></label>
        <button type="button" className={BUTTON} disabled={!edited} onClick={() => onChange(base)}>{t('fa.preset.reset')}</button>
        {edited && preset.version === base.version ? <span className="text-xs text-amber-700 dark:text-amber-400">{t('fa.preset.bumpVersion')}</span> : null}
      </div>
      {problems.length ? <ul role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{problems.map((p, i) => <li key={i}>{t(`fa.preset.problem.${p.code}` as MessageKey)}</li>)}</ul> : null}
    </details>
    </div>
  );
}
