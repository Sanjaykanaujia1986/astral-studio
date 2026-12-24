/**
 * Birth data entry.
 *
 * Validation is deliberately strict about the things that silently produce a
 * wrong chart — an impossible calendar date, a missing birthplace — and
 * deliberately permissive about the rest. Where the birth time is unknown the
 * form says so explicitly rather than defaulting to noon, because a guessed
 * time produces a guessed rising sign that looks exactly as authoritative as a
 * real one.
 */
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { CityRecord } from '@astro/locations';
import { HOUSE_SYSTEMS, AYANAMSHAS, type BirthData, type ChartSettings } from '@astro/engine';
import { useTranslator, type Translator } from '@astro/i18n';
import { LocationSearch } from './LocationSearch.js';
import { useSettings } from '../lib/settings.js';

/** A chart to fill the form from: the open one, or a saved one picked to compare. */
export interface BirthFormInitial {
  readonly birth: BirthData;
  readonly settings: Partial<ChartSettings>;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * The place a stored birth was cast at, as the picker's record. Only an IANA
 * zone can be shown as a city; a fixed offset (never written by this form)
 * leaves the place to be chosen again.
 */
export function cityOf(birth: BirthData): CityRecord | null {
  if (birth.zone.kind !== 'iana') return null;
  const label = birth.place.label ?? `${birth.place.latitude.toFixed(4)}°, ${birth.place.longitude.toFixed(4)}°`;
  return {
    name: label.split(',')[0] ?? label,
    label,
    latitude: birth.place.latitude,
    longitude: birth.place.longitude,
    timezone: birth.zone.zone,
    countryCode: '',
    countryName: '',
    population: 0,
  };
}

/**
 * The schema is built per-render from the translator, so validation messages
 * follow the selected language. A module-level schema would pin every error
 * message to English no matter what the user chose.
 */
function buildSchema(t: Translator['t']) {
  return z
    .object({
      name: z.string().max(120).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.date.required')),
      timeKnown: z.boolean(),
      time: z.string().optional(),
      houseSystem: z.string(),
      zodiac: z.enum(['tropical', 'sidereal']),
      ayanamsha: z.string(),
      nodeType: z.enum(['true', 'mean']),
    })
    .refine((v) => !v.timeKnown || /^\d{2}:\d{2}$/.test(v.time ?? ''), {
      message: t('validation.time.required'),
      path: ['time'],
    })
    .refine(
      (v) => {
        // Reject dates the calendar does not contain, such as 31 February,
        // which a plain regex would happily accept.
        const [y, m, d] = v.date.split('-').map(Number) as [number, number, number];
        const probe = new Date(Date.UTC(y, m - 1, d));
        return (
          probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d
        );
      },
      { message: t('validation.date.impossible'), path: ['date'] },
    );
}

export type BirthFormValues = z.infer<ReturnType<typeof buildSchema>>;

export interface BirthFormProps {
  readonly onSubmit: (birth: BirthData, settings: Partial<ChartSettings>) => void;
  readonly busy?: boolean;
  /**
   * Leave the zodiac out of the form: the caller sets it (Relationships casts
   * the second person in the open chart's zodiac, so offering a choice there
   * would be a control that does nothing).
   */
  readonly zodiacFixed?: boolean;
  /**
   * Fill the form from this chart (0.102). Chart Studio passes the open chart,
   * so changing one setting and casting again recasts THAT chart; the form
   * used to reopen on a fixed 15 Jan 1990, 14:30 and cast that instead.
   */
  readonly initial?: BirthFormInitial | null;
  /** The submit button's words, when "Cast chart" is not what it does. */
  readonly submitLabel?: string;
  /**
   * Cast with these and leave them out of the form: the second person of a
   * comparison takes the open chart's house system and nodes, as it does its
   * zodiac, so the two charts are measured the same way.
   */
  readonly fixedSettings?: Pick<ChartSettings, 'houseSystem' | 'nodeType'> | null;
  /** Told whether the form now differs from `initial`, so results can say they are out of date. */
  readonly onDirtyChange?: (dirty: boolean) => void;
}

const LABEL = 'block text-sm font-medium as-text';
const FIELD =
  'mt-1 w-full rounded-md border as-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--as-focus)]';

export function BirthForm({
  onSubmit, busy = false, zodiacFixed = false, initial = null, submitLabel, fixedSettings = null, onDirtyChange,
}: BirthFormProps) {
  const { t } = useTranslator();
  const defaults = useSettings();
  const startCity = useMemo(() => (initial ? cityOf(initial.birth) : null), [initial]);
  const [city, setCity] = useState<CityRecord | null>(startCity);
  const [cityError, setCityError] = useState<string | undefined>(undefined);

  const schema = useMemo(() => buildSchema(t), [t]);

  /*
   * No chart: a blank date and time, not a sample birth. A filled-in
   * 15 Jan 1990 looked like real data and cast a stranger's chart when the
   * reader only meant to change a setting.
   */
  const startValues = useMemo((): BirthFormValues => {
    const b = initial?.birth;
    const cs = initial?.settings;
    const zodiac = cs?.zodiac ?? (defaults.defaultZodiac === 'sidereal'
      ? { kind: 'sidereal' as const, ayanamsha: defaults.defaultAyanamsha as never } : { kind: 'tropical' as const });
    return {
      name: b?.name ?? '',
      date: b ? `${String(b.date.year).padStart(4, '0')}-${pad(b.date.month)}-${pad(b.date.day)}` : '',
      timeKnown: b ? b.time !== undefined : true,
      time: b?.time ? `${pad(b.time.hour)}:${pad(b.time.minute)}` : '',
      houseSystem: cs?.houseSystem ?? defaults.defaultHouseSystem,
      zodiac: zodiac.kind,
      ayanamsha: zodiac.kind === 'sidereal' ? String(zodiac.ayanamsha) : defaults.defaultAyanamsha,
      nodeType: cs?.nodeType ?? defaults.defaultNodeType,
    };
    // The defaults are read once, when the form opens; a chart passed later remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isDirty },
  } = useForm<BirthFormValues>({
    resolver: zodResolver(schema),
    defaultValues: startValues,
  });

  const timeKnown = watch('timeKnown');
  const zodiac = watch('zodiac');

  const cityChanged = (city?.latitude ?? null) !== (startCity?.latitude ?? null)
    || (city?.longitude ?? null) !== (startCity?.longitude ?? null)
    || (city?.timezone ?? null) !== (startCity?.timezone ?? null);
  const dirty = initial ? isDirty || cityChanged : false;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  function submit(values: BirthFormValues) {
    if (!city) {
      setCityError(t('validation.birthplace.required'));
      return;
    }
    setCityError(undefined);

    const [year, month, day] = values.date.split('-').map(Number) as [number, number, number];
    const [hour, minute] = values.timeKnown
      ? (values.time!.split(':').map(Number) as [number, number])
      : [0, 0];

    const birth: BirthData = {
      ...(values.name ? { name: values.name } : {}),
      date: { year, month, day },
      // The key is omitted, not set to undefined: that absence is how the
      // engine knows to suppress houses rather than invent them.
      ...(values.timeKnown ? { time: { hour, minute, second: 0 } } : {}),
      zone: { kind: 'iana', zone: city.timezone },
      place: {
        latitude: city.latitude,
        longitude: city.longitude,
        label: city.label,
      },
    };

    onSubmit(birth, {
      houseSystem: fixedSettings?.houseSystem ?? (values.houseSystem as ChartSettings['houseSystem']),
      nodeType: fixedSettings?.nodeType ?? values.nodeType,
      zodiac:
        values.zodiac === 'tropical'
          ? { kind: 'tropical' }
          : { kind: 'sidereal', ayanamsha: values.ayanamsha as never },
    });
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4">
      <div>
        <label htmlFor="name" className={LABEL}>
          {t('form.name')} <span className="as-text-muted">{t('form.name.optional')}</span>
        </label>
        <input id="name" type="text" {...register('name')} className={FIELD} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="date" className={LABEL}>{t('form.date')}</label>
          <input id="date" type="date" {...register('date')} className={FIELD}
            aria-invalid={errors.date ? true : undefined} aria-describedby={errors.date ? 'date-error' : undefined} />
          {errors.date ? <p id="date-error" role="alert" className="mt-1 text-xs as-text-danger">{errors.date.message}</p> : null}
        </div>
        <div>
          <label htmlFor="time" className={LABEL}>{t('form.time')}</label>
          <input
            id="time"
            type="time"
            disabled={!timeKnown}
            {...register('time')}
            className={`${FIELD} as-surface-inset disabled:as-text-muted`}
            aria-invalid={errors.time ? true : undefined}
            aria-describedby={errors.time ? 'time-error' : undefined}
          />
          {errors.time ? <p id="time-error" role="alert" className="mt-1 text-xs as-text-danger">{errors.time.message}</p> : null}
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm as-text">
        {/*
          Sized explicitly. An unstyled checkbox renders at 13 px, below the
          24x24 CSS px minimum WCAG 2.5.8 asks for, and this one gates whether
          the chart has houses at all — a control worth being able to hit
          first time on a phone.
        */}
        <input
          type="checkbox"
          {...register('timeKnown')}
          className="mt-0.5 h-6 w-6 shrink-0 rounded as-border-strong"
        />
        <span>
          {t('form.timeKnown')}
          {!timeKnown ? (
            <span className="mt-0.5 block text-xs as-text-warning">
              {t('form.timeUnknown.explain')}
            </span>
          ) : null}
        </span>
      </label>

      <LocationSearch value={city} onChange={setCity} error={cityError} />

      {fixedSettings ? (
        <p className="as-fineprint" data-part="form-fixed-settings">
          {t('form.fixedSettings', {
            houses: t(`houseSystem.${fixedSettings.houseSystem}` as 'houseSystem.placidus'),
            nodes: t(`nodeType.${fixedSettings.nodeType}` as 'nodeType.true'),
          })}
        </p>
      ) : null}

      <fieldset className="grid grid-cols-2 gap-3 border-t as-border-hair pt-4" hidden={Boolean(fixedSettings && zodiacFixed)}>
        <legend className="sr-only">{t('form.section.settings')}</legend>
        <div>
          <label htmlFor="houseSystem" className={LABEL}>{t('form.houseSystem')}</label>
          <select id="houseSystem" {...register('houseSystem')} className={FIELD}>
            {(Object.keys(HOUSE_SYSTEMS) as (keyof typeof HOUSE_SYSTEMS)[]).map((key) => (
              <option key={key} value={key}>{t(`houseSystem.${key}`)}</option>
            ))}
          </select>
        </div>
        <div>
          {/*
            A calculation setting, not a display one: it changes which point is
            placed, so it belongs with the zodiac and house system and is
            snapshotted with the chart.
          */}
          <label htmlFor="nodeType" className={LABEL}>{t('form.nodeType')}</label>
          <select id="nodeType" {...register('nodeType')} className={FIELD}>
            <option value="true">{t('nodeType.true')}</option>
            <option value="mean">{t('nodeType.mean')}</option>
          </select>
          <p className="mt-1 text-xs as-text-muted">{t('form.nodeType.explain')}</p>
        </div>

        {zodiacFixed ? null : (<div>
          <label htmlFor="zodiac" className={LABEL}>{t('form.zodiac')}</label>
          <select id="zodiac" {...register('zodiac')} className={FIELD}>
            <option value="tropical">{t('zodiac.tropical')}</option>
            <option value="sidereal">{t('zodiac.sidereal')}</option>
          </select>
        </div>)}
        {zodiac === 'sidereal' && !zodiacFixed ? (
          <div className="col-span-2">
            <label htmlFor="ayanamsha" className={LABEL}>{t('form.ayanamsha')}</label>
            <select id="ayanamsha" {...register('ayanamsha')} className={FIELD}>
              {(Object.keys(AYANAMSHAS) as (keyof typeof AYANAMSHAS)[])
                .filter((k) => k !== 'custom')
                .map((key) => (
                  <option key={key} value={key}>{t(`ayanamsha.${key}`)}</option>
                ))}
            </select>
          </div>
        ) : null}
      </fieldset>

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-md as-solid px-4 py-2.5 text-sm font-medium"
      >
        {busy ? t('form.submit.busy') : submitLabel ?? t('form.submit')}
      </button>
    </form>
  );
}
