/**
 * The 0.102 usability audit fixes, each held to the behaviour it promised.
 *
 * Births here are made up (2000-01-01 12:00 at Greenwich; 1995-06-15 08:30 in
 * Mumbai); none is a real person's.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { I18nProvider } from '@astro/i18n';
import type { BirthData } from '@astro/engine';
import type { CityRecord } from '@astro/locations';
import { chartSubject } from '@astro/ui';

vi.mock('../src/lib/engine.js', () => ({
  getLocations: () => Promise.resolve({ search: () => [] }),
  getProvider: () => new Promise(() => {}),
}));

import { splitFirstSentence, FinePrint } from '../src/components/FinePrint.js';
import { suggestedYears, rowWindow } from '../src/components/CyclesPanel.js';
import { BirthForm, cityOf } from '../src/components/BirthForm.js';
import { LocationSearch } from '../src/components/LocationSearch.js';
import { forgetPerson } from '../src/state/session.js';
import { useSettings } from '../src/lib/settings.js';

afterEach(cleanup);

const MUMBAI_BIRTH: BirthData = {
  name: 'Test Person',
  date: { year: 1995, month: 6, day: 15 },
  time: { hour: 8, minute: 30, second: 0 },
  zone: { kind: 'iana', zone: 'Asia/Kolkata' },
  place: { latitude: 18.9388, longitude: 72.8354, label: 'Mumbai, Maharashtra, India' },
};

const wrap = (ui: JSX.Element) => render(<I18nProvider initialLocale="en">{ui}</I18nProvider>);

describe('fine print in one line (21)', () => {
  it('splits at the first full stop, in English and in Devanagari', () => {
    expect(splitFirstSentence('One line. Then more. And more.')).toEqual(['One line.', 'Then more. And more.']);
    expect(splitFirstSentence('पहला वाक्य। दूसरा वाक्य।')).toEqual(['पहला वाक्य।', 'दूसरा वाक्य।']);
    expect(splitFirstSentence('Only one sentence.')).toEqual(['Only one sentence.', '']);
  });

  it('keeps the first sentence in view and the rest under More', () => {
    wrap(<FinePrint text="Shown first. Hidden detail." />);
    expect(screen.getByText('Shown first.')).toBeVisible();
    expect(screen.getByText('More')).toBeInTheDocument();
    expect(screen.getByText('Hidden detail.').closest('details')).not.toHaveAttribute('open');
  });
});

describe('synodic cycles (5)', () => {
  it('suggests a span that holds about ten cycles of the pair', () => {
    expect(suggestedYears('moon', 'sun')).toBe(1);
    // Ten great conjunctions of about 19.86 years.
    expect(suggestedYears('jupiter', 'saturn')).toBeGreaterThanOrEqual(198);
    expect(suggestedYears('jupiter', 'saturn')).toBeLessThanOrEqual(200);
    // Order does not matter: the slower body first gives the same span.
    expect(suggestedYears('saturn', 'jupiter')).toBe(suggestedYears('jupiter', 'saturn'));
    expect(suggestedYears('neptune', 'pluto')).toBe(400);
  });

  it('shows a window centred on today when the list is over the cap', () => {
    const jds = Array.from({ length: 1000 }, (_, i) => i);
    expect(rowWindow(jds, 600)).toEqual({ start: 500, end: 700, todayIndex: 600 });
    expect(rowWindow(jds, 5)).toEqual({ start: 0, end: 200, todayIndex: 5 });
    expect(rowWindow(jds, 5000)).toEqual({ start: 800, end: 1000, todayIndex: 1000 });
    expect(rowWindow(jds.slice(0, 50), 10)).toEqual({ start: 0, end: 50, todayIndex: 10 });
  });
});

describe('Chart Studio form (1, 7, 14)', () => {
  it('opens on the open chart, not on a sample birth', () => {
    wrap(<BirthForm onSubmit={vi.fn()} initial={{ birth: MUMBAI_BIRTH, settings: { houseSystem: 'koch', nodeType: 'mean', zodiac: { kind: 'tropical' } } }} />);
    expect(screen.getByLabelText('Birth date')).toHaveValue('1995-06-15');
    expect(screen.getByLabelText('Birth time')).toHaveValue('08:30');
    expect(screen.getByText('Mumbai, Maharashtra, India')).toBeInTheDocument();
    expect(screen.getByLabelText('House system')).toHaveValue('koch');
    expect(screen.getByLabelText('Lunar nodes')).toHaveValue('mean');
  });

  it('is blank with no chart, and takes its settings from the new-chart defaults', () => {
    useSettings.getState().set('defaultHouseSystem', 'wholeSign');
    try {
      wrap(<BirthForm onSubmit={vi.fn()} />);
      expect(screen.getByLabelText('Birth date')).toHaveValue('');
      expect(screen.getByLabelText('House system')).toHaveValue('wholeSign');
    } finally {
      useSettings.getState().set('defaultHouseSystem', 'placidus');
    }
  });

  it('says when it no longer matches the chart it opened on', () => {
    const dirty = vi.fn();
    wrap(<BirthForm onSubmit={vi.fn()} onDirtyChange={dirty} initial={{ birth: MUMBAI_BIRTH, settings: {} }} />);
    expect(dirty).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText('Birth time'), { target: { value: '09:30' } });
    expect(dirty).toHaveBeenLastCalledWith(true);
  });

  it('casts a comparison with the first chart’s houses and nodes, and says so', () => {
    const submit = vi.fn();
    wrap(<BirthForm onSubmit={submit} zodiacFixed submitLabel="Compare" initial={{ birth: MUMBAI_BIRTH, settings: {} }}
      fixedSettings={{ houseSystem: 'wholeSign', nodeType: 'mean' }} />);
    expect(screen.getByRole('button', { name: 'Compare' })).toBeInTheDocument();
    expect(screen.getByText(/measured the same way/)).toBeInTheDocument();
  });

  it('reads a stored birth back as the place it was cast at', () => {
    const city = cityOf(MUMBAI_BIRTH);
    expect(city).toMatchObject({ label: 'Mumbai, Maharashtra, India', timezone: 'Asia/Kolkata', latitude: 18.9388 });
    expect(cityOf({ ...MUMBAI_BIRTH, zone: { kind: 'fixedOffset', offsetMinutes: 330 } } as BirthData)).toBeNull();
  });
});

describe('birthplace Change (13)', () => {
  const city = cityOf(MUMBAI_BIRTH) as CityRecord;

  it('keeps the chosen place while searching, and Keep goes back to it', () => {
    const onChange = vi.fn();
    wrap(<LocationSearch value={city} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: /Keep Mumbai/ }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('Mumbai, Maharashtra, India')).toBeInTheDocument();
  });

  it('announces its error and marks the field', () => {
    wrap(<LocationSearch value={null} onChange={vi.fn()} error="Choose a birthplace" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a birthplace');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox')).toHaveFocus();
  });
});

describe('sign-out forgets the person (3)', () => {
  it('removes the chart, typed fields, alerts, moment and desk set-up from this device', () => {
    for (const key of ['astro.chart.input', 'astro.sticky.signals.symbol', 'astro.desk.settings', 'astro.calc.moment']) {
      localStorage.setItem(key, '{"x":1}');
    }
    forgetPerson();
    for (const key of ['astro.chart.input', 'astro.sticky.signals.symbol', 'astro.desk.settings', 'astro.calc.moment']) {
      expect(localStorage.getItem(key), key).toBeNull();
    }
  });
});

describe('an unnamed chart (19)', () => {
  it('is called by its birth date and place, not "Untitled chart"', () => {
    const t = (_k: string, v: { date: string; place: string }) => `Chart for ${v.date}, ${v.place}`;
    const d = (iso: string) => iso.slice(0, 10);
    expect(chartSubject(t, d, { date: MUMBAI_BIRTH.date, place: MUMBAI_BIRTH.place })).toBe('Chart for 1995-06-15, Mumbai');
    expect(chartSubject(t, d, { utcIso: '2000-01-01T12:00:00Z', place: { latitude: 51.48, longitude: 0 } }))
      .toBe('Chart for 2000-01-01, 51.48°, 0.00°');
  });
});
