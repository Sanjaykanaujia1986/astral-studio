/**
 * Pick the second person of a comparison from charts already on file (0.102):
 * the admin's saved charts and their clients' registered details. Retyping a
 * birth that is already saved was the only way before, and every retype is a
 * chance to get a digit wrong.
 *
 * Only for admins: a customer has neither saved charts nor clients. The list
 * loads when the page opens; if it cannot be read the picker simply is not
 * shown and the form below still works.
 */
import { useEffect, useId, useState, type JSX } from 'react';
import type { BirthData } from '@astro/engine';
import { useTranslator } from '@astro/i18n';
import { listCharts } from '../lib/cloud.js';
import { accountApi } from '../lib/account.js';
import { useSession } from '../state/session.js';

interface Choice {
  readonly id: string;
  readonly name: string;
  readonly birth: BirthData;
  readonly group: 'saved' | 'client';
}

export function PartnerPicker({ onPick, busy = false }: {
  readonly onPick: (birth: BirthData) => void;
  readonly busy?: boolean;
}): JSX.Element | null {
  const { t } = useTranslator();
  const admin = useSession((s) => s.user?.role === 'admin');
  const [choices, setChoices] = useState<readonly Choice[] | null>(null);
  const [picked, setPicked] = useState('');
  const id = useId();

  useEffect(() => {
    if (!admin) return;
    let live = true;
    void Promise.allSettled([listCharts(), accountApi.admin.users()]).then(([saved, users]) => {
      if (!live) return;
      const out: Choice[] = [];
      if (saved.status === 'fulfilled') {
        for (const c of saved.value) out.push({ id: `saved:${c.id}`, name: c.name, birth: c.birth, group: 'saved' });
      }
      if (users.status === 'fulfilled') {
        for (const u of users.value) {
          if (u.role === 'customer' && u.birth) out.push({ id: `client:${u.id}`, name: u.name, birth: u.birth, group: 'client' });
        }
      }
      setChoices(out);
    });
    return () => { live = false; };
  }, [admin]);

  if (!admin || !choices || choices.length === 0) return null;
  const saved = choices.filter((c) => c.group === 'saved');
  const clients = choices.filter((c) => c.group === 'client');

  return (
    <div className="mb-4 flex flex-wrap items-end gap-2" data-part="partner-picker">
      <label htmlFor={id} className="min-w-0 flex-1 text-sm">
        <span className="block font-medium as-text">{t('partner.pick')}</span>
        <select id={id} value={picked} onChange={(e) => setPicked(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded-md border as-border-strong px-3 py-2 text-sm">
          <option value="">{t('partner.pick.none')}</option>
          {saved.length > 0 ? (
            <optgroup label={t('partner.group.saved')}>
              {saved.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ) : null}
          {clients.length > 0 ? (
            <optgroup label={t('partner.group.clients')}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ) : null}
        </select>
      </label>
      <button type="button" disabled={!picked || busy} data-part="partner-compare"
        onClick={() => { const c = choices.find((x) => x.id === picked); if (c) onPick({ ...c.birth, name: c.name }); }}
        className="min-h-[44px] rounded-md as-solid px-4 text-sm font-medium">
        {t('partner.compare')}
      </button>
      <p className="as-fineprint w-full">{t('partner.orEnter')}</p>
    </div>
  );
}
