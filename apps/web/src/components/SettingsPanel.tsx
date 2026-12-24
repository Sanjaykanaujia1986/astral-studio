/**
 * Language and display settings.
 *
 * The language picker names each language in its OWN script, because someone
 * looking for Gujarati is looking for "ગુજરાતી", not for the English word.
 *
 * Locales whose copy has not been checked by a fluent speaker are labelled as
 * drafts. A rough translation and a reviewed one look identical on screen, so
 * saying so is the only way a user can tell.
 */
import { useState, type JSX } from 'react';
import { LOCALE_LIST, useI18n } from '@astro/i18n';
import { AYANAMSHAS, HOUSE_SYSTEMS } from '@astro/engine';
import {
  type Appearance, useSettings, type ChartThemeName, type DisplaySettings, type GlyphStyle, type OrbProfileId,
} from '../lib/settings.js';
import type { DegreePrecision } from '@astro/ui';

const LABEL = 'block text-sm font-medium as-text';
const FIELD =
  'mt-1 w-full rounded-md border as-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--as-focus)]';

export function SettingsPanel(): JSX.Element {
  const { translator, setLocale } = useI18n();
  const { t } = translator;
  const settings = useSettings();
  // Reset can be undone (0.102): one tap used to wipe every choice with no way back.
  const [undo, setUndo] = useState<DisplaySettings | null>(null);
  const resetAll = () => {
    const { set: _s, reset: _r, ...before } = useSettings.getState();
    setUndo(before);
    settings.reset();
  };
  const undoReset = () => {
    if (!undo) return;
    for (const key of Object.keys(undo) as (keyof DisplaySettings)[]) settings.set(key, undo[key] as never);
    setUndo(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="locale" className={LABEL}>{t('settings.language')}</label>
        <select
          id="locale"
          value={translator.locale.code}
          onChange={(e) => setLocale(e.target.value as typeof translator.locale.code)}
          className={FIELD}
        >
          {LOCALE_LIST.map((locale) => (
            <option key={locale.code} value={locale.code}>
              {locale.nativeName}
              {locale.reviewed ? '' : ` — ${t('settings.language.draftSuffix')}`}
            </option>
          ))}
        </select>
        {!translator.locale.reviewed ? (
          <p className="mt-1 text-xs as-text-warning">
            {t('settings.language.draftNotice')}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="precision" className={LABEL}>{t('settings.precision')}</label>
        <select
          id="precision"
          value={settings.precision}
          onChange={(e) => settings.set('precision', e.target.value as DegreePrecision)}
          className={FIELD}
        >
          <option value="degree">{t('settings.precision.degree')}</option>
          <option value="minute">{t('settings.precision.minute')}</option>
          <option value="second">{t('settings.precision.second')}</option>
        </select>
      </div>

      <div>
        <label htmlFor="glyphStyle" className={LABEL}>{t('settings.glyphStyle')}</label>
        <select
          id="glyphStyle"
          value={settings.glyphStyle}
          onChange={(e) => settings.set('glyphStyle', e.target.value as GlyphStyle)}
          className={FIELD}
        >
          <option value="symbol">{t('settings.glyphStyle.symbol')}</option>
          <option value="abbreviation">{t('settings.glyphStyle.abbreviation')}</option>
        </select>
      </div>

      <div>
        <label htmlFor="appearance" className={LABEL}>{t('settings.appearance')}</label>
        <select
          id="appearance"
          value={settings.appearance}
          onChange={(e) => settings.set('appearance', e.target.value as Appearance)}
          className={FIELD}
        >
          <option value="auto">{t('settings.appearance.auto')}</option>
          <option value="light">{t('settings.appearance.light')}</option>
          <option value="dark">{t('settings.appearance.dark')}</option>
        </select>
      </div>

      <div>
        <label htmlFor="chartTheme" className={LABEL}>{t('settings.theme')}</label>
        <select
          id="chartTheme"
          value={settings.theme}
          onChange={(e) => settings.set('theme', e.target.value as ChartThemeName)}
          className={FIELD}
        >
          <option value="auto">{t('settings.theme.auto')}</option>
          <option value="light">{t('settings.theme.light')}</option>
          <option value="dark">{t('settings.theme.dark')}</option>
          <option value="print">{t('settings.theme.print')}</option>
        </select>
      </div>

      <div>
        <label htmlFor="orbProfile" className={LABEL}>{t('settings.orbProfile')}</label>
        <select
          id="orbProfile"
          value={settings.orbProfile}
          onChange={(e) => settings.set('orbProfile', e.target.value as OrbProfileId)}
          className={FIELD}
        >
          <option value="standard">{t('orbProfile.standard')}</option>
          <option value="tight">{t('orbProfile.tight')}</option>
          <option value="wide">{t('orbProfile.wide')}</option>
        </select>
      </div>

      <fieldset className="space-y-4 border-t as-border-hair pt-4" data-part="settings-defaults">
        <legend className="text-sm font-semibold as-text">{t('settings.defaults')}</legend>
        <p className="as-fineprint">{t('settings.defaults.explain')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="defaultHouseSystem" className={LABEL}>{t('form.houseSystem')}</label>
            <select id="defaultHouseSystem" value={settings.defaultHouseSystem}
              onChange={(e) => settings.set('defaultHouseSystem', e.target.value)} className={FIELD}>
              {(Object.keys(HOUSE_SYSTEMS) as (keyof typeof HOUSE_SYSTEMS)[]).map((key) => (
                <option key={key} value={key}>{t(`houseSystem.${key}`)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="defaultNodeType" className={LABEL}>{t('form.nodeType')}</label>
            <select id="defaultNodeType" value={settings.defaultNodeType}
              onChange={(e) => settings.set('defaultNodeType', e.target.value as 'true' | 'mean')} className={FIELD}>
              <option value="true">{t('nodeType.true')}</option>
              <option value="mean">{t('nodeType.mean')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="defaultZodiac" className={LABEL}>{t('form.zodiac')}</label>
            <select id="defaultZodiac" value={settings.defaultZodiac}
              onChange={(e) => settings.set('defaultZodiac', e.target.value as 'tropical' | 'sidereal')} className={FIELD}>
              <option value="tropical">{t('zodiac.tropical')}</option>
              <option value="sidereal">{t('zodiac.sidereal')}</option>
            </select>
          </div>
          {settings.defaultZodiac === 'sidereal' ? (
            <div>
              <label htmlFor="defaultAyanamsha" className={LABEL}>{t('form.ayanamsha')}</label>
              <select id="defaultAyanamsha" value={settings.defaultAyanamsha}
                onChange={(e) => settings.set('defaultAyanamsha', e.target.value)} className={FIELD}>
                {(Object.keys(AYANAMSHAS) as (keyof typeof AYANAMSHAS)[]).filter((k) => k !== 'custom').map((key) => (
                  <option key={key} value={key}>{t(`ayanamsha.${key}`)}</option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3 border-t as-border-hair pt-4">
        <button type="button" onClick={resetAll} data-part="settings-reset"
          className="as-button-secondary min-h-[44px]">
          {t('settings.reset')}
        </button>
        {undo ? (
          <p role="status" className="flex flex-wrap items-center gap-2 text-sm as-text">
            {t('settings.reset.done')}
            <button type="button" onClick={undoReset} data-part="settings-undo"
              className="min-h-[44px] rounded px-3 font-medium as-text-accent as-hover-tint">
              {t('settings.reset.undo')}
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
