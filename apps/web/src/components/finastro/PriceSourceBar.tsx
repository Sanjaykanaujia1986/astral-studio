/**
 * Prices from Yahoo or INDmoney (0.73): a switch, and the reader's INDstocks
 * access token when INDmoney is chosen. Above every Financial astrology tab,
 * as every tab's prices come through the same route.
 *
 * The token box is a password field outside any form, cleared once the token
 * is saved; the saved token is never put back on screen. What happened to the
 * last request (INDmoney refused the token, a symbol it does not carry) is
 * said in words beside the switch.
 *
 * 0.76: also the one Fetch all market data button for Financial astrology and
 * Gann Lab (the tabs' own fetch and refresh buttons are gone), shown on both.
 */
import { useId, useState, type JSX } from 'react';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { usePriceSource } from '../../state/priceSource.js';
import { useFetchAll } from '../../state/fetchAll.js';
import { BUTTON, FIELD } from './shared.js';

export function PriceSourceBar(): JSX.Element {
  const { t } = useTranslator();
  const uid = useId();
  const { source, savedAt, check, fallback, setSource, saveToken, removeToken } = usePriceSource();
  const all = useFetchAll();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const ind = source === 'indmoney';
  const showBox = ind && (savedAt === null || editing || fallback === 'TOKEN_REFUSED');
  const at = savedAt === null ? '' : new Date(savedAt).toLocaleTimeString(undefined, { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });

  const save = async (): Promise<void> => {
    const result = await saveToken(draft);
    if (result === 'ok') { setDraft(''); setEditing(false); }
  };

  const doneAt = all.finishedAt === null ? '' : new Date(all.finishedAt).toLocaleTimeString(undefined, { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });

  return (
    <section aria-labelledby={`${uid}h`} className="rounded-lg border as-border-hair p-3 text-sm space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* Secondary (0.102): each tab's own fetch is the main action there; this one refreshes everything at once. */}
        <button type="button" className={`${BUTTON} min-h-[44px] cursor-pointer`} disabled={all.running} aria-busy={all.running}
          aria-describedby={`${uid}all`} onClick={() => void all.run()}>
          {t('fa.all.fetch')}
        </button>
        <p role="status" className="text-xs as-text-muted tabular-nums">
          {all.running ? t('fa.all.fetching', { done: all.done, total: all.total })
            : all.finishedAt !== null ? t('fa.all.done', { time: doneAt, count: all.total - all.failed.length }) : ''}
        </p>
        {!all.running && all.failed.length > 0 ? (
          <p role="alert" className="text-xs" style={{ color: 'var(--as-warning-ink)' }}>
            {t('fa.all.failed', { count: all.failed.length, names: all.failed.join(', ') })}
          </p>
        ) : null}
      </div>
      <p id={`${uid}all`} className="max-w-prose text-xs as-text-muted">{t('fa.all.hint')}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id={`${uid}h`} className="text-sm font-semibold">{t('fa.src.label')}</h2>
        <div className="inline-flex items-center gap-2">
          <span className={ind ? 'as-text-muted' : 'font-medium'} aria-hidden="true">{t('fa.src.yahoo')}</span>
          {/* One switch, both ends named: off is Yahoo, on is INDmoney. */}
          <button type="button" role="switch" aria-checked={ind} aria-label={t('fa.src.switch')} onClick={() => setSource(ind ? 'yahoo' : 'indmoney')}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full">
            <span aria-hidden="true" className="relative inline-block h-6 w-11 shrink-0 rounded-full border transition-colors duration-150"
              style={{ background: ind ? 'var(--as-accent)' : 'var(--as-raised)', borderColor: ind ? 'var(--as-accent)' : 'var(--as-border-strong)' }}>
              <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full shadow transition-[left] duration-150"
                style={{ left: ind ? 'calc(100% - 20px)' : '2px', background: ind ? 'var(--as-surface)' : 'var(--as-ink-muted)' }} />
            </span>
          </button>
          <span className={ind ? 'font-medium' : 'as-text-muted'} aria-hidden="true">{t('fa.src.indmoney')}</span>
        </div>
        <p className="as-text-muted" aria-live="polite">
          {!ind ? t('fa.src.yahooNote')
            : savedAt === null ? t('fa.src.noToken')
              : t('fa.src.tokenSaved', { time: at })}
        </p>
        {ind && savedAt !== null && !showBox ? (
          <span className="inline-flex gap-2">
            <button type="button" className={`${BUTTON} text-xs`} onClick={() => setEditing(true)}>{t('fa.src.change')}</button>
            <button type="button" className={`${BUTTON} text-xs`} onClick={removeToken}>{t('fa.src.remove')}</button>
          </span>
        ) : null}
      </div>

      {ind && fallback ? (
        <p role="status" className="text-xs" style={{ color: fallback === 'NOT_ON_INDMONEY' ? undefined : 'var(--as-warning-ink)' }}>
          {t(`fa.src.fb.${fallback}` as MessageKey)}
        </p>
      ) : null}

      {showBox ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[16rem] flex-1 flex-col gap-1">
              <span className="text-xs as-text-muted">{t('fa.src.tokenLabel')}</span>
              <input type="password" autoComplete="off" spellCheck={false} autoCapitalize="off" value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && draft && check !== 'checking') void save(); }}
                className={`${FIELD} font-mono`} aria-describedby={`${uid}p`} />
            </label>
            <button type="button" className={BUTTON} disabled={!draft || check === 'checking'} onClick={() => void save()}>{t('fa.src.save')}</button>
            {editing ? <button type="button" className={BUTTON} onClick={() => { setEditing(false); setDraft(''); }}>{t('fa.src.cancel')}</button> : null}
            {savedAt !== null ? <button type="button" className={BUTTON} onClick={removeToken}>{t('fa.src.remove')}</button> : null}
          </div>
          {check === 'checking' ? <p role="status" className="text-xs as-text-muted">{t('fa.src.checking')}</p> : null}
          {check === 'refused' || check === 'unreachable' || check === 'malformed'
            ? <p role="alert" className="text-xs" style={{ color: 'var(--as-danger-ink)' }}>{t(`fa.src.${check}` as MessageKey)}</p> : null}
          <p id={`${uid}p`} className="max-w-prose text-xs as-text-muted">{t('fa.src.where')} {t('fa.src.privacy')}</p>
        </div>
      ) : null}
      {ind && !showBox && check === 'ok' ? <p role="status" className="text-xs as-text-muted">{t('fa.src.ok')} {t('fa.src.reach')}</p> : null}
    </section>
  );
}
