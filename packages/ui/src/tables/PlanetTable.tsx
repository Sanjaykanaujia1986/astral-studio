/**
 * Planetary positions table.
 *
 * Two densities: `compact` for phones and side panels, `detailed` for desktop
 * and print. On narrow screens the table scrolls horizontally inside its own
 * container rather than forcing the page to scroll or shrinking text below
 * legibility — a data table that has to be squinted at is worse than one that
 * has to be swiped.
 */
import type { JSX } from 'react';
import type { InstantChart, PlacedBody } from '@astro/engine';
import { useTranslator } from '@astro/i18n';
import { BodyGlyph } from '../glyphs/Glyph.js';
import {
  formatLongitude,
  splitForDisplay,
  formatSignedDegrees,
  formatSpeed,
  type DegreePrecision,
} from '../format.js';

export interface PlanetTableProps {
  readonly chart: InstantChart;
  readonly density?: 'compact' | 'detailed';
  readonly precision?: DegreePrecision;
  readonly className?: string;
}

const TH = 'px-3 py-2 text-left font-medium as-label';
const TD = 'px-3 py-2 whitespace-nowrap tabular-nums';

/*
 * "Sun in Capricorn", the almanac way (0.104): the name in the serif, the
 * connective in muted italic. The locale places the sign ("in {sign}",
 * "{sign} में"), so the string is split around it rather than assumed to lead.
 */
function BodyCell(
  { placed, label, sign, inSign }: { placed: PlacedBody; label: string; sign: string; inSign: string },
): JSX.Element {
  const [before = '', after = ''] = inSign.split(SIGN_SLOT);
  return (
    <th scope="row" className={`${TD} text-left font-normal`}>
      <span className="inline-flex items-center gap-2">
        <BodyGlyph body={placed.position.body} size="1.3em" tinted />
        <span className="as-name">
          {label}{' '}
          {before ? <span className="as-conn">{before}</span> : null}
          {sign}
          {after ? <span className="as-conn">{after}</span> : null}
        </span>
      </span>
    </th>
  );
}

/** Stands in for the sign while the locale's "in {sign}" is split. */
const SIGN_SLOT = '\u0000';

export function PlanetTable({
  chart,
  density = 'detailed',
  precision = 'minute',
  className,
}: PlanetTableProps): JSX.Element {
  const { t, n } = useTranslator();
  const detailed = density === 'detailed';
  const hasHouses = chart.houses !== undefined;
  const inSign = t('table.inSign', { sign: SIGN_SLOT });

  return (
    <div className={`overflow-x-auto ${className ?? ''}`}>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t('table.caption.planets')}</caption>
        <thead>
          <tr className="border-b as-border-strong">
            <th scope="col" className={TH}>{t('table.column.body')}</th>
            <th scope="col" className={TH}>{t('table.column.position')}</th>
            {hasHouses ? <th scope="col" className={TH}>{t('table.column.house')}</th> : null}
            <th scope="col" className={TH}>{t('table.column.motion')}</th>
            {detailed ? <th scope="col" className={TH}>{t('table.column.speed')}</th> : null}
            {detailed ? <th scope="col" className={TH}>{t('table.column.latitude')}</th> : null}
            {detailed ? <th scope="col" className={TH}>{t('table.column.declination')}</th> : null}
          </tr>
        </thead>
        <tbody>
          {chart.bodies.map((placed) => {
            const p = placed.position;
            // One split for both cells, so the sign named can never disagree
            // with the degrees printed (the truncation SignPosition uses).
            const { sign } = splitForDisplay(p.longitude, precision);
            return (
              <tr key={p.body} className="border-b as-border-hair last:border-0">
                <BodyCell placed={placed} label={t(`body.${p.body}`)} sign={t(`sign.${sign}`)} inSign={inSign} />
                <td className={`${TD} as-deg`}>
                  {formatLongitude(p.longitude, { precision, signLabel: '' }).trimEnd()}
                </td>
                {hasHouses ? (
                  <td className={`${TD} as-text-muted`}>
                    {placed.house === undefined ? '—' : n(placed.house)}
                  </td>
                ) : null}
                <td className={TD}>
                  {p.stationary ? (
                    <span className="as-text-warning">{t('motion.stationary')}</span>
                  ) : p.retrograde ? (
                    <span className="as-text-accent">℞ {t('motion.retrograde')}</span>
                  ) : (
                    <span className="as-text-muted">{t('motion.direct')}</span>
                  )}
                </td>
                {detailed ? (
                  <td className={`${TD} as-text-muted as-deg`}>
                    {p.stationary ? t('motion.stationary') : formatSpeed(p.longitudeSpeed, t('motion.perDay'))}
                  </td>
                ) : null}
                {detailed ? (
                  <td className={`${TD} as-text-muted as-deg`}>{formatSignedDegrees(p.latitude)}</td>
                ) : null}
                {detailed ? (
                  <td className={`${TD} as-text-muted as-deg`}>
                    {p.equatorial ? formatSignedDegrees(p.equatorial.declination) : '—'}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
