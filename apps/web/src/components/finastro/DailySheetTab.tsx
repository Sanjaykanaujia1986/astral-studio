/**
 * Financial Astrology → Market diary (0.57).
 *
 * A day-by-day sheet in the shape of the handwritten market diary it copies:
 * the sky at a chosen clock time as a North Indian chart, the pañcāṅga at
 * sunrise with the times its limbs change, every exact aspect and declination
 * parallel of the day, and SENSEX and NIFTY 50 at the close and at a chosen
 * time, each against the previous close.
 *
 * The rules (which aspects, which bodies, which day) are written down in
 * `marketDay` (packages/vedic/src/marketDay.ts) and were checked against the
 * diary's own entries. Nothing here reads an aspect as a signal: the prices
 * sit beside the sky and the reader draws the conclusions.
 */
import { useEffect, useMemo, useState, type JSX } from 'react';
import type { Body } from '@astro/engine';
import { instrumentById } from '@astro/research';
import { marketDay, ASPECT_DEGREES, TITHI_NAMES, YOGA_NAMES, SEVEN, type MarketDay, type DayEvent, type VedicChart } from '@astro/vedic';
import { VedicChartFigure } from '@astro/ui';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { useChartTheme } from '../../lib/chart-theme.js';
import { useInstrumentData } from '../../state/instrumentData.js';
import { useIntraday, priceAt, type IntradayBars } from '../../state/intraday.js';
import { momentJdOn, useMoment, validTime } from '../../state/moment.js';
import type { Sheet } from '../../lib/exporter.js';
import { useJy } from '../vedic/shared.js';
import { DatasetCard, ExportBar, FIELD, BUTTON, TD, TH, CARD, daysBefore } from './shared.js';

/** The two indices the diary keeps. */
const INDEX_IDS = ['sensex', 'nifty50'] as const;
/** Days per run; a longer range is cut and the cut is said. */
const MAX_DAYS = 31;
/** NSE's regular session, on the exchange's clock. */
const SESSION = { open: 9 * 60 + 15, close: 15 * 60 + 30 };
const OUTER = ['uranus', 'neptune', 'pluto'] as const;
/** The figure draws `placements`; it reads nothing else from a chart then, but the prop is required. */
const NO_CHART = { placements: [], vargas: {} } as unknown as VedicChart;

interface DayView {
  readonly date: string;
  readonly midnightJd: number;
  readonly sheet: MarketDay;
  readonly lagna: number;
  readonly bodies: readonly { readonly body: string; readonly signIndex: number; readonly retrograde: boolean }[];
}

const addDays = (date: string, k: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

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

  const [from, setFrom] = useState(() => daysBefore(moment.date, 6));
  const [to, setTo] = useState(moment.date);
  const [chartTime, setChartTime] = useState('15:15');
  const [priceTime, setPriceTime] = useState('15:15');
  const [weekends, setWeekends] = useState(false);
  const [days, setDays] = useState<readonly DayView[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);

  // The diary is sidereal: a tropical calculation moment is read in Lahiri, and the page says so.
  const tropical = moment.settings.zodiac.kind === 'tropical';
  const zodiac = tropical ? { kind: 'sidereal' as const, ayanamsha: 'lahiri' as const } : moment.settings.zodiac;
  const place = moment.place;

  const dates = useMemo(() => {
    const out: string[] = [];
    if (!(from <= to)) return { list: out, cut: false };
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (!weekends && (weekday(date) === 0 || weekday(date) === 6)) continue;
      out.push(date);
      if (out.length > MAX_DAYS) break;
    }
    return { list: out.slice(0, MAX_DAYS), cut: out.length > MAX_DAYS };
  }, [from, to, weekends]);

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
          const midnightJd = momentJdOn({ time: '00:00', place }, date);
          const nextMidnight = momentJdOn({ time: '00:00', place }, addDays(date, 1));
          const [year, month] = date.split('-').map(Number);
          const sheet = marketDay(provider, {
            fromJd: midnightJd, toJd: nextMidnight, place, zodiac, nodeType: moment.settings.nodeType, civil: { year: year!, month: month! },
          });
          const chartJd = momentJdOn({ time: chartTime, place }, date);
          const lagna = Math.floor(provider.houses(chartJd, place.latitude, place.longitude, 'wholeSign', { zodiac }).ascendant / 30) % 12;
          const sign = (body: Body): { signIndex: number; retrograde: boolean } => {
            const p = provider.calc(chartJd, body, { zodiac });
            return { signIndex: Math.floor((((p.longitude % 360) + 360) % 360) / 30), retrograde: p.retrograde };
          };
          const node = sign(moment.settings.nodeType === 'true' ? 'trueNode' : 'meanNode');
          const bodies = [
            ...SEVEN.map((b) => ({ body: b as string, ...sign(b), ...(b === 'sun' || b === 'moon' ? { retrograde: false } : {}) })),
            { body: 'rahu', signIndex: node.signIndex, retrograde: false },
            { body: 'ketu', signIndex: (node.signIndex + 6) % 12, retrograde: false },
            ...OUTER.map((b) => ({ body: b as string, ...sign(b) })),
          ];
          out.push({ date, midnightJd, sheet, lagna, bodies });
        }
        if (live) { setDays(out); setProgress(null); }
      } catch (cause) {
        console.error('market diary failed', cause);
        if (live) { setFailed(true); setDays([]); setProgress(null); }
      }
    })();
    return () => { live = false; };
  }, [dates, chartTime, place, zodiac.kind, (zodiac as { ayanamsha?: string }).ayanamsha, moment.settings.nodeType]);

  /** A body by the name the diary would use. */
  const bodyName = (id: string): string => (id === 'meanNode' || id === 'trueNode' ? gn('rahu')
    : (SEVEN as readonly string[]).includes(id) ? gn(id) : t(`body.${id}` as MessageKey));
  const eventText = (e: DayEvent): { main: string; kind: string } => {
    if (e.kind === 'parallel' || e.kind === 'contraParallel') {
      return { main: `${bodyName(e.a)} ${e.kind === 'parallel' ? '∥' : '#'} ${bodyName(e.b)}`, kind: t(`fa.day.${e.kind}` as MessageKey) };
    }
    return { main: `${bodyName(e.a)} ${n(ASPECT_DEGREES[e.kind])}° ${bodyName(e.b)}`, kind: t(`aspect.${e.kind}` as MessageKey) };
  };

  /** Close, previous close and the price at the chosen time, for one index on one day. */
  const prices = (id: (typeof INDEX_IDS)[number], date: string) => {
    const bars = datasets[id]?.series.bars ?? [];
    const i = bars.findIndex((b) => b.date === date);
    const symbol = instrumentById(id)!.symbol;
    const five: IntradayBars | undefined = intraday.bars[symbol];
    let prevClose = i > 0 ? bars[i - 1]!.close : undefined;
    if (prevClose === undefined && five) {
      // Without the daily series, the previous session's last five-minute close.
      const before = [...five.keys()].filter((k) => k < `${date} 00:00`).sort().pop();
      prevClose = before ? five.get(before)!.close : undefined;
    }
    const at = five && validTime(priceTime) ? priceAt(five, date, priceTime) : null;
    return { loaded: bars.length > 0, close: i >= 0 ? bars[i]!.close : undefined, prevClose, at, five };
  };
  const signed = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n(Math.abs(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const price = (v: number): string => n(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const sheets: readonly Sheet[] = useMemo(() => (days ?? []).length === 0 ? [] : [{
    name: t('fa.day.sheetName'),
    columns: [
      { key: 'date', label: t('fa.day.date'), layer: 'input' },
      { key: 'time', label: t('fa.day.time'), layer: 'measurement' },
      { key: 'event', label: t('fa.day.event'), layer: 'measurement' },
      { key: 'kind', label: t('fa.day.kind'), layer: 'measurement' },
      { key: 'nifty', label: `NIFTY 50 · ${t('fa.day.then')}`, layer: 'outcome' },
      { key: 'sensex', label: `SENSEX · ${t('fa.day.then')}`, layer: 'outcome' },
    ],
    rows: (days ?? []).flatMap((day) => day.sheet.events.map((e) => {
      const time = clockAfter(e.jd, day.midnightJd);
      const text = eventText(e);
      const nf = intraday.bars['^NSEI']; const sx = intraday.bars['^BSESN'];
      return {
        date: day.date, time, event: text.main, kind: text.kind,
        nifty: nf ? priceAt(nf, day.date, time) : null, sensex: sx ? priceAt(sx, day.date, time) : null,
      };
    })),
  }], [days, intraday.bars, t]);

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby="day-about">
        <h3 id="day-about" className="font-semibold">{t('fa.tab.daily')}</h3>
        <p className="text-sm">{t('fa.day.intro')}</p>
        <p className="text-xs as-text-muted">{t('fa.day.rules')}</p>
        {tropical ? <p role="status" className="text-xs as-text-muted">{t('fa.day.tropicalNote')}</p> : null}
      </section>

      <section className={CARD} aria-labelledby="day-prices">
        <h3 id="day-prices" className="font-semibold">{t('fa.day.prices')}</h3>
        <div className="grid gap-2 md:grid-cols-2">{INDEX_IDS.map((id) => <DatasetCard key={id} instrumentId={id} compact />)}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BUTTON} disabled={intraday.busy}
            onClick={() => void intraday.fetch(INDEX_IDS.map((id) => instrumentById(id)!.symbol))}>
            {intraday.busy ? t('fa.day.fetchingIntraday') : t('fa.day.fetchIntraday')}
          </button>
          <span className="text-xs as-text-muted">{t('fa.day.intradayNote')}</span>
        </div>
        {Object.entries(intraday.errors).map(([symbol, code]) => (
          <p key={symbol} role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.day.intradayFailed', { symbol, code })}</p>
        ))}
      </section>

      <section className={CARD} aria-labelledby="day-settings">
        <h3 id="day-settings" className="sr-only">{t('fa.settings')}</h3>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.from')}</span>
            <input type="date" className={FIELD} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.to')}</span>
            <input type="date" className={FIELD} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.chartTime')}</span>
            <input type="time" className={FIELD} value={chartTime} onChange={(e) => validTime(e.target.value) && setChartTime(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs as-text-muted">{t('fa.day.priceTime')}</span>
            <input type="time" className={FIELD} value={priceTime} onChange={(e) => validTime(e.target.value) && setPriceTime(e.target.value)} /></label>
          <label className="flex min-h-[40px] items-center gap-2"><input type="checkbox" checked={weekends} onChange={(e) => setWeekends(e.target.checked)} />{t('fa.day.weekends')}</label>
        </div>
        <p className="text-xs as-text-muted">{t('fa.day.placeNote', { place: place.label })} {t('fa.day.after24')}</p>
        {from > to ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t('fa.day.badRange')}</p> : null}
        {dates.cut ? <p role="status" className="text-sm">{t('fa.day.cut', { n: n(MAX_DAYS) })}</p> : null}
        <ExportBar baseName={`market-diary-${from}-${to}`} sheets={sheets} title={t('fa.tab.daily')} sections={[]} disabled={!days || days.length === 0} />
      </section>

      {failed ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{t('fa.day.failed')}</p> : null}
      {days === null ? <p role="status" className="text-sm as-text-muted">{progress ? t('fa.day.computing', { done: n(progress.done), total: n(progress.total) }) : t('fa.status.running')}</p> : null}

      {(days ?? []).map((day) => {
        const s = day.sheet;
        const paksha = s.tithi.index < 15 ? 'shukla' : 'krishna';
        const tithiName = (i: number): string => (i === 29 ? t('tithi.amavasya') : t(`tithi.${TITHI_NAMES[i % 15]!}` as MessageKey));
        const limbLine = (name: string, next: number | undefined, at: number | undefined, nextName: (i: number) => string): string =>
          (next === undefined || at === undefined ? name : t('fa.day.until', { name, time: clockAfter(at, day.midnightJd), next: nextName(next) }));
        const rows = INDEX_IDS.map((id) => ({ id, ...prices(id, day.date) }));
        const anyDaily = rows.some((r) => r.loaded);
        const noSession = anyDaily && rows.every((r) => r.loaded && r.close === undefined);
        return (
          <section key={day.date} className={CARD} aria-label={d(`${day.date}T00:00:00Z`, { dateStyle: 'full', timeZone: 'UTC' })}>
            <h3 className="font-semibold">{d(`${day.date}T00:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>
            <div className="grid gap-4 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
              <figure className="space-y-1">
                <VedicChartFigure chart={NO_CHART} style="north" size={280} theme={chartTheme} tinted className="w-full max-w-[280px]"
                  label={t('fa.day.chartAt', { time: chartTime })}
                  placements={{ lagnaSignIndex: day.lagna, bodies: day.bodies }} />
                <figcaption className="text-xs as-text-muted">{t('fa.day.chartAt', { time: chartTime })} · {t('fa.day.lagna')}: {rn(day.lagna)}</figcaption>
              </figure>

              <div className="space-y-3 text-sm">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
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

                <div>
                  <h4 className="text-xs font-medium as-text-muted">{t('fa.day.prices')}</h4>
                  {!anyDaily && !rows.some((r) => r.five) ? <p className="text-xs as-text-muted">{t('fa.day.noData')}</p>
                    : noSession ? <p className="text-xs">{t('fa.day.noSession')}</p> : (
                      <table className="text-sm">
                        <thead><tr><th className={TH} /><th className={TH}>{t('fa.day.close')}</th><th className={TH}>{t('fa.day.at', { time: priceTime })}</th></tr></thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr key={r.id}>
                              <th scope="row" className={`${TD} text-left font-normal`}>{instrumentById(r.id)!.name.replace('S&P BSE ', '')}</th>
                              <td className={TD}>{r.close === undefined ? '—' : price(r.close)}
                                {r.close !== undefined && r.prevClose !== undefined ? <span className="block text-xs as-text-muted">{signed(r.close - r.prevClose)}</span> : null}</td>
                              <td className={TD}>{r.at === null ? '—' : price(r.at)}
                                {r.at !== null && r.prevClose !== undefined ? <span className="block text-xs as-text-muted">{signed(r.at - r.prevClose)}</span> : null}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                </div>
              </div>

              <div className="overflow-x-auto md:col-span-2">
                <table className="w-full text-sm">
                  <caption className="text-left text-xs font-medium as-text-muted">{t('fa.day.events')}</caption>
                  <thead><tr><th className={TH}>{t('fa.day.time')}</th><th className={TH}>{t('fa.day.event')}</th><th className={TH}>NIFTY · {t('fa.day.then')}</th></tr></thead>
                  <tbody>
                    {s.events.length === 0 ? <tr><td className={TD} colSpan={3}>{t('fa.day.noEvents')}</td></tr> : s.events.map((e) => {
                      const time = clockAfter(e.jd, day.midnightJd);
                      const [h, m] = time.split(':').map(Number);
                      const inSession = h! * 60 + m! >= SESSION.open && h! * 60 + m! <= SESSION.close;
                      const nf = intraday.bars['^NSEI'];
                      const then = nf && inSession ? priceAt(nf, day.date, time) : null;
                      const prev = rows.find((r) => r.id === 'nifty50')?.prevClose;
                      const text = eventText(e);
                      return (
                        <tr key={`${e.jd}-${e.a}-${e.b}-${e.kind}`} className={inSession ? 'font-semibold' : undefined}>
                          <td className={TD}>{time}</td>
                          <td className="px-2 py-1.5 align-top">{text.main} <span className="text-xs font-normal as-text-muted">· {text.kind}</span></td>
                          <td className={TD}>{then === null ? '' : <>{price(then)}{prev !== undefined ? <span className="block text-xs font-normal as-text-muted">{signed(then - prev)}</span> : null}</>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="text-xs as-text-muted">{t('fa.day.boldNote')}</p>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
