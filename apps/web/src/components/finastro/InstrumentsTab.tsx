/**
 * Financial Astrology → Instruments and charts.
 *
 * What each series is (source, symbol, currency, price basis, zone, calendar,
 * futures roll), every chart record proposed for it with its source and how
 * certain its time is, and what can honestly be derived from each under the
 * chosen settings. A date-only record gets no ascendant and a noon Moon named
 * as a convention, with what the Moon keeps all day (sign, nakṣatra, pāda)
 * told apart from what it changes; a record with a time shows how long its
 * ascendant sign and the Moon's nakṣatra and pāda hold around it (0.95).
 * Nakṣatras are sidereal, so a tropical moment is read in Lahiri here.
 * Reliance's incorporation (1973) and Bombay listing (1978) charts are
 * compared side by side.
 *
 * Since 0.46 any stock of an NSE index (NIFTY 50 to NIFTY 500) can be added
 * from NSE's own list; it then works as an instrument in every tab, with its
 * NSE listing date as a date-only chart record.
 */
import { useEffect, useMemo, useState, type JSX } from 'react';
import {
  MISSING_RECORDS, chartRecordsFor, validateRecord, recordWarnings, deriveChartFacts, instrumentById, listInstruments, builtInForNseSymbol,
  type ChartRecord, type ChartFacts, type ChartKind, type TimeCertainty, type NseStock, type Hold,
} from '@astro/research';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { useJy } from '../vedic/shared.js';
import { useStocks, NSE_LIST_IDS, type NseListId } from '../../state/stocks.js';
import { useMoment } from '../../state/moment.js';
import { DatasetCard, FIELD, BUTTON, TH, TD, CARD, msOfJd } from './shared.js';

const KINDS: readonly ChartKind[] = ['incorporation', 'ipo', 'listing', 'first-trade', 'index-launch', 'index-base-date'];
/** Matches shown at once; the search narrows the rest. */
const SHOWN = 25;
const LIST_ERRORS = new Set(['LIST_UNAVAILABLE', 'LIST_UNKNOWN', 'LIST_MALFORMED', 'SIGN_IN_REQUIRED', 'PROVIDER_TIMEOUT']);

export function InstrumentsTab(): JSX.Element {
  const { t } = useTranslator();
  const settings = useMoment((s) => s.moment.settings);
  const own = useStocks((s) => s.own);
  const addOwn = useStocks((s) => s.addOwn);
  const removeOwn = useStocks((s) => s.removeOwn);
  // The last own record removed, so the removal can be undone (0.48).
  const [removedRecord, setRemovedRecord] = useState<ChartRecord | null>(null);
  // The added stocks are registered with the research package; reading them here re-renders on a change.
  const added = useStocks((s) => s.added);
  const instruments = useMemo(() => listInstruments(), [added]);
  const [facts, setFacts] = useState<Record<string, ChartFacts | string>>({});

  const records = useMemo(() => instruments.flatMap((i) => chartRecordsFor(i.id, own)), [instruments, own]);
  useEffect(() => {
    let live = true;
    void getProvider().then((p) => {
      if (!live) return;
      setFacts(Object.fromEntries(records.map((r) => {
        try { return [r.id, deriveChartFacts(p, r, settings)]; } catch (e) { return [r.id, (e as Error).message]; }
      })));
    });
    return () => { live = false; };
  }, [records, settings]);


  return (
    <div className="space-y-4">
      {/* First: choosing what to study comes before its data and its charts, and the data list grows with every stock added. */}
      <StocksCard />

      <section className={CARD} aria-labelledby="inst-list">
        <h3 id="inst-list" className="font-semibold">{t('fa.instruments')}</h3>
        <p className="text-xs as-text-muted">{t('fa.instruments.note')}</p>
        <div className="grid gap-2 md:grid-cols-2">{instruments.map((i) => <DatasetCard key={i.id} instrumentId={i.id} />)}</div>
      </section>

      <section className={CARD} aria-labelledby="inst-charts">
        <h3 id="inst-charts" className="font-semibold">{t('fa.charts')}</h3>
        <p className="text-xs as-text-muted">{t('fa.charts.note')} {t('fa.charts.momentNote')}</p>
        {settings.zodiac.kind === 'tropical' ? <p role="status" className="text-xs" data-part="charts-tropical">{t('fa.charts.tropicalNote')}</p> : null}
        <RecordsTable records={records} facts={facts} own={own} onRemove={(id) => { setRemovedRecord(own.find((r) => r.id === id) ?? null); removeOwn(id); }} />
        {removedRecord ? (
          <p role="status" className="flex flex-wrap items-center gap-x-2 text-sm">
            <span>{t('fa.removedRecord', { instrument: instrumentById(removedRecord.instrumentId)?.name ?? removedRecord.instrumentId, date: removedRecord.date })}</span>
            <button type="button" className={BUTTON} onClick={() => { addOwn(removedRecord); setRemovedRecord(null); }}>{t('fa.undo')}</button>
          </p>
        ) : null}
        <ul className="text-sm space-y-1">
          {MISSING_RECORDS.filter((m) => !own.some((r) => r.instrumentId === m.instrumentId && (r.kind === m.kind || r.kind === 'first-trade'))).map((m) => (
            <li key={`${m.instrumentId}-${m.kind}`} className="text-amber-700 dark:text-amber-400">
              {t('fa.charts.missing', { instrument: instrumentById(m.instrumentId)!.name, kind: t(`fa.kind.${m.kind}` as MessageKey) })} {m.needed}
            </li>
          ))}
        </ul>
      </section>

      <RelianceComparison records={records.filter((r) => r.instrumentId === 'reliance')} facts={facts} />

      <section className={CARD} aria-labelledby="inst-add">
        <h3 id="inst-add" className="font-semibold">{t('fa.charts.add')}</h3>
        <AddRecord onAdd={addOwn} instruments={instruments} own={own} />
      </section>
    </div>
  );
}

function RecordsTable({ records, facts, own, onRemove }: { records: readonly ChartRecord[]; facts: Record<string, ChartFacts | string>; own: readonly ChartRecord[]; onRemove: (id: string) => void }): JSX.Element {
  const { t } = useTranslator();
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead><tr>
          <th className={TH}>{t('fa.instrument')}</th><th className={TH}>{t('fa.charts.kind')}</th><th className={TH}>{t('fa.charts.when')}</th>
          <th className={TH}>{t('fa.charts.certainty')}</th><th className={TH}>{t('fa.charts.place')}</th>
          <th className={TH}>{t('fa.charts.moon')}</th><th className={TH}>{t('fa.charts.ascendant')}</th><th className={TH}>{t('fa.charts.source')}</th><th className={TH} />
        </tr></thead>
        <tbody>
          {records.map((r) => {
            const f = facts[r.id];
            const ok = f && typeof f !== 'string' ? f : null;
            return (
              <tr key={r.id} className="border-t as-border-hair align-top">
                <td className={TD}>{instrumentById(r.instrumentId)?.name}</td>
                <td className={TD}>{t(`fa.kind.${r.kind}` as MessageKey)}</td>
                <td className={TD}>{r.date}{r.time ? ` ${r.time}` : ''} <span className="as-text-muted">{r.timeZone}</span></td>
                <td className={TD}>{t(`fa.certainty.${r.timeCertainty}` as MessageKey)}</td>
                <td className={`${TD} whitespace-normal`}>{r.place.label}</td>
                <td className={`${TD} whitespace-normal`}>{ok ? <MoonFacts f={ok} /> : typeof f === 'string' ? f : '…'}</td>
                <td className={`${TD} whitespace-normal`}>{ok ? <AscendantFacts f={ok} /> : '…'}</td>
                <td className={`${TD} whitespace-normal text-xs max-w-[22rem]`}>{r.source}{r.note ? ` ${r.note}` : ''}</td>
                <td className={TD}>{own.some((o) => o.id === r.id) ? <button type="button" className={BUTTON} onClick={() => onRemove(r.id)}>{t('fa.remove')}</button> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** HH:MM on the record's own clock, with the date when it is another day. */
function useHoldTime(): (jd: number | null, r: ChartRecord) => string {
  const { t } = useTranslator();
  return (jd, r) => {
    if (jd === null) return t('fa.fact.beyond');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: r.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(msOfJd(jd))).map((x) => [x.type, x.value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    return `${date === r.date ? '' : `${date} `}${parts.hour}:${parts.minute}`;
  };
}

/**
 * The Moon of a chart record (0.95). Date only: the noon value named as a
 * convention, the Moon at the day's two ends, and which of sign, nakṣatra and
 * pāda it kept all day. With a time: the value, and how long the nakṣatra
 * and pāda hold around that time.
 */
function MoonFacts({ f }: { f: ChartFacts }): JSX.Element {
  const { t } = useTranslator();
  const { rn, nak, signDms } = useJy();
  const at = useHoldTime();
  const m = f.moon;
  const span = (what: string, h: Hold | null): string => (h ? t('fa.fact.holds', { what, from: at(h.fromJd, f.record), to: at(h.toJd, f.record) }) : '');
  if (m.day) {
    const kept = (['sign', 'nakshatra', 'pada'] as const).filter((k) => (k === 'sign' ? m.signCertainForDay : k === 'nakshatra' ? m.certainForDay : m.padaCertainForDay));
    const changed = (['sign', 'nakshatra', 'pada'] as const).filter((k) => !kept.includes(k));
    const list = (ks: readonly string[]): string => ks.map((k) => t(`fa.fact.part.${k}` as MessageKey)).join(', ');
    return (
      <span data-part="moon-day">
        {rn(Math.floor(m.longitude / 30))} · {nak(m.nakshatra)} {m.pada}
        <span className="block text-xs as-text-muted">{t('fa.fact.noon-convention')} · {t('fa.fact.dayRange', { from: signDms(m.day.from), to: signDms(m.day.to) })}</span>
        {kept.length ? <span className="block text-xs as-text-muted">{t('fa.fact.certainForDay', { list: list(kept) })}</span> : null}
        {changed.length ? <span className="block text-xs text-amber-700 dark:text-amber-400">{t('fa.fact.changesDuringDay', { list: list(changed) })}</span> : null}
      </span>
    );
  }
  return (
    <span>
      {signDms(m.longitude)} · {nak(m.nakshatra)} {m.pada}
      <span className="block text-xs as-text-muted">{t(`fa.fact.${m.status}` as MessageKey)}</span>
      <span className="block text-xs as-text-muted" data-part="moon-holds">{span(t('fa.fact.part.nakshatra'), m.nakshatraHolds)}; {span(t('fa.fact.part.pada'), m.padaHolds)}</span>
    </span>
  );
}

/** The ascendant's sign and how long it holds around the record's time; unavailable without one. */
function AscendantFacts({ f }: { f: ChartFacts }): JSX.Element {
  const { t } = useTranslator();
  const { rn } = useJy();
  const at = useHoldTime();
  if (!f.ascendant) return <>{t('fa.fact.unavailable')}</>;
  const h = f.ascendant.holds;
  return (
    <span>
      {rn(Math.floor(f.ascendant.longitude / 30))}
      <span className="block text-xs as-text-muted">{t(`fa.fact.${f.ascendant.status}` as MessageKey)}</span>
      <span className={`block text-xs ${f.ascendant.status === 'provisional' ? 'text-amber-700 dark:text-amber-400' : 'as-text-muted'}`} data-part="asc-holds">{t('fa.fact.holds', { what: t('fa.fact.part.sign'), from: at(h.fromJd, f.record), to: at(h.toJd, f.record) })}</span>
    </span>
  );
}

function RelianceComparison({ records, facts }: { records: readonly ChartRecord[]; facts: Record<string, ChartFacts | string> }): JSX.Element {
  const { t } = useTranslator();
  const inc = records.find((r) => r.kind === 'incorporation');
  const list = records.find((r) => r.kind === 'listing' || r.kind === 'first-trade');
  const cell = (r: ChartRecord | undefined): JSX.Element => {
    if (!r) return <span className="text-amber-700 dark:text-amber-400">{t('fa.charts.notRecorded')}</span>;
    const f = facts[r.id];
    if (!f || typeof f === 'string') return <span>…</span>;
    return (
      <span>{r.date}{r.time ? ` ${r.time}` : ''} · {t(`fa.certainty.${r.timeCertainty}` as MessageKey)}
        <span className="block">{t('fa.charts.moon')}: <MoonFacts f={f} /></span>
        <span className="block">{t('fa.charts.ascendant')}: <AscendantFacts f={f} /></span></span>
    );
  };
  return (
    <section className={CARD} aria-labelledby="inst-reliance">
      <h3 id="inst-reliance" className="font-semibold">{t('fa.charts.reliance')}</h3>
      <div className="grid gap-3 md:grid-cols-2 text-sm">
        <div><h4 className="text-xs as-text-muted">{t('fa.kind.incorporation')}</h4>{cell(inc)}</div>
        <div><h4 className="text-xs as-text-muted">{t('fa.kind.listing')}</h4>{cell(list)}</div>
      </div>
      <p className="text-xs as-text-muted">{t('fa.charts.relianceNote')}</p>
    </section>
  );
}

/** Any stock of an NSE index, from NSE's own list: search, add, remove. */
function StocksCard(): JSX.Element {
  const { t } = useTranslator();
  const { list, added, loading, error, loadList, add, remove } = useStocks();
  const [which, setWhich] = useState<NseListId>(list?.list ?? 'nifty500');
  const [q, setQ] = useState('');
  const matches = useMemo(() => {
    if (!list) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return list.stocks;
    // Symbol first, then name, then industry: "TCS" should not open on a bank.
    const bySymbol = list.stocks.filter((s) => s.symbol.toLowerCase().startsWith(needle));
    const byName = list.stocks.filter((s) => !bySymbol.includes(s) && s.name.toLowerCase().includes(needle));
    const byIndustry = list.stocks.filter((s) => !bySymbol.includes(s) && !byName.includes(s) && (s.industry ?? '').toLowerCase().includes(needle));
    return [...bySymbol, ...byName, ...byIndustry];
  }, [list, q]);
  const isAdded = (s: NseStock): boolean => added.some((a) => a.symbol === s.symbol);
  return (
    <section className={CARD} aria-labelledby="inst-stocks">
      <h3 id="inst-stocks" className="font-semibold">{t('fa.stocks')}</h3>
      <p className="text-xs as-text-muted">{t('fa.stocks.note')}</p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.stocks.index')}</span>
          <select className={FIELD} value={which} onChange={(e) => setWhich(e.target.value as NseListId)}>
            {NSE_LIST_IDS.map((id) => <option key={id} value={id}>{t(`fa.stocks.list.${id}` as MessageKey)}</option>)}
          </select></label>
        <button type="button" className={BUTTON} disabled={loading} onClick={() => void loadList(which)}>{t(list ? 'fa.stocks.reload' : 'fa.stocks.load')}</button>
        <span role="status" className="text-xs as-text-muted">
          {loading ? t('fa.stocks.loading') : list ? t('fa.stocks.loaded', { count: list.stocks.length, name: list.name, date: list.readOn }) : ''}
        </span>
      </div>
      {error ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{LIST_ERRORS.has(error) ? t(`fa.stocks.error.${error}` as MessageKey) : error}</p> : null}
      {list?.listingDatesUnavailable ? <p className="text-xs text-amber-700 dark:text-amber-400">{t('fa.stocks.noDates')}</p> : null}
      {list ? (
        <div className="space-y-2">
          <label className="flex max-w-md flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.stocks.search')}</span>
            <input type="search" className={FIELD} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fa.stocks.searchHint')} /></label>
          <ul className="divide-y as-border-hair text-sm" aria-label={t('fa.stocks.results')}>
            {matches.slice(0, SHOWN).map((s) => {
              const builtIn = builtInForNseSymbol(s.symbol);
              return (
                <li key={s.symbol} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <span className="min-w-[5.5rem] font-medium sm:min-w-[7rem]">{s.symbol}</span>
                  <span className="min-w-0 flex-1">{s.name}<span className="block text-xs as-text-muted">{s.industry}{s.listed ? ` · ${t('fa.stocks.listed', { date: s.listed })}` : ''}</span></span>
                  {builtIn ? <span className="text-xs as-text-muted">{t('fa.stocks.builtIn', { name: builtIn.name })}</span>
                    : isAdded(s) ? <span className="text-xs as-text-muted">{t('fa.stocks.added')}</span>
                    : <button type="button" className={BUTTON} onClick={() => add(s)} aria-label={t('fa.stocks.addOne', { symbol: s.symbol })}>{t('fa.stocks.add')}</button>}
                </li>
              );
            })}
          </ul>
          {matches.length === 0 ? <p className="text-xs as-text-muted">{t('fa.stocks.none')}</p> : null}
          {matches.length > SHOWN ? <p className="text-xs as-text-muted">{t('fa.stocks.more', { count: matches.length - SHOWN })}</p> : null}
        </div>
      ) : null}
      {added.length ? (
        <div className="space-y-1">
          <h4 className="text-xs as-text-muted">{t('fa.stocks.yours', { count: added.length })}</h4>
          <ul className="flex flex-wrap gap-2 text-sm">
            {added.map((s) => (
              <li key={s.symbol} className="flex items-center gap-1 rounded-md border as-border-hair pl-2">
                <span>{s.symbol}</span>
                <button type="button" className="min-h-[40px] min-w-[40px] rounded-md px-2 as-hover-inset" onClick={() => remove(s.symbol)} aria-label={t('fa.stocks.removeOne', { symbol: s.symbol })}>×</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function AddRecord({ onAdd, instruments, own }: { onAdd: (r: ChartRecord) => void; instruments: readonly { id: string; name: string }[]; own: readonly ChartRecord[] }): JSX.Element {
  const { t } = useTranslator();
  const [instrumentId, setInstrumentId] = useState('reliance');
  const [kind, setKind] = useState<ChartKind>('listing');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [certainty, setCertainty] = useState<TimeCertainty>('date-only');
  const [place, setPlace] = useState('Mumbai, Maharashtra, India');
  const [lat, setLat] = useState('18.9388');
  const [lon, setLon] = useState('72.8354');
  const [zone, setZone] = useState('Asia/Kolkata');
  const [source, setSource] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  // A warning the reader has seen for exactly this record: a second press adds it (0.95).
  const [warned, setWarned] = useState<string | null>(null);
  const submit = (anyway = false): void => {
    const fields = {
      instrumentId, kind, date, ...(time ? { time } : {}), timeCertainty: certainty,
      // An empty box is no coordinate, not 0° (which would put the chart in the Gulf of Guinea).
      place: { label: place, latitude: lat.trim() === '' ? Number.NaN : Number(lat), longitude: lon.trim() === '' ? Number.NaN : Number(lon) }, timeZone: zone, source,
    };
    /*
     * The id was instrument, kind and date alone, so a second record of the
     * same day (another candidate time, another source) silently replaced the
     * first (0.95). It is now unique; only an identical record is refused.
     */
    const r: ChartRecord = { id: `own-${instrumentId}-${kind}-${date}-${time || 'day'}-${Date.now().toString(36)}`, ...fields };
    const same = (o: ChartRecord): boolean => JSON.stringify({ ...o, id: '' }) === JSON.stringify({ ...r, id: '' });
    const p = validateRecord(r);
    let zoneOk = true;
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { zoneOk = false; }
    const all = [...p, ...(zoneOk ? [] : ['BAD_ZONE']), ...(own.some(same) ? ['DUPLICATE'] : [])];
    const key = JSON.stringify(fields);
    const warnings = all.length === 0 ? recordWarnings(r) : [];
    if (all.length === 0 && warnings.length && !(anyway && warned === key)) { setProblems(warnings); setWarned(key); return; }
    setProblems(all); setWarned(null);
    if (all.length === 0) onAdd(r);
  };
  const L = (label: string, child: JSX.Element): JSX.Element => <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{label}</span>{child}</label>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        {L(t('fa.instrument'), <select className={`${FIELD} max-w-full`} value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>{instruments.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>)}
        {L(t('fa.charts.kind'), <select className={FIELD} value={kind} onChange={(e) => setKind(e.target.value as ChartKind)}>{KINDS.map((k) => <option key={k} value={k}>{t(`fa.kind.${k}` as MessageKey)}</option>)}</select>)}
        {L(t('fa.date'), <input type="date" className={FIELD} value={date} onChange={(e) => setDate(e.target.value)} />)}
        {L(t('fa.charts.certainty'), <select className={FIELD} value={certainty} onChange={(e) => { setCertainty(e.target.value as TimeCertainty); if (e.target.value === 'date-only') setTime(''); }}>
          {(['date-only', 'recorded', 'provisional'] as const).map((c) => <option key={c} value={c}>{t(`fa.certainty.${c}` as MessageKey)}</option>)}</select>)}
        {certainty !== 'date-only' ? L(t('fa.time'), <input type="time" className={FIELD} value={time} onChange={(e) => setTime(e.target.value)} />) : null}
        {L(t('fa.vedha.zone'), <input className={`${FIELD} w-40`} value={zone} onChange={(e) => setZone(e.target.value)} />)}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {L(t('fa.charts.place'), <input className={`${FIELD} w-64`} value={place} onChange={(e) => setPlace(e.target.value)} />)}
        {L(t('fa.charts.lat'), <input inputMode="decimal" className={`${FIELD} w-28`} value={lat} onChange={(e) => setLat(e.target.value)} />)}
        {L(t('fa.charts.lon'), <input inputMode="decimal" className={`${FIELD} w-28`} value={lon} onChange={(e) => setLon(e.target.value)} />)}
        {L(t('fa.charts.source'), <input className={`${FIELD} w-80`} value={source} onChange={(e) => setSource(e.target.value)} placeholder={t('fa.charts.sourceHint')} />)}
        <button type="button" className={BUTTON} onClick={() => submit()}>{t('fa.charts.addButton')}</button>
      </div>
      {problems.length ? <ul role="alert" className="text-xs text-red-700 dark:text-red-400">{problems.map((p) => <li key={p}>{t(`fa.record.${p}` as MessageKey)}</li>)}</ul> : null}
      {warned ? <button type="button" className={BUTTON} onClick={() => submit(true)} data-part="record-add-anyway">{t('fa.record.addAnyway')}</button> : null}
    </div>
  );
}
