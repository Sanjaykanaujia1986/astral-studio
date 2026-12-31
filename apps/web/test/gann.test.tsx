/**
 * Gann Lab.
 *
 * Two properties are worth a test more than any pixel here.
 *
 * The first is the refusal to draw without a scale. A Gann fan whose slope is
 * not tied to a stated price-per-bar is a decorative line, and it is
 * indistinguishable on screen from one that means something.
 *
 * The second is that the workspace never presents a construction as a finding.
 * The disclosure is asserted, the "not built" list is asserted, and the
 * projection's arithmetic is asserted to be printed, because the derivation is
 * what lets a reader check rather than believe.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@astro/i18n';
import { SwissEphWasmProvider } from '@astro/engine';
import { makeSeries, type Bar } from '@astro/research';
import { GannPanel } from '../src/components/GannPanel.js';
import { useSeriesStore } from '../src/state/series.js';
import { defaultMoment, useMoment, type CalcMoment } from '../src/state/moment.js';
import { useGannWorkspace } from '../src/state/gann-workspace.js';
import { useInstrumentData } from '../src/state/instrumentData.js';

let provider: SwissEphWasmProvider;

vi.mock('../src/lib/engine.js', () => ({
  getProvider: () => Promise.resolve(provider),
  getLocations: () => new Promise(() => {}),
}));

/** A synthetic moment: tropical, so the Sun is near 294.8°. */
const JANUARY: CalcMoment = {
  ...defaultMoment(), date: '1990-01-15', time: '14:30',
  settings: { zodiac: { kind: 'tropical' }, nodeType: 'mean', houseSystem: 'wholeSign' },
};

/**
 * A deliberately simple series: 21 bars, a V with its low at index 10.
 * Straight arithmetic so every assertion below can be checked by hand.
 */
const BARS: readonly Bar[] = Array.from({ length: 21 }, (_, i) => ({
  date: `2024-01-${String(i + 1).padStart(2, '0')}`,
  close: 100 + Math.abs(i - 10) * 2,
}));

beforeAll(async () => {
  provider = new SwissEphWasmProvider();
  await provider.init();
}, 60_000);

afterAll(() => provider.close());

beforeEach(() => {
  useSeriesStore.setState({ series: null, rejected: 0, fileName: null, errorCode: null });
  useMoment.setState({ moment: { ...defaultMoment(), date: '2026-06-01' } });
});

beforeEach(() => {
  // Both persist to localStorage, so one test's template would otherwise
  // appear in the next test's list.
  localStorage.clear();
  useGannWorkspace.setState({ templates: [], annotations: [] });
});

afterEach(cleanup);

function renderPanel(locale: 'en' | 'hi' | 'gu' = 'en') {
  return render(
    <I18nProvider initialLocale={locale}>
      <MemoryRouter><GannPanel /></MemoryRouter>
    </I18nProvider>,
  );
}

const loadSeries = () => useSeriesStore.setState({ series: makeSeries('TEST', BARS) });

describe('what the workspace says about itself', () => {
  it('states that nothing here is a signal, a target or a level', () => {
    renderPanel();
    expect(screen.getByText(/Nothing here is a signal, a target or a level/i))
      .toBeInTheDocument();
  });

  it('points at Research for the question this workspace will not answer', () => {
    renderPanel();
    expect(screen.getByText(/p-value and a multiple-comparison correction/i))
      .toBeInTheDocument();
  });

  it('no longer carries a "not built" list, because nothing is', () => {
    /*
     * The list shrank as each item was built — layouts, then the Square of
     * 144 and export, then annotations, templates and time counts, then the
     * market-data adapter — and has now gone. Keeping an empty "not built"
     * heading would be its own small dishonesty.
     */
    renderPanel();
    expect(screen.queryByText(/Not built in this release/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Square of 144/)).not.toBeInTheDocument();
  });
});

describe('the construction picker', () => {
  it('offers the three layouts as separate constructions', async () => {
    const user = userEvent.setup();
    renderPanel();
    const picker = screen.getByLabelText('Construction');
    expect(picker).toBeInTheDocument();

    await user.selectOptions(picker, 'circle');
    expect(screen.getByRole('img', { name: /Wheel of 24/ })).toBeInTheDocument();
    // And it says, where the reader is looking, that this is not the square
    // with different edges — the two angles are different functions.
    expect(screen.getByText(/linear in the value; the square/i)).toBeInTheDocument();

    await user.selectOptions(picker, 'polygon');
    expect(screen.getByRole('img', { name: /6-sided spiral/ })).toBeInTheDocument();
  });
});

describe('the Square of Nine', () => {
  it('draws the published layout and names its settings', () => {
    renderPanel();
    const figure = screen.getByRole('img', { name: /Square of Nine/ });
    expect(figure).toBeInTheDocument();
    expect(screen.getByText(/Origin 1, step 1/)).toBeInTheDocument();
  });

  it('warns that the grid and the spiral angle are different constructions', () => {
    // The defect this whole module is organised around: reading an angle off
    // the printed grid and feeding it to the √ formula mixes two systems.
    renderPanel();
    expect(screen.getByText(/4 sits due south of centre/)).toBeInTheDocument();
  });

  it('redraws when the origin changes', async () => {
    const user = userEvent.setup();
    renderPanel();
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '100');
    expect(screen.getByText(/Origin 100, step 1/)).toBeInTheDocument();
  });

  it('says a step of 0 cannot be drawn instead of crashing the page (0.47)', async () => {
    const user = userEvent.setup();
    renderPanel();
    const step = screen.getByLabelText('Step per cell');
    await user.clear(step);
    await user.type(step, '0');
    expect(screen.getByRole('alert')).toHaveTextContent(/step of 0/);
    // The rest of the workspace is still there.
    expect(screen.getByLabelText('Centre value')).toBeInTheDocument();
  });

  it('says a centre below 0 has no angle instead of crashing the page (0.47)', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '-10');
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/centre below 0 has no angle/);
    expect(screen.getAllByText('None at this centre').length).toBeGreaterThan(0);
  });

  it('does not mark a close that is off the square, and offers to centre on it (0.47)', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    // The synthetic series closes at 110; a centre of 1 with 5 rings ends at 121, so put it out of reach.
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '500');
    expect(screen.getByText(/is not on this square/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Centre the square on the close of Jan 21, 2024' }));
    expect(screen.queryByText(/is not on this square/)).not.toBeInTheDocument();
  });
});

describe('the fan', () => {
  it('asks for a series rather than inventing prices', () => {
    renderPanel();
    expect(screen.getByText(/A fan is anchored to a price series/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Signal study/ })).toHaveAttribute('href', '/research?tab=signals');
  });

  it('anchors to the lowest close by default and scales every ratio', () => {
    loadSeries();
    renderPanel();
    // The V bottoms at index 10, price 100.
    expect(screen.getByLabelText('Anchor bar')).toHaveValue(10);

    const table = screen.getAllByRole('table')[0]!;
    const primary = within(table).getByRole('row', { name: /^1×1/ });
    // 1 price unit per bar, ten bars from the anchor to the last: 110.
    expect(primary.textContent).toContain('110');
  });

  it('refuses to draw a fan when the scale is not usable', () => {
    /*
     * The assertion this file exists for. "1×1" names no line until the
     * reader says what one bar is worth in price, so a zero scale produces a
     * stated refusal rather than a flat fan that looks deliberate.
     */
    loadSeries();
    renderPanel();
    const priceUnits = screen.getByLabelText('Price units');
    expect(screen.queryByText(/names no line/i)).not.toBeInTheDocument();

    useSeriesStore.setState({ series: makeSeries('TEST', BARS) });
    priceUnits.focus();
    return userEvent.clear(priceUnits).then(() => userEvent.type(priceUnits, '0')).then(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/names no line/i);
      expect(screen.queryByRole('row', { name: /^1×1/ })).not.toBeInTheDocument();
    });
  });

  it('prints the scale on the figure, where a screenshot carries it', () => {
    loadSeries();
    renderPanel();
    expect(screen.getByRole('img', { name: /Gann fan anchored at 2024-01-11/ }))
      .toBeInTheDocument();
  });

  it('says that time is bars, not calendar days', () => {
    loadSeries();
    renderPanel();
    expect(screen.getByText(/bars, not calendar days/i)).toBeInTheDocument();
  });

  it('measures the move from the anchor and names the nearest standard ratio', () => {
    loadSeries();
    renderPanel();
    // Anchor (10, 100) to last (20, 120): 10 bars, +20, twice the 1×1.
    const measured = screen.getByText(/10 bars, 20 price/);
    expect(measured.textContent).toContain('2×1');
  });

  it('says the degree figure describes the axes, not the market', () => {
    loadSeries();
    renderPanel();
    expect(screen.getByText(/describes the axes, not the market/i)).toBeInTheDocument();
  });
});

describe('centring the square on a close with decimals (0.91)', () => {
  it('puts the close on the square it centres, with an angle and its cell outlined', async () => {
    const user = userEvent.setup();
    // The same V, every close .6 above a whole number: the last is 120.6.
    useSeriesStore.setState({ series: makeSeries('TEST', BARS.map((b) => ({ ...b, close: b.close + 0.6 }))) });
    renderPanel();
    // Out of reach first, so the button is offered.
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '500');
    expect(screen.getByText(/is not on this square/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Centre the square on the close/ }));
    // Rounded it was 121, above the close: still "not on this square", and no angle.
    expect(screen.getByLabelText('Centre value')).toHaveValue(120);
    expect(screen.queryByText(/is not on this square/)).not.toBeInTheDocument();
    expect(screen.queryByText('None at this centre')).not.toBeInTheDocument();
  });

  it('gives an angle on a square that counts down', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '130');
    const step = screen.getByLabelText('Step per cell');
    await user.clear(step);
    await user.type(step, '-1');
    await user.tab();
    // 120 is on the square from 130 down: 180 × (√130 − √120) = 80.515°.
    expect(screen.queryByText(/is not on this square/)).not.toBeInTheDocument();
    expect(screen.getByText('80.515°')).toBeInTheDocument();
  });
});

describe('the fan from a bar’s low or high (0.90)', () => {
  /*
   * The same V with highs and lows: each bar 3 above and 5 below its close, except bar 12, whose low (90) is
   * the series' lowest though its close (104) is not, and bar 1, whose high (135) is the highest.
   */
  const HL: readonly Bar[] = BARS.map((b, i) => ({
    ...b, high: i === 1 ? 135 : b.close + 3, low: i === 12 ? 90 : b.close - 5,
  }));
  const loadHL = () => useSeriesStore.setState({ series: makeSeries('TEST', HL) });

  it('starts a rising fan at the lowest low, not the lowest close', () => {
    loadHL();
    renderPanel();
    expect(screen.getByLabelText('Anchor bar')).toHaveValue(12);
    expect(screen.getByText(/2024-01-13, from its low 90/)).toBeInTheDocument();
    // 90 + 1 × (20 − 12) bars.
    expect(screen.getByRole('row', { name: /^1×1/ }).textContent).toContain('98');
    // Measured from the low too: (12, 90) to (20, 120).
    expect(screen.getByText(/8 bars, 30 price/)).toBeInTheDocument();
  });

  it('starts a falling fan at the highest high', async () => {
    const user = userEvent.setup();
    loadHL();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /highest high/i }));
    expect(screen.getByLabelText('Anchor bar')).toHaveValue(1);
    expect(screen.getByText(/2024-01-02, from its high 135/)).toBeInTheDocument();
    // 135 − 1 × (20 − 1) bars.
    expect(screen.getByRole('row', { name: /^1×1/ }).textContent).toContain('116');
  });

  it('says from its close when the series has no highs and lows', () => {
    loadSeries();
    renderPanel();
    expect(screen.getByText(/2024-01-11, from its close 100: this series has no highs and lows/)).toBeInTheDocument();
  });

  it('calls a falling fan’s 1×1 and the grid’s diagonal the same line', async () => {
    const user = userEvent.setup();
    loadHL();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /highest high/i }));
    await user.click(screen.getByLabelText(/Overlay a price–time grid/));
    expect(screen.getByText(/are the same line, at -1 price per bar/)).toBeInTheDocument();
    expect(screen.queryByText(/so they are different lines/)).not.toBeInTheDocument();
  });

  it('draws every projected price on the chart, not the first five', async () => {
    loadHL();
    useMoment.setState({ moment: JANUARY });
    const { container } = renderPanel();
    const heading = screen.getByRole('heading', { name: 'Planetary projection' });
    const [first] = await within(heading.closest('section')!).findAllByRole('table');
    const rows = within(first!).getAllByRole('row');
    const bodies = rows.length - 1;
    expect(bodies).toBeGreaterThan(5);
    expect(container.querySelectorAll('[data-part="price-line"]').length).toBe(bodies);
    expect(screen.getByText(new RegExp(`dashed lines are the ${bodies} projected prices`))).toBeInTheDocument();
  });

  it('gives no spiral angle for a close below the centre', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    expect(screen.queryByText('None at this centre')).not.toBeInTheDocument();
    // The close on the calculation date is 120 (the series' last); a centre of 121 is above it.
    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '121');
    expect(screen.getAllByText('None at this centre').length).toBeGreaterThan(0);
  });
});

describe('the planetary projection', () => {
  const projected = async (name: RegExp): Promise<HTMLElement> => {
    const heading = screen.getByRole('heading', { name: 'Planetary projection' });
    // The first table: the 360° band below it lists the same bodies (0.106).
    const [first] = await within(heading.closest('section')!).findAllByRole('table');
    return within(first!).findByRole('row', { name });
  };

  it('gives each body its 360° band: start ÷ 360, decimals dropped, × 360, ± longitude (0.106)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    // The picked index's close on the calculation date (or the bar before) is the start price (0.107).
    act(() => useInstrumentData.setState({ busy: {}, datasets: { nifty50: { series: makeSeries('NIFTY', [
      { date: '1990-01-12', close: 1000 }, { date: '1990-01-15', close: 1100 }, { date: '1990-01-16', close: 1200 },
    ]) } as never } }));
    const findBand = async () => (await screen.findByText('360° band')).closest('[data-part="band"]') as HTMLElement;
    let band = await findBand();
    expect(within(band).getByText(/1,100 ÷ 360 = 3\.0556 → decimals dropped 3 × 360 = 1,080/)).toBeInTheDocument();
    expect(within(band).getByText(/The close of .* on Jan 15, 1990/)).toBeInTheDocument();
    // The date box moves the page's moment, and with it the close used.
    const date = within(band).getByLabelText('Date');
    act(() => { fireEvent.change(date, { target: { value: '1990-01-16' } }); });
    expect(useMoment.getState().moment.date).toBe('1990-01-16');
    // The card redraws while the sky is recalculated for the new date.
    expect(await screen.findByText(/1,200 ÷ 360/)).toBeInTheDocument();
    band = await findBand();
    expect((within(band).getByLabelText('Time') as HTMLInputElement).value).toBe('14:30');
    const start = within(band).getByLabelText('Start price for the band');
    await user.tripleClick(start);
    await user.keyboard('26180');
    // 26,180 ÷ 360 = 72.7222 → 72 × 360 = 25,920.
    expect(within(band).getByText(/26,180 ÷ 360 = 72\.7222 → decimals dropped 72 × 360 = 25,920/)).toBeInTheDocument();
    const sun = within(band).getByRole('row', { name: /^Sun/ });
    const [lonText, lower, upper, lower1, upper1, lower2, upper2] = [...sun.querySelectorAll('td')].map((c) => c.textContent!);
    const lon = Number(lonText!.replace(/[°,]/g, ''));
    expect(Number(lower!.replace(/,/g, ''))).toBeCloseTo(25920 - lon, 2);
    expect(Number(upper!.replace(/,/g, ''))).toBeCloseTo(25920 + lon, 2);
    // The next circle: 25,920 + 360 = 26,280, ± longitude.
    expect(within(band).getByText(/2nd final value = 25,920 \+ 360 = 26,280/)).toBeInTheDocument();
    expect(Number(lower1!.replace(/,/g, ''))).toBeCloseTo(26280 - lon, 2);
    expect(Number(upper1!.replace(/,/g, ''))).toBeCloseTo(26280 + lon, 2);
    // And the circle below: 25,920 − 360 = 25,560, ± longitude.
    expect(within(band).getByText(/3rd final value = 25,920 − 360 = 25,560/)).toBeInTheDocument();
    expect(Number(lower2!.replace(/,/g, ''))).toBeCloseTo(25560 - lon, 2);
    expect(Number(upper2!.replace(/,/g, ''))).toBeCloseTo(25560 + lon, 2);
  });

  it('projects every body at the calculation moment and prints the arithmetic', async () => {
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    const sun = await projected(/^Sun/);
    // Linear, 1 unit per degree, from a base of 0°: the price IS the longitude.
    expect(sun.textContent).toMatch(/294\./);
    // And the derivation is on screen, so the reader can check rather than believe.
    expect(sun.textContent).toContain('× 1');
    // The place enters through its angles.
    expect(await projected(/^Ascendant/)).toBeInTheDocument();
    expect(await projected(/^Midheaven/)).toBeInTheDocument();
  });

  it('names the date, the place and the node, and the zodiac that moves everything by about 24°', async () => {
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    expect(await screen.findByText(/Tropical longitudes at 1990-01-15 14:30, Mumbai/)).toBeInTheDocument();
    expect(screen.getByText(/differ by about 24°/)).toBeInTheDocument();
  });

  it('moves Rāhu between mean and true, the angles with the place, and the Sun with neither (0.50)', async () => {
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    const before = { rahu: (await projected(/^Rahu/)).textContent, asc: (await projected(/^Ascendant/)).textContent, sun: (await projected(/^Sun/)).textContent };
    act(() => useMoment.getState().update({ settings: { ...JANUARY.settings, nodeType: 'true' } }));
    const rahu = (await projected(/^Rahu/)).textContent;
    expect(rahu).not.toBe(before.rahu);
    expect((await projected(/^Sun/)).textContent).toBe(before.sun);
    // Kolkata: the same zone and clock, so the same instant; another horizon.
    act(() => useMoment.getState().update({ place: { label: 'Kolkata', latitude: 22.5726, longitude: 88.3639, timezone: 'Asia/Kolkata' } }));
    expect((await projected(/^Ascendant/)).textContent).not.toBe(before.asc);
    expect((await projected(/^Sun/)).textContent).toBe(before.sun);
    expect((await projected(/^Rahu/)).textContent).toBe(rahu);
  });

  it('reads the value at 90° by the same rule as the projection, step and sign included (0.82)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    await user.selectOptions(await screen.findByLabelText('Mapping'), 'square');
    const start = screen.getByLabelText('Start price');
    await user.clear(start); await user.type(start, '22650');
    const step = screen.getByLabelText('Root step per turn');
    await user.clear(step); await user.type(step, '0.5');
    await user.selectOptions(screen.getByLabelText('+ or −'), 'minus');
    const value = screen.getByText('90° round the square from 22,650, turn 0').nextElementSibling!;
    // 0.84: down keeps the degree, (√22650 − 0.5×(0 + 270/360))² = 22,537.27 (0.82 read 22,612.39, the mirror).
    expect(value.textContent).toContain('22,537.266');
    expect(value.querySelector('[data-part="angle-rule"]')!.textContent).toBe('(√22650 − 0.5×(0 + (360° − 90°)/360°))²');
  });

  it('projects from its own start price, the close by default, not the square’s centre (0.84)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: { ...JANUARY, date: '2024-01-05' } });
    loadSeries();
    renderPanel();
    await user.selectOptions(await screen.findByLabelText('Mapping'), 'square');
    // The close of Jan 5 in the test series is 112.
    expect(screen.getByLabelText('Start price')).toHaveValue(112);
    expect((await projected(/^Sun/)).textContent).toMatch(/\(√112 \+ 2×/);
    // The centre value draws the square only.
    const centre = screen.getByLabelText('Centre value');
    await user.clear(centre); await user.type(centre, '250');
    expect((await projected(/^Sun/)).textContent).toMatch(/\(√112 \+ 2×/);
    const start = screen.getByLabelText('Start price');
    await user.clear(start); await user.type(start, '400');
    expect((await projected(/^Sun/)).textContent).toMatch(/\(√400 \+ 2×/);
    await user.click(screen.getByRole('button', { name: /Use the close of/ }));
    expect(screen.getByLabelText('Start price')).toHaveValue(112);
  });

  it('keeps the projection in a template (0.82)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    await user.selectOptions(await screen.findByLabelText('Mapping'), 'square');
    const step = screen.getByLabelText('Root step per turn');
    await user.clear(step); await user.type(step, '0.75');
    const turn = screen.getByLabelText('Turn');
    await user.clear(turn); await user.type(turn, '3');
    const start = screen.getByLabelText('Start price');
    await user.clear(start); await user.type(start, '500');
    await user.type(screen.getByLabelText('Template name'), 'proj');
    await user.click(screen.getByRole('button', { name: 'Save current settings' }));
    await user.selectOptions(screen.getByLabelText('Mapping'), 'linear');
    await user.click(screen.getByRole('button', { name: 'proj' }));
    expect(screen.getByLabelText('Mapping')).toHaveValue('square');
    expect(screen.getByLabelText('Root step per turn')).toHaveValue(0.75);
    expect(screen.getByLabelText('Turn')).toHaveValue(3);
    expect(screen.getByLabelText('Start price')).toHaveValue(500);
  });

  it('applies the number added per turn to every planet, after Turn (0.55)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    await user.selectOptions(await screen.findByLabelText('Mapping'), 'square');
    const centre = screen.getByLabelText('Centre value');
    await user.clear(centre); await user.type(centre, '25607');
    const step = screen.getByLabelText('Root step per turn');
    const turn = screen.getByLabelText('Turn');
    expect(step).toHaveValue(2);
    expect(turn.compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/2 is the square’s own/)).toBeInTheDocument();
    // 0.77: the step scales each planet's own degrees too, so it changes the prices at Turn 0 as well.
    const atTurn0 = (await projected(/^Moon/)).textContent;
    await user.clear(step); await user.type(step, '0.75');
    expect((await projected(/^Moon/)).textContent).not.toBe(atTurn0);
    expect((await projected(/^Moon/)).textContent).toMatch(/ \+ 0\.75×\(.*°\/360° \+ 0\)\)²$/);
    await user.clear(step); await user.type(step, '2');
    await user.clear(turn); await user.type(turn, '1');
    expect(screen.getByText(/2 is the square’s own/)).toBeInTheDocument();
    const before = (await projected(/^Moon/)).textContent;
    await user.clear(step); await user.type(step, '3');
    const table = screen.getByRole('heading', { name: 'Planetary projection' }).closest('section')!.querySelector('table')!;
    const sums = [...table.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(sums.length).toBeGreaterThan(11);
    expect(sums.every((s) => /\+ 3×\(.*°\/360° \+ 1\)\)²$/.test(s))).toBe(true);
    expect((await projected(/^Moon/)).textContent).not.toBe(before);
    expect(screen.getByText(/no longer the planets’ degrees round the square/)).toBeInTheDocument();
    // The sign is its own box (0.56), and a minus typed with the number sets it too.
    const sign = screen.getByLabelText('+ or −');
    expect(sign).toHaveValue('plus');
    await user.selectOptions(sign, 'minus');
    expect([...table.querySelectorAll('tbody tr')].filter((r) => /− 3×\(1 \+ \(360° − .*°\)\/360°\)\)²$/.test(r.textContent ?? ''))).toHaveLength(sums.length);
    await user.selectOptions(sign, 'plus');
    expect([...table.querySelectorAll('tbody tr')].filter((r) => /\+ 3×\(.*\+ 1\)\)²$/.test(r.textContent ?? ''))).toHaveLength(sums.length);
    await user.clear(step); await user.type(step, '-1.5');
    expect(sign).toHaveValue('minus');
    expect((await projected(/^Moon/)).textContent).toMatch(/ − 1\.5×\(1 \+ \(360° − .*°\)\/360°\)\)²$/);
    await user.clear(step); await user.type(step, '900');
    expect(screen.getByText(/must not take the root below 0/)).toBeInTheDocument();
  });

  it('is followed by the planets’ degrees against time, from the same moment (0.67)', async () => {
    renderPanel();
    const graph = await screen.findByRole('heading', { name: 'Planet degrees over time', level: 2 }, { timeout: 20_000 });
    const projection = screen.getByRole('heading', { name: 'Planetary projection' });
    expect(projection.compareDocumentPosition(graph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const counts = screen.getByRole('heading', { name: /^Time counts/ });
    expect(graph.compareDocumentPosition(counts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Every planet can be chosen, and the zodiac, node and clock time are the calculation moment's.
    const group = within(graph.closest('section')!).getByRole('group', { name: 'Planets' });
    expect(within(group).getAllByRole('button', { pressed: true }).length).toBe(12);
  }, 30_000);

  it('warns that picking the turn nearest the price is fitting after the fact', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: JANUARY });
    loadSeries();
    renderPanel();
    await user.selectOptions(await screen.findByLabelText('Mapping'), 'square');
    expect(screen.getByText(/fitting after the fact, not a method/i)).toBeInTheDocument();
  });
});

describe('the planets on the square (0.52)', () => {
  it('marks each planet inside the square at its own degree and says how that differs from its price cell (0.77)', async () => {
    useMoment.setState({ moment: JANUARY });
    renderPanel();
    const svg = await screen.findByRole('img', { name: /Square of Nine/ });
    // In the key under the square (and the hover title of its cell).
    expect((await within(svg as HTMLElement).findAllByText('Sun 294°')).length).toBeGreaterThan(0);
    expect(within(svg as HTMLElement).getAllByText(/^Rahu \d+°$/).length).toBeGreaterThan(0);
    expect(svg.querySelectorAll('[data-part="planets-in-cell"]').length).toBeGreaterThan(5);
    expect(screen.getByText(/Each planet is drawn twice/).textContent).toMatch(/outlined cell in the outer ring/);
    expect(screen.getByText(/Each planet is drawn twice/).textContent).toMatch(/upper right and degrees run clockwise/);
  });
});

describe('the planets on the wheel and the polygon (0.53)', () => {
  it.each([['circle', /Wheel of/, /only with the linear mapping/], ['polygon', /-sided spiral/, /on 8 sides/]] as const)(
    'marks each planet at its own degree inside the %s (0.78)', async (layout, name, rule) => {
      const user = userEvent.setup();
      useMoment.setState({ moment: JANUARY });
      renderPanel();
      await user.selectOptions(screen.getByLabelText('Construction'), layout);
      const svg = await screen.findByRole('img', { name });
      expect((await within(svg as HTMLElement).findAllByText('Sun 294°')).length).toBeGreaterThan(0);
      expect(screen.getByText(/Each planet is drawn twice/).textContent).toMatch(/0° at the top and run clockwise/);
      expect(screen.getByText(/Each planet is drawn twice/).textContent).toMatch(/outlined value on the outermost ring/);
      expect(svg.querySelectorAll('[data-part="planets-on-ring"]').length).toBeGreaterThan(3);
      expect(screen.getByText(/Each planet is drawn twice/).textContent).toMatch(rule);
    },
  );
});

describe('the calculation date (0.50)', () => {
  it('anchors the fan on the calculation date when it is a bar, and on the low otherwise, saying so', () => {
    loadSeries();
    const { unmount } = renderPanel();
    expect(screen.getByLabelText('Anchor bar')).toHaveValue(10);
    expect(screen.getByText(/2026-06-01 has no bar/)).toBeInTheDocument();
    unmount();
    useMoment.setState({ moment: { ...defaultMoment(), date: '2024-01-04' } });
    renderPanel();
    expect(screen.getByLabelText('Anchor bar')).toHaveValue(3);
    expect(screen.queryByText(/has no bar/)).not.toBeInTheDocument();
  });

  it('starts the projection from the close on that date, or the one before it, never a later one', () => {
    loadSeries();
    useMoment.setState({ moment: { ...defaultMoment(), date: '2024-01-04' } });
    const { unmount } = renderPanel();
    // The V falls 120, 118, 116, 114: 4 January closes at 114.
    expect(screen.getByText('Spiral angle of 114')).toBeInTheDocument();
    unmount();
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-06-01' } });
    renderPanel();
    expect(screen.getByText('Spiral angle of 120')).toBeInTheDocument();
  });

  it('lets a chosen anchor become the calculation date', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /Make the anchor/ }));
    expect(useMoment.getState().moment.date).toBe('2024-01-11');
  });

  it('counts time from it with no series loaded', async () => {
    const user = userEvent.setup();
    renderPanel();
    const section = screen.getByRole('heading', { name: 'Time counts' }).closest('section')!;
    await user.selectOptions(within(section).getByLabelText('Count in'), 'calendarDays');
    // 45 calendar days after 2026-06-01, by hand: 29 left in June, then 16.
    expect(section.textContent).toContain('Jul 16, 2026');
    await user.selectOptions(within(section).getByLabelText('Count in'), 'bars');
    expect(section.textContent).toContain('outside the loaded series');
    // No series, so no fan anchor to count from.
    expect(within(section).getByRole('option', { name: /Fan anchor/ })).toBeDisabled();
  });

  it('counts from the fan’s anchor when asked, and dates every bar count (0.83)', async () => {
    const user = userEvent.setup();
    useMoment.setState({ moment: { ...defaultMoment(), date: '2024-01-03' } });
    // 200 daily bars from Jan 1, 2024, lowest on bar 10 (Jan 11).
    const long = Array.from({ length: 200 }, (_, i) => ({
      date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), close: 100 + Math.abs(i - 10) * 2,
    }));
    useSeriesStore.setState({ series: makeSeries('TEST', long) });
    renderPanel();
    await user.click(screen.getByRole('button', { name: /lowest low/i }));
    const section = screen.getByRole('heading', { name: 'Time counts' }).closest('section')!;
    await user.selectOptions(within(section).getByLabelText('Count from'), 'anchor');
    await user.selectOptions(within(section).getByLabelText('Count in'), 'bars');
    // From bar 10, Jan 11: 45 bars on is bar 55, Feb 25; 360 bars on is past the 200 loaded.
    const row = (label: string) => within(section).getByRole('row', { name: new RegExp(`^${label}`) }).textContent;
    expect(within(section).getByLabelText('Count from')).toHaveValue('anchor');
    expect(section.textContent).toContain('Fan anchor (Jan 11, 2024)');
    expect(row('45 bars')).toContain('bar 55 · Feb 25, 2024');
    expect(row('360 bars')).toContain('bar 370, past the loaded prices');
    await user.selectOptions(within(section).getByLabelText('Count in'), 'calendarDays');
    expect(row('45 days')).toContain('Feb 25, 2024');
  });

  it('starts the fan on the same bar as the close on a holiday: the trading day before (0.83)', () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2024-01-06' } });
    useSeriesStore.setState({ series: makeSeries('TEST', BARS.filter((b) => b.date !== '2024-01-06')) });
    renderPanel();
    const section = screen.getByRole('heading', { name: 'Time counts' }).closest('section')!;
    // It used to start the fan on Jan 7, the next trading day, while the close was Jan 5's.
    expect(section.textContent).toContain('Fan anchor (Jan 5, 2024)');
  });

  it('names the equinoxes and solstices by season, as they are tropical in any chart (0.83)', async () => {
    useMoment.setState({ moment: { ...defaultMoment(), date: '2026-06-01' } });
    renderPanel();
    expect((await screen.findAllByText(/June solstice \(the Sun at 0° tropical Cancer\)/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Sun enters/)).not.toBeInTheDocument();
  });

  it('says when the scale lays every fan line flat, and only offers round numbers (0.83)', async () => {
    const user = userEvent.setup();
    useSeriesStore.setState({ series: makeSeries('IDX', BARS.map((b, i) => ({ ...b, close: 20000 + 250 * i }))) });
    renderPanel();
    const note = await screen.findByText(/lie almost flat/);
    // 1 per bar over 20 bars rises 20 where the closes span 5,000: offered 200, 250 and 500 per bar.
    expect(note.textContent).toContain('rises only 20');
    const box = note.closest('[data-part="flat-scale"]')!;
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['200 per bar', '250 per bar', '500 per bar']);
    // Nothing is set until the reader picks one.
    expect(screen.getByLabelText('Price units')).toHaveValue(1);
    await user.click(within(box as HTMLElement).getByRole('button', { name: '250 per bar' }));
    expect(screen.getByLabelText('Price units')).toHaveValue(250);
    expect(screen.queryByText(/lie almost flat/)).not.toBeInTheDocument();
  });
});

describe('the Square of 144', () => {
  it('is off until asked for, and then states all three inputs', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();

    expect(screen.queryByLabelText('Price per cell')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText(/Overlay a price.time grid/));

    // All three stay visible and editable. Two of them now START on the
    // fan's scale rather than at a second, silent default of their own.
    expect(screen.getByLabelText('Price per cell')).toBeInTheDocument();
    expect(screen.getByLabelText('Bars per cell')).toBeInTheDocument();
    expect(screen.getByLabelText('Cells per side')).toBeInTheDocument();
    expect(screen.getByText(/144×144 from the fan/)).toBeInTheDocument();
  });

  /*
   * These replace a test that asserted the sentence "the grid's diagonal is
   * the 1×1 on this scale" was on the page. It was — hardcoded — while the
   * grid started at 0.5 price per cell and the fan at 1 price per bar, so
   * the diagonal was drawn on top of the 1×2 and the caption said otherwise.
   * Found by measuring the rendered line slopes in a browser, not by
   * reading. Assert the geometry, never the sentence.
   */
  it('starts on the fan’s own scale, so the diagonal IS the 1×1', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    await user.click(screen.getByLabelText(/Overlay a price.time grid/));

    expect(screen.getByLabelText('Price per cell')).toHaveValue(1);
    expect(screen.getByLabelText('Bars per cell')).toHaveValue(1);
    expect(screen.getByText(/the same line, at 1 price per bar/)).toBeInTheDocument();
  });

  it('follows the fan when the fan’s scale changes', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    await user.click(screen.getByLabelText(/Overlay a price.time grid/));

    const priceUnits = screen.getByLabelText('Price units');
    await user.clear(priceUnits);
    await user.type(priceUnits, '2');

    expect(screen.getByLabelText('Price per cell')).toHaveValue(2);
    expect(screen.getByText(/the same line, at 2 price per bar/)).toBeInTheDocument();
  });

  it('says so plainly when the reader puts the two on different scales', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();
    await user.click(screen.getByLabelText(/Overlay a price.time grid/));

    const perCell = screen.getByLabelText('Price per cell');
    await user.clear(perCell);
    await user.type(perCell, '0.5');

    // The old defaults, now reachable only by choosing them.
    expect(screen.queryByText(/the same line/)).not.toBeInTheDocument();
    const caption = screen.getByText(/so they are different lines/);
    expect(caption.textContent).toContain('0.5 price per bar');
    expect(caption.textContent).toContain('1');
  });
});

describe('export', () => {
  it('offers the drawing as a file, with its settings in the title', () => {
    renderPanel();
    expect(screen.getAllByRole('button', { name: 'Download SVG' }).length)
      .toBeGreaterThan(0);
  });
});

describe('notes and templates', () => {
  it('pins a note to a bar and a price, not to the canvas', async () => {
    /*
     * The distinction worth testing: a note fixed to a pixel drifts off its
     * point the first time the figure is resized, and a note pointing at the
     * wrong bar is worse than no note.
     */
    const user = userEvent.setup();
    loadSeries();
    renderPanel();

    await user.type(screen.getByLabelText('Note'), 'low of the move');
    const bar = screen.getByLabelText('Bar');
    await user.clear(bar);
    await user.type(bar, '10');
    await user.click(screen.getByRole('button', { name: 'Pin to the price chart' }));

    // Twice over, and both matter: once drawn on the figure at its data
    // point, once in the list where it can be removed.
    const occurrences = screen.getAllByText('low of the move');
    expect(occurrences).toHaveLength(2);
    expect(occurrences.some((node) => node.tagName.toLowerCase() === 'text')).toBe(true);
    expect(screen.getByText(/bar 10/)).toBeInTheDocument();
  });

  it('saves the settings as a template and puts them back', async () => {
    const user = userEvent.setup();
    renderPanel();

    const origin = screen.getByLabelText('Centre value');
    await user.clear(origin);
    await user.type(origin, '250');
    await user.type(screen.getByLabelText('Template name'), 'wheat');
    await user.click(screen.getByRole('button', { name: 'Save current settings' }));

    // Change the setting, then restore it from the template.
    await user.clear(origin);
    await user.type(origin, '1');
    expect(screen.getByText(/Origin 1, step 1/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'wheat' }));
    expect(screen.getByText(/Origin 250, step 1/)).toBeInTheDocument();
  });

  it('takes back a removed note or template with one tap (0.48)', async () => {
    const user = userEvent.setup();
    loadSeries();
    renderPanel();

    await user.type(screen.getByLabelText('Note'), 'second test');
    await user.click(screen.getByRole('button', { name: 'Pin to the price chart' }));
    await user.type(screen.getByLabelText('Template name'), 'wheat');
    await user.click(screen.getByRole('button', { name: 'Save current settings' }));

    // Note: removed, then undone, back in the list and on the figure.
    const noteItem = screen.getAllByText('second test').find((node) => node.tagName.toLowerCase() === 'span')!.closest('li')!;
    await user.click(within(noteItem).getByRole('button', { name: 'Remove' }));
    expect(screen.queryAllByText('second test')).toHaveLength(0);
    expect(screen.getByText('Removed “second test”.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByText('second test')).toHaveLength(2);
    expect(useGannWorkspace.getState().annotations).toHaveLength(1);

    // Template: the same.
    const templateItem = screen.getByRole('button', { name: 'wheat' }).closest('li')!;
    await user.click(within(templateItem).getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('button', { name: 'wheat' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'wheat' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('says where notes and templates are kept', () => {
    renderPanel();
    expect(screen.getByText(/kept in this browser only/i)).toBeInTheDocument();
  });
});

describe('translation', () => {
  it('leaves no English chrome in the Hindi workspace', () => {
    renderPanel('hi');
    expect(screen.queryByText('Square of Nine')).not.toBeInTheDocument();
    expect(screen.queryByText('Centre value')).not.toBeInTheDocument();
  });

  it('translates the disclosure into Gujarati', () => {
    renderPanel('gu');
    expect(screen.getByText(/સંકેત, લક્ષ્ય કે સ્તર નથી/)).toBeInTheDocument();
  });
});
