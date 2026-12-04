/**
 * Financial Astrology: the signal study that was here before, Venus
 * combustion, the daily Sarvatobhadra vedha, and instruments with their
 * charts. The tab is in the URL (?tab=venus) so a study can be linked to.
 * The disclosure stays above every tab, and so does the calculation moment
 * every tab calculates from (0.50).
 */
import { lazy, Suspense, useState, type JSX } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslator, type MessageKey } from '@astro/i18n';
import { MomentCard, useMomentChart } from './MomentCard.js';
import { PriceSourceBar } from './PriceSourceBar.js';

const ResearchPanel = lazy(() => import('../ResearchPanel.js').then((m) => ({ default: m.ResearchPanel })));
const VenusCombustionTab = lazy(() => import('./VenusCombustionTab.js').then((m) => ({ default: m.VenusCombustionTab })));
const VedhaTab = lazy(() => import('./VedhaTab.js').then((m) => ({ default: m.VedhaTab })));
const DailySheetTab = lazy(() => import('./DailySheetTab.js').then((m) => ({ default: m.DailySheetTab })));
const ChartTab = lazy(() => import('./ChartTab.js').then((m) => ({ default: m.ChartTab })));
const PlanetPathsTab = lazy(() => import('./PlanetPathsTab.js').then((m) => ({ default: m.PlanetPathsTab })));
const InstrumentsTab = lazy(() => import('./InstrumentsTab.js').then((m) => ({ default: m.InstrumentsTab })));

const TABS = ['signals', 'venus', 'vedha', 'daily', 'chart', 'planets', 'instruments'] as const;
type Tab = (typeof TABS)[number];

export function FinancialAstrologyPanel(): JSX.Element {
  const { t } = useTranslator();
  const at = useMomentChart();
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('tab');
  const [tab, setTab] = useState<Tab>(TABS.includes(fromUrl as Tab) ? (fromUrl as Tab) : 'signals');
  // 0.63: a tab once opened stays mounted (hidden when another is chosen), so what was entered and worked out in it is still there.
  const [opened, setOpened] = useState<ReadonlySet<Tab>>(() => new Set([tab]));
  const choose = (x: Tab): void => {
    setTab(x);
    setOpened((s) => (s.has(x) ? s : new Set([...s, x])));
    const next = new URLSearchParams(params); next.set('tab', x); setParams(next, { replace: true });
  };
  return (
    <div className="space-y-4">
      <div role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <strong>{t('fa.disclaimer.heading')}</strong> {t('fa.disclaimer.body')}
      </div>
      <MomentCard {...at} />
      <PriceSourceBar />
      <div role="tablist" aria-label={t('fa.tabs')} className="flex flex-wrap gap-1 border-b as-border-hair">
        {TABS.map((x) => (
          <button key={x} role="tab" type="button" id={`fa-tab-${x}`} aria-selected={tab === x} aria-controls={`fa-panel-${x}`}
            onClick={() => choose(x)}
            className={`min-h-[44px] rounded-t-md px-3 py-2 text-sm ${tab === x ? 'border-b-2 border-slate-900 font-semibold dark:border-slate-100' : 'as-text-muted as-hover-inset'}`}>
            {t(`fa.tab.${x}` as MessageKey)}
          </button>
        ))}
      </div>
      {TABS.filter((x) => opened.has(x)).map((x) => (
        <div key={x} role="tabpanel" id={`fa-panel-${x}`} aria-labelledby={`fa-tab-${x}`} hidden={tab !== x}>
          <Suspense fallback={<p className="text-sm as-text-muted">{t('app.loadingWorkspace')}</p>}>
            {x === 'signals' ? <ResearchPanel /> : x === 'venus' ? <VenusCombustionTab /> : x === 'vedha' ? <VedhaTab /> : x === 'daily' ? <DailySheetTab /> : x === 'chart' ? <ChartTab /> : x === 'planets' ? <PlanetPathsTab /> : <InstrumentsTab />}
          </Suspense>
        </div>
      ))}
    </div>
  );
}
