/**
 * Gann Lab.
 *
 * Three constructions that share one rule: every factor is shown, and none of
 * them is fitted to the data. The workspace states what it is not at the top,
 * in a notice that cannot be dismissed, because a page of lines over a price
 * chart reads as a forecasting tool unless it says otherwise where the reader
 * cannot miss it — the same reasoning as the Research disclosure.
 *
 * The sky comes from the calculation moment on this page (0.50), never from
 * the chart open in Chart Studio: the projection, the time counts and the
 * seasonal dates all start from it, and so does the fan when its date is a
 * bar of the series.
 *
 * The scale is never hidden. "1×1" names no line until the reader says what
 * one bar is worth in price, so the price-per-bar box starts at 1 and sits
 * beside the fan, and the fan's caption states the scale it was drawn at.
 */
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';
import { Link } from 'react-router-dom';
import { useTranslator } from '@astro/i18n';
import { findIngresses } from '@astro/engine';
import {
  buildSquare, buildFan, priceAt, measure, spiralAngle, squareValue, squareDerivation, cycleBand, ROOT_PER_TURN,
  projectAll, nearestTurnOfAny, buildCircle, buildPolygon, buildGrid,
  timeCounts, seasonalCounts, COMMON_COUNTS,
  type FanDirection, type GannScale, type ProjectionSettings, type SpiralDirection,
} from '@astro/gann';
import {
  GannFanFigure, SquareOfNineFigure, RadialLayoutFigure, wheelGeometry, WHEEL_SMALL_FONT, type GannFanPoint,
} from '@astro/ui';
import { useSeriesStore, extremeBars, anchorPrice } from '../state/series.js';
import { instrumentById } from '@astro/research';
import { flatScale } from './gann/scaleHint.js';
import { centreFor, figureDecimals, onSquare } from './gann/squareRules.js';
import {
  useGannWorkspace, readProjection, type GannTemplateSettings, type GannTemplate, type GannAnnotation,
} from '../state/gann-workspace.js';
import { localDateOf, momentJd, useMoment } from '../state/moment.js';
import { MomentCard, useMomentChart } from './finastro/MomentCard.js';
import { InstrumentPicker, pickerCode } from './finastro/InstrumentPicker.js';
import { useInstrumentData } from '../state/instrumentData.js';
import { useSticky } from '../state/sticky.js';
import { PriceSourceBar } from './finastro/PriceSourceBar.js';
import { FigureViewport } from './gann/FigureViewport.js';
/** The planets' degrees against time (0.67), loaded only when this page is opened. */
const PlanetPathsTab = lazy(() => import('./finastro/PlanetPathsTab.js').then((m) => ({ default: m.PlanetPathsTab })));
import { getProvider } from '../lib/engine.js';
import { useSettings } from '../lib/settings.js';
import { downloadSvg } from '../lib/download-svg.js';
import { FinePrint } from './FinePrint.js';

const FIELD = 'w-full max-w-full rounded-md border px-3 py-1.5 text-sm';
const LABEL = 'min-w-0 max-w-full text-sm';
const TH = 'px-2 py-1.5 text-left text-xs font-medium uppercase tracking-wide';
const TD = 'px-2 py-1.5 whitespace-nowrap tabular-nums';

const fieldStyle = {
  borderColor: 'var(--as-border-strong)',
  background: 'var(--as-surface)',
  color: 'var(--as-ink)',
};
const mutedStyle = { color: 'var(--as-ink-muted)' };
const alertStyle = { color: 'var(--as-warning)' };
/** Small text buttons still get a finger-sized target. */
const TEXT_BUTTON = 'min-h-[40px] px-2 text-xs underline';

/**
 * The engine refuses impossible inputs by throwing (a step of 0, a negative
 * centre under a square root). Those are the reader's half-typed values, not
 * bugs, so they must end as a message beside the field, never as the
 * "something in this workspace failed" screen (0.47).
 */
/** Two slopes equal to a part in a billion: the grid's comes from its own division, the fan's from the page's. */
function sameSlope(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function attempt<T>(fn: () => T): T | null {
  try { return fn(); } catch { return null; }
}

/** A number input that keeps its own text, so a half-typed "-" is not eaten. */
function NumberField({
  label, value, onChange, step = 1, min, hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  /** One line under the box: what the number means (a bar's date, say). */
  hint?: string | undefined;
}): JSX.Element {
  const [text, setText] = useState(String(value));
  const hintId = useId();
  useEffect(() => { setText(String(value)); }, [value]);
  return (
    // The hint sits outside the label and is linked to the box, so the box's name stays just its label.
    <div className={LABEL}>
    <label className="block">
      <span className="block font-medium">{label}</span>
      <input
        {...(hint ? { 'aria-describedby': hintId } : {})}
        type="number"
        className={`mt-1 ${FIELD}`}
        style={fieldStyle}
        value={text}
        step={step}
        inputMode="decimal"
        {...(min === undefined ? {} : { min })}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = Number(event.target.value);
          if (event.target.value !== '' && Number.isFinite(parsed)) onChange(parsed);
        }}
        // A value the page clamped (rings 50 → 20) or a box left empty shows what is really in use.
        onBlur={() => setText(String(value))}
      />
    </label>
    {hint ? <span id={hintId} className="mt-1 block text-xs" style={mutedStyle}>{hint}</span> : null}
    </div>
  );
}

export function GannPanel(): JSX.Element {
  const { t, n, d } = useTranslator();
  const settings = useSettings();
  const series = useSeriesStore((s) => s.series);
  const seriesWas = useSeriesStore((s) => s.descriptor);
  const at = useMomentChart();
  const { chart, moment } = at;
  const uid = useId();

  // Square of Nine
  const [originValue, setOriginValue] = useState(1);
  const [increment, setIncrement] = useState(1);
  const [rings, setRings] = useState(5);
  const [direction, setDirection] = useState<SpiralDirection>('clockwise');
  /*
   * Which construction is on screen. Kept as an explicit choice rather than
   * tabs that look like views of one thing: the wheel's angle is linear in
   * the value and the square's is linear in its root, so they are different
   * methods that happen to share an origin and an increment.
   */
  const [layout, setLayout] = useState<'square' | 'circle' | 'polygon'>('square');
  const [divisions, setDivisions] = useState(24);
  const [sides, setSides] = useState(6);

  // Fan
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null);
  const [priceUnits, setPriceUnits] = useState(1);
  const [timeUnits, setTimeUnits] = useState(1);
  const [fanDirection, setFanDirection] = useState<FanDirection>('up');

  // Projection
  /*
   * Square of 144. The scale is still required — see the conventions — but
   * `null` means "whatever the fan is using" rather than a second, silent
   * default. It used to start at 0.5 price per cell while the fan started at
   * 1 price per bar, so the grid's diagonal was drawn on top of the fan's
   * 1×2 while the caption claimed it was the 1×1. Following the fan is what
   * the engine's `diagonalScale` was built to express.
   */
  const [showGrid, setShowGrid] = useState(false);
  const [pricePerCell, setPricePerCell] = useState<number | null>(null);
  const [barsPerCell, setBarsPerCell] = useState<number | null>(null);
  const [gridSize, setGridSize] = useState(144);

  const {
    templates, annotations, saveTemplate, deleteTemplate, addAnnotation, deleteAnnotation, restoreTemplate, restoreAnnotation,
  } = useGannWorkspace();
  const [templateName, setTemplateName] = useState('');
  const [countUnit, setCountUnit] = useState<'bars' | 'calendarDays'>('calendarDays');
  /** Where the counts start (0.83): the calculation date, or the fan's anchor bar. */
  const [countFrom, setCountFrom] = useState<'moment' | 'anchor'>('moment');
  const [seasonal, setSeasonal] = useState<readonly { date: string; label: string }[]>([]);
  // A failed ephemeris lookup is said on the page, not only in the console (0.48).
  const [seasonalFailed, setSeasonalFailed] = useState(false);
  // The last removal, so it can be undone; a new removal or a save replaces it (0.48).
  const [removed, setRemoved] = useState<
    | { readonly kind: 'note'; readonly item: GannAnnotation; readonly index: number }
    | { readonly kind: 'template'; readonly item: GannTemplate; readonly index: number }
    | null
  >(null);
  const [noteText, setNoteText] = useState('');
  const [noteBar, setNoteBar] = useState(0);
  const [notePrice, setNotePrice] = useState(0);

  const [method, setMethod] = useState<'linear' | 'square'>('linear');
  const [unitsPerDegree, setUnitsPerDegree] = useState(1);
  const [turns, setTurns] = useState(0);
  /** What each turn adds to the root: 2, one full turn of the square, unless the reader changes it (0.55). */
  const [rootStep, setRootStep] = useState<number>(ROOT_PER_TURN);
  /**
   * Which way the square is read (0.56; 0.65). + adds the planet's degrees and the turns to the root of the
   * centre, prices above it; − takes both away, prices below it. Before 0.65 − changed only the turns, so at
   * turn 0 it changed nothing.
   */
  const [rootSign, setRootSign] = useState<'plus' | 'minus'>('plus');
  const rootPerTurn = rootStep;
  const readDirection = rootSign === 'minus' ? 'down' as const : 'up' as const;
  /*
   * The linear mapping has three inputs and all three are the reader's, as
   * the conventions document says. An earlier draft exposed only the factor
   * and quietly took the base price from the square's origin, which made the
   * printed derivation correct and the user interface a half-truth.
   */
  const [basePrice, setBasePrice] = useState<number | null>(null);
  /*
   * 0.84: the square method's own start price, whose root the degrees and turns move. Until then it was the
   * drawn square's centre value, which played two parts, so a centre like 22,650 put each projected price on a
   * cell at another angle of the drawing. Null follows the close (or, with no prices, the centre value).
   */
  const [startPrice, setStartPrice] = useState<number | null>(null);
  const [baseLongitude, setBaseLongitude] = useState(0);

  // Built only for the construction on screen, and never allowed to throw into the page.
  const square = useMemo(
    () => (layout === 'square' && increment !== 0 ? attempt(() => buildSquare({ originValue, increment, rings, direction })) : null),
    [layout, originValue, increment, rings, direction],
  );
  const circle = useMemo(
    () => (layout === 'circle' && increment !== 0 ? attempt(() => buildCircle({ originValue, increment, divisions, turns: Math.max(1, rings) })) : null),
    [layout, originValue, increment, divisions, rings],
  );
  const polygon = useMemo(
    () => (layout === 'polygon' && increment !== 0 ? attempt(() => buildPolygon({ originValue, increment, sides, rings })) : null),
    [layout, originValue, increment, sides, rings],
  );

  const bars = series?.bars ?? [];
  const extremes = useMemo(() => extremeBars(bars), [bars]);
  /*
   * The price the constructions start from: the close on the calculation date,
   * or the one before it on a holiday. A date after the series takes its last
   * close, a date before it its first; the date used is always named.
   */
  const refBar = useMemo(() => {
    let found = bars[0];
    for (const b of bars) { if (b.date > moment.date) break; found = b; }
    return found;
  }, [bars, moment.date]);
  const refClose = refBar?.close;
  const refDate = refBar ? d(`${refBar.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) : '';

  /*
   * A bar number belongs to one series. When another series is loaded, the
   * anchor goes back to that series' own low and the note fields to its last
   * bar, instead of pointing past its end (0.47).
   */
  useEffect(() => {
    setAnchorIndex(null);
    const last = series?.bars[series.bars.length - 1];
    setNoteBar(series ? series.bars.length - 1 : 0);
    setNotePrice(last ? Number(last.close.toFixed(2)) : 0);
  }, [series]);

  const clampBar = (i: number): number => Math.max(0, Math.min(bars.length - 1, Math.round(i)));
  /*
   * The bar the calculation date falls on, or on a holiday the trading day before it: the same bar as
   * the close above (0.83; it used to take the next trading day, so the fan started on a different bar
   * from the close it was drawn from). Null when the date is outside the series. The last bar cannot
   * anchor a fan: there is nothing after it to draw over.
   */
  const momentBar = useMemo(() => {
    const first = bars[0]?.date; const last = bars[bars.length - 1]?.date;
    if (first === undefined || last === undefined || moment.date < first || moment.date > last) return null;
    let at = 0;
    for (let i = 0; i < bars.length && bars[i]!.date <= moment.date; i += 1) at = i;
    return at;
  }, [bars, moment.date]);
  const momentAnchors = momentBar !== null && momentBar < bars.length - 1;
  // A template saved on a longer series can carry a bar this one does not have.
  const resolvedAnchor = bars.length ? clampBar(anchorIndex ?? (momentAnchors ? momentBar! : extremes.lowIndex)) : 0;

  // The grid follows the fan's scale until the reader overrides it, so the
  // square's diagonal and the 1×1 stay the same line by construction.
  const resolvedPricePerCell = pricePerCell ?? priceUnits;
  const resolvedBarsPerCell = barsPerCell ?? timeUnits;
  const anchorBar = bars[resolvedAnchor];

  /** The fan's starting price (0.90): the anchor bar's low for a rising fan, its high for a falling one. */
  const anchorAt = anchorBar ? anchorPrice(anchorBar, fanDirection) : undefined;
  const scale: GannScale = { priceUnits, timeUnits };
  const scaleUsable = priceUnits > 0 && timeUnits > 0;

  const fan = useMemo(() => {
    if (!anchorBar || anchorAt === undefined || !scaleUsable) return undefined;
    return buildFan(
      { barIndex: resolvedAnchor, date: anchorBar.date, price: anchorAt },
      scale,
      fanDirection,
    );
  }, [anchorBar, anchorAt, resolvedAnchor, priceUnits, timeUnits, fanDirection, scaleUsable]);

  const grid = useMemo(() => {
    if (!showGrid || !anchorBar || anchorAt === undefined || resolvedPricePerCell <= 0 || resolvedBarsPerCell <= 0) {
      return undefined;
    }
    return buildGrid({
      anchor: { barIndex: resolvedAnchor, price: anchorAt },
      pricePerCell: resolvedPricePerCell,
      barsPerCell: resolvedBarsPerCell,
      size: gridSize,
      rising: fanDirection === 'up',
    });
  }, [showGrid, anchorBar, anchorAt, resolvedAnchor, resolvedPricePerCell, resolvedBarsPerCell,
      gridSize, fanDirection]);

  const points: readonly GannFanPoint[] = useMemo(
    () => bars.map((bar, index) => ({ barIndex: index, date: bar.date, close: bar.close })),
    [bars],
  );

  /** The move from the anchor to the last bar, measured against the standard fan. */
  const measured = useMemo(() => {
    if (!anchorBar || anchorAt === undefined || !scaleUsable || bars.length < 2) return null;
    const lastIndex = bars.length - 1;
    if (lastIndex === resolvedAnchor) return null;
    return measure(
      { barIndex: resolvedAnchor, price: anchorAt },
      { barIndex: lastIndex, price: bars[lastIndex]!.close },
      scale,
    );
  }, [anchorBar, anchorAt, resolvedAnchor, bars, priceUnits, timeUnits, scaleUsable]);

  /*
   * Rounded when it comes from the series. A real feed delivers a close of
   * 1226.40 as 1226.4000244140625, and that landed in the input box and in
   * the line of arithmetic beside it — seventeen digits of float32 artifact
   * presented as the reader's own setting. A value the reader types is left
   * exactly as typed.
   */
  const resolvedBasePrice = basePrice
    ?? (refClose === undefined ? 0 : Number(refClose.toFixed(4)));
  const resolvedStart = startPrice
    ?? (refClose === undefined ? originValue : Number(refClose.toFixed(4)));
  const projectionSettings: ProjectionSettings = method === 'linear'
    ? { method: 'linear', basePrice: resolvedBasePrice, baseLongitude, unitsPerDegree }
    : { method: 'square', originValue: resolvedStart, turns, rootPerTurn, direction: readDirection };

  /** Every body at the moment, with the place's ascendant and midheaven. */
  const skyPoints = useMemo(() => (chart ? [
    ...chart.bodies.map((placed) => ({ body: placed.position.body as string, longitude: placed.position.longitude })),
    ...(chart.houses ? [{ body: 'asc', longitude: chart.houses.ascendant }, { body: 'mc', longitude: chart.houses.midheaven }] : []),
  ] : []), [chart]);
  /** Two letters for a cell of the square (0.77): the Vedic short names, and As / MC for the angles. */
  const SHORT_IDS: Readonly<Record<string, string>> = { meanNode: 'rahu', trueNode: 'rahu', meanSouthNode: 'ketu', southNode: 'ketu' };
  const shortName = (id: string): string => {
    if (id === 'asc' || id === 'mc') return t(`gann.short.${id}` as 'gann.short.asc');
    const key = SHORT_IDS[id] ?? id;
    return ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn', 'rahu', 'ketu', 'uranus', 'neptune', 'pluto'].includes(key)
      ? t(`jy.short.${key}` as 'jy.short.sun') : bodyName(id).slice(0, 2);
  };
  const bodyName = (id: string): string => (id === 'asc' ? t('fa.moment.ascendant') : id === 'mc' ? t('fa.moment.midheaven') : t(`body.${id}` as 'body.sun'));

  const projectionResult = useMemo(() => {
    if (!chart) return [];
    const zodiac = chart.settings.zodiac.kind === 'sidereal'
      ? { kind: 'sidereal' as const, ayanamsha: chart.settings.zodiac.ayanamsha }
      : { kind: 'tropical' as const };
    // The square method takes a root of the centre: a negative centre has no projection.
    return attempt(() => projectAll(
      skyPoints,
      projectionSettings,
      zodiac,
    ));
  }, [chart, skyPoints, method, unitsPerDegree, turns, rootPerTurn, readDirection, resolvedStart, resolvedBasePrice, baseLongitude]);
  const projections = projectionResult ?? [];
  /*
   * The 360° band's own instrument (0.107): its close on the calculation date (or the bar before) is the
   * start price, until one is typed. Daily bars come from the same store Financial astrology fills.
   */
  const [bandPick, setBandPick] = useSticky('gann.band.pick', 'nifty50', (v) => typeof v === 'string' && instrumentById(v) !== undefined);
  const bandCode = pickerCode(bandPick);
  const bandData = useInstrumentData((st) => st.datasets[bandPick]);
  const bandBusy = useInstrumentData((st) => st.busy[bandPick] ?? false);
  const fetchDaily = useInstrumentData((st) => st.fetchFromProvider);
  useEffect(() => {
    const st = useInstrumentData.getState();
    if (!st.datasets[bandPick] && !st.busy[bandPick]) void fetchDaily(bandPick, instrumentById(bandPick)?.symbol ?? '^NSEI');
  }, [bandPick, fetchDaily]);
  const bandBar = useMemo(() => {
    const list = bandData?.series.bars ?? [];
    let found = list[0];
    for (const b of list) { if (b.date > moment.date) break; found = b; }
    return found;
  }, [bandData, moment.date]);
  const [bandOwn, setBandOwn] = useState<number | null>(null);
  const bandStart = bandOwn ?? (bandBar ? Number(bandBar.close.toFixed(2)) : resolvedStart);
  /** start ÷ 360, decimals dropped, × 360; each body's longitude either side (0.106). */
  const band = attempt(() => cycleBand(bandStart));
  // 0.77: the step scales each planet's part of a turn too, so only the square's own 2 keeps every price at its planet's degree.
  const offDegree = Math.abs(rootPerTurn - ROOT_PER_TURN) > 1e-9;

  /** What the reader sees in place of a construction the inputs cannot make. */
  const squareProblem = increment === 0
    ? t('gann.error.zeroStep')
    : layout === 'square' && originValue < 0 ? t('gann.error.negativeOrigin') : null;
  const squareRange = useMemo(() => {
    if (!square) return null;
    let min = Infinity; let max = -Infinity;
    for (const c of square.cells) { if (c.value < min) min = c.value; if (c.value > max) max = c.value; }
    return { min, max };
  }, [square]);
  // Only marked when it is on the square: the edge cell is not "nearest" to a price far beyond it.
  // Within half a step of a cell, the rule every mark on the square follows (0.91).
  const closeOnSquare = refClose !== undefined && squareRange !== null && onSquare(refClose, squareRange.min, squareRange.max, increment);
  /*
   * Only outward from the centre has a spiral angle (0.90; it used to wrap round, 25,500 on a centre of 26,000
   * read 79.6°): up from it, or down from it on a square with a negative step (0.91).
   */
  const spiral = refClose === undefined ? null : attempt(() => spiralAngle(refClose, originValue, increment < 0));
  // 0.82: by the projection's own rule, so the step and + / − apply here too (it used to read only up, by 2).
  // 0.84: from the projection's start price, and printed by the projection's own arithmetic.
  const angleValue = resolvedStart < 0 ? null : attempt(() => squareValue(90, turns, resolvedStart, rootPerTurn, readDirection));
  const angleRule = squareDerivation(90, turns, resolvedStart, rootPerTurn, readDirection).replace('90.0000°', '90°');
  const centreOnClose = (): void => {
    if (refClose === undefined) return;
    // Cut toward the side the square grows from, so the close is on it (0.91; it was rounded, often past it).
    setOriginValue(centreFor(refClose, increment));
  };
  const barDate = (i: number): string | undefined => bars[i]?.date;

  // Export. The figures resolve their own colours, so the markup in the DOM
  // is a complete file; nothing has to be re-rendered to save it.
  const layoutRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const saveFigure = (container: HTMLDivElement | null, name: string, caption: string) => {
    downloadSvg(container?.querySelector('svg') ?? null, { name, caption });
  };

  const currentSettings: GannTemplateSettings = {
    layout, originValue, increment, rings, direction, divisions, sides,
    priceUnits, timeUnits, fanDirection, anchorIndex, showGrid,
    pricePerCell: resolvedPricePerCell, barsPerCell: resolvedBarsPerCell, gridSize,
    // 0.82: the planetary projection too, which templates used to leave out.
    projection: { method, unitsPerDegree, turns, rootStep, rootSign, basePrice, baseLongitude, startPrice },
  };

  const applyTemplate = (settings: GannTemplateSettings) => {
    setLayout(settings.layout);
    setOriginValue(settings.originValue);
    setIncrement(settings.increment);
    setRings(settings.rings);
    setDirection(settings.direction);
    setDivisions(settings.divisions);
    setSides(settings.sides);
    setPriceUnits(settings.priceUnits);
    setTimeUnits(settings.timeUnits);
    setFanDirection(settings.fanDirection);
    setAnchorIndex(settings.anchorIndex);
    setShowGrid(settings.showGrid);
    setPricePerCell(settings.pricePerCell);
    setBarsPerCell(settings.barsPerCell);
    setGridSize(settings.gridSize);
    // A template saved before 0.82 has none: the projection is then left as it is.
    const p = readProjection(settings.projection);
    if (p) {
      setMethod(p.method);
      setUnitsPerDegree(p.unitsPerDegree);
      setTurns(p.turns);
      setRootStep(p.rootStep);
      setRootSign(p.rootSign);
      setBasePrice(p.basePrice);
      setBaseLongitude(p.baseLongitude);
      setStartPrice(p.startPrice);
    }
  };

  /*
   * Equinoxes and solstices are the Sun's ingresses into the cardinal signs,
   * which the engine already solves. Taking them from there rather than
   * computing them here keeps one definition of a solstice in the product.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const provider = await getProvider();
        const fromJd = momentJd(moment);
        const found = findIngresses(provider, {
          fromJd: fromJd - 183,
          toJd: fromJd + 549,
          bodies: ['sun'],
          // Equinoxes and solstices are the tropical ingresses, whatever zodiac the chart uses (0.83).
          zodiac: { kind: 'tropical' },
        }).filter((event) => ['aries', 'cancer', 'libra', 'capricorn'].includes(event.sign));
        if (live) {
          setSeasonalFailed(false);
          setSeasonal(found.map((event) => ({
            // The day it falls on at the place, not in UTC.
            date: localDateOf(event.utcIso, moment.place.timezone),
            // Named by season, not "Sun enters Aries", which in a sidereal chart happens ~24 days later (0.83).
            label: t(`gann.counts.season.${event.sign}` as 'gann.counts.season.aries'),
          })));
        }
      } catch (cause) {
        console.error('seasonal dates failed', cause);
        if (live) { setSeasonal([]); setSeasonalFailed(true); }
      }
    })();
    return () => { live = false; };
  }, [moment, t]);

  /*
   * Counted from the calculation date or, since 0.83, from the fan's anchor bar. A count in bars from the
   * calculation date needs that date to be a bar of the series.
   */
  const fromAnchor = countFrom === 'anchor' && anchorBar !== undefined;
  const countStart = fromAnchor ? { barIndex: resolvedAnchor, date: anchorBar.date } : { barIndex: momentBar ?? 0, date: moment.date };
  const countStartDate = d(`${countStart.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' });
  const countsPossible = countUnit === 'calendarDays' || fromAnchor || momentBar !== null;
  const counts = countsPossible ? timeCounts(countStart, COMMON_COUNTS, countUnit) : [];
  const seasonalFromAnchor = seasonalCounts(countStart, seasonal);
  /** A bar count's own date, or null past the loaded prices (0.83; it used to say only "bar N"). */
  const barDateOf = (i: number): string | null => {
    const b = bars[i];
    return b ? d(`${b.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) : null;
  };
  // The fan's scale draws every line flat: said, with round numbers offered, never set (0.83).
  /** The fan's 1×1 in price per bar, signed by its direction, as the grid's diagonal is (0.90). */
  const fanSlope = (fanDirection === 'up' ? 1 : -1) * (priceUnits / timeUnits);
  const flat = useMemo(() => (scaleUsable ? flatScale(bars.map((b) => b.close), priceUnits / timeUnits) : null), [bars, priceUnits, timeUnits, scaleUsable]);

  const chartNotes = annotations.filter((note) => note.kind === 'chart');
  const squareNotes = annotations.filter((note) => note.kind === 'square');

  // Short names in the price cells (0.77 square, 0.78 wheel and polygon): a full name ran out of its cell.
  const marks = projections.map((p) => ({
    value: p.price,
    label: shortName(p.body),
  }));
  /*
   * The same bodies at their own degrees, on the square's edge or the ring outside the wheel and polygon. The label drops
   * the node's "(mean node)"; the projection table and the caption name it.
   */
  const degreeMarks = skyPoints.map((p) => ({
    angle: p.longitude,
    label: `${bodyName(p.body).replace(/ \(.*\)$/, '')} ${n(Math.floor(p.longitude))}°`,
    // 0.77 square, 0.78 wheel and polygon: the name inside the figure; the key under it gives the full one.
    short: shortName(p.body),
    // Its drawn symbol beside the short name (0.78); the ascendant and midheaven have none.
    body: p.body,
  }));
  // As many decimals as the centre or the step has (0.91; it was 0 or 2, so 0.005 steps printed in pairs).
  const decimals = figureDecimals(originValue, increment);

  const wheelIsSmall = layout === 'circle' && circle !== null && wheelGeometry(circle, decimals, 520).fontSize < WHEEL_SMALL_FONT;

  return (
    <div className="flex flex-col gap-5">
      {/*
        Not dismissible, and first. Everything below draws lines on a price
        chart, which is exactly the shape of a forecasting product.
      */}
      <section className="as-card" style={{ borderColor: 'var(--as-accent)' }}>
        <p className="as-body">{t('gann.honesty')}</p>
      </section>

      <MomentCard {...at} />
      {/* Said on both pages that share it (0.102): changing it here changes Financial astrology too. */}
      <p className="as-fineprint -mt-2" data-part="moment-shared">{t('moment.shared')}</p>

      {/* The same price source and Fetch all market data button as Financial astrology (0.76): the fans' series comes from it. */}
      <PriceSourceBar />

      {/* ------------------------------------------------ Square of Nine */}
      <section className="as-card">
        <h2 className="as-h2">{t('gann.section.square')}</h2>

        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField
            label={t('gann.square.origin')} value={originValue} onChange={setOriginValue}
          />
          <NumberField
            label={t('gann.square.increment')} value={increment} onChange={setIncrement}
            step={0.25}
          />
          <NumberField
            label={t('gann.square.rings')} value={rings}
            onChange={(v) => setRings(Math.max(1, Math.min(20, Math.round(v))))} min={1}
          />
          {layout === 'square' ? (
            <label className={LABEL}>
              <span className="block font-medium">{t('gann.square.direction')}</span>
              <select
                className={`mt-1 ${FIELD}`}
                style={fieldStyle}
                value={direction}
                onChange={(e) => setDirection(e.target.value as SpiralDirection)}
              >
                <option value="clockwise">{t('gann.square.clockwise')}</option>
                <option value="anticlockwise">{t('gann.square.anticlockwise')}</option>
              </select>
            </label>
          ) : layout === 'circle' ? (
            <NumberField
              label={t('gann.layout.divisions')} value={divisions}
              onChange={(v) => setDivisions(Math.max(2, Math.min(90, Math.round(v))))} min={2}
            />
          ) : (
            <NumberField
              label={t('gann.layout.sides')} value={sides}
              onChange={(v) => setSides(Math.max(3, Math.min(12, Math.round(v))))} min={3}
            />
          )}
        </div>

        <label className={`${LABEL} mb-3 block`}>
          <span className="block font-medium">{t('gann.layout.label')}</span>
          <select
            className={`mt-1 ${FIELD} sm:max-w-xs`}
            style={fieldStyle}
            value={layout}
            onChange={(e) => setLayout(e.target.value as 'square' | 'circle' | 'polygon')}
          >
            <option value="square">{t('gann.layout.square')}</option>
            <option value="circle">{t('gann.layout.circle')}</option>
            <option value="polygon">{t('gann.layout.polygon')}</option>
          </select>
        </label>

        {squareProblem ? (
          <p className="as-body mb-3" role="alert" style={alertStyle}>{squareProblem}</p>
        ) : null}

        {layout === 'square' && square && refClose !== undefined && !closeOnSquare && squareRange ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="as-body" style={alertStyle}>
              {t('gann.square.outside', {
                date: refDate,
                close: n(refClose, { maximumFractionDigits: 2 }),
                min: n(squareRange.min, { maximumFractionDigits: 2 }),
                max: n(squareRange.max, { maximumFractionDigits: 2 }),
              })}
            </p>
            <button type="button" className="as-button-secondary" onClick={centreOnClose}>
              {t('gann.square.centreOnClose', { date: refDate })}
            </button>
          </div>
        ) : null}

        <FigureViewport boxRef={layoutRef}>{(zoom) => (layout === 'square' && square ? (
          <SquareOfNineFigure
            square={square}
            size={520}
            zoom={zoom}
            marks={[
              ...marks,
              ...squareNotes.map((note) => ({ value: note.value, label: note.text })),
            ]}
            degrees={degreeMarks}
            {...(closeOnSquare && refClose !== undefined ? { focusValue: refClose } : {})}
            decimals={decimals}
            className="mx-auto"
          />
        ) : layout !== 'square' && (layout === 'circle' ? circle : polygon) ? (
          <RadialLayoutFigure
            chart={(layout === 'circle' ? circle : polygon)!}
            size={520}
            zoom={zoom}
            marks={[
              ...marks,
              ...squareNotes.map((note) => ({ value: note.value, label: note.text })),
            ]}
            degrees={degreeMarks}
            decimals={decimals}
            className="mx-auto"
          />
        ) : null)}</FigureViewport>

        <p className="mt-3">
          <button
            type="button"
            className="as-button-secondary"
            disabled={increment === 0}
            onClick={() => saveFigure(
              layoutRef.current,
              `gann-${layout}`,
              `origin ${originValue}, step ${increment}`,
            )}
          >
            {t('gann.export')}
          </button>
        </p>

        {wheelIsSmall ? <p role="status" className="as-fineprint mt-3">{t('gann.layout.smallNumbers')}</p> : null}

        <p className="as-fineprint mt-3">
          {layout === 'square'
            ? t('gann.square.caption', {
                origin: n(originValue),
                increment: n(increment),
                direction: t(`gann.square.${direction}` as 'gann.square.clockwise'),
              })
            : t('gann.layout.caption', {
                origin: n(originValue),
                increment: n(increment),
                detail: layout === 'circle'
                  ? t('gann.layout.circleDetail', { divisions: n(divisions) })
                  : t('gann.layout.polygonDetail', { sides: n(sides) }),
              })}
        </p>
        <p className="as-fineprint mt-2">
          {layout === 'square' ? t('gann.square.gridVsAngle') : t('gann.layout.notTheSquare')}
        </p>
        {degreeMarks.length ? (
          <p className="as-body mt-2">
            {layout === 'square'
              ? <>{t('gann.square.twoMarks')} {t(direction === 'clockwise' ? 'gann.square.zeroClockwise' : 'gann.square.zeroAnticlockwise')}</>
              : <>{t('gann.layout.twoMarks')} {t(layout === 'circle' ? 'gann.layout.agreeCircle' : 'gann.layout.agreePolygon')}</>}
          </p>
        ) : null}

        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {refClose === undefined ? null : (
            <div>
              <dt className="text-xs uppercase tracking-wide" style={mutedStyle}>
                {t('gann.angle.of', { value: n(refClose, { maximumFractionDigits: 2 }) })}
              </dt>
              <dd className="tabular-nums" data-part="spiral-angle">
                {spiral === null ? t('gann.angle.none') : `${n(spiral, { maximumFractionDigits: 3 })}°`}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs uppercase tracking-wide" style={mutedStyle}>
              {t('gann.angle.valueAt', { angle: n(90), start: n(resolvedStart), turns: n(turns) })}
            </dt>
            <dd className="tabular-nums">
              {angleValue === null ? t('gann.angle.belowZero') : n(angleValue, { maximumFractionDigits: 3 })}
              <span className="block text-xs" style={mutedStyle} data-part="angle-rule">{angleRule}</span>
            </dd>
          </div>
        </dl>
      </section>

      {/* ----------------------------------------------------- the fan */}
      <section className="as-card">
        <h2 className="as-h2">{t('gann.section.fan')}</h2>

        {!series ? (
          <>
            {/*
              A reader who had a series a moment ago is told which one, not
              handed the same blank prompt as on their first visit.
            */}
            <p className="as-body">
              {seriesWas
                ? t('series.wasLoaded', {
                  symbol: seriesWas.symbol,
                  bars: n(seriesWas.bars),
                  first: seriesWas.firstDate,
                  last: seriesWas.lastDate,
                })
                : t('gann.fan.needsSeries')}
            </p>
            <Link to="/research?tab=signals" className="as-button-secondary">{t('gann.fan.openResearch')}</Link>
          </>
        ) : (
          <>
            <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <NumberField
                label={t('gann.fan.priceUnits')} value={priceUnits}
                onChange={setPriceUnits} step={0.1} min={0}
              />
              <NumberField
                label={t('gann.fan.timeUnits')} value={timeUnits}
                onChange={(v) => setTimeUnits(Math.max(1, Math.round(v)))} min={1}
              />
              <label className={LABEL}>
                <span className="block font-medium">{t('gann.fan.direction')}</span>
                <select
                  className={`mt-1 ${FIELD}`}
                  style={fieldStyle}
                  value={fanDirection}
                  onChange={(e) => setFanDirection(e.target.value as FanDirection)}
                >
                  <option value="up">{t('gann.fan.up')}</option>
                  <option value="down">{t('gann.fan.down')}</option>
                </select>
              </label>
              <NumberField
                label={t('gann.fan.anchorBar')} value={resolvedAnchor}
                onChange={(v) => setAnchorIndex(clampBar(v))}
                min={0}
                hint={anchorBar && anchorAt !== undefined ? t(
                  anchorBar.low === undefined ? 'gann.fan.anchorIsClose' : fanDirection === 'up' ? 'gann.fan.anchorIsLow' : 'gann.fan.anchorIsHigh',
                  {
                    date: anchorBar.date,
                    price: n(anchorAt, { maximumFractionDigits: 2 }),
                    last: n(bars.length - 1),
                  },
                ) : undefined}
              />
              {/* A date is how a reader knows a turning point; the bar number follows from it. */}
              <div className={LABEL}>
              <label className="block">
                <span className="block font-medium">{t('gann.fan.anchorDate')}</span>
                <input
                  type="date"
                  aria-describedby="gann-anchor-date-hint"
                  className={`mt-1 ${FIELD}`}
                  style={fieldStyle}
                  min={bars[0]?.date}
                  max={bars[bars.length - 1]?.date}
                  value={anchorBar?.date ?? ''}
                  onChange={(e) => {
                    const at = bars.findIndex((b) => b.date >= e.target.value);
                    if (e.target.value) setAnchorIndex(at === -1 ? bars.length - 1 : at);
                  }}
                />
              </label>
              <span id="gann-anchor-date-hint" className="mt-1 block text-xs" style={mutedStyle}>{t('gann.fan.anchorDateHint')}</span>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="as-button-secondary"
                onClick={() => { setAnchorIndex(extremes.lowIndex); setFanDirection('up'); }}
              >
                {t('gann.fan.useLow')}
              </button>
              <button
                type="button"
                className="as-button-secondary"
                onClick={() => { setAnchorIndex(extremes.highIndex); setFanDirection('down'); }}
              >
                {t('gann.fan.useHigh')}
              </button>
              <button
                type="button"
                className="as-button-secondary"
                disabled={!momentAnchors}
                onClick={() => setAnchorIndex(null)}
              >
                {t('gann.fan.useMoment')}
              </button>
              <button
                type="button"
                className="as-button-secondary"
                disabled={!anchorBar || anchorBar.date === moment.date}
                onClick={() => { if (anchorBar) useMoment.getState().update({ date: anchorBar.date }); }}
              >
                {t('gann.fan.makeMoment')}
              </button>
            </div>
            {momentAnchors ? null : (
              <p className="as-fineprint mb-3">{t('gann.fan.momentOutside', { date: moment.date, first: bars[0]?.date ?? '', last: bars[bars.length - 1]?.date ?? '' })}</p>
            )}

            <div className="mb-3 flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={showGrid}
                  onChange={() => setShowGrid((v) => !v)}
                />
                {t('gann.grid.show')}
              </label>
              {showGrid ? (
                <>
                  <NumberField
                    label={t('gann.grid.pricePerCell')} value={resolvedPricePerCell}
                    onChange={setPricePerCell} step={0.1} min={0}
                  />
                  <NumberField
                    label={t('gann.grid.barsPerCell')} value={resolvedBarsPerCell}
                    onChange={(v) => setBarsPerCell(Math.max(1, Math.round(v)))} min={1}
                  />
                  <NumberField
                    label={t('gann.grid.size')} value={gridSize}
                    onChange={(v) => setGridSize(Math.max(1, Math.round(v)))} min={1}
                  />
                </>
              ) : null}
            </div>

            {showGrid && grid ? (
              <p className="as-fineprint mb-3">
                {t('gann.grid.caption', {
                  size: n(gridSize),
                  price: n(resolvedPricePerCell),
                  bars: n(resolvedBarsPerCell),
                  half: n(grid.levels.find((l) => l.label === '1/2')?.price ?? 0,
                    { maximumFractionDigits: 2 }),
                })}
                {' '}
                {/*
                  Computed, not asserted. The diagonal equals the 1×1 only
                  while the two scales agree, and both are editable.
                */}
                {/* Both signed (0.90): a falling fan's 1×1 falls, as the grid's diagonal does. */}
                {sameSlope(grid.diagonalSlopePerBar, fanSlope)
                  ? t('gann.grid.diagonalSame', {
                    slope: n(grid.diagonalSlopePerBar, { maximumFractionDigits: 4 }),
                  })
                  : t('gann.grid.diagonalDiffers', {
                    grid: n(grid.diagonalSlopePerBar, { maximumFractionDigits: 4 }),
                    fan: n(fanSlope, { maximumFractionDigits: 4 }),
                  })}
              </p>
            ) : null}

            {!scaleUsable ? (
              <p className="as-body" role="alert" style={{ color: 'var(--as-warning)' }}>
                {t('gann.fan.scaleRequired')}
              </p>
            ) : null}
            {flat ? (
              <div className="as-body mb-3" role="status" data-part="flat-scale">
                <p className="mb-2">
                  {t('gann.fan.flat', {
                    price: n(priceUnits / timeUnits, { maximumFractionDigits: 4 }),
                    rise: n(flat.rise, { maximumFractionDigits: 2 }),
                    range: n(flat.range, { maximumFractionDigits: 2 }),
                  })}
                </p>
                <div className="flex flex-wrap gap-2">
                  {flat.offers.map((v) => (
                    <button key={v} type="button" className="as-button-secondary"
                      onClick={() => setPriceUnits(Number((v * timeUnits).toPrecision(6)))}>
                      {t('gann.fan.flatOffer', { price: n(v) })}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div ref={chartRef}>
            <GannFanFigure
              points={points}
              {...(fan ? { fan } : {})}
              {...(grid ? { grid } : {})}
              notes={chartNotes.map((note) => ({
                id: note.id, barIndex: note.barIndex, price: note.price, text: note.text,
              }))}
              // Every row of the projection table (0.90; it was the first five, Sun to Mars, unsaid).
              priceLines={projections.map((p) => ({
                price: p.price,
                label: bodyName(p.body).replace(/ \(.*\)$/, ''),
              }))}
              scaleCaption={
                scaleUsable
                  ? t('gann.fan.scaleCaption', { price: n(priceUnits), bars: n(timeUnits) })
                  : ''
              }
              className="w-full"
            />
            </div>

            <p className="mt-3">
              <button
                type="button"
                className="as-button-secondary"
                onClick={() => saveFigure(
                  chartRef.current,
                  'gann-fan',
                  scaleUsable
                    ? `1x1 = ${priceUnits} price per ${timeUnits} bar(s)`
                    : 'no scale set',
                )}
              >
                {t('gann.export')}
              </button>
            </p>

            {projections.length ? (
              <p className="as-fineprint mt-3" data-part="fan-price-lines">{t('gann.fan.priceLines', { count: n(projections.length) })}</p>
            ) : null}
            <FinePrint className="mt-3" text={t('gann.fan.barsNotDays')} />
            <FinePrint className="mt-1" text={t('gann.export.note')} />

            {fan ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                      <th className={TH} style={mutedStyle}>{t('gann.column.line')}</th>
                      <th className={TH} style={mutedStyle}>{t('gann.column.slope')}</th>
                      <th className={TH} style={mutedStyle}>{t('gann.column.atLast')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fan.lines.map((line) => (
                      <tr key={line.label} style={{ borderBottom: '1px solid var(--as-border)' }}>
                        <th
                          scope="row"
                          className={`${TD} text-left`}
                          style={{ fontWeight: line.isPrimary ? 600 : 400 }}
                        >
                          {line.label}
                        </th>
                        <td className={TD}>
                          {n(line.slopePerBar, { maximumFractionDigits: 4 })}
                        </td>
                        <td className={TD}>
                          {n(priceAt(fan, line, bars.length - 1), { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {measured ? (
              <>
                <h3 className="as-h3 mt-4">{t('gann.section.measure')}</h3>
                <p className="as-body">
                  {t('gann.measure.caption', {
                    bars: n(measured.bars),
                    change: n(measured.priceChange, { maximumFractionDigits: 2 }),
                    ratio: n(measured.inUnitSlopes, { maximumFractionDigits: 3 }),
                    nearest: `${measured.nearestRatio.price}×${measured.nearestRatio.time}`,
                    error: n(measured.errorToNearest * 100, { maximumFractionDigits: 1 }),
                  })}
                </p>
                <p className="as-fineprint mt-2">
                  {t('gann.measure.degreesCaption', {
                    degrees: n(measured.degrees, { maximumFractionDigits: 2 }),
                  })}
                </p>
              </>
            ) : null}
          </>
        )}
      </section>

      {/* ---------------------------------------------- the projection */}
      <section className="as-card">
        <h2 className="as-h2">{t('gann.section.projection')}</h2>

        {!chart ? (
          <p className="as-body" role="status">{at.failed ? t('fa.moment.failed') : t('fa.status.running')}</p>
        ) : (
          <>
            <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={LABEL}>
                <span className="block font-medium">{t('gann.projection.method')}</span>
                <select
                  className={`mt-1 ${FIELD}`}
                  style={fieldStyle}
                  value={method}
                  onChange={(e) => setMethod(e.target.value as 'linear' | 'square')}
                >
                  <option value="linear">{t('gann.projection.linear')}</option>
                  <option value="square">{t('gann.projection.square')}</option>
                </select>
              </label>

              {method === 'linear' ? (
                <>
                  <NumberField
                    label={t('gann.projection.unitsPerDegree')} value={unitsPerDegree}
                    onChange={setUnitsPerDegree} step={0.1}
                  />
                  <NumberField
                    label={t('gann.projection.basePrice')} value={resolvedBasePrice}
                    onChange={setBasePrice} step={0.1}
                  />
                  <NumberField
                    label={t('gann.projection.baseLongitude')} value={baseLongitude}
                    onChange={setBaseLongitude} step={1}
                  />
                </>
              ) : (
                <>
                  <div>
                    <NumberField
                      label={t('gann.projection.startPrice')} value={resolvedStart}
                      onChange={setStartPrice} step={1} min={0}
                      hint={startPrice !== null
                        ? t('gann.projection.startOwn')
                        : refClose !== undefined
                          ? t('gann.projection.startClose', { date: refDate })
                          : t('gann.projection.startCentre')}
                    />
                    {startPrice !== null && refClose !== undefined ? (
                      <button type="button" className="as-button-secondary mt-2" data-part="start-close" onClick={() => setStartPrice(null)}>
                        {t('gann.projection.useClose', { date: refDate })}
                      </button>
                    ) : null}
                  </div>
                  <NumberField
                    label={t('gann.projection.turns')} value={turns}
                    onChange={(v) => setTurns(Math.max(0, Math.round(v)))} min={0}
                  />
                  <div className="grid grid-cols-[5rem_1fr] gap-x-3">
                    <label className={LABEL}>
                      <span className="block font-medium">{t('gann.projection.sign')}</span>
                      <select
                        className={`mt-1 ${FIELD}`}
                        style={fieldStyle}
                        value={rootSign}
                        onChange={(e) => setRootSign(e.target.value as 'plus' | 'minus')}
                      >
                        <option value="plus">+</option>
                        <option value="minus">−</option>
                      </select>
                    </label>
                    <NumberField
                      label={t('gann.projection.rootPerTurn')} value={rootStep} min={0}
                      // A minus typed in the box turns the sign: the box itself holds the size.
                      onChange={(v) => { if (v < 0) setRootSign('minus'); setRootStep(Math.abs(v)); }} step={0.25}
                      hint={offDegree ? t('gann.projection.rootPerTurnOff') : t('gann.projection.rootPerTurnHint')}
                    />
                  </div>
                </>
              )}

              {method === 'square' && refClose !== undefined ? (
                <div className="flex items-end">
                  <button
                    type="button"
                    className="as-button-secondary"
                    // 0.82: every body is looked at, and any number of turns (it was the Sun alone, up to turn 60).
                    onClick={() => setTurns(nearestTurnOfAny(
                      skyPoints.map((p) => p.longitude),
                      refClose,
                      Math.max(resolvedStart, 0),
                      rootPerTurn,
                      readDirection,
                    ))}
                  >
                    {t('gann.projection.nearestTurn', { date: refDate })}
                  </button>
                </div>
              ) : null}
            </div>

            {method === 'square' ? (
              <FinePrint className="mb-3" text={t('gann.projection.turnWarning')} />
            ) : null}
            {projectionResult === null ? (
              <p className="as-body mb-3" role="alert" style={alertStyle}>{t('gann.projection.failed')}</p>
            ) : null}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                    <th className={TH} style={mutedStyle}>{t('gann.column.body')}</th>
                    <th className={TH} style={mutedStyle}>{t('gann.column.longitude')}</th>
                    <th className={TH} style={mutedStyle}>{t('gann.column.price')}</th>
                    <th className={TH} style={mutedStyle}>{t('gann.column.derivation')}</th>
                  </tr>
                </thead>
                <tbody>
                  {projections.map((p) => (
                    <tr key={p.body} style={{ borderBottom: '1px solid var(--as-border)' }}>
                      <th scope="row" className={`${TD} text-left font-normal`}>
                        {bodyName(p.body)}
                      </th>
                      <td className={TD}>
                        {n(p.longitude, { maximumFractionDigits: 4 })}°
                      </td>
                      <td className={TD}>{n(p.price, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="px-2 py-1.5 text-xs" style={mutedStyle}>{p.derivation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 border-t pt-4" style={{ borderColor: 'var(--as-border)' }} data-part="band">
              <h3 className="as-label mb-3">{t('gann.band.heading')}</h3>
              {/* The picker's button is 16rem wide from sm up, so its column is too. */}
              <div className="mb-3 grid gap-3 sm:grid-cols-[16rem_minmax(0,1fr)] lg:grid-cols-[16rem_repeat(3,minmax(0,1fr))]">
                <div className={LABEL}>
                  <span id={`${uid}band-pick`} className="block font-medium">{t('gann.band.instrument')}</span>
                  <div className="mt-1">
                    <InstrumentPicker value={bandPick} onChange={(id) => { setBandPick(id); setBandOwn(null); }} labelId={`${uid}band-pick`} />
                  </div>
                </div>
                <label className={LABEL}>
                  <span className="block font-medium">{t('gann.band.date')}</span>
                  <input type="date" className={`mt-1 ${FIELD}`} style={fieldStyle} value={moment.date}
                    onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) useMoment.getState().update({ date: e.target.value }); }} />
                </label>
                <label className={LABEL}>
                  <span className="block font-medium">{t('gann.band.time')}</span>
                  <input type="time" className={`mt-1 ${FIELD}`} style={fieldStyle} value={moment.time}
                    onChange={(e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) useMoment.getState().update({ time: e.target.value }); }} />
                </label>
                <div>
                  <NumberField
                    label={t('gann.band.startPrice')} value={bandStart}
                    onChange={setBandOwn} step={1} min={0}
                    hint={bandOwn !== null
                      ? t('gann.band.startOwn')
                      : bandBar
                        ? t('gann.band.startClose', { code: bandCode, date: d(`${bandBar.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) })
                        : bandBusy ? t('gann.band.loading', { code: bandCode }) : t('gann.band.noData', { code: bandCode })}
                  />
                  {bandOwn !== null && bandBar ? (
                    <button type="button" className="as-button-secondary mt-2" onClick={() => setBandOwn(null)}>
                      {t('gann.band.useClose', { code: bandCode })}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="as-fineprint mb-3">{t('gann.band.shared')}</p>
              {band === null ? (
                <p className="as-body" role="alert" style={alertStyle}>{t('gann.band.negative')}</p>
              ) : (
                <>
                  <p className="as-body as-deg mb-1" data-part="band-formula">
                    {t('gann.band.formula', {
                      start: n(bandStart, { maximumFractionDigits: 4 }),
                      ratio: n(band.ratio, { maximumFractionDigits: 4 }),
                      whole: n(band.whole), base: n(band.base),
                    })}
                  </p>
                  <p className="as-fineprint">{t('gann.band.rule', { base: n(band.base) })}</p>
                  <p className="as-fineprint">{t('gann.band.rule1', { base: n(band.base), base1: n(band.base + 360) })}</p>
                  <p className="as-fineprint mb-3">{t('gann.band.rule2', { base: n(band.base), base2: n(band.base - 360) })}</p>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                          <th className={TH} style={mutedStyle}>{t('gann.column.body')}</th>
                          <th className={TH} style={mutedStyle}>{t('gann.column.longitude')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.lower')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.upper')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.lower1')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.upper1')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.lower2')}</th>
                          <th className={`${TH} text-right`} style={mutedStyle}>{t('gann.column.upper2')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projections.map((p) => (
                          <tr key={p.body} style={{ borderBottom: '1px solid var(--as-border)' }}>
                            <th scope="row" className={`${TD} text-left font-normal`}>{bodyName(p.body)}</th>
                            <td className={TD}>{n(p.longitude, { maximumFractionDigits: 4 })}°</td>
                            <td className={`${TD} text-right`}>{n(band.base - p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td className={`${TD} text-right`}>{n(band.base + p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            {/* The next circle up: 2nd final value = final value + 360. */}
                            <td className={`${TD} text-right`}>{n(band.base + 360 - p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td className={`${TD} text-right`}>{n(band.base + 360 + p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            {/* The circle below: 3rd final value = final value − 360. */}
                            <td className={`${TD} text-right`}>{n(band.base - 360 - p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td className={`${TD} text-right`}>{n(band.base - 360 + p.longitude, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <p className="as-fineprint mt-3">
              {t('gann.projection.zodiacCaption', {
                zodiac: t(`zodiac.${chart.settings.zodiac.kind}` as 'zodiac.tropical'),
                date: moment.date, time: moment.time, place: moment.place.label, node: t(`nodeType.${moment.settings.nodeType}`),
              })}
            </p>
          </>
        )}
      </section>

      {/* ------------------------------------------- planet degrees over time (0.67) */}
      <Suspense fallback={<p className="as-body as-text-muted" role="status">{t('fa.pl.working')}</p>}>
        <PlanetPathsTab headingClass="as-h2" linkable={false} />
      </Suspense>

      {/* ------------------------------------------- time counts */}
      <section className="as-card">
          <h2 className="as-h2">{t('gann.counts.heading')}</h2>
          <p className="as-body mb-3">{t('gann.counts.whatTheyAre')}</p>

          <div className="mb-3 grid gap-3 sm:grid-cols-2 sm:max-w-2xl">
            <label className={`${LABEL} block`}>
              <span className="block font-medium">{t('gann.counts.from')}</span>
              <select
                className={`mt-1 ${FIELD}`}
                style={fieldStyle}
                value={fromAnchor ? 'anchor' : 'moment'}
                onChange={(e) => setCountFrom(e.target.value as 'moment' | 'anchor')}
                data-part="count-from"
              >
                <option value="moment">{t('gann.counts.from.moment', { date: d(`${moment.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) })}</option>
                <option value="anchor" disabled={!anchorBar}>
                  {anchorBar
                    ? t('gann.counts.from.anchor', { date: d(`${anchorBar.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' }) })
                    : t('gann.counts.from.noAnchor')}
                </option>
              </select>
            </label>
            <label className={`${LABEL} block`}>
              <span className="block font-medium">{t('gann.counts.unit')}</span>
              <select
                className={`mt-1 ${FIELD}`}
                style={fieldStyle}
                value={countUnit}
                onChange={(e) => setCountUnit(e.target.value as 'bars' | 'calendarDays')}
              >
                <option value="calendarDays">{t('gann.counts.unit.days')}</option>
                <option value="bars">{t('gann.counts.unit.bars')}</option>
              </select>
            </label>
          </div>

          {countsPossible ? null : <p className="as-body mb-3" role="status" style={alertStyle}>{t('gann.counts.noBar', { date: moment.date })}</p>}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--as-border)' }}>
                  <th className={TH} style={mutedStyle}>{t('gann.counts.column.count')}</th>
                  <th className={TH} style={mutedStyle}>{t('gann.counts.column.lands')}</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((entry) => (
                  <tr key={entry.label} style={{ borderBottom: '1px solid var(--as-border)' }}>
                    <th scope="row" className={`${TD} text-left font-normal`}>{entry.label}</th>
                    <td className={TD}>
                      {entry.date
                        ? d(`${entry.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' })
                        : barDateOf(entry.barIndex ?? 0) !== null
                          ? t('gann.counts.barOn', { bar: n(entry.barIndex ?? 0), date: barDateOf(entry.barIndex ?? 0)! })
                          : t('gann.counts.barPast', { bar: n(entry.barIndex ?? 0) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {seasonalFailed ? (
            <>
              <h3 className="as-h3 mt-4">{t('gann.counts.seasonal')}</h3>
              <p className="as-body" role="alert" style={alertStyle}>{t('gann.counts.seasonalFailed')}</p>
            </>
          ) : null}
          {!seasonalFailed && seasonalFromAnchor.length > 0 ? (
            <>
              <h3 className="as-h3 mt-4">{t('gann.counts.seasonal')}</h3>
              <FinePrint className="mb-2" text={t('gann.counts.seasonalSource')} />
              <ul className="as-list">
                {seasonalFromAnchor.map((entry) => (
                  <li key={entry.date} className="text-sm">
                    <span className="tabular-nums">
                      {d(`${entry.date}T00:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' })}
                    </span>
                    {' — '}
                    {entry.label}
                    <span style={mutedStyle}>
                      {' '}
                      ({entry.daysFromAnchor < 0
                        ? t('gann.counts.daysBefore', { days: n(-entry.daysFromAnchor), date: countStartDate })
                        : t('gann.counts.daysFrom', { days: n(entry.daysFromAnchor), date: countStartDate })})
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <FinePrint className="mt-3" text={t('gann.counts.notAForecast')} />
      </section>

      {/* ------------------------------------- notes and templates */}
      <section className="as-card">
        <h2 className="as-h2">{t('gann.notes.heading')}</h2>
        <FinePrint className="mb-3" text={t('gann.notes.pinned')} />

        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={`${LABEL} lg:col-span-2`}>
            <span className="block font-medium">{t('gann.notes.text')}</span>
            <input
              type="text"
              className={`mt-1 ${FIELD}`}
              style={fieldStyle}
              value={noteText}
              maxLength={120}
              onChange={(e) => setNoteText(e.target.value)}
            />
          </label>
          <NumberField
            label={t('gann.notes.bar')} value={noteBar}
            onChange={(v) => setNoteBar(bars.length ? clampBar(v) : Math.max(0, Math.round(v)))} min={0}
            hint={barDate(noteBar) ? t('gann.notes.barIs', { date: barDate(noteBar)! }) : undefined}
          />
          <NumberField
            label={t('gann.notes.price')} value={notePrice}
            onChange={setNotePrice} step={0.1}
          />
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="as-button-secondary"
            disabled={!noteText.trim() || !series}
            onClick={() => {
              addAnnotation({
                kind: 'chart', text: noteText, barIndex: noteBar, price: notePrice,
              });
              setNoteText('');
            }}
          >
            {t('gann.notes.pinToChart')}
          </button>
          <button
            type="button"
            className="as-button-secondary"
            disabled={!noteText.trim()}
            onClick={() => {
              addAnnotation({ kind: 'square', text: noteText, value: notePrice });
              setNoteText('');
            }}
          >
            {t('gann.notes.pinToValue')}
          </button>
        </div>

        {annotations.length === 0 ? (
          <p className="as-body" style={mutedStyle}>{t('gann.notes.none')}</p>
        ) : (
          <ul className="as-list">
            {annotations.map((note) => (
              <li key={note.id} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span>{note.text}</span>
                <span style={mutedStyle}>
                  {note.kind === 'chart'
                    ? t('gann.notes.atBar', {
                        bar: n(note.barIndex),
                        price: n(note.price, { maximumFractionDigits: 2 }),
                      })
                    : t('gann.notes.atValue', {
                        value: n(note.value, { maximumFractionDigits: 2 }),
                      })}
                </span>
                <button
                  type="button"
                  className={TEXT_BUTTON}
                  style={mutedStyle}
                  onClick={() => {
                    setRemoved({ kind: 'note', item: note, index: annotations.findIndex((a) => a.id === note.id) });
                    deleteAnnotation(note.id);
                  }}
                >
                  {t('gann.notes.remove')}
                </button>
              </li>
            ))}
          </ul>
        )}

        {removed?.kind === 'note' ? (
          <UndoLine
            text={t('gann.removed', { name: removed.item.text })}
            onUndo={() => { restoreAnnotation(removed.item, removed.index); setRemoved(null); }}
          />
        ) : null}

        <h3 className="as-h3 mt-4">{t('gann.templates.heading')}</h3>
        <FinePrint className="mb-2" text={t('gann.templates.what')} />
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <label className={LABEL}>
            <span className="block font-medium">{t('gann.templates.name')}</span>
            <input
              type="text"
              className={`mt-1 ${FIELD}`}
              style={fieldStyle}
              value={templateName}
              maxLength={60}
              onChange={(e) => setTemplateName(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="as-button-secondary"
            disabled={!templateName.trim()}
            onClick={() => { saveTemplate(templateName, currentSettings); setTemplateName(''); setRemoved(null); }}
          >
            {t('gann.templates.save')}
          </button>
        </div>

        {templates.length === 0 ? (
          <p className="as-body" style={mutedStyle}>{t('gann.templates.none')}</p>
        ) : (
          <ul className="as-list">
            {templates.map((template) => (
              <li key={template.id} className="flex flex-wrap items-center gap-x-3 text-sm">
                <button
                  type="button"
                  className="as-button-secondary"
                  onClick={() => applyTemplate(template.settings)}
                >
                  {template.name}
                </button>
                <span className="as-fineprint">
                  {d(template.savedIso, { dateStyle: 'medium' })}
                </span>
                <button
                  type="button"
                  className={TEXT_BUTTON}
                  style={mutedStyle}
                  onClick={() => {
                    setRemoved({ kind: 'template', item: template, index: templates.findIndex((x) => x.id === template.id) });
                    deleteTemplate(template.id);
                  }}
                >
                  {t('gann.notes.remove')}
                </button>
              </li>
            ))}
          </ul>
        )}

        {removed?.kind === 'template' ? (
          <UndoLine
            text={t('gann.removed', { name: removed.item.name })}
            onUndo={() => { restoreTemplate(removed.item, removed.index); setRemoved(null); }}
          />
        ) : null}

        <FinePrint className="mt-3" text={t('gann.notes.kept')} />
      </section>

      <FinePrint text={t('gann.conventions')} />
    </div>
  );
}

/** "Removed X. Undo" — a removal is one tap, so taking it back is one tap too (0.48). */
function UndoLine({ text, onUndo }: { readonly text: string; readonly onUndo: () => void }): JSX.Element {
  const { t } = useTranslator();
  return (
    <p className="as-body mt-2 flex flex-wrap items-center gap-x-2 text-sm" role="status">
      <span>{text}</span>
      <button type="button" className={TEXT_BUTTON} onClick={onUndo}>{t('gann.undo')}</button>
    </p>
  );
}
