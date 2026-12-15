/**
 * Financial Astrology → Daily Sarvatobhadra vedha.
 *
 * The calculation date alone, or a range of days (0.50); one row per calendar
 * day, at the calculation moment's clock time at its place; both methods side by side;
 * each target named with where it came from; prices only on valid sessions of
 * each instrument's own calendar. The production tradition is the Horaratna
 * in Sastri's 1950 rendering; where a method cannot be applied (a station, a
 * tradition with no rule table) the column says "not evaluated", which is a
 * different statement from "no hit".
 */
import { useMemo, useRef, useState, type JSX } from 'react';
import type { EphemerisProvider } from '@astro/engine';
import {
  allChartRecords, instrumentById, deriveChartFacts, dailyRows, closeJdOn, NSE_CALENDAR,
  rotationTest, rotationPValueFloor, holmBonferroni,
  type ChartFacts, type ChartRecord, type DailyRow,
} from '@astro/research';
import {
  SBC_GEOMETRY_V1, SBC_METHOD_A_FIXTURE, SBC_HORARATNA_V1, SBC_ALL_THREE_V1, SARVATOBHADRA, TARGET_KINDS, resolveTargets, tithiGroupOf, nakshatra28, disagreement, validateTradition,
  type SbcTradition, type VedhaDay, type VedhaEvaluation, type TargetKind, type VedhaMethod, type NotEvaluatedReason,
} from '@astro/vedic';
import { tithiFrom } from '@astro/vedic';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { searchVedha, cancelSearches, SearchError } from '../../lib/search.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { useStocks } from '../../state/stocks.js';
import { momentJdOn, useMoment, type CalcMoment, type CalcSettingsValue } from '../../state/moment.js';
import { useStickyForm, isDate } from '../../state/sticky.js';
import { saveStudy, stableKey, RunCache, type RunStatus } from '../../state/studies.js';
import type { Sheet } from '../../lib/exporter.js';
import { useJy } from '../vedic/shared.js';
import {
  DatasetCard, ExportBar, LayerBadge, FIELD, BUTTON, PRIMARY, TH, TD, CARD, daysBefore,
} from './shared.js';

const TRADITIONS: readonly SbcTradition[] = [SBC_HORARATNA_V1, SBC_ALL_THREE_V1, SBC_GEOMETRY_V1, SBC_METHOD_A_FIXTURE];
/**
 * Always shown beside the vedha days. The chart record's own instrument is
 * added when it is not one of these (Reliance, SENSEX, an NSE stock), and the
 * Method A/B comparison is made against that instrument's sessions (0.46).
 */
const BASE_PRICE_IDS: readonly string[] = ['nifty50', 'gold', 'silver'];
/** Days per run. A longer range is cut here and the cut is said, never silent. */
const MAX_DAYS = 400;
/** Fewer valid sessions than this and the hit/no-hit test is not run (0.86). */
const VEDHA_MIN_SESSIONS = 30;

const CONSONANTS: readonly string[] = [...new Set(SARVATOBHADRA.flat().flatMap((c, i) => {
  const r = Math.floor(i / 9); const col = i % 9;
  const corner = (r === col || r + col === 8);
  return c.kind === 'letter' && c.text && !corner ? [c.text] : [];
}))];
const VOWELS: readonly string[] = [...new Set(SARVATOBHADRA.flat().flatMap((c, i) => {
  const r = Math.floor(i / 9); const col = i % 9;
  return c.kind === 'letter' && c.text && (r === col || r + col === 8) ? [c.text] : [];
}))];

/**
 * The cakra's nakṣatras are sidereal: a tropical calculation moment is read
 * in Lahiri here, and the page says so (0.93). Before, a tropical moment put
 * every graha and the chart's Moon about 24° (two nakṣatras) out.
 */
export function vedhaSettings(settings: CalcSettingsValue): CalcSettingsValue {
  return settings.zodiac.kind === 'tropical' ? { ...settings, zodiac: { kind: 'sidereal', ayanamsha: 'lahiri' } } : settings;
}

interface Config {
  /** The calculation date alone, or every day of a range. */
  readonly scope: 'date' | 'range';
  readonly from: string;
  readonly to: string;
  readonly time: string;
  readonly zone: string;
  readonly settings: CalcSettingsValue;
  readonly moment: CalcMoment;
  readonly traditionId: string;
  readonly recordId: string;
  readonly nameConsonant: string;
  readonly nameVowel: string;
  /** When each day's transits are read: the compared instrument's close (0.85), or the calculation moment's clock time. */
  readonly sampleAt: 'close' | 'moment';
}

/** What the reader sets on this tab; date, time, zone and settings come from the moment. A null date follows the moment's. */
type Form = Omit<Config, 'from' | 'to' | 'time' | 'zone' | 'settings' | 'moment'> & { readonly from: string | null; readonly to: string | null };

const DEFAULT: Form = {
  // The calculation date; a range, when asked for, is the six weeks up to it.
  scope: 'date', from: null, to: null,
  traditionId: SBC_HORARATNA_V1.id, recordId: 'nifty50-launch-provisional', nameConsonant: '', nameVowel: '',
  sampleAt: 'close',
};

/** The calculation moment offered as the chart whose Moon, ascendant and tithi are the targets. */
const MOMENT_RECORD = 'calc-moment';
function momentRecord(m: CalcMoment): ChartRecord {
  return {
    id: MOMENT_RECORD, instrumentId: 'nifty50', kind: 'first-trade', date: m.date, time: m.time, timeCertainty: 'recorded',
    place: { label: m.place.label, latitude: m.place.latitude, longitude: m.place.longitude }, timeZone: m.place.timezone,
    source: 'The calculation moment, entered on the page',
  };
}

interface Run { readonly days: readonly VedhaDay[]; readonly ephemerisVersion: string; readonly facts: ChartFacts; readonly config: Config; readonly key: string }
const cache = new RunCache<Run>(6);

/** Targets from a chart record's derived facts. The ascendant only with a time; the tithi only when the day's tithi is not in doubt. */
function natalTargets(provider: EphemerisProvider, facts: ChartFacts, settings: CalcSettingsValue, c: Config): { input: Parameters<typeof resolveTargets>[0]; tithiNote: string } {
  const rec = facts.record;
  const moon28 = nakshatra28(facts.moon.longitude);
  let tithiGroup: string | undefined; let tithiNote = 'unavailable';
  if (facts.jd !== null) {
    const sun = provider.calc(facts.jd, 'sun', { zodiac: settings.zodiac }).longitude;
    tithiGroup = tithiGroupOf(tithiFrom(sun, facts.moon.longitude).number); tithiNote = facts.moon.status;
  }
  const moonStatus = facts.moon.status === 'noon-convention' && !facts.moon.certainForDay ? 'noon-convention, changes during the day' : facts.moon.status;
  return {
    input: {
      natalMoonNakshatra: moon28, natalMoonSign: Math.floor(facts.moon.longitude / 30),
      ...(facts.ascendant ? { ascendantSign: Math.floor(facts.ascendant.longitude / 30) } : {}),
      ...(c.nameConsonant ? { nameConsonant: c.nameConsonant } : {}), ...(c.nameVowel ? { nameVowel: c.nameVowel } : {}),
      ...(tithiGroup ? { tithiGroup } : {}),
      provenance: {
        'natal-moon-nakshatra': `${rec.id}: Moon ${moonStatus}`, 'natal-moon-sign': `${rec.id}: Moon ${moonStatus}`,
        'ascendant-sign': facts.ascendant ? `${rec.id}: ascendant ${facts.ascendant.status}` : `${rec.id}: no time, ascendant unavailable`,
        'tithi-group': `${rec.id}: tithi ${tithiNote}`,
        'name-consonant': 'name-based, user-entered (not derived from the chart)', 'name-vowel': 'name-based, user-entered (not derived from the chart)',
      },
    },
    tithiNote,
  };
}

export function VedhaTab(): JSX.Element {
  const { t } = useTranslator();
  const { gn, rn, nak, sc } = useJy();
  const datasets = useInstrumentData((s) => s.datasets);
  const moment = useMoment((s) => s.moment);
  // The last settings entered here, kept in this browser (0.63). An unknown tradition or record falls back below.
  const [form, setForm] = useStickyForm<Form>('vedha.form', DEFAULT, (f) => ['date', 'range'].includes(f.scope)
    && (f.from === null || isDate(f.from)) && (f.to === null || isDate(f.to)) && ['close', 'moment'].includes(f.sampleAt));
  const config: Config = useMemo(() => ({
    ...form,
    from: form.scope === 'date' ? moment.date : form.from ?? daysBefore(moment.date, 42),
    to: form.scope === 'date' ? moment.date : form.to ?? moment.date,
    time: moment.time, zone: moment.place.timezone, settings: vedhaSettings(moment.settings), moment,
  }), [form, moment]);
  const [status, setStatus] = useState<RunStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [compareTarget, setCompareTarget] = useState<TargetKind | 'any'>('natal-moon-nakshatra');
  const generation = useRef(0);
  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setForm((c) => ({ ...c, [k]: v }));
  const tradition = TRADITIONS.find((x) => x.id === config.traditionId) ?? SBC_HORARATNA_V1;
  const tropical = moment.settings.zodiac.kind === 'tropical';
  const own = useStocks((s) => s.own);
  const added = useStocks((s) => s.added);
  // Built-in records, the added stocks' NSE listings and the reader's own records (0.46: before, own records could not be chosen here).
  const records = useMemo(() => [...allChartRecords(own), momentRecord(moment)], [own, added, moment]);
  const record = records.find((r) => r.id === config.recordId) ?? records[0]!;
  const compareId = record.instrumentId;
  /*
   * Each day is compared with its close-to-close direction, so by default its
   * transits are read at that close, on the exchange's clock (0.85). Read at
   * the moment's clock time instead, a chart cast at 20:00 put every day's
   * Moon some hours past the price it was compared with.
   */
  const closeCalendar = instrumentById(compareId)?.calendar ?? NSE_CALENDAR;
  const momentOutsideDay = useMemo(() => {
    const at = momentJdOn(moment, moment.date);
    const close = closeJdOn(moment.date, closeCalendar);
    return at > close || at <= close - 1;
  }, [moment, closeCalendar]);
  const PRICE_IDS = useMemo(() => (BASE_PRICE_IDS.includes(compareId) ? BASE_PRICE_IDS : [...BASE_PRICE_IDS, compareId]), [compareId]);

  const dates = useMemo(() => {
    const out: string[] = [];
    if (config.from > config.to) return out;
    for (let x = Date.parse(`${config.from}T00:00:00Z`); x <= Date.parse(`${config.to}T00:00:00Z`) && out.length < MAX_DAYS; x += 864e5) out.push(new Date(x).toISOString().slice(0, 10));
    return out;
  }, [config.from, config.to]);

  // The moment's date only matters through the days asked for, or when the moment is itself the chart.
  const runKey = (c: Config): Record<string, unknown> => ({
    kind: 'vedha', ...c, recordId: record.id, moment: record.id === MOMENT_RECORD ? c.moment : null, data: PRICE_IDS.map((id) => datasets[id]?.fingerprint ?? null),
  });
  const stale = run !== null && stableKey(runKey(config)) !== run.key;

  const calculate = async (): Promise<void> => {
    const my = ++generation.current;
    const key = runKey(config);
    const hit = cache.get(key);
    if (hit) { setRun({ ...hit, config: { ...config, recordId: record.id } }); setStatus('complete'); setError(null); openOnly(hit); return; }
    setStatus('running'); setError(null); setNotice(null);
    try {
      const provider = await getProvider();
      const facts = deriveChartFacts(provider, record, config.settings);
      const { input } = natalTargets(provider, facts, config.settings, config);
      const days = dates.map((date) => ({ date, jd: config.sampleAt === 'close' ? closeJdOn(date, closeCalendar) : momentJdOn(config.moment, date) }));
      const res = await searchVedha({ days, settings: { zodiac: config.settings.zodiac, nodeType: config.settings.nodeType }, tradition, targets: resolveTargets(input) });
      if (my !== generation.current) return;
      const r: Run = { days: res.days, ephemerisVersion: res.ephemerisVersion, facts, config: { ...config, recordId: record.id }, key: stableKey(key) };
      cache.set(key, r); setRun(r); setStatus('complete'); openOnly(r);
    } catch (cause) {
      if (my !== generation.current) return;
      if (cause instanceof SearchError && cause.code === 'CANCELLED') { setStatus('cancelled'); return; }
      setStatus('failed'); setError((cause as Error).message);
    }
  };
  // One day asked for: its detail is the answer, so it opens by itself.
  const openOnly = (r: Run): void => setOpen(r.days.length === 1 ? r.days[0]!.date : null);
  const cancel = (): void => { generation.current += 1; cancelSearches(); setStatus('cancelled'); };

  const prices = useMemo(() => Object.fromEntries(PRICE_IDS.map((id) => {
    const inst = instrumentById(id)!;
    // The run's own days (0.93): before, editing the range after a run dropped its other days from the table and the test.
    return [id, dailyRows(datasets[id]?.series ?? null, inst.calendar, run?.config.from ?? config.from, run?.config.to ?? config.to)];
  })) as Record<string, DailyRow[]>, [PRICE_IDS, datasets, config.from, config.to, run]);

  const targetLabel = (kind: TargetKind, value: string): string => {
    if (!value) return t(`fa.target.${kind}` as MessageKey);
    const v = kind === 'natal-moon-nakshatra' ? (Number(value) === 21 ? sc('Abhijit') : nak(Number(value) < 21 ? Number(value) : Number(value) - 1))
      : kind === 'natal-moon-sign' || kind === 'ascendant-sign' ? rn(Number(value)) : sc(value);
    return `${t(`fa.target.${kind}` as MessageKey)}: ${v}`;
  };
  const nak28 = (i: number): string => (i === 21 ? sc('Abhijit') : nak(i < 21 ? i : i - 1));
  const hitsText = (day: VedhaDay, method: VedhaMethod): string => {
    const evals = day.evaluations.filter((e) => e.method === method);
    if (evals.every((e) => e.outcome === 'not-evaluated')) return t('fa.vedha.notEvaluated');
    const hits = evals.filter((e) => e.outcome === 'hit');
    return hits.length ? hits.map((h) => `${gn(h.graha)}→${t(`fa.targetShort.${h.target.kind}` as MessageKey)}`).join(', ') : t('fa.vedha.noHit');
  };
  const dirText = (r: DailyRow | undefined): string => {
    if (!r) return '—';
    if (r.status !== 'session') return `${t(`fa.day.${r.status}` as MessageKey)}${r.holiday ?? r.disputed ? ` (${r.holiday ?? r.disputed})` : ''}`;
    if (r.direction === null) return r.close === null ? '—' : `${r.close.toFixed(2)}`;
    return `${r.close!.toFixed(2)} ${r.direction === 'up' ? '▲' : r.direction === 'down' ? '▼' : '='} ${r.changePct!.toFixed(2)}%${r.irregular ? ' *' : ''}`;
  };

  /*
   * A comparison over the record's own instrument's valid sessions (0.86).
   * Before, every day with at least one malefic hit on any target was set
   * against days with none: with Method B and three targets that was 78% of
   * 2024's days against 22%, and a count with no test. Now the sessions are
   * split by how many malefic grahas hit the target (0, 1, 2, 3 or more),
   * and days with any hit are tested against days with none by rotating the
   * hit days through the sessions, as the Signal study does, so the hits'
   * own rhythm is kept. The two methods are two tests: Holm-corrected.
   */
  const runCompareId = run ? run.facts.record.instrumentId : compareId;
  // Every target is compared at once and Holm-corrected across all the tests that ran (0.93), so choosing the target with the smallest p is paid for.
  const family = useMemo(() => (
    // A count of one day is not a comparison.
    !run || run.days.length < 2 ? null : vedhaComparisonFamily(run.days, prices[runCompareId] ?? [])
  ), [run, prices, runCompareId]);
  const comparison = family ? family.byTarget[compareTarget] : null;

  /** When each day's transits were read: the compared instrument's close, or the moment's clock time (0.93: the close was labelled with the moment's time). */
  const sampled = useMemo(() => (run ? sampleTimeOf(run.config, instrumentById(run.facts.record.instrumentId)?.calendar ?? NSE_CALENDAR) : null), [run]);

  const sheets = useMemo<Sheet[]>(() => {
    if (!run || !sampled) return [];
    const daysSheet: Sheet = {
      name: 'Days',
      columns: [
        { key: 'date', label: 'Date', layer: 'input' }, { key: 'time', label: `Transits read at (${sampled.zone})`, layer: 'input' },
        { key: 'tithi', label: 'Tithi at that time', layer: 'measurement' },
        { key: 'a', label: 'Method A hits', layer: 'rule' }, { key: 'b', label: 'Method B hits', layer: 'rule' },
        ...PRICE_IDS.flatMap((id) => [
          { key: `${id}Status`, label: `${instrumentById(id)!.name} day`, layer: 'outcome' as const },
          { key: `${id}Close`, label: `${instrumentById(id)!.name} close`, layer: 'outcome' as const },
          { key: `${id}Dir`, label: `${instrumentById(id)!.name} direction`, layer: 'outcome' as const },
        ]),
      ],
      rows: run.days.map((d) => {
        const row: Record<string, string | number | null> = { date: d.date, time: sampled.time, tithi: `${d.tithi} (${d.paksha})`, a: hitsTextEn(d, 'A'), b: hitsTextEn(d, 'B') };
        for (const id of PRICE_IDS) {
          const p = (prices[id] ?? []).find((r) => r.date === d.date);
          // No series is "not loaded", never a calendar verdict (0.48).
          row[`${id}Status`] = !datasets[id] ? 'not loaded' : p ? `${p.status}${p.holiday ? ` (${p.holiday})` : ''}${p.disputed ? ` (disputed: ${p.disputed})` : ''}${p.special ? ` (${p.special})` : ''}${p.irregular ? ' irregular' : ''}` : '';
          row[`${id}Close`] = p?.close ?? null; row[`${id}Dir`] = p?.direction ?? null;
        }
        return row;
      }),
    };
    const detail: Sheet = {
      name: 'Vedha detail',
      columns: [
        { key: 'date', label: 'Date', layer: 'input' }, { key: 'time', label: `Transits read at (${sampled.zone})`, layer: 'input' }, { key: 'method', label: 'Method', layer: 'rule' },
        { key: 'body', label: 'Body', layer: 'measurement' }, { key: 'lon', label: 'Sidereal longitude (°)', layer: 'measurement' }, { key: 'source', label: 'Source nakshatra (28)', layer: 'measurement' },
        { key: 'motion', label: 'Motion', layer: 'measurement' }, { key: 'target', label: 'Target type', layer: 'input' }, { key: 'value', label: 'Target value', layer: 'input' },
        { key: 'prov', label: 'Target provenance', layer: 'input' }, { key: 'outcome', label: 'Outcome', layer: 'rule' }, { key: 'lines', label: 'Line (geometry)', layer: 'rule' },
        { key: 'dir', label: 'Direction (tradition name)', layer: 'rule' }, { key: 'rule', label: 'Rule', layer: 'rule' }, { key: 'reason', label: 'Not evaluated because', layer: 'rule' },
        { key: 'class', label: 'Classification (natural, convention)', layer: 'rule' }, { key: 'concurrent', label: 'Concurrent hits on this target', layer: 'rule' },
        { key: 'why', label: 'Why A and B differ', layer: 'rule' },
      ],
      rows: run.days.flatMap((d) => d.evaluations.map((e) => {
        const st = d.states.find((s) => s.graha === e.graha)!;
        const other = d.evaluations.find((x) => x.method !== e.method && x.graha === e.graha && x.target.kind === e.target.kind)!;
        const conc = d.concurrent.find((c) => c.method === e.method && c.target === e.target.kind)!;
        return {
          date: d.date, time: sampled.time, method: e.method, body: e.graha, lon: st.longitude, source: e.source, motion: e.motion,
          target: e.target.kind, value: e.target.value, prov: e.target.provenance ?? '', outcome: e.outcome, lines: e.lines.join(' '),
          dir: e.directions.map((x) => x ?? 'unnamed').join(' '), rule: e.rule, reason: e.reason ?? '', class: e.classification,
          concurrent: conc.grahas.length, why: e.method === 'A' ? (disagreement(e, other) ?? '') : (disagreement(other, e) ?? ''),
        };
      })),
    };
    const cfg: Sheet = {
      name: 'Config',
      columns: [{ key: 'k', label: 'Setting', layer: 'input' }, { key: 'v', label: 'Value', layer: 'input' }],
      rows: [
        ['range', `${run.config.from} – ${run.config.to}, every calendar day at ${run.config.sampleAt === 'close' ? ((c) => `${c.closeLocal} ${c.timeZone} (${c.name} close)`)(instrumentById(run.facts.record.instrumentId)?.calendar ?? NSE_CALENDAR) : `${run.config.time} ${run.config.zone}`}`],
        ['calculation moment', `${run.config.moment.date} ${run.config.time} ${run.config.zone}, ${run.config.moment.place.label} (${run.config.moment.place.latitude}, ${run.config.moment.place.longitude})`],
        ['zodiac', `${JSON.stringify(run.config.settings.zodiac)}${run.config.moment.settings.zodiac.kind === 'tropical' ? ' (the calculation moment is tropical; the cakra is sidereal, so Lahiri is used)' : ''}`], ['node', run.config.settings.nodeType],
        ['ephemeris', `Swiss Ephemeris ${run.ephemerisVersion}`],
        ['tradition', `${tradition.id} ${tradition.version} (${tradition.status}); ${tradition.reference}`],
        ['vama line', tradition.vamaLine ?? 'not named by the tradition'], ['sides basis', tradition.sidesBasis ?? ''], ['front line', tradition.frontLine],
        ['method A', tradition.methodA ? 'rule table present' : 'unavailable: no verified rule table'],
        ['chart record', `${run.facts.record.id}, ${run.facts.record.date}${run.facts.record.time ? ` ${run.facts.record.time}` : ''} ${run.facts.record.timeZone}, ${run.facts.record.timeCertainty}; ${run.facts.record.source}`],
        ['classification', 'natural benefic/malefic by convention: Moon by paksha, Mercury variable'],
        ...PRICE_IDS.map((id) => [id, datasets[id] ? `${datasets[id]!.sourceLabel}, fingerprint ${datasets[id]!.fingerprint}` : 'not loaded']),
      ].map(([k, v]) => ({ k: k!, v: v! })),
    };
    return [daysSheet, detail, cfg];
  }, [run, prices, datasets, tradition, sampled]);

  const save = (): void => {
    if (!run) return;
    try {
      saveStudy({
        kind: 'daily-vedha', name: `Vedha ${run.config.from} – ${run.config.to}`, config: { ...run.config },
        calc: { zodiac: run.config.settings.zodiac, nodeType: run.config.settings.nodeType, houseSystem: run.config.settings.houseSystem, ephemerisVersion: run.ephemerisVersion, ruleSet: { id: tradition.id, version: tradition.version } },
        datasets: PRICE_IDS.flatMap((id) => { const d = datasets[id]; return d ? [{ instrumentId: id, fingerprint: d.fingerprint, sourceLabel: d.sourceLabel, firstDate: d.firstDate, lastDate: d.lastDate, rows: d.rows }] : []; }),
        summary: { days: run.days.length },
      }, status);
      setNotice(t('fa.saved'));
    } catch { setNotice(t('fa.saveRefused')); }
  };

  const busy = status === 'running';
  const problems = validateTradition(tradition);
  // Input checks, said in words before anything is calculated.
  const rangeOk = Boolean(config.from && config.to && config.from <= config.to);
  const capped = rangeOk && dates.length >= MAX_DAYS && dates[dates.length - 1]! < config.to;
  const unlisted = ((): { exchange: string; years: string }[] => {
    if (!rangeOk) return [];
    const out: { exchange: string; years: string }[] = [];
    const seen = new Set<string>();
    for (const id of PRICE_IDS) {
      const cal = instrumentById(id)!.calendar;
      if (seen.has(cal.id)) continue;
      seen.add(cal.id);
      const years: number[] = [];
      for (let y = Number(config.from.slice(0, 4)); y <= Number(config.to.slice(0, 4)); y++) if (!cal.holidayYears.includes(y)) years.push(y);
      if (years.length) out.push({ exchange: cal.name, years: years.join(', ') });
    }
    return out;
  })();
  const inputProblems = [
    ...(rangeOk ? [] : [t('fa.vedha.badRange')]),
  ];

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby="vedha-setup">
        <h3 id="vedha-setup" className="font-semibold">{t('fa.vedha.setup')}</h3>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.vedha.scope')}</span>
            <select className={FIELD} value={config.scope} onChange={(e) => set('scope', e.target.value as Config['scope'])}>
              <option value="date">{t('fa.vedha.scope.date', { date: moment.date })}</option>
              <option value="range">{t('fa.vedha.scope.range')}</option>
            </select></label>
          {config.scope === 'range' ? (
            <>
              <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.from')}</span><input type="date" className={FIELD} value={config.from} onChange={(e) => set('from', e.target.value)} /></label>
              <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.to')}</span><input type="date" className={FIELD} value={config.to} onChange={(e) => set('to', e.target.value)} /></label>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm" data-part="vedha-sample-at">
          <label htmlFor="vedha-sample-at" className="text-xs as-text-muted">{t('research.sampleAt.label')}</label>
          <select id="vedha-sample-at" className={FIELD} value={config.sampleAt} onChange={(e) => set('sampleAt', e.target.value as 'close' | 'moment')}>
            <option value="close">{t('research.sampleAt.close', { time: closeCalendar.closeLocal, exchange: closeCalendar.name })}</option>
            <option value="moment">{t('research.sampleAt.moment', { time: moment.time, zone: moment.place.timezone })}</option>
          </select>
        </div>
        <p className="text-xs as-text-muted">
          {config.sampleAt === 'close'
            ? t('fa.vedha.sampledClose', { time: closeCalendar.closeLocal, zone: closeCalendar.timeZone, exchange: closeCalendar.name, node: t(`nodeType.${moment.settings.nodeType}`) })
            : t('fa.vedha.sampledAt', { time: moment.time, zone: moment.place.timezone, node: t(`nodeType.${moment.settings.nodeType}`) })}
          {tropical ? <span role="status" className="block" data-part="vedha-tropical">{t('fa.vedha.tropicalNote')}</span> : null}
          {config.sampleAt === 'moment' && momentOutsideDay ? <span role="alert" className="block as-text-warning">{t('research.sampleAt.outside', { time: closeCalendar.closeLocal, zone: closeCalendar.timeZone })}</span> : null}
        </p>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex min-w-0 max-w-full flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.vedha.tradition')}</span>
            <select className={`${FIELD} max-w-full`} value={config.traditionId} onChange={(e) => set('traditionId', e.target.value)}>
              {TRADITIONS.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.version}{x.status === 'test-fixture' ? ` — ${t('fa.vedha.fixture')}` : x.status === 'unverified' ? ` — ${t('fa.vedha.superseded')}` : ''}</option>)}
            </select></label>
          <label className="flex min-w-0 max-w-full flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.vedha.record')}</span>
            <select className={`${FIELD} max-w-full`} value={config.recordId} onChange={(e) => set('recordId', e.target.value)}>
              {records.map((r) => <option key={r.id} value={r.id}>{r.id === MOMENT_RECORD ? t('fa.vedha.momentRecord', { date: r.date, time: r.time ?? '', place: r.place.label }) : <>{instrumentById(r.instrumentId)?.name} · {t(`fa.kind.${r.kind}` as MessageKey)} · {r.date}{r.time ? ` ${r.time}` : ''} ({t(`fa.certainty.${r.timeCertainty}` as MessageKey)})</>}</option>)}
            </select></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.target.name-consonant')} <LayerBadge layer="input" /></span>
            <select className={`${FIELD} max-w-full`} value={config.nameConsonant} onChange={(e) => set('nameConsonant', e.target.value)}>
              <option value="">{t('fa.vedha.notGiven')}</option>{CONSONANTS.map((c) => <option key={c} value={c}>{sc(c)} ({c})</option>)}
            </select></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.target.name-vowel')}</span>
            <select className={`${FIELD} max-w-full`} value={config.nameVowel} onChange={(e) => set('nameVowel', e.target.value)}>
              <option value="">{t('fa.vedha.notGiven')}</option>{VOWELS.map((c) => <option key={c} value={c}>{sc(c)} ({c})</option>)}
            </select></label>
        </div>
        <p className="text-xs as-text-muted">{tradition.reference}</p>
        {tradition.status !== 'verified' ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {t(tradition.status === 'test-fixture' ? 'fa.vedha.fixtureWarning' : tradition.status === 'sourced' ? 'fa.vedha.sourced' : 'fa.vedha.unverified')}
          </p>
        ) : null}
        {tradition.sidesBasis ? <p className="text-xs as-text-muted"><span className="font-medium">{t('fa.vedha.sides')}:</span> {tradition.sidesBasis}</p> : null}
        {problems.length ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{problems.join(', ')}</p> : null}
        <p className="text-xs as-text-muted">{t('fa.vedha.nameNote')}</p>
        <div className={`grid gap-2 ${PRICE_IDS.length > 3 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"}`}>{PRICE_IDS.map((id) => <DatasetCard key={id} instrumentId={id} compact />)}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={PRIMARY} disabled={busy || dates.length === 0 || inputProblems.length > 0} onClick={() => void calculate()}>{t('fa.calculate')}</button>
          {busy ? <button type="button" className={BUTTON} onClick={cancel}>{t('fa.cancel')}</button> : null}
          <span role="status" className="text-sm as-text-muted">{t(`fa.status.${status}` as MessageKey)}{error ? ` — ${error}` : ''} · {t('fa.vedha.days', { count: dates.length })}</span>
          {stale ? <span className="text-xs text-amber-700 dark:text-amber-400">{t('fa.stale')}</span> : null}
        </div>
        {inputProblems.length ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{inputProblems.join(' ')}</p> : null}
        {capped ? <p className="text-xs text-amber-700 dark:text-amber-400">{t('fa.vedha.capped', { count: MAX_DAYS, to: dates[dates.length - 1]! })}</p> : null}
        {unlisted.map((u) => <p key={u.exchange} className="text-xs text-amber-700 dark:text-amber-400">{t('fa.vedha.noList', u)}</p>)}
        {notice ? <p role="status" className="text-sm">{notice}</p> : null}
      </section>

      {run ? (
        <section className={CARD} aria-labelledby="vedha-targets">
          <h3 id="vedha-targets" className="font-semibold">{t('fa.vedha.targets')}</h3>
          <ul className="text-sm space-y-0.5">
            {run.days[0]?.evaluations.filter((e) => e.method === 'B' && e.graha === 'sun').map((e) => (
              <li key={e.target.kind}>
                <strong>{targetLabel(e.target.kind, e.target.value)}</strong>
                {e.target.cell
                  ? (e.reason === 'TARGET_NEVER_PIERCED' ? <span data-part="vedha-never-pierced"> — {t('fa.vedha.reason.TARGET_NEVER_PIERCED')}</span> : '')
                  : ` — ${t(`fa.vedha.reason.${e.target.missing === 'NOT_ON_CAKRA' ? 'TARGET_NOT_ON_CAKRA' : 'TARGET_NOT_GIVEN'}` as MessageKey)}`}
                {e.target.provenance ? <span className="text-xs as-text-muted"> · {e.target.provenance}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {run ? (
        <section className={CARD} aria-labelledby="vedha-days">
          <h3 id="vedha-days" className="font-semibold">{t('fa.vedha.daily')}</h3>
          <p className="text-xs as-text-muted">{t('fa.vedha.dailyNote')}</p>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr>
                <th className={TH}>{t('fa.date')}</th>
                <th className={TH}>{t('fa.vedha.methodA')}<LayerBadge layer="rule" /></th><th className={TH}>{t('fa.vedha.methodB')}<LayerBadge layer="rule" /></th>
                {PRICE_IDS.map((id) => <th key={id} className={TH}>{instrumentById(id)!.name}<LayerBadge layer="outcome" /></th>)}
              </tr></thead>
              <tbody>
                {run.days.map((d) => (
                  <Row key={d.date} d={d} open={open === d.date} onToggle={() => setOpen((x) => (x === d.date ? null : d.date))}
                    a={hitsText(d, 'A')} b={hitsText(d, 'B')} prices={PRICE_IDS.map((id) => (datasets[id] ? dirText((prices[id] ?? []).find((r) => r.date === d.date)) : t('fa.vedha.notLoaded')))}
                    nak28={nak28} targetLabel={targetLabel} time={`${sampled!.time} ${sampled!.zone}`} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs as-text-muted">{t('fa.vedha.irregular')}</p>
        </section>
      ) : null}

      {comparison ? (
        <section className={CARD} aria-labelledby="vedha-compare">
          <h3 id="vedha-compare" className="font-semibold">{t('fa.vedha.compare', { instrument: instrumentById(runCompareId)?.name ?? runCompareId })}</h3>
          <p className="text-xs as-text-muted">{t('fa.vedha.compareNote', { instrument: instrumentById(runCompareId)?.name ?? runCompareId })}</p>
          {!datasets[runCompareId] ? (
            // No series for the record's instrument: a table of zeros would read as "no hits", so say what to load instead (0.48).
            <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{t('fa.vedha.compareNotLoaded', { instrument: instrumentById(runCompareId)?.name ?? runCompareId })}</p>
          ) : (<>
          <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.vedha.compareTarget')}</span>
            <select className={`${FIELD} max-w-xs`} value={compareTarget} onChange={(e) => setCompareTarget(e.target.value as TargetKind | 'any')}>
              <option value="any">{t('fa.vedha.anyTarget')}</option>
              {TARGET_KINDS.map((k) => <option key={k} value={k}>{t(`fa.target.${k}` as MessageKey)}</option>)}
            </select></label>
          {compareTarget !== 'any' && run?.days[0]?.evaluations.some((e) => e.target.kind === compareTarget && e.reason === 'TARGET_NEVER_PIERCED') ? (
            <p role="status" className="text-sm text-amber-700 dark:text-amber-400" data-part="vedha-compare-never">{t('fa.vedha.compareNever', { target: t(`fa.target.${compareTarget}` as MessageKey) })}</p>
          ) : null}
          <div className="overflow-x-auto" data-part="vedha-compare">
          <table className="text-sm">
            <thead><tr>
              <th className={TH}>{t('fa.vedha.method')}</th><th className={TH}>{t('fa.vedha.hitCount')}</th><th className={TH}>{t('fa.vedha.sessions')}</th>
              <th className={TH}>▲ ▼ =</th><th className={TH}>{t('fa.vedha.meanChange')}</th>
            </tr></thead>
            {comparison.map((c) => (
              <tbody key={c.method} className="border-t as-border-strong">
                {c.buckets.map((b, i) => (
                  <tr key={b.group} className="border-t as-border-hair" data-group={b.group}>
                    {i === 0 ? <th scope="rowgroup" rowSpan={c.buckets.length} className={`${TD} text-left align-top`}>{c.method}</th> : null}
                    <td className={`${TD} whitespace-normal`}>{b.group === 'none' || b.group === 'other' ? t(`fa.vedha.group.${b.group}` as MessageKey) : b.group}</td>
                    <td className={TD}>{b.n}</td>
                    <td className={TD}>▲{b.up} ▼{b.down} ={b.flat}</td>
                    <td className={TD}>{b.mean === null ? '—' : `${b.mean >= 0 ? '+' : '−'}${Math.abs(b.mean).toFixed(3)}%`}</td>
                  </tr>
                ))}
                <tr className="border-t as-border-hair"><td colSpan={4} className="px-2 pb-2 text-xs as-text-muted" data-part="vedha-test">
                  {c.test
                    ? t('fa.vedha.test', {
                      diff: `${c.test.difference >= 0 ? '+' : '−'}${Math.abs(c.test.difference).toFixed(3)}%`, p: c.test.p.toFixed(4),
                      holm: (c.holm ?? 1).toFixed(4), tests: family!.tests, floor: c.test.floor.toFixed(4), hit: c.hitDays, none: c.clean,
                    })
                    : t('fa.vedha.testTooFew', { n: c.sessions, min: VEDHA_MIN_SESSIONS })}
                  {c.otherDays > 0 ? ` ${t('fa.vedha.otherCount', { n: c.otherDays })}` : ''}
                  {c.unjudged > 0 ? ` ${t('fa.vedha.unjudgedCount', { n: c.unjudged })}` : ''}
                  {c.notEvaluated > 0 ? ` ${t('fa.vedha.notEvaluatedCount', { n: c.notEvaluated })}` : ''}
                </td></tr>
              </tbody>
            ))}
          </table>
          </div>
          </>)}
        </section>
      ) : null}

      <section className={CARD} aria-labelledby="vedha-export">
        <h3 id="vedha-export" className="font-semibold">{t('fa.exportSave')}</h3>
        <ExportBar baseName={`daily-vedha-${config.from}-${config.to}`} sheets={sheets} disabled={!run || status !== 'complete'}
          title={`${t('fa.vedha.title')} · ${config.from} – ${config.to}`}
          sections={sheets.map((s) => ({ heading: s.name, sheet: s.name === 'Vedha detail' ? { ...s, rows: s.rows.filter((r) => r.outcome === 'hit') } : s, ...(s.name === 'Vedha detail' ? { paragraphs: [t('fa.export.hitsOnly')] } : {}) }))} />
        <button type="button" className={BUTTON} disabled={!run || status !== 'complete'} onClick={save}>{t('fa.save')}</button>
      </section>
    </div>
  );
}

/** English hit summary for exports (graha → target kind). */
function hitsTextEn(day: VedhaDay, method: VedhaMethod): string {
  const evals = day.evaluations.filter((e) => e.method === method);
  if (evals.every((e) => e.outcome === 'not-evaluated')) return 'not evaluated';
  const hits = evals.filter((e) => e.outcome === 'hit');
  return hits.length ? hits.map((h) => `${h.graha}->${h.target.kind}(${h.lines.join('/')})`).join('; ') : 'no hit';
}

function Row({ d, open, onToggle, a, b, prices, nak28, targetLabel, time }: {
  d: VedhaDay; open: boolean; onToggle: () => void; a: string; b: string; prices: readonly string[];
  nak28: (i: number) => string; targetLabel: (k: TargetKind, v: string) => string; time: string;
}): JSX.Element {
  const { t } = useTranslator();
  const { gn } = useJy();
  // Hits, and the not-evaluated rows that say something about this day (a Moon or a station); a missing rule table is said once, above.
  // A target no line can reach is said once, under Targets, not on every graha of every day.
  const shown = d.evaluations.filter((e) => e.target.cell && (e.outcome === 'hit' || (e.outcome === 'not-evaluated' && e.reason !== 'METHOD_A_UNAVAILABLE' && e.reason !== 'TARGET_NEVER_PIERCED')));
  const otherOf = (e: VedhaEvaluation): VedhaEvaluation => d.evaluations.find((x) => x.method !== e.method && x.graha === e.graha && x.target.kind === e.target.kind)!;
  return (
    <>
      <tr className="border-t as-border-hair">
        <td className={TD}><button type="button" className="underline" aria-expanded={open} onClick={onToggle}>{d.date}</button></td>
        <td className={`${TD} whitespace-normal`}>{a}</td>
        <td className={`${TD} whitespace-normal`}>{b}</td>
        {prices.map((p, i) => <td key={i} className={TD}>{p}</td>)}
      </tr>
      {open ? (
        <tr><td colSpan={3 + prices.length} className="p-2">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead><tr>
                <th className={TH}>{t('fa.vedha.col.time')}</th><th className={TH}>{t('fa.vedha.col.body')}</th><th className={TH}>{t('fa.vedha.col.source')}</th>
                <th className={TH}>{t('fa.vedha.col.motion')}</th><th className={TH}>{t('fa.vedha.col.target')}</th><th className={TH}>{t('fa.vedha.col.direction')}</th>
                <th className={TH}>{t('fa.vedha.col.rule')}</th><th className={TH}>{t('fa.vedha.col.class')}</th><th className={TH}>{t('fa.vedha.col.concurrent')}</th><th className={TH}>{t('fa.vedha.col.why')}</th>
              </tr></thead>
              <tbody>
                {shown.length === 0 ? <tr><td className={TD} colSpan={10}>{t('fa.vedha.noHit')}</td></tr> : shown.map((e, i) => {
                  const conc = d.concurrent.find((c) => c.method === e.method && c.target === e.target.kind)!;
                  const why = e.method === 'A' ? disagreement(e, otherOf(e)) : disagreement(otherOf(e), e);
                  return (
                    <tr key={i} className="border-t as-border-hair">
                      <td className={TD}>{time}</td>
                      <td className={TD}>{gn(e.graha)}</td>
                      <td className={TD}>{nak28(e.source)}</td>
                      <td className={TD}>{t(`fa.motion.${e.motion}` as MessageKey)}</td>
                      <td className={`${TD} whitespace-normal`}>{targetLabel(e.target.kind, e.target.value)}</td>
                      <td className={TD}>{e.outcome === 'hit' ? e.lines.map((l, j) => `${t(`fa.line.${l}` as MessageKey)}${e.directions[j] ? ` (${t(`fa.dir.${e.directions[j]}` as MessageKey)})` : ''}`).join(', ') : '—'}</td>
                      <td className={TD}>{e.outcome === 'not-evaluated' ? `${e.method}: ${t(`fa.vedha.reason.${e.reason}` as MessageKey)}` : e.rule}</td>
                      <td className={TD}>{t(`fa.class.${e.classification}` as MessageKey)}</td>
                      <td className={TD}>{conc.grahas.length} ({conc.malefic}/{conc.benefic})</td>
                      <td className={TD}>{why ? t(`fa.vedha.why.${why}` as MessageKey) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </td></tr>
      ) : null}
    </>
  );
}

/** The clock time and zone each day's transits were read at. */
export function sampleTimeOf(c: Pick<Config, 'sampleAt' | 'time' | 'zone'>, calendar: { readonly closeLocal: string; readonly timeZone: string }): { time: string; zone: string } {
  return c.sampleAt === 'close' ? { time: calendar.closeLocal, zone: calendar.timeZone } : { time: c.time, zone: c.zone };
}

/** Not evaluated because of the target itself: says nothing about the day, so it is left out of the comparison. */
const TARGET_REASONS: ReadonlySet<NotEvaluatedReason> = new Set(['TARGET_NOT_GIVEN', 'TARGET_NOT_ON_CAKRA', 'TARGET_NEVER_PIERCED']);

/** The comparison's groups: no hit at all, benefic or unclassified hits only, and 1, 2, 3 or more malefic grahas. */
export type VedhaGroup = 'none' | 'other' | '1' | '2' | '3+';
const GROUPS: readonly VedhaGroup[] = ['none', 'other', '1', '2', '3+'];

/**
 * Method A and B against an instrument's direction (0.86, 0.93): valid
 * sessions grouped by how many malefic grahas hit the target, and a rotation
 * test of days with a malefic hit against days with no hit at all,
 * Holm-corrected across the two methods. Null test below VEDHA_MIN_SESSIONS
 * sessions or without at least two days on each side.
 *
 * 0.93: days hit only by benefics (or by Mercury left unclassified) are their
 * own group and stay out of the test, so the baseline is days with no vedha at
 * all; and a day on which a graha the rule could not judge (a station) might
 * have changed the group is left out and counted, never read as "no hit".
 */
export function vedhaComparison(days: readonly VedhaDay[], rows: readonly DailyRow[], compareTarget: TargetKind | 'any') {
  const methods = compareMethods(days, rows, compareTarget);
  const tested = methods.filter((m) => m.test);
  const holm = holmBonferroni(tested.map((m) => m.test!.p));
  return methods.map((m) => ({ ...m, holm: m.test ? holm[tested.indexOf(m)]!.adjusted : null }));
}

export type VedhaComparison = ReturnType<typeof vedhaComparison>;

/**
 * Every target choice (any target and each one alone), both methods, with
 * Holm's correction across every test that ran (0.93). Before, the page tested
 * the chosen target and corrected only across A and B, so trying the targets
 * one after another and keeping the smallest p went uncorrected. Holm holds
 * whatever the dependence between the tests ("any target" overlaps the rest).
 */
export function vedhaComparisonFamily(days: readonly VedhaDay[], rows: readonly DailyRow[]): { byTarget: Record<TargetKind | 'any', VedhaComparison>; tests: number } {
  const choices: readonly (TargetKind | 'any')[] = ['any', ...TARGET_KINDS];
  const raw = choices.map((c) => compareMethods(days, rows, c));
  const tested = raw.flat().filter((m) => m.test);
  const holm = holmBonferroni(tested.map((m) => m.test!.p));
  const byTarget = Object.fromEntries(choices.map((c, i) => [c, raw[i]!.map((m) => ({ ...m, holm: m.test ? holm[tested.indexOf(m)]!.adjusted : null }))])) as Record<TargetKind | 'any', VedhaComparison>;
  return { byTarget, tests: tested.length };
}

function compareMethods(days: readonly VedhaDay[], rows: readonly DailyRow[], compareTarget: TargetKind | 'any') {
  const sessions = new Map(rows.map((r) => [r.date, r]));
  const methods = (['A', 'B'] as const).map((method) => {
    const buckets = GROUPS.map((group) => ({ group, n: 0, up: 0, down: 0, flat: 0, sum: 0 }));
    const values: number[] = []; const active: boolean[] = [];
    let notEvaluated = 0; let unjudged = 0;
    for (const d of days) {
      const p = sessions.get(d.date);
      if (!p || p.status !== 'session' || p.irregular || p.direction === null || p.changePct === null) continue;
      const evals = d.evaluations.filter((e) => e.method === method && e.target.cell && (compareTarget === 'any' || e.target.kind === compareTarget)
        && !(e.outcome === 'not-evaluated' && e.reason && TARGET_REASONS.has(e.reason)));
      if (evals.length === 0 || evals.every((e) => e.outcome === 'not-evaluated')) { notEvaluated += 1; continue; }
      const malefic = new Set(evals.filter((e) => e.outcome === 'hit' && e.classification === 'malefic').map((e) => e.graha)).size;
      const other = evals.some((e) => e.outcome === 'hit' && e.classification !== 'malefic');
      const open = evals.filter((e) => e.outcome === 'not-evaluated');
      // An unjudged graha could have hit: the group is unknown unless the day is already a malefic day and the unjudged ones are not malefic.
      if (open.length > 0 && (malefic === 0 || open.some((e) => e.classification === 'malefic'))) { unjudged += 1; continue; }
      const group: VedhaGroup = malefic >= 3 ? '3+' : malefic === 2 ? '2' : malefic === 1 ? '1' : other ? 'other' : 'none';
      const b = buckets[GROUPS.indexOf(group)]!;
      b.n += 1; b[p.direction] += 1; b.sum += p.changePct;
      if (group === 'other') continue;
      values.push(Math.log1p(p.changePct / 100)); active.push(malefic > 0);
    }
    const hitDays = active.filter(Boolean).length;
    const clean = values.length - hitDays;
    const testable = values.length >= VEDHA_MIN_SESSIONS && hitDays >= 2 && clean >= 2;
    const test = testable ? rotationTest(values, active, { iterations: 2000 }) : null;
    return {
      method, notEvaluated, unjudged, sessions: values.length, hitDays, clean, otherDays: buckets[1]!.n,
      buckets: buckets.map((b) => ({ ...b, mean: b.n > 0 ? b.sum / b.n : null })),
      test: test ? { difference: Math.expm1(test.observed) * 100, p: test.pValue, floor: rotationPValueFloor(active) } : null,
    };
  });
  return methods;
}
