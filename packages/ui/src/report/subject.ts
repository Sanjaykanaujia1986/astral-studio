/**
 * What to call a chart that was given no name (0.102). "Untitled chart" on a
 * printed report told the reader nothing; the birth date and place say whose
 * chart it is at a glance, and are already on the page.
 */
export interface SubjectSource {
  readonly date?: { readonly year: number; readonly month: number; readonly day: number };
  readonly utcIso?: string;
  readonly place: { readonly label?: string | undefined; readonly latitude: number; readonly longitude: number };
}

type Format = (key: 'report.subjectFallback', values: { date: string; place: string }) => string;
type DateFormat = (iso: string, options: Intl.DateTimeFormatOptions) => string;

export function chartSubject(t: Format, d: DateFormat, source: SubjectSource): string {
  const iso = source.date
    ? new Date(Date.UTC(source.date.year, source.date.month - 1, source.date.day, 12)).toISOString()
    : source.utcIso ?? new Date(0).toISOString();
  const date = d(iso, { dateStyle: 'long', timeZone: 'UTC' });
  const place = source.place.label?.split(',')[0]?.trim()
    || `${source.place.latitude.toFixed(2)}°, ${source.place.longitude.toFixed(2)}°`;
  return t('report.subjectFallback', { date, place });
}
