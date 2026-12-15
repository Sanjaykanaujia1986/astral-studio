# Gann Lab — conventions

> Written **before** the implementation, as the brief requires (§15). Every
> method is stated here with its mathematical convention and its ambiguity,
> because "Gann" names a loose family of constructions whose published versions
> disagree, and a tool that hides which variant it chose cannot be checked
> against anything.

---

## 0. What this module claims, and what it does not

It claims to compute **geometry exactly** and to say which convention it used.

It does not claim that any of it predicts a price. No construction here is
labelled a signal, a forecast, a target or a level of support or resistance.
Where a number is a projection of a planetary longitude onto a price axis, the
conversion factor is an input the user chose, not a discovered constant.

If you want to ask whether a Gann construction has historically lined up with a
price series, that is `packages/research`, which will attach a p-value, a
multiple-comparison correction and a rotation-test floor to the answer. This
module deliberately does not produce the statistic itself, so that a drawing
cannot quietly become a claim.

---

## 1. Square of Nine — the grid

A spiral of values on a square lattice. The centre cell holds the **origin
value** (default 1) and the spiral advances by the **increment** (default 1)
from cell to cell.

**Direction: clockwise, starting to the right.** From the centre the walk moves
right one cell, then down, left, up, right, and so on. This reproduces the
layout in which the odd squares 1, 9, 25, 49 … run up and to the right of
centre and the even squares 4, 16, 36 … run down and to the left:

```
21 22 23 24 25
20  7  8  9 10
19  6  1  2 11
18  5  4  3 12
17 16 15 14 13
```

Published squares differ on both the starting direction and the handedness.
Anticlockwise variants and "start upward" variants exist and are mirror images;
they put the same values on the cross but reflect everything between. The
direction is a setting, recorded with the layout, and shown in the UI.

**Ring** *r* is the square of side `2r + 1` centred on the origin cell. Ring *r*
holds the values from `(2r − 1)² + 1` to `(2r + 1)²` in units of the increment,
offset by the origin.

### The two crosses

- **Cardinal cross** — the cells due north, south, east and west of the centre.
- **Diagonal (ordinal) cross** — the two full diagonals. The odd squares
  `(2r + 1)²` lie on the up-right arm. The down-left arm carries `(2r)² + 1`,
  so the **even squares sit one cell off it**, not on it.

That last point is worth stating because the familiar claim "the even squares
are opposite the odd squares" is true of the *spiral angle* (§2) and false of
the *grid*. On the grid, 4 sits due south of centre, on the cardinal cross; by
spiral angle it is exactly 180° from 1. Both facts are asserted in the test
suite, against the published layout.

Both are **geometric** properties of a cell's position. They are computed from
coordinates, not from a formula on the value, so they stay correct under any
origin and increment.

---

## 2. Square of Nine — the angle of a value

This is a **separate** convention from §1 and the two are not interchangeable.

The spiral angle of a value is defined so that **one full revolution adds 2 to
the square root**:

```
θ(v) = 180° × (√v − √v₀)   measured clockwise, modulo 360°
```

with `v₀` the origin value. Consequently all odd squares sit at θ = 0° and all
even squares at θ = 180° when `v₀ = 1`. A value below `v₀` has no angle (0.90):
the spiral starts at its origin and runs outward. Before 0.90 the negative
rotation wrapped round, so 25,500 on an origin of 26,000 read 79.6°. A square
with a negative step runs outward *down* from its origin, and there (0.91) a
value's angle is `180° × (√v₀ − √v)`, with none above the origin.

On the page (0.91), "Centre the square on the close" cuts the close to a whole
number (two decimals under 100) toward the side the square grows from, so the
close is on the square it centres; it used to round, and a close of 25,900.6
got a centre of 25,901 and was left off the square. The close counts as on the
square within half a step of a cell, the rule every mark follows, and the
values print with as many decimals as the centre or the step has.

The inverse, for a given angle and a given number of complete turns *n*:

```
v(θ, n) = (√v₀ + (θ/180° + 2n))²
```

**Where this disagrees with the grid.** θ(v) is a smooth function; the grid is a
square. They agree exactly nowhere except in the limit: the geometric angle of
the cell holding *v* converges to θ(v) as *v* grows **on a square with centre 1
and step 1**, but on the inner rings they differ by tens of degrees — value 3 sits at grid angle 315° and spiral angle
131.8°. The module exposes both, names them differently (`spiralAngle` versus
the cell's `x, y`), and the test suite asserts both the divergence on ring 1 and
the convergence by ring 50. Software that reads an angle off the printed grid
and then feeds it to the √ formula is mixing two systems.

Which one is "right" depends on which published method is being followed, and
this module does not adjudicate. It refuses to pick silently.

**Any other centre or step.** There is then no convergence at all. With centre
25607 and step 1, one full turn of θ(v) is about 644 price units, while the
first ring of the drawn square holds 8. A planet at 24° is projected to 25649.82,
whose cell lies at about 281° on the square.

So the square draws each planet twice (0.52): its projected price colours a
cell, and its degree is a dot on the edge. On the edge 0° is the odd-square
diagonal (upper right) counted clockwise, or lower right counted anticlockwise
for an anticlockwise spiral: the frame of `cellAngle`, inverted by
`directionOfAngle`. The dot is exact; a crowded label may move, joined to its dot
by a line. Placing 0° Aries on that diagonal is this module's frame, not a claim
about the sky.

---

## 3. Gann angles (fans)

A Gann angle is a straight line through an anchor with a slope expressed as a
ratio of **price units to time units**. It is meaningless without a stated
scale, so the scale is a required input, never a default:

```
scale = { priceUnits: number, timeUnits: number }   // e.g. 0.5 USD per 1 day
```

A **1×1** line advances one *scale unit* of price per one *scale unit* of time.
The standard fan is 1×8, 1×4, 1×3, 1×2, **1×1**, 2×1, 3×1, 4×1, 8×1, where
`a×b` means *a* price units per *b* time units.

**Time is measured in bars, not calendar days.** A series with gaps — weekends,
holidays, a suspended listing — would otherwise make the same line land in two
different places depending on whether the gaps were counted. The bar index is
unambiguous and is what a chart actually draws. The anchor records the bar
index *and* its date, so the choice is visible and a different convention can be
computed later without re-anchoring by hand.

**Direction** is part of the fan: a fan from a low rises, a fan from a high
falls. Both arms can be drawn from one anchor; neither is assumed.

**Where it starts** (0.90): a rising fan starts at its anchor bar's low and a
falling one at its high, as the method draws them; the "lowest" and "highest"
anchors are the lowest low and the highest high. Only a series without highs
and lows (a close-only file) starts from the close, and the page says so.
Until 0.90 every fan started at the close: at NIFTY's 27 October 2008 low the
close was 2,524.20 and the low 2,252.75, so the fan stood 271 points above the
low it was drawn from. The Square of 144 and the measured move start at the
same price.

**Only forward** (0.90): each line, and the grid's diagonal, runs from the
anchor bar to the right edge. Before, the lines were drawn back to the first
bar too, through prices from before the turn the fan is drawn from.

The fan chart also carries every projected price of §5 as a dashed level,
named at the left (0.90; it was the first five, Sun to Mars, unsaid).

The page starts at 1 price unit per bar only so the fields are not empty. When
that (or any) scale makes the 1×1 rise less than a tenth of the series' close
range over all its bars, every line lies flat, and since 0.83 the page says so
and offers three round prices per bar (1, 2, 2.5, 5 × a power of ten) near the
slope at which the 1×1 would cross that range over the series. It sets nothing:
the scale stays the reader's choice, and the offers depend on the size of the
prices' moves, not on any turn in them.

---

## 4. Angle measurement between two points

Given two anchors and a scale, the module reports:

- the price change, the bar count, and the **ratio** `Δprice / Δbars` in scale
  units;
- the nearest standard fan ratio, and the error against it. Nearest is by
  proportion (0.82): the standard ratios double and halve, so 1.45 matches 2×1
  (×1.38 away) rather than 1×1 (×1.45); before 0.82 it was by difference.

It reports the arctangent in degrees **only** alongside the scale that produced
it, because a degree value on a price chart is an artefact of the axes: change
the scale and the same two points subtend a different angle. A bare "this move
ran at 45°" is not a fact about the market.

---

## 5. Planetary projections

Converting a planetary longitude to a price requires a stated mapping. Two are
implemented; neither is a default.

**Linear.** `price = basePrice + (longitude − baseLongitude) × unitsPerDegree`.
The difference is the degrees travelled forward from the base, 0° to 360°: a body
at 10° with the base at 300° has gone 70°, not −290° (0.83; before, it was the
plain difference). With the base at 0° this changes nothing.
Three inputs, all the user's: an anchor price, the longitude at that anchor, and
how many price units one degree is worth.

**Via the square.** The longitude is treated as a spiral angle (§2) and the
value at that angle on a chosen turn is read off: `price = v(longitude, n)`.
This is the construction usually meant by "planets on the Square of Nine". The
turn number *n* must be given, because every turn yields a different price for
the same longitude and choosing the one nearest the current price after the
fact is curve-fitting. What a turn adds to the root is 2 by construction; since
0.55 the reader may set another number *s* (or a negative one), which applies to
every body. Since 0.77 *s* is what a whole 360° turn adds, so it scales the
body's own part of a turn as well as the whole turns:
`price = (√v₀ ± s × (longitude/360° + n))²`, + up the square, − down it (0.65).
At *s* = 2 this is `v(longitude, n)` above, unchanged; before 0.77 *s* multiplied
only *n*, so at turn 0 it changed nothing. The page says when the result no
longer sits at the body's degree, which is whenever *s* is not 2. The page's jump to the nearest turn is navigation only, and since 0.82 it looks at every body on the chart (the turn on which any of them comes nearest the close) and at any number of turns; before, it used the first body only and stopped at turn 60. The square's "value at 90° on turn n" uses this same rule, step and sign included (0.82).

**The start price** (0.84). `v₀` here is the projection's own start price, the
close on the calculation date unless the reader types another (with no prices
loaded, the drawn square's centre value). Until 0.84 it was the drawn square's
centre value, which then played two parts: the first cell of the drawing and
the root of the arithmetic, and the two agree only for a square drawn from 1 in
steps of 1. The degrees are counted round the square *from the start price*:
on the natural square (1, 2, 3 …) the price lies `longitude` degrees on from
where the start price itself sits, so it lies on the body's own degree only when
the start price sits at 0° (1, 9, 25, 49 …).

**Down** (0.84). − reads below the start price on the body's *same* degree: turn 0
is the first value at or below the start on that degree, and each turn is one
step lower, `price = (√v₀ − s × (n + (360° − longitude)/360°))²` (at 0°,
`(√v₀ − s × n)²`). Up and down at one degree are therefore whole turns apart on
the root. From 0.65 to 0.83, − took the degrees away as well,
`(√v₀ − s × (longitude/360° + n))²`, which lands on the mirrored degree
(360° − longitude): 90° was read at 270° and 232° at 128°. A negative step reads
the other way, with the step's size.

On the drawn square, each body is also shown at its own degree, inside the outer
ring's cell that the ray at that degree passes through, with a key under the
square (0.77; before, a dot on the edge with the name outside it). On the
wheel and the polygon spiral (0.78) each body is marked on the outermost
ring's value nearest its degree (0° at the top, clockwise), outlined, with
its drawn symbol and short name just outside the ring and a short line to the
value; the same key follows. Before 0.78 these were ticks on a ring outside
the figure. The square's cells and every key carry the drawn symbols too.
Since 0.80 every figure is drawn large enough for its numbers to be 12px
(each square cell as wide as its longest value; the polygon's ring step one
number's diagonal along and across the rings), up to 3200 units, and the page
zooms and scrolls it rather than shrinking the text.

**On the price chart** (Financial astrology, 0.81) the planets are drawn one of
two ways. *Degrees*: each longitude on its own 0°–360° scale on the left, with
a line at each sign's start; a line meeting a candle there means nothing, as the
caption says. *Price lines*: Gann's planetary price lines, which are the linear
mapping above with a base of 0 at 0° Aries, repeated every turn:
`price = (λ + 360° × n) × u` for every whole *n* that falls among the prices in
view, with *u* the reader's price per degree (1 by default). Here every turn is
drawn rather than one chosen, so nothing is picked after the fact; the legend
gives each body's level nearest the close. Too small a *u* for the prices in
view (over 240 repeats a body) draws nothing and says why; since 0.88 that is
judged from the prices on screen, as the drawing is, so a zoom shows or hides
the note with the lines.

A line is not joined across a move of over 45° from one candle to the next
(0.88). Candles are not evenly spaced in time: a weekend or holiday lets the
Moon move 46° to 75° between daily candles (92 times from 2015 to 2026), and a
joined line would draw that gap as one candle's motion. The line breaks there
and the chart names the planets that break.

Each candle's planets are read at one instant: an intraday candle at its start
on the exchange's clock, a day at the 15:30 IST close, and since 0.87 a week or
a month at 15:30 on its last session, where its close is from. Until 0.87 a
week or month was read on its first day: from 2015 to 2026 the Sun moved 28°
on average between a month's first and last session, which is 28 × *u* in
price lines.

**Planet degrees** (the tab beside the price chart, and under Gann Lab's
projection) samples each longitude on a clock. On its own it uses the
Calculation moment's time and place: points a day or more apart at that
clock time on every date (since 0.89, so a change to summer time moves none of
them), closer points through whole days from midnight. While it follows the
price chart it uses the exchange's clock instead (0.89): 15:30 IST on each
date, or whole days from IST midnight, so a date there is the instant that
date's candle is read at. Its scale is 0° to 360°, or (0.89) fitted to the
planets shown: the circle less the largest stretch no line passes through,
for one planet or a few close together, when a slow planet's station would
otherwise be a few pixels high. Its files and printed page state the zodiac,
Rahu/Ketu, the clock and the step, and give each planet's speed, below zero
when retrograde.

Longitudes come from `@astro/engine`, so they carry the same verified ephemeris,
the same zodiac setting and the same fingerprint as every other number in the
product. Whether the longitude is tropical or sidereal is the chart's setting
and is displayed with the projection, because the two differ by about 24° and
therefore by a large number of price units.

---

## 6. Circular and polygon layouts

The Square of Nine's rules do **not** generalise to these. Each is its own
construction with its own choices, written down here before it was built.

### The circle (the "wheel")

Values placed round a circle of **N divisions**, each spanning 360/N degrees.
Unlike the Square of Nine's angle (§2), the mapping is **linear in the value,
not in its square root**:

```
θ(v) = ((v − v₀) / increment) × (360° / N)   modulo 360°
turn   = floor(((v − v₀) / increment) / N)
```

So a wheel of 24 puts 24 consecutive values round one turn at 15° each, and
the 25th sits back at the top on the next turn. Values an exact multiple of N
apart share an angle, which is the entire point of the construction: that is
what "in the same degree of the wheel" means.

**This is a different relationship from the Square of Nine's.** On the square,
values a full turn apart differ by a growing amount (√v increases by 2); on
the wheel they differ by a constant N. Software that offers both and explains
neither leaves the reader to assume they agree.

The radius of a turn carries no meaning on the wheel, only the degree does, so
the drawing leaves the centre open and grows until no two numbers touch
(`packages/ui/src/gann/wheel.ts`, 0.54).

### The polygon spiral

A spiral on a lattice with **S sides**, S ≥ 3. Ring *r* holds `S × r` cells,
so the total through ring *r* is `1 + S·r(r+1)/2`. For S = 4 the counts match
the Square of Nine's rings (4, 8, 12 … against 8, 16, 24 … — half, because
the square's ring counts both edges and corners of a square lattice), and for
S = 6 they give the centred hexagonal numbers 1, 7, 19, 37, which is the
hexagon chart's defining property.

Cells are placed at the polygon's own angles: cell *k* of ring *r* sits at
`360° × k / (S·r)` measured clockwise from straight up, at radius *r*. This
is a **radial** placement, not a square lattice: a hexagon has no rows, and
forcing one would misstate which cells are adjacent.

**The corners are the construction.** The cells at `k ≡ 0 (mod r)` are the
polygon's vertices and carry the numbers the method cares about. They are
computed from position, like the Square of Nine's two crosses, so they stay
correct under any origin and increment.

### Degrees on the wheel and the polygon (0.53)

As on the square (§2), each planet is drawn twice: its projected price colours a
cell, and its degree is a dot on a ring outside, 0° at the top and clockwise,
which is how both charts are built. The cell is at the planet's degree only:

- on the **wheel**, with the linear mapping, when divisions × increment =
  360 × units per degree and the price for 0° falls at the wheel's top;
- on the **polygon**, with the square-root mapping, on 8 sides with centre 1
  and increment 1, far from the centre (ring *r* of an octagon ends on
  `(2r + 1)²`, as the Square of Nine's does). Otherwise they generally differ.

### Square of 144

Not a spiral at all but an **N×N grid laid over price and time**, N = 144 by
convention. It needs three inputs and has no defaults for any of them, for the
same reason §3 gives about a fan's scale:

```
anchor      = { barIndex, price }   where the grid's corner sits
pricePerCell = number               price units one cell spans
barsPerCell  = number               bars one cell spans
```

Without those a grid can be drawn anywhere and means nothing, so the module
requires them and the workspace prints them beside the drawing.

**Divisions are the construction.** The grid's own lines are uniform and carry
no information beyond the scale; what the method reads are the harmonic
fractions of the whole square — 1/8, 1/4, 1/3, 1/2, 2/3, 3/4 and the full
extent. Those are emitted as named levels in price and as named columns in
time, rather than left for a reader to count squares.

**The diagonal of the square is the 1×1 of §3**, in the scale the grid
declares: it advances `pricePerCell` for every `barsPerCell`. The two
constructions agree there by definition, and the module derives one from the
other rather than letting them drift.

## 7. What this module does not do

Stated plainly so that an empty space is not mistaken for an oversight:

- **No annotations, saved templates or export.** The workspace draws from the
  current series and the current settings and keeps nothing.
- **No market-data provider.** Prices come from a CSV the user supplies, parsed
  by `packages/research`, which reports every rejected row.
- ~~No "natural" time cycles.~~ **Added**, having been deferred on the grounds
  that they are the construction most often presented as a prediction. What
  they actually are is a calendar, and a calendar is useful. They are computed
  as dates and labelled as dates; nothing is called a turn, a pivot or a
  level, and no count is selected by how well it fits a series. A count in
  bars and a count in calendar days are kept distinct, because on any series
  with weekends they are different questions. Seasonal dates are taken from
  the engine's ingress search rather than recomputed here.
- **No levels of support or resistance.** The module draws lines and prints
  values. It does not name any of them a level.

---

## 8. Settings recorded with every construction

A drawing that cannot be reproduced is not evidence of anything. Every Square
of Nine carries its origin value, increment, direction and rotation; every fan
carries its anchor bar index, anchor date, anchor price, scale and direction;
every projection carries its mapping, its factor, the body, the zodiac and the
ayanāṁśa in force. These appear in the UI, not only in the code.

---

## 9. The calculation moment (0.50)

Gann Lab reads one date, time, place and node type (mean or true Rāhu), shared
with Financial astrology, and never the chart open in Chart Studio.

- **Projections** use every body at that instant, plus the place's ascendant
  and midheaven. Positions are geocentric: the place sets the clock and the
  angles, and does not move a planet. Mean or true moves Rāhu and Ketu only.
- **Reference price** (the spiral angle, the marked cell, the projection's base
  and start price, and the nearest turn): the close on the calculation date, or the one before
  it on a holiday. A date after the series takes the last close, a date before
  it the first.
- **Fan anchor**: the bar of the calculation date (on a holiday the trading day
  before, the same bar as the reference price; before 0.83 the next one) when
  there are bars after it, else the lowest low (the lowest close before 0.90),
  said so. A bar the reader
  picks overrides it.
- **Time counts and seasonal dates** run from the calculation date or, since
  0.83, from the fan's anchor, as the reader chooses. A count in bars from the
  calculation date needs that date to be inside the series; each bar count
  shows the date of its bar, or says it falls past the loaded prices.
- **Equinoxes and solstices** are the Sun's tropical ingresses whatever zodiac
  the chart uses, and since 0.83 they are named by season (March equinox …),
  not "Sun enters Aries", which in a sidereal chart is about 24 days later.
