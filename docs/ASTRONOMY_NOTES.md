# Astronomy Notes — formulas, assumptions, and measured tolerances

This document records what the engine assumes, and the **measured** evidence for
those assumptions. Every number below was produced by a script on this machine,
not quoted from memory. Re-run the spikes in `scratch/` to reproduce.

Machine of record: Windows 11, Node v24.12.0, `sweph` 2.10.03, `swisseph-wasm` 0.1.0.
Measured 2026-08-24.

---

## 1. Which ephemeris the engine uses

**Decision: `swisseph-wasm` is the single source of truth in every environment** —
browser, Capacitor/Android, Node, and the test suite.

This is a deliberate change from the original plan, which proposed a WASM
provider for the browser and a native `sweph` provider for Node/CI. Three
measurements drove the change:

| Measurement | Result |
|---|---|
| WASM vs native throughput | **1.01×** — 79,449 vs 80,171 `calc_ut` calls/sec |
| Swiss Ephemeris version | **identical** (2.10.03 both) |
| WASM bundled data | `swisseph.data`, 2.1 MB Emscripten-preloaded FS containing the `.se1` files |

Because WASM costs nothing in speed and ships its own data, a second provider
would buy no performance while costing determinism. **One implementation means
the web app, the Android app, the PDF reports and the tests all produce
bit-identical numbers**, which is what spec rule 54 requires.

`sweph` (native) is retained in `devDependencies` **only as an independent
oracle** for the reference suite. Cross-checking against a separately-built
implementation is stronger verification than testing the same binding twice.

### Divergence between the two builds

Both are Swiss Ephemeris 2.10.03 but ship different ephemeris data vintages, so
they do not agree exactly. Measured over **1800–2400 CE, ~5,900 samples per body**
(every 37.1 days), ecliptic longitude:

| Body | mean (″) | max (″) | oracle tolerance |
|---|---:|---:|---:|
| Sun | 0.0060 | 0.0227 | ±0.1″ |
| Moon | 0.0661 | 0.3151 | ±0.5″ |
| Mercury | 0.0069 | 0.0453 | ±0.1″ |
| Venus | 0.0060 | 0.0261 | ±0.1″ |
| Mars | 0.0098 | 0.1193 | ±0.5″ |
| Jupiter | 0.0219 | 0.0694 | ±0.1″ |
| Saturn | 0.0025 | 0.0098 | ±0.1″ |
| Uranus | 0.1541 | 0.4484 | ±0.5″ |
| Neptune | 0.3810 | 1.0202 | ±2″ |
| Pluto | 0.4549 | 1.6656 | ±2″ |
| True Node | 0.0249 | 0.1405 | ±0.5″ |
| Chiron | 0.3050 | 2.1141 | ±5″ |

Divergence is largest for slow, distant bodies and grows toward the edges of the
file range — the signature of a different base JPL development ephemeris.

**Astrological significance: none.** The worst case is 2.1″ ≈ 0.0006°, while
aspect orbs are measured in whole degrees. It matters only as a test tolerance.

Houses and ayanamsha agree far more closely:

- Placidus cusps, ASC and MC: **identical to all printed digits** (Mumbai, 1947-08-15).
- Lahiri ayanamsha: agreement to **1.1e-9 arcsec**.

---

## 2. Ephemeris coverage and the silent-fallback hazard

The bundled `.se1` set covers **1800-01-02 to about 2400-01-10 CE**. This
was measured in 0.43 by reading the returned flag every five days from 1700
to 2500. Midnight on 1 January 1800 is already Moshier. Chiron has its own
file and range. The earlier probe ("1799 fails, 1800–2400 succeed") sampled
too coarsely to see either edge.

**Swiss Ephemeris does not fail loudly outside that range. It silently
substitutes the lower-precision Moshier ephemeris and still returns a
plausible number.** Measured at 1799-01-01 requesting `SEFLG_SWIEPH`:

```
returned flag = 260  ->  SWIEPH bit CLEAR, MOSEPH bit SET
error         = "SwissEph file 'sepl_12.se1' not found ... using Moshier eph.;"
longitude     = 281.181022     <-- still returned, looks perfectly normal
```

Compare 2000-01-01, which succeeds: `returned flag = 258` (SWIEPH bit set), empty error.

**Engine requirement.** The ephemeris provider MUST compare the *requested*
flags against the *returned* flags and report which ephemeris actually produced
each result. Since 0.43 it does:
- the swisseph-wasm wrapper discards the flag, so the provider calls
  `swe_calc_ut` through the Emscripten module itself;
- `BodyPosition.source` comes from the flag, and
  `sourceBasis: 'returned-flag'` says so;
- the date range is used only if a binding hides the module. A caller must never be able to receive Moshier-precision data
believing it is Swiss. The UI labels it; it is never silently substituted.

Moshier's own accuracy is ~1″ and it covers 3000 BCE – 3000 CE with no data
files, so it remains a legitimate *labelled* fallback for out-of-range research
dates — just never an unannounced one.

---

## 3. Angle conventions

- All longitudes are normalised to `[0, 360)` by `norm360`.
- Signed separations use `(-180, 180]` via `norm180`.
- **Inline `% 360` is banned.** It returns negative values for negative inputs;
  `norm360(-1)` must be `359`, which bare `%` gets wrong.
- Negative zero is collapsed to `0` so equality checks behave.

### Degenerate case at exactly 180°

The `(-180, 180]` convention maps −180 onto +180, so `signedDelta(a, b)` and
`signedDelta(b, a)` are **both +180** at an exact opposition — antisymmetry does
not hold there. This is a property of the geometry, not a defect: 180°
clockwise and 180° counter-clockwise are the same point, so no "shorter arc"
exists to take a sign from.

**Consequence:** applying/separating at an exact opposition must be decided by
**relative speed**, never by the sign of the delta. Locked in by
`test/unit/angles.test.ts`.

---

## 4. Exact events are solved, not scanned

Exact aspect times, returns and transit hits are found by bracketing a sign
change (`findBrackets`) and converging with **Brent's method** (`brentRoot`),
default tolerance 1e-9 days (~0.1 ms).

`brentRoot` **throws** when the interval does not bracket a root. A silent
"closest guess" would surface as a plausible but wrong event time in a chart.

### The scan-step trap

`findBrackets` samples at a fixed step. **Two roots inside one step cancel and
are both missed.** Callers must choose the step from the physics of the bodies
involved — for a retrograde planet crossing the same aspect three times, well
under the shortest pass. This failure mode is pinned by a test
(`roots.test.ts`) rather than left as folklore.

---

## 5. Time

- ΔT is delegated to Swiss Ephemeris via `calc_ut`. Never hand-converted.
- Civil time → UTC uses Luxon against the IANA TZDB through the platform ICU,
  giving genuine historical DST and pre-standardisation LMT offsets.
- **The current UTC offset is never assumed to apply to a historical date.**

---

## 6. Open items

- Cross-check a small set of reference charts against an independent
  third-party calculator (not either Swiss build) and record results here.
- Confirm `swisseph-wasm` loads its `.data` asset correctly under Vite and
  inside the Capacitor WebView.
- Licensing: see `docs/LICENSING.md` — unresolved, blocks distribution only.

---

## 7. Chart rendering notes

### Colours are resolved in JavaScript, not by CSS variables

The wheel emits literal colour values. An earlier version used
`var(--astro-ink, #1f2937)` with fallbacks, which looks reasonable and works in
a browser — but `var()` resolves only against a live CSS cascade. A standalone
SVG rasteriser, of the kind used for **PDF export, print output and server-side
thumbnails**, has no cascade: it renders every such value as black. The first
rasterisation of the wheel came out as a solid black square.

Theming is unaffected — a `theme` prop takes a partial `ChartTheme` — but the
emitted SVG is self-contained. Guarded by a test asserting the output contains
no `var(--`.

### Glyph placement is exact, not iterative

Overlapping planet glyphs are spread by cutting the circle at its widest gap and
solving the minimum-separation constraint as isotonic regression
(pool-adjacent-violators), which gives the arrangement with the least total
displacement in linear time.

The first implementation relaxed the constraints repeatedly instead. Spreading
one cluster pushed it into its neighbour, which re-merged them, and the two
states alternated indefinitely — it converged only asymptotically and never
actually reached the requested separation (measured 7.998 against a target of
8). Displaced glyphs draw a leader line back to their true longitude, so the
wheel never misrepresents where a body actually is.

### Orientation

One function, `longitudeToAngle`, fixes the convention: `t = 180 + (lambda -
ascendant)`, with `y` negated to counter SVG's downward axis. That places the
Ascendant due left, MC at top, Descendant right and IC at bottom, with longitude
running counter-clockwise. Everything else derives from it, so there is exactly
one place the convention can be wrong — and it is asserted directly.

---

## 8. Transit search

### An aspect must not match its own opposite

The signed aspect error is zero at the aspect and smooth through it, but it is
**discontinuous half a circle away**, where it jumps between +180 and -180. That
jump is a sign change, so an unguarded bracket scan reads it as a root and
Brent's method converges on it.

The symptom was quiet and convincing. Searching for the Sun **conjunct** 0°
Aries returned both the March equinox (correct) and the September equinox, where
the Sun is 180° away. A list of "new moons" contained the full moons. Every date
was a real astronomical event, just the wrong one, so nothing looked broken —
only checking the reported longitude at each returned time exposed it.

Two guards, both cheap:

- a bracket whose endpoints differ by more than 180° is a wrap, not a crossing,
  and is skipped;
- any root that survives must satisfy |f| < 1e-4 — at a discontinuity Brent
  converges on the jump, where |f| is about 180.

Pinned by `test/integration/transits.test.ts`, which asserts that every reported
hit sits at its own aspect angle.

### Verification

Exact times are checked against independently published events rather than
against this engine's own output:

| Event (2024) | Published | Computed |
|---|---|---|
| March equinox | 03:06 UTC | 03:06:24 |
| June solstice | 20:51 UTC | 20:51:00 |
| September equinox | 12:44 UTC | 12:43:40 |
| December solstice | 09:21 UTC | 09:20:34 |
| New moon, 11 Jan | 11:57 UTC | 11:57:25 |

The native oracle is then queried at each computed instant; residuals are under
0.01 arcsecond.

### Native oracle state is process-wide

`sweph` is a native addon, and Swiss Ephemeris holds its ephemeris path and
sidereal mode as C-level globals. Those are shared across worker threads, so
concurrent test files can reach into one another's configuration — which
surfaced once as a flaky WASM-vs-native speed comparison that passed in
isolation and on every repeat.

The engine package therefore runs its tests in the `forks` pool, one process per
file. The WASM engine itself is properly isolated: two provider instances keep
separate sidereal state, and closing one does not disturb the other.

---

## 9. Returns and progressions

### A solar return is an instant, not a birthday

The tropical year is 365.2422 days, so the Sun reaches its natal longitude at a
different clock time each year, and often on a different calendar date.

Measured on a 15 January 1990 birth, the returns for 2023-2026 fall +9.5 h,
+15.1 h, **-3.0 h** and +2.8 h from midnight on the 15th — the 2025 return
happens on the 14th.

The consequence is not subtle. Substituting midnight on the birthday for the
2024 return puts the ascendant **122 degrees** out — four signs, and with it
every house cusp and every house placement in the chart. Planetary positions
barely move in fifteen hours; the ascendant moves a full circle in twenty-four.
The exact instant is solved with Brent's method, never assumed.

The search is strictly AFTER its start date. Searching from the natal moment
itself would otherwise return the birth instant as the first "return" — the body
is at its natal longitude then by definition — which is true and useless.

### Relocation

A return chart is cast for wherever the person is, which need not be the
birthplace. The planetary positions are identical either way, since they depend
only on the instant; the houses and angles are not. `place` is therefore a
required argument rather than a defaulted one.

### Secondary progressions

The classical day-for-a-year: the progressed chart is the real sky at
`natalJd + elapsed / yearLength`, cast for the natal place. Nothing is invented —
it is an ordinary chart for an ordinary moment, reached by a different route.

The default key is the tropical year (365.2422 d); the Julian year (365.25 d) is
an alternative. Measured, the two differ by about 0.002 days of progressed time
over a century of age — roughly three minutes, moving the progressed Moon by
under two arcminutes. Small, but the key actually used is recorded on the result,
because a reader comparing output against another program needs to know.

### Solar arc is typed separately

Solar arc positions are natal placements advanced by a single arc, not bodies
observed anywhere. They have no speed, no latitude and no retrograde state, so
they are NOT an `InstantChart`: giving them that type would invite code to ask
for properties that do not exist for them.

Primary directions are not implemented. They need a different time key entirely
(diurnal rotation rather than orbital motion).

---

## 10. Synastry, composite and Davison

### Cross-aspects have no applying or separating

Both charts are fixed moments. "Applying" describes a closing orb, which needs
motion; two birth instants do not move relative to one another. The natal speeds
are in the data and multiplying them would produce a number — it would simply
not mean anything, because it would describe two bodies converging in two
different years.

`SynastryAspect` therefore has no motion field at all. Omitting it states that
the concept does not apply; a value like "stationary" would obscure that.

### Three different objects, three different types

| Technique | What it is | Type |
|---|---|---|
| Synastry | comparison of two charts | aspects + overlays |
| Midpoint composite | positions averaged pairwise | **construct**, not a chart |
| Davison | chart for the midpoint in time and space | ordinary `InstantChart` |

A composite is not a picture of any sky. Its longitudes are real numbers with no
speed, latitude or retrograde state, so it is typed separately for the same
reason solar arc positions are: giving it a chart type invites code to ask for
properties that do not exist.

A Davison chart *is* a real chart for a real moment, so it comes back as a
normal `InstantChart` and behaves like one.

### A composite need not be internally consistent

Mercury is never more than about 28° from the Sun in the real sky, and Venus
never more than about 48°. A composite Mercury can exceed that, because it
averages two Mercurys in different places. This is a property of the technique,
not a defect, and `impossibleElongations` reports it rather than hiding it.

Verified on a real Davison chart: Mercury sat 24.75° from the Sun — inside the
physical limit, as a genuine sky must be.

### Composite cusps can fail to form a wheel

Midpointing twelve cusps pairwise is not guaranteed to produce a valid house
division; when the two ascendants are far apart the results can arrive out of
order or overlap. The cusps are validated (each span positive, the twelve
summing to exactly one turn) and house placement is suppressed with
`cuspsDegenerate: true` rather than derived from a broken wheel.

### Davison midpoint in space

Latitude is the arithmetic mean; longitude is the SHORTER-arc midpoint, so a
pair straddling the antimeridian averages to the near side rather than being
flung to the opposite face of the Earth (170°E and 170°W midpoint to 180°, not
0°). This is the conventional construction; a great-circle midpoint would differ
slightly for widely separated places.

---

## 11. Synodic cycles

### Phase is not an aspect

A cycle measures the SIGNED elongation `lonA - lonB` over the full circle, which
separates the waxing square at 90° from the waning square at 270°. The aspect
engine calls both "a square" and cannot tell them apart, because an aspect is an
unsigned separation. A cycle has to know which side of the opposition it is on,
so it carries its own measure.

`bodyA` should be the faster body so the phase advances rather than retreats;
`orderBySpeed` does that for callers who would rather not think about it.

### Retrograde multiples are one event, not several

When the faster body retrogrades near conjunction the pair can conjoin three
times within months. Jupiter and Saturn did exactly that across 1980-81:
**31 December 1980, 4 March 1981 and 24 July 1981**.

Those are one conjunction, not three cycles. Counting them separately would
halve the apparent period. Crossings closer together than a quarter of the
expected period are therefore clustered, the period is measured between
clusters, and pass numbering is per cluster.

That last point was a real defect found by looking at the rendered table rather
than the tests: an earlier version numbered every crossing across the whole
search range, so four great conjunctions twenty years apart displayed as
"1 of 4" … "4 of 4" — claiming a retrograde multiple that did not exist. Pinned
now by a regression test asserting isolated conjunctions report `totalPasses: 1`
while the 1980-81 group reports 3.

### Verification

| Pair | Expected | Analytic |
|---|---:|---:|
| Moon-Sun | 29.53 d | 29.53 |
| Jupiter-Saturn | 7253.4 d | 7253.45 |
| Sun-Mars | 779.9 d | 779.94 |
| Venus-Sun | 583.9 d | 583.92 |

Great conjunctions found at 1961-02-19, 1980-81 (triple), 2000-05-28,
2020-12-21, 2040-10-31 — all matching published dates. January 2024 lunation
quarters within a minute of published times. Every reported crossing is
re-checked against the ephemeris at the returned instant.

---

## 12. Chart shape and emphasis

`chart/shape.ts` reports where the bodies sit: hemisphere and quadrant
emphasis, and the classical Jones planetary pattern. It is calculation — a
deterministic function of longitudes and cusps — and it says only WHERE the
bodies are, never what that is taken to mean. The interpretation layer consumes
these results; it does not produce them.

### Measurement versus convention

The distinction matters more here than anywhere else in the engine. A house
cusp is a measurement: get it wrong and it is wrong. A Jones pattern is a
CONVENTION, and published thresholds disagree at the margins. So the ruleset is
stated in the open as named constants rather than buried in a chain of
conditionals, and every boundary is tested:

| Constant | Value | Meaning |
|---|---:|---|
| `BUNDLE_ARC` | 120° | everything inside a trine |
| `BOWL_ARC` | 180° | everything inside a hemisphere |
| `LOCOMOTIVE_ARC` | 240° | everything inside two thirds of the circle |
| `SHAPE_GAP_THRESHOLD` | 60° | a gap wide enough to read as a division |

Decision order, which is itself part of the convention:

1. Occupied arc ≤ 120° → **bundle**. Tested first because a tight group can
   also show a wide internal gap, and the tightness is the more telling fact.
2. Exactly two gaps ≥ 60° → the circle is cut into two groups. One group of a
   single body → **bucket** (that body is the handle); otherwise **seesaw**.
3. Occupied arc ≤ 180° → **bowl**; ≤ 240° → **locomotive**.
4. No gap ≥ 60° → **splash**. Anything else → **splay**.

Shapes are judged on the ten bodies Sun–Pluto only. Nodes are excluded because
they are the intersection of two planes rather than bodies, and being exactly
opposite one another they would plant a spurious pair at either end of every
gap. Chiron and Lilith are excluded because the patterns predate them and
including them silently reclassifies charts the textbooks agree on.

The classification is invariant under rotation of the whole chart, which is
asserted directly — it is a property of the spacing, not of where Aries falls.

### Hemispheres, named by observation

`HemisphereEmphasis` reports `aboveHorizon` / `belowHorizon` / `eastern` /
`western`. The compass words are avoided deliberately: the literature uses
"northern hemisphere" for both halves depending on the author, so a field named
that way would be ambiguous no matter which convention was chosen. Houses 1–6
lie below the horizon; houses 10–12 and 1–3 lie on the ascendant side.

Both hemispheres and quadrants need houses, so both return `undefined` for a
chart cast without a known birth time rather than inventing an ascendant to
measure from. Unlike `chartShape`, they count every body the chart holds —
emphasis is about weight of tenancy, so an included node counts.

---

## 13. Aspect windows and Venus combustion (0.42)

Code: `packages/engine/src/aspects/windows.ts`,
`packages/research/src/combustion/venus.ts`.

### A window is entry, exacts and exit

`findAspectWindows` finds when the aspect error |e| is inside the allowed orb.
Here e is the signed difference between the circular separation and the
aspect angle.

- **Entry and exit** are roots of |e| − orb, bracketed on a scan and refined
  with Brent's method.
- **Exacts** come from the same crossing finder as the transit search (§ 4).
  A retrograde loop gives one window with up to three exacts, each with its
  `passIndex`.
- **Near misses:** a window that never reaches exactness records its closest
  approach, found by a golden-section search.
- **Branches:** trines, squares and sextiles have a waxing and a waning branch,
  searched separately. A window never jumps from one branch to the other.
- **The 0/360 seam:** separations are circular, so 359° and 1° are 2° apart.

Tolerances (`WINDOW_TIME_TOLERANCE_DAYS`, `EXACT_ANGLE_TOLERANCE`):

| Quantity | Tolerance |
|---|---|
| Time | 1e-6 day (≈ 0.09 s) |
| "Exact" | 1e-4° |

Orb strength is `100 × clamp(1 − actual/allowed, 0, 1)`. With an allowed orb
of 0 it is 100 only when the aspect is exact, and 0 otherwise.

The allowed orb comes from a named orb profile (`ORB_PROFILES`), per aspect
and scaled per body; the value used is printed on every row. The transit–natal
mode holds the natal point fixed. The natal–natal mode is a static list with
no times.

### Checked against native Swiss Ephemeris

The tests bisect the same events with the native `sweph` build. Two
cross-checks:

- **Window exacts** agree to under 1″ of arc.
- **Sun–Venus conjunctions** on 2025-03-23, 2026-01-06 and 2026-10-24 agree to
  under 1 s.

### Combustion: longitude or the true distance in the sky (0.94)

- **Separation, two measures:**
  - *in longitude*: the circular distance between the geocentric apparent
    longitudes of the Sun and Venus, latitude ignored, as combustion tables
    give it (the only measure before 0.94, and still the engine's default);
  - *in the sky* (the tab's default since 0.94): the great-circle distance
    between the two bodies from their ecliptic longitudes and latitudes, by
    the haversine. Never less than the longitude arc.
- **Why it matters:** at a superior conjunction Venus stays within about 1.4°
  of the ecliptic, so the two measures barely differ. At an inferior one it
  passed 8.29° north (2017-03-25), 8.41° north (2025-03-23), 7.84° south
  (2015-08-15) and 7.69° south (2023-08-13): 0° in longitude, "very strong",
  while Venus stood 8° from the Sun and was visible. In the sky those
  conjunctions never come within 8° and are not episodes at all.
- **Windows in the sky** lie inside the longitude window of the same orb; the
  distance is bracketed on Venus's 0.5-day grid and refined with Brent, the
  closest approach by golden-section search. The *exact* event stays the
  conjunction in longitude. Phase is the sign of the distance's rate.
- **Ayanāṁśa:** the separation does not depend on it. The longitudes shown do.
- **Episodes:** each episode is bracketed by the widest band's entry and exit.
  Its id is `venus-sun-` plus the date of the exact conjunction.
- **Two kinds of instant**, labelled in every export:
  - refined (root-found) instants: entry, band entry and exit, exact;
  - sampled values: the daily closes.

### Ephemeris version is recorded

`SwissEphWasmProvider.ephemerisVersion()` returns the library's version
string (2.10.03 at present). It is saved with every study and printed in every
export.

Since 0.43 the fallback is read from SE's returned flag, not inferred from
the date range (§ 2).

## 14. Methods from SE_Cycles (0.99)

SE_Cycles 5.54 (Allen Edwall, AstroWin; a Windows aspectarian on Swiss
Ephemeris) was examined from its installer and help text only: nothing was
run, and none of its code, text or data was copied. Its methods that Astro
lacked were implemented independently, each held to published facts by a test
(`packages/engine/test/integration/extras.test.ts`, `apps/web/test/seCyclesMethods.test.tsx`).

- **Bodies.** Ceres, Pallas, Juno, Vesta, Pholus and the true (osculating)
  Black Moon (`EXTRA_BODIES`), all from the bundled `seas_18.se1`. They are not
  in `ALL_BODIES`, so charts, wheels and Vedic tables are unchanged; searches
  offer them by choice. Tested by each asteroid's distance from the Sun staying
  between its perihelion and aphelion (q = a(1 − e), Q = a(1 + e)). Heliocentric
  positions refuse the true Black Moon, as they refuse the mean one.
- **Harmonic aspects.** Decile 36°, novile 40°, septile 360/7° (not the rounded
  51.43°), tridecile 108°, quindecile 165° (`HARMONIC_ASPECTS`). `ALL_ASPECTS`
  is now an explicit list of the eleven classical aspects, so chart aspect grids
  are unchanged.
- **Progressed-to-natal aspects** (`findProgressedHits`). Secondary progression
  maps real time t to ephemeris time natal + (t − natal)/year, which is linear,
  so the ordinary transit search runs on the ephemeris timeline and each root is
  scaled back. Speeds are degrees per year of life. Only the birth moment's
  self-conjunction is dropped (0.99.0 dropped every one, hiding the progressed
  lunar return near 27), and an aspect to one node is listed once, not again
  as its mirror to the other (`dropMirroredNodeHits`).
- **Pass numbers** (0.99.1) count per side of an aspect: a sextile 60° ahead and
  one 60° behind are two aspects, each "only", not "1 of 2" and "2 of 2". This
  applies to transits and the aspectarian too.
  Since 0.100.1 they also count per retrograde loop (`transits/passes.ts`):
  successive crossings of one side belong to one loop exactly when the
  relative speed changed sign between them (within a loop the error re-crosses
  zero; between loops the separation goes all the way round). Crossings up to
  `LOOP_SPAN_DAYS` outside the period are found too, so a cut loop is counted
  whole: the full retrograde shadow measured 1900–2100 is at most Mercury 58
  days, Venus 112, Mars 215, Jupiter 301, Saturn 337, Uranus 370, Neptune 385,
  Pluto 412, Chiron 387, Pholus 423 (spans used carry a margin). Pairs with
  the Moon or the Sun, and heliocentric pairs, never loop; nor do two of the
  Sun, Mercury and Venus (0.100.2), whose separation only swings to and fro, so
  that every conjunction reverses the last (superior and inferior
  conjunctions are separate events). A pair's span is the faster body's, plus
  a fifth. Edge windows are searched only when the rate of separation changes
  sign between the window and the nearest hit (checked on a fixed 4-day grid;
  the shortest reversal, Mercury's retrograde, lasts about three weeks), and
  their samples are shared by every aspect and target. Progressions count no
  pass before birth (`passesFromJd`). Tested against the
  progressed chart of each hit's date (error < 0.0001°).
- **Cycles desk** (0.100, `desk/desk.ts`, `runDesk`). P1 × P2 pairs, each
  point geocentric or heliocentric (the heliocentric Earth is the geocentric
  Sun turned through 180°, latitude and declination negated), or fixed (a
  natal place in that point's frame, or a chosen degree). Aspect and parallel
  moments are roots of the aspect error or of dec(A) ∓ dec(B), bracketed on
  the faster body's sampling step and solved with Brent's method; orb entry
  and exit are roots of |error| − orb on either side. Ingresses solve for the
  sign boundary crossed (either direction), stations for zero longitude
  speed, zero crossings for zero declination (or latitude), turning points
  for zero rate. "Full cycle" is 360° over the pair's relative speed at that
  moment, so from the Earth it swings with retrograde motion and from the Sun
  it follows the orbits' eccentricity (the 2020 great conjunction gives 17.8
  years from the Sun, against a mean of 19.86). Checked on the 2020 great
  conjunction (21 Dec geocentric, 2 Nov heliocentric), the 13 new moons of
  2027 and its 2 Aug total eclipse, Mars's 10 Jan 2027 station, the 2027
  equinoxes and solstices.
  0.100.1: natal searches use the chart's zodiac; a pair with a body under a
  tenth of its mean speed is flagged near a station instead of given a cycle;
  parallels carry no cycle or pass; one point measured twice (geocentric Sun
  and heliocentric Earth, mean and true node, mean and true Lilith) is not
  paired; times use a place's zone (summer time) or a fixed offset; searches
  run in the search worker and can be stopped.
- **Speed and time per degree.** Each transit hit shows its speed and 1/|speed|
  (hours, days or years). Under a tenth of the body's mean geocentric speed
  (`isNearStation`) it says "near a station" instead of extrapolating a pause.
- **Targets.** A chosen zodiac degree (`degreeTarget`) and fifteen fixed stars
  (`FIXED_STARS`, from the bundled `sefstars.txt` via `swe_fixstar2_ut`), only
  those within 10° of the ecliptic (`STAR_LATITUDE_LIMIT`, 0.99.1): a conjunction
  is judged by longitude, which means nothing for Vega 62° north or Sirius 40°
  south, both offered in 0.99.0. A degree alert stores the zodiac it was chosen in. A star
  is placed once, at the middle of the search window, in the chart's zodiac:
  precession is about 50″ a year, under 1′ over two years.
- **Sky events.** Ecliptic latitude (crossings north and south, farthest north
  and south), distance extremes (perihelion/aphelion heliocentrically,
  perigee/apogee geocentrically) as zeros of the provider's latitude and
  distance speeds solved with Brent's method. A latitude turning point is a
  maximum when the latitude falls after it, whatever its sign: a slow planet's
  geocentric latitude wobbles yearly, so it turns while still on one side
  (0.99.0 named the type by the sign, wrongly for half of Saturn's turns).
  Uranus, Neptune and Pluto are measured from the solar system's barycentre
  (`frame: 'barycentric'`, SEFLG_BARYCTR): from the Sun's centre the Sun's own
  wobble (about 0.01 AU, Jupiter's 12 years) gave Neptune false perihelia and
  aphelia in 1965, 1968, 2049 and 2050. Eclipses are found anywhere on Earth
  (`swe_sol_eclipse_when_glob`, `swe_lun_eclipse_when`). Tested on the four
  eclipses of 2024 (8 April total at 18:17 UT within 3 minutes) and Mars's
  687-day perihelion cycle at 1.381 AU.
- **Heliocentric aspectarian.** `buildAspectarian` takes `frame: 'heliocentric'`;
  the Sun, Moon, nodes and Black Moons are left out. Tested on the 2020 great
  conjunction, which from the Sun happens once.
- **CSV.** Transits, progressed aspects, the aspectarian and sky events download
  as UTF-8 CSV with a byte-order mark; times are UTC ISO.

Not taken: the named trans-Neptunian objects, which need separate Astrodienst
files, and SE_Cycles' Earth as a heliocentric body.

## 15. Births without seconds or without a time (0.102)

A stored birth time may leave out the seconds; the API used to accept that and
store it. The engine then read `second` as missing, the arithmetic turned it
into NaN, and the cast failed ("time components must be finite numbers"). The
cast now reads a missing second as :00 (`chart/natal.ts`), and the API stores
the time with its seconds (`second` defaults to 0).

A person may now register without a birth time. Their chart is cast as a
date-only chart: no lagna, no houses, no angles, and every page says so. This
is the same rule Chart Studio has always followed for an unknown time: midnight
is used only to place the bodies, never for houses, because a guessed time
gives a guessed ascendant that looks as exact as a recorded one.

In Event Explorer's synodic cycles, the pair is always read from the faster
body to the slower one, whichever order they are picked in. A phase counted
the other way runs backwards and reads waxing for waning. The span suggested
for a pair holds about ten cycles.

## 16. The edges of the supported range (0.103)

**True node in a star-based ayanāṁśa.** Outside the data files (1800–2399),
Swiss Ephemeris refuses the true node and true Lilith in True Chitrapakṣa
and the other star-based ayanāṁśas ("outside Moshier planet range"). It can
still give the tropical position and the ayanāṁśa itself. So the sidereal
position is now the tropical one minus the ayanāṁśa, and the speed is the
tropical speed minus the ayanāṁśa's daily rate. Inside 1800–2399, where the
library does work, this agrees with it to better than 0.001″
(`nodes.test.ts`).

**Chiron and the asteroids past their files.** They come only from
`seas_18.se1` (1800–2399) and have no Moshier fallback. Outside that span the
library reports a missing `seas_*.se1`. The provider now throws this as
`bodyOutsideFiles`, so every page can explain it.

**Searches near 3000 CE.** The Sade Sati and sign-stay searches look decades
either side of a birth. For a birth near 2950, that ran past 3000 CE, which
no ephemeris covers. They now stop at the edge of the supported range
(`clampToSupported`).

**Your day for a birth over 130 years ago, or in the future.** The daśā table
covers 130 years from birth, so such a birth has no running period. The panel
leaves the daśā line out. For a future birth it says there is no day to read
yet.
