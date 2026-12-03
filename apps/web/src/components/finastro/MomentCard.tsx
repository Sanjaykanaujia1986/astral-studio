/**
 * The calculation moment, at the top of Gann Lab and Financial astrology:
 * date, time, place, mean or true Rāhu, zodiac and houses, and the sky they
 * give. Both pages edit the same store, so a change here changes both (0.50).
 */
import { useEffect, useId, useMemo, useState, type JSX } from 'react';
import type { CityRecord } from '@astro/locations';
import type { NatalChart } from '@astro/engine';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { getProvider } from '../../lib/engine.js';
import { momentChart, useMoment, validDate, validTime, type CalcMoment } from '../../state/moment.js';
import { LocationSearch } from '../LocationSearch.js';
import { useJy } from '../vedic/shared.js';
import { CalcSettingsFields, FIELD, BUTTON, TH, TD, CARD } from './shared.js';

/** The chart of the moment; null while it is being worked out, so a stale sky is never shown under a new date. */
export function useMomentChart(): { readonly chart: NatalChart | null; readonly failed: boolean; readonly moment: CalcMoment } {
  const moment = useMoment((s) => s.moment);
  const [state, setState] = useState<{ readonly moment: CalcMoment; readonly chart: NatalChart | null } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      let chart: NatalChart | null = null;
      try { chart = momentChart(await getProvider(), moment); } catch (cause) { console.error('calculation moment failed', cause); }
      if (live) setState({ moment, chart });
    })();
    return () => { live = false; };
  }, [moment]);
  const current = state?.moment === moment ? state : null;
  return { chart: current?.chart ?? null, failed: current !== null && current.chart === null, moment };
}

const SPAN = 40 / 3;

export function MomentCard({ chart, failed, moment }: ReturnType<typeof useMomentChart>): JSX.Element {
  const { t, n, d } = useTranslator();
  const { nak, signDms } = useJy();
  const { update, setNow } = useMoment.getState();
  const id = useId();
  const [date, setDate] = useState(moment.date);
  const [time, setTime] = useState(moment.time);
  const [changing, setChanging] = useState(false);
  // The boxes keep what is typed; a change from outside (Now, a reopened study) shows here.
  useEffect(() => { setDate(moment.date); }, [moment.date]);
  useEffect(() => { setTime(moment.time); }, [moment.time]);
  const invalid = !validDate(date) || !validTime(time);

  const city = useMemo(() => ({
    name: moment.place.label, label: moment.place.label, latitude: moment.place.latitude, longitude: moment.place.longitude,
    timezone: moment.place.timezone, countryCode: '', countryName: '', population: 0,
  } satisfies CityRecord), [moment.place]);

  const sidereal = moment.settings.zodiac.kind === 'sidereal';
  const rows = useMemo(() => {
    if (!chart) return [];
    const star = (lon: number): string => (sidereal ? `${nak(Math.floor((lon % 360) / SPAN))} ${Math.floor(((lon % 360) % SPAN) / (SPAN / 4)) + 1}` : '—');
    return [
      ...chart.bodies.map((b) => ({ key: b.position.body, name: t(`body.${b.position.body}` as MessageKey), lon: b.position.longitude, star: star(b.position.longitude), retro: b.position.retrograde })),
      ...(chart.houses ? [
        { key: 'asc', name: t('fa.moment.ascendant'), lon: chart.houses.ascendant, star: star(chart.houses.ascendant), retro: false },
        { key: 'mc', name: t('fa.moment.midheaven'), lon: chart.houses.midheaven, star: star(chart.houses.midheaven), retro: false },
      ] : []),
    ];
  }, [chart, sidereal, nak, t]);

  return (
    <section className={CARD} aria-labelledby={`${id}-h`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`${id}-h`} className="font-semibold">{t('fa.moment.heading')}</h2>
        <button type="button" className={`${BUTTON} ml-auto`} onClick={setNow}>{t('fa.moment.now')}</button>
      </div>
      <p className="max-w-prose text-xs leading-relaxed as-text-muted">{t('fa.moment.note')}</p>
      {/* 0.62: one row of six fields on a wide screen, each the same height with the same small label;
          the sky settings wrap together as a group when the row is too narrow. */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.date')}</span>
          <input type="date" className={FIELD} value={date} aria-invalid={!validDate(date)} onChange={(e) => { setDate(e.target.value); if (validDate(e.target.value)) update({ date: e.target.value }); }} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="text-xs as-text-muted">{t('fa.moment.time', { zone: moment.place.timezone })}</span>
          <input type="time" className={FIELD} value={time} aria-invalid={!validTime(time)} onChange={(e) => { setTime(e.target.value); if (validTime(e.target.value)) update({ time: e.target.value }); }} /></label>
        <div className="min-w-0 basis-full sm:basis-64 sm:flex-1">
          <LocationSearch dense label={t('fa.moment.location')} value={changing ? null : city}
            onChange={(c) => {
              if (!c) { setChanging(true); return; }
              update({ place: { label: c.label, latitude: c.latitude, longitude: c.longitude, timezone: c.timezone } });
              setChanging(false);
            }} />
          {changing ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs as-text-muted">
              {t('fa.moment.stillUsing', { place: moment.place.label })}
              <button type="button" className="min-h-[40px] px-2 underline" onClick={() => setChanging(false)}>{t('fa.moment.keep')}</button>
            </p>
          ) : null}
        </div>
        <CalcSettingsFields value={moment.settings} onChange={(settings) => update({ settings })} />
      </div>
      {invalid ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.moment.invalid', { date: moment.date, time: moment.time })}</p> : null}
      {failed ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('fa.moment.failed')}</p> : null}
      {chart && chart.timeAmbiguity !== 'unique' ? <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{t(chart.timeAmbiguity === 'ambiguous' ? 'fa.moment.ambiguous' : 'fa.moment.nonexistent')}</p> : null}
      <p role="status" className="text-xs tabular-nums as-text-muted">
        {chart ? t('fa.moment.used', {
          date: d(`${moment.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }), time: moment.time, place: moment.place.label,
          utc: chart.utcIso.slice(0, 16).replace('T', ' '), node: t(`nodeType.${moment.settings.nodeType}`),
        }) : failed ? '' : t('fa.status.running')}
      </p>
      {chart ? (
        <details className="text-sm">
          <summary className="min-h-[40px] cursor-pointer py-2">{t('fa.moment.positions')}</summary>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr>
                <th className={TH}>{t('gann.column.body')}</th><th className={TH}>{t('fa.moment.position')}</th>
                <th className={TH}>{t('gann.column.longitude')}</th><th className={TH}>{t('fa.moment.star')}</th>
              </tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.key} className="border-t as-border-hair">
                  <th scope="row" className={`${TD} text-left font-normal`}>{r.name}{r.retro ? ' ℞' : ''}</th>
                  <td className={TD}>{signDms(r.lon)}</td>
                  <td className={TD}>{n(r.lon, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}°</td>
                  <td className={TD}>{r.star}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="mt-2 text-xs as-text-muted">{t('fa.moment.geocentric')}</p>
        </details>
      ) : null}
    </section>
  );
}
