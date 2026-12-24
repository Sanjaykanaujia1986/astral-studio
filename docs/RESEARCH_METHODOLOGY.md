# Research methodology

> `packages/research` — financial astrology as analytical, experimental
> instrumentation.

## What this is, and what it is not

It measures whether a chart configuration and a price series happened to line
up historically, and says how much that is worth. It does **not** predict
prices, recommend trades, or demonstrate a mechanism. Historical alignment is
not evidence of causation and does not persist reliably.

That distinction is not a legal formality bolted on at the end. This kind of
tool is trivially easy to over-read, so the disclosure is not dismissible, the
warnings travel with the data, and the corrections are not optional.

## Three layers, kept apart

```
market/    prices.  Knows nothing about astrology.
signals/   the sky. Knows nothing about markets.
stats/     arithmetic. Knows nothing about either.
study/     joins two finished results and measures the overlap.
```

The separation prevents the most tempting error in the field: adjusting a
signal definition until it fits a particular price series. By the time a study
sees them, both sides are already immutable.

**No market data ships with this project.** Everything operates on files the
user supplies, read in the browser and never uploaded.

## The multiple-comparisons problem

Ten bodies, twelve signs, eleven aspects and a few window widths generate
thousands of candidate signals. Test a thousand against a series in which
nothing is happening and about **fifty** come back at p < 0.05. Every one looks
like a discovery.

This is not a subtle statistical nicety; it is a machine for manufacturing
false findings, and it is the single easiest way for a project like this to
produce confident nonsense. So:

- Every signal selected is tested and reported, **including the dull ones**.
  Dropping one after seeing its result would silently reduce the test count and
  inflate every correction that follows.
- **Benjamini–Hochberg** (false discovery rate) and **Holm–Bonferroni**
  (family-wise error rate) are both computed and both shown.
- The raw and corrected survivor counts appear **side by side**. The gap
  between them is the clearest statement of how much of an apparent finding was
  the cost of having asked many questions.
- The signal menu is a fixed, enumerable list rather than a free-form builder,
  because a correction is only honest when the number of tests is knowable.
- Since 0.96 the family is every signal tested **on the same series with the
  same settings** (sampling, judging, holdout), earlier runs included. The page
  keeps each signal's p-value in this browser (`astro.fa.signalFamilies`) and
  passes the ones not run again as `priorTests`, so running one signal again on
  its own after seeing it among eleven is still corrected as one of twelve.
  An earlier test that passed is also a candidate in the held-back check.

A regression test screens 1,000 null p-values and asserts that ~50 fall below
0.05 raw and **zero** survive either correction.

## Why the rotation test, and not a permutation test

Three assumptions of the parametric t-test are false for daily returns, and
each inflates significance:

| Assumption | Reality |
|---|---|
| Normal | fat-tailed |
| Independent | volatility clusters |
| Signal days scattered at random | retrograde signals run in long unbroken blocks |

The **circular rotation test** leaves both series exactly as they are and
slides the signal along the returns by a random offset, wrapping at the ends.
That preserves the autocorrelation of the returns *and* the run-length
structure of the signal, and destroys only the alignment between them — which
is precisely the null worth testing: *is this signal's phase relative to the
market anything other than arbitrary?*

A permutation test shuffling days individually would destroy the clustering
along with the alignment and report far more significance than the data
supports. That is the standard trap in calendar-effect research.

The t-test is still computed and shown, labelled as a cross-check only.

Two further details:

- **p is never zero.** The observed arrangement counts as one of its own null
  draws, so with N rotations the strongest claim available is 1/(N+1). A test
  that can print p = 0 is making a statement no finite sample supports.
- **The seed is part of the result.** A p-value that changed on every run could
  not be checked by anyone, and "run it again until it looks better" is not a
  method.

## The periodicity floor

**The most important caveat here, and the least obvious.**

Rotating a perfectly periodic signal by a whole multiple of its period puts the
mask back exactly where it started. That rotation reproduces the observed
statistic precisely and counts as "at least as extreme". With k cycles in n
observations, roughly k of the n offsets are such no-ops, so

```
p  ≥  k / n  =  1 / (period in bars)
```

**regardless of how strong the effect is.**

Every astrological signal is periodic, so this bites constantly:

| Signal | Period | Bars/cycle (daily) | Floor |
|---|---|---:|---:|
| Full moon window | 29.53 d | ~20 | **~0.049** |
| Mercury retrograde | ~116 d | ~80 | ~0.012 |
| Mars retrograde | ~780 d | ~538 | ~0.002 |

A lunar signal on ten years of daily bars has a floor sitting right on the
conventional 0.05 threshold. **Such a study is incapable of returning a
significant result under this test, whatever the data does.**

The honest response is to say so, not to swap in a test whose assumptions are
violated in a way that happens to produce smaller numbers. The study layer
therefore:

- computes `rotationFloor` for every signal,
- displays it in the column beside the p-value, because the two only mean
  something together, and
- raises `ROTATION_FLOOR_LIMITS_POWER` once the floor reaches **half** of α —
  not only when it exceeds α. A floor of 0.047 against a threshold of 0.05 is
  technically usable and practically not, and reporting "not significant" from
  a test with almost no room to be anything else misleads as badly as a false
  positive.

## Backtesting

A backtest describes what a rule would have done on data already seen, chosen
after seeing it. It is the most persuasive and least reliable artefact in
quantitative finance, and it becomes *more* persuasive as it becomes *less*
reliable: the more variants tried, the better the best one looks and the less
it means.

So the unflattering facts are made hard to avoid:

- **Timing.** A position is taken at the close of the bar on which the signal is
  observed and earns the **next** bar's return. Using the same bar's return is
  look-ahead, and it is the single most common way a backtest comes out looking
  wonderful and is worthless. Two tests assert the lag in both directions.
  The one exception is a signal known before its bar starts: where a planet
  will stand is known years ahead. `signalLag: 0` holds such a signal on its
  own bar, and the Signal study uses it (0.85), because the study compares
  each day's signal with that same day's return. Before 0.85 its backtest
  traded the day after instead: only 32.5% of the days after a full-moon day
  (170°–190°, 2015–2025) are themselves full-moon days, so two thirds of a
  "Full moon" backtest was spent on days the study never counted.
- **Costs are not optional.** Charged per side on every unit of position
  change, defaulting to 10bp each way (0.97: the code always charged per side,
  but called it round-trip). Getting in on the first bar and out after the last
  are charged too, for buy-and-hold as well. The page shows the cost per side
  (changeable), the return before costs, costs per year and trades per year:
  NIFTY's Full Moon trades about 25 times a year, and its +0.36% a year before
  costs becomes −2.1% after them.
- **Annual figures use calendar time** (0.97). With no `periodsPerYear` given,
  bars per year are measured from the dates the bars cover, so an annualised
  buy-and-hold is the compound annual growth. NSE data has about 245 bars a
  year; 252 put NIFTY's 2007–2026 buy-and-hold at 9.81% instead of 9.54%.
- **Shorts earn the negative of the simple return**, log(2 − e^r), re-set each
  bar (0.97); −r overstated every short a little. The page does not short.
- **Buy-and-hold is always shown alongside.** A rule long 80% of the time in a
  rising market has not necessarily done anything.
- **The parts are reported apart** (`runBacktestParts`, 0.97): the whole
  series, then the training part and the held-back part, split where the
  Signal study splits them.
- **Ranked among slid copies of itself** (`backtestRotation`, 0.97). A rule in
  the market 7% of the days is not comparable with buy-and-hold. The same mask
  slid along the returns to random starting points keeps its exposure, run
  lengths and costs and loses only the alignment; the page says what share of
  2,000 such copies did at least as well after costs, and the share the
  signal's repetition makes the least attainable.
- **Turnover and exposure are reported.** A strategy trading daily makes a far
  stronger claim than one trading twice a year.
- **What the prices leave out is stated.** Yahoo closes are adjusted for
  splits, not dividends, and an index like ^NSEI is a price index, so
  buy-and-hold misses dividends; a flat strategy's money earns nothing.
- **The risk-free rate is fixed at zero and is not configurable**, because a
  configurable one invites quoting a Sharpe against whichever rate flatters it.

### A worked demonstration

Run against a **seeded random walk** — a series containing nothing whatever —
"Saturn retrograde" produced:

| | Strategy | Buy and hold |
|---|---:|---:|
| Annualised return | 0.86% | −0.28% |
| Volatility | 5.74% | 9.20% |
| Max drawdown | 11.72% | 32.13% |
| Sharpe | 0.15 | −0.03 |

Higher return, lower volatility, a third of the drawdown. It looks like a
strategy. The study's own q-value for that signal was **0.884**.

This is the whole argument for the package's design in one table: the backtest
is appealing and the statistics say it is nothing, so both are shown together.

## Other warnings

| Code | Raised when |
|---|---|
| `SMALL_ACTIVE_SAMPLE` | fewer than 30 active bars |
| `IMBALANCED_SAMPLE` | signal active on under 2% or over 98% of the sample |
| `MULTIPLE_TESTS` | more than one signal tested; states how many are expected by chance |
| `IN_SAMPLE_ONLY` | no holdout was reserved |

With a holdout, every column that chooses a signal (means, both tests, FDR
and Holm) is measured on the training part only, and the study reports
both date ranges (`split`). Before 0.45 those columns read the whole series,
so the out-of-sample check re-measured data the choice had already seen.

The held-back part confirms only what the training part chose (0.85). A
signal that passed in training (q ≤ α) is tested again on the held-back
part; those held-back p-values are Holm-corrected among the signals that
passed, and a signal is **confirmed** when its corrected p is at most α and
its difference has the same sign as in training. A signal that did not pass
is **not tested** there. Before 0.85 the column ticked any signal whose
held-back difference had the training sign, which a signal with no effect
does half the time: of eleven signals, five or six ticks by luck.
| `SERIES_HAS_GAPS` | gaps longer than a long weekend |
| `SHORT_SERIES` | fewer than 250 bars |
| `SIGNALS_OVERLAP` | two signals share over 80% of their active days |

Warnings are **codes with raw numeric parameters**, never prose, so the layer
stays language-neutral and the message catalogue owns the wording — the same
rule the calculation engine follows. No rounding happens in the engine: an
early version rounded "3 tests × α = 0.15" for display and printed **0.2**.

## Data handling

- Rows that cannot be used are **collected and counted**, never dropped
  silently. A reader told that 340 of 5,000 rows were unusable can judge the
  result; one shown a clean chart built from the surviving 4,660 cannot.
- Gaps are **never** interpolated or forward-filled. A gap is a fact about the
  data.
- A non-positive close is rejected: every return measure here is logarithmic.
- Slash dates are **not** guessed. `03/04/2024` is a different day on either
  side of the Atlantic, and guessing would shift events by up to eleven days
  with nothing downstream to reveal it. The caller states the convention.
- `barsPerYear` is **measured**, not assumed. Annualising a Sharpe with 252 when
  the file is weekly overstates it by more than a factor of two.

## Sampling convention

Since 0.85 each day is sampled, by default, at **the close of the series'
exchange on its own clock** (`closeJdOn`; 15:30 IST for NSE and BSE), the
instant that ends the day's return, which runs from the previous close to
that close. The exchange comes from the symbol (`calendarForSymbol`); a file
whose exchange is not known is read at the NSE close and the page says so.
The Signal study and Daily vedha can still read each day at the calculation
moment's clock time (0.50 to 0.84 the only choice); the page warns when that
time falls outside the hours a day's return covers. Read at 20:00, for
example, each day's sky came after its price had settled: between 09:30 and
20:00 IST, 84 of about 160 full-moon days (2015–2025) change.
The library's default, used when a caller gives no instant, is still 00:00 UT.

**Which days a bar covers (0.96).** A return runs from the previous bar's close,
so a weekend or holiday belongs to the next bar. Read only at the closes, a
short window is missed when it falls wholly between two of them: over
2015–2024 at the NSE close, 25 of 124 new moons and 25 of 124 full moons were
never active, and the Monday that held each was counted among the other days.
The Signal study now judges a bar, by default, as a signal bar when the signal
held at the sampling time on **any calendar day since the previous bar**
(`returnMask(..., 'span')`, used by both the study and its backtest); "at the
bar's own close" is still a choice. The held-back check says *too few to tell*
when that part has fewer than 30 active (or inactive) bars, instead of
reading a test without power as a refutation.

A sign signal (`sign-occupancy`) names its zodiac in the spec, and the
evaluation reads the sign in it (0.86). Before, every sign was read in the
tropical zodiac whatever was chosen: the Sun enters tropical Leo on 23 July
2024 and Lahiri's Leo on 17 August. Phases and aspects need no zodiac: an
ayanāṁśa shifts both longitudes alike.
This is a choice, not a truth: the Moon moves ~13° a day, so a lunar
signal sampled at midnight and at noon will disagree about the boundaries.
Since a daily price bar is itself an aggregate over a session in some other
time zone, no sampling instant is correct — what matters is that it is
consistent and stated.

## Event studies (Financial astrology, 0.42)

Code: `packages/research/src/eventstudy/engine.ts`, `market/calendar.ts`,
`market/daily.ts`, `combustion/`. The full audit is in
`docs/FINANCIAL_ASTROLOGY_AUDIT.md`.

The signal study above asks whether returns differ while a condition holds.
An event study asks what followed an instant, such as the Sun–Venus
conjunction. Its rules:

- **Two kinds of study, never mixed:**
  - **Episode study:** one observation per episode at its entry, exact or exit
    instant. n is the number of episodes, which is small: 20 in 16 years for
    Venus.
  - **Daily-state study:** one observation per session found inside a band when
    sampled at the calculation moment's clock time (0.50; before it, at the
    session's close).
    Neighbouring sessions of one episode are not independent, so the count
    of distinct episodes is reported beside n. Read the episode count, not n,
    as the sample size.
- **The reference close** is the first session close at or after the event,
  read in the exchange's own zone (`referenceSession`):
  - an event during or before the session is measured from that day's close
    (`same-session-close`; exactly at the close counts as that session);
  - an event after the close moves to the next session
    (`after-close-next-session`);
  - an event on a weekend or holiday moves to the next session
    (`non-session-next-session`).

  The rule is recorded with every observation. Since 0.45 an observation
  with no honest reference is left out and counted, never moved: one before
  the series' first bar (an episode before a listing), one whose next bar
  lies across a `missing` session, and one that would cross more than two
  weekdays of `unknown` status.
- **Forward returns** are measured at +1, +3, +5, +10 and +20 sessions of
  that instrument's own calendar, as `100 × ln(close[t+h] / close[t])`.
  - A horizon that runs past the data is **excluded and counted**, never
    shortened.
  - Two events that map to the same session are merged, and the merge is
    counted.
- **Statistics:** n, positive, negative and flat counts, positive rate,
  bearish hit rate, mean, median, minimum, maximum and standard deviation.
  - Every result sits beside the **unconditional baseline**: every session in
    the same period at the same horizon.
  - An event rate is meaningless without it. NIFTY's +5 bearish rate is
    already 43 % on all days.
- **Day types are kept apart** (`dayStatus`):
  - session, weekend, holiday (named from the exchange list), **missing** (a
    listed working day with no bar) and **unknown** (no holiday list covers
    that date, or the sources disagree about it);
  - a missing bar is never treated as a holiday, and never filled;
  - a weekday before the series' first bar or after its last is **outside**
    the data (today before the close, or any later day), not missing.
  - Bars dated on a weekend or a holiday are flagged *irregular* and kept out
    of the daily comparisons. In practice these are NSE's Diwali Muhurat
    sessions and the odd stub bar on a COMEX holiday. A Saturday listed as a
    special session (the 2025 Budget day) is a session.
- **Holiday lists and their checks:**
  - NSE/BSE 2011–2025 come from the `exchange_calendars` XBOM list. They are
    checked against the NIFTY, SENSEX and RELIANCE.NS bars.
  - COMEX 2011–2027 follows CME's rules as `pandas_market_calendars` encodes
    them. It is checked against the GC=F and SI=F bars.
  - Where the list and every series disagree, the date is **disputed**, read
    as unknown, and the disagreement is shown. It is never resolved by
    picking a side.
- **CSV formats are proven by the file, never defaulted** (0.45). Slash
  dates are DD/MM when a first part exceeds 12 and MM/DD when a second part
  does (`detectDayFirst`). A comma followed by other than three digits is a
  decimal comma, and a dot likewise a decimal point (`detectDecimalComma`).
  A file that proves neither, or proves both, is refused. A box the reader
  ticks overrides the detection.
- **A cut-short provider history is flagged.** When the provider's own
  first-trade day precedes the first bar it sent by more than 30 days
  (Yahoo, Nov 2026: RELIANCE.BO and INFY.BO, 8 bars against a 1995 first
  trade), the page says so. Nothing is filled in.
- **Bars before a listing are set aside** (0.46, `setAsideBeforeListing`).
  An NSE stock added from an index list carries its NSE listing day, and a
  bar dated before it cannot be that stock's NSE price. Yahoo's TCS.NS
  (Nov 2026) begins on 2002-08-12, two years before the 2004-08-25 listing.
  Those bars are left out and listed; the fingerprint stays on the data as
  loaded.
- **Vendor faults are screened out, never repaired** (`screenBars`). A bar
  more than 40 % away from the previous close that comes back within 10 %
  of it inside 10 bars is set aside and listed with both prices: in practice
  a split applied to a day or two only, or a stray print. A real move that
  stays (a crash, a re-rating) is never touched. The dataset fingerprint is
  taken before the screen, so the same file always gives the same value.
- **Second source for the calendar.** INDstocks' exchange-sourced daily bars
  (from 2013-03-28) settled four disputed NSE dates in 0.44. Its NIFTY and
  SENSEX closes equal Yahoo's on every shared day; its single-stock closes
  are adjusted differently (RELIANCE.NS differs by a stepped factor of up to
  8 %), so returns from the two vendors differ on adjustment dates.
- **Date bars in the exchange's own IANA zone, never a fixed offset.** A
  converter that dated Yahoo's COMEX timestamps with the current EST offset
  moved every daylight-saving bar to the previous day. That produced
  "Sunday bars" and "missing Fridays", which a reader could take for a data
  fault.
- **Futures rolls:** a continuous futures series carries a price jump at each
  roll. Where the vendor's roll cannot be reconstructed, prefer a roll-free
  series: the NSE gold and silver ETFs (GOLDBEES, SILVERBEES).
- **The orb sweep** (`sweepParameter`) chooses one orb on the training period
  and measures it once on the holdout:
  - Training observations whose horizon reaches past the split date are
    **dropped and counted**, so no training result uses a holdout price.
  - The choice is frozen before the holdout is read. Candidates below the
    minimum training n are not eligible.
  - The full table of candidates is shown, because the multiple-comparisons
    problem above applies here in full. On NIFTY 2011–2026 the best training
    orb (0.5°, 66.7 % bearish) fell to 38.5 % on the holdout, below the
    baseline.
- **Identity:** each saved study records its configuration and the rule-set
  and ephemeris versions. It also records each dataset's source, coverage,
  row counts and a SHA-256 fingerprint of its `date,close` lines. Reopening
  against different data is flagged, never silently rerun. Prices are never
  saved.
- **Partial runs are never saved.** A cancelled or failed run cannot be
  saved as a study.
- **Daily rows** (`dailyRows`) give one row per calendar day per instrument,
  with the close and its change since the previous valid session. A move
  within ±0.05 % is called flat.

## Market prediction test (0.103)

`runMarketPrediction` (`packages/research/src/prediction/market.ts`) asks one
question of each of the Signal study's eleven signals: does it predict share
prices **across the market, on data it has not seen**?

- **One calendar, one split.** Every instrument's sessions are joined into one
  calendar. A shared split date (default: 70 % of the way through) divides it.
  Before the split is training; from the split on is the test.
- **The direction is learned, then scored.** On each instrument, training
  measures mean log return on signal days minus other days. Its sign is the
  prediction. The edge is that sign times the same difference after the split.
  A signal that was good before and bad after scores negative.
- **One verdict per signal:** the mean edge over instruments (basis points a
  day), the share of instruments where the learned direction held, and a p-value.
- **The null keeps the market together.** Shares move together, so a
  per-share p-value would count one market move many times. Instead the
  signal's calendar is rotated by a random shift (at least 60 sessions, by
  default), and the *same* shift is applied to every instrument. The whole
  learn-then-score test is rerun for each shift. p = (1 + rotations scoring at
  least as well) / (1 + rotations). One set of shifts is shared by all
  signals, so their results are comparable.
- **Correction across signals:** Holm (family-wise) and Benjamini–Hochberg
  (false discovery rate). A signal survives only if its Holm-corrected p is
  ≤ α and its mean edge is positive.
- An instrument with no history on one side of the split is skipped, with the
  reason.

Tests: `packages/research/test/prediction.test.ts` uses a synthetic market
(30 correlated shares, some listed late). On pure noise, nothing survives. A
planted effect is found, with the right size. An effect that reverses after
the split fails. The same seed gives the same result.

The live run is opt-in, because it downloads data:

```bash
cd packages/api-tests
MARKET_LIVE=1 MARKET_LIST=nifty500 npx vitest run test/market-prediction.live.test.ts --testTimeout=3600000
```

It takes NSE's current members of the list, plus NIFTY 50, NIFTY BANK and
SENSEX. It reads their daily history from Yahoo through the app's own
converter, keeps that history in the system temp folder (never in the
repository), and writes a Markdown and JSON report next to it.

The members are today's, so shares that left the index are missing
(survivorship bias). The result describes the past. It is not a forecast.

On 24 Dec 2026, no signal survived, on NIFTY 50 (50 instruments, 2000–2026)
or on NIFTY 500 (363 with history before the 2018 split).

## Verification

Statistical functions are checked against published tables and closed forms,
never against a second copy of the same algorithm:

- `logGamma` against Γ(n) = (n−1)!, Γ(½) = √π, and the recurrence
  Γ(x+1) = x·Γ(x)
- `incompleteBeta` against the binomial closed form for integer parameters and
  the symmetry relation I_x(a,b) = 1 − I_{1−x}(b,a)
- Student's t against eight published two-tailed critical values
- Welch's t-test against a worked example whose p-value was obtained by
  **numerically integrating the t density** — a different method from the
  continued fraction under test
- Benjamini–Hochberg against the worked example in the 1995 paper
- Signal fractions against known retrograde frequencies: Mercury 19.2%, Venus
  7.0%, Mars 9.7%, Jupiter 29.9%, Saturn 38.3%

The t distribution's approach to the normal is asserted as a **rate** rather
than a tolerance, because the residual gap at df = 10⁶ (~3×10⁻⁷) is real
mathematics, not error.
