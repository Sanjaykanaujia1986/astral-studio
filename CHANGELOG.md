# Changelog

Newest first.

## 0.107.0 — 2026-12-31

- NEW: **Gann Lab 360° band: four more columns.** Lower limit 1 and Upper limit 1 use the 2nd final value (final value + 360), and Lower limit 2 and Upper limit 2 use the 3rd final value (final value − 360); each is that value ∓ longitude. The working for each is printed above the table.
- NEW: **Stock or index, date and time above the band table.** Pick any index or NSE stock: its close on the date (or the trading day before) is the band's start price, until you type another. Date and time are the page's calculation moment, so both tables and Financial astrology follow them.

## 0.106.0 — 2026-12-31

- NEW: **Gann Lab: a 360° band table** under the planetary projection. Start price ÷ 360, decimals dropped, × 360 gives the base; each body's lower limit is base − longitude and its upper limit base + longitude. The working is printed above the table. The start price is the one the Square of Nine mapping uses (the close on the calculation date until you type another), and a box for it appears with the Linear mapping too.

## 0.105.0 — 2026-12-31

- NEW: **Cycles desk has its own person.** Name, birth date, time and place are entered on the desk itself (or picked from saved charts and clients). Natal searches use this person, and the chart in Chart Studio is left alone. The person is kept on this device and cleared on sign-out.
- NEW: **Print / Save as PDF on the Cycles desk.** The printout has the person, the search period, the zone and the zodiac above the results table, and always prints on light paper.
- FIX: **Cycles desk layout.** The options card no longer stretches and leaves a gap under its heading. The eight searches sit in an even two-column grid, the custom angle box fits 19.99, the P1/P2 headings stay on one line, and the results table spans the full width, so events stay on one line. Table headers use the almanac label style.

## 0.104.2 — 2026-12-31
- NEW: **Cycles desk: a 160° aspect**, between 150 and 165, with its own orb. It starts unticked.

## 0.104.1 — 2026-12-28
The printed reports take the almanac theme too.
- NEW: **Reports on ivory paper:** the Western report, the Vedic report and the kuṇḍalī booklet. The sheet keeps its colour when printed or saved as PDF, and the wheel sits on the same tone. The black-and-white print theme still gives plain white paper.
- NEW: **Report type** matches the app: a serif title and names, small spaced mono labels over each section and summary item, degrees and figures in mono, hairline rules, and notes in the theme's warning box.
- NEW: **The kuṇḍalī booklet's maroon and gold are now rust and warm grey on ivory.** Its double-ruled cover, contents and table rules are unchanged.
- FIX: **Sade Sati failed for a decade after 3000 CE**: the sign-stay search was handed an empty window. It now shows no stays there. Found by the random-data checks.

## 0.104.0 — 2026-12-28
A new look: an almanac on ivory paper in place of the night sky.
- NEW: **Ivory paper, warm black ink, one rust red.** The rust marks the main button, the selection, retrograde and the hard aspects, and nothing else. Status colours were moved away from it: warnings are ochre, errors crimson.
- NEW: **Dark mode is the same page in charcoal** with ivory ink. The starfield, nebulas, frosted glass, glows and gold gradient text are gone.
- NEW: **Type:** Source Serif 4 for titles and names (Noto Serif stays for Hindi and Gujarati), IBM Plex Mono for degrees and the small spaced labels over each list. Both are bundled, so the app still works offline.
- NEW: **The wheel is drawn like an engraved plate:** ink rings and glyphs, no coloured sign wedges, hard aspects in rust and soft ones in grey. Table glyphs are ink too.
- NEW: **Planet, house and aspect lists read like an almanac:** "Sun *in* Capricorn" with the degrees in mono beside it, and "Sun *square* Moon". In Hindi and Gujarati the sign comes before the word for "in".
- The skin test now fails if blur, glow or gradient washes come back.

## 0.103.0 — 2026-12-25
Every page was checked against more than a thousand random births, settings and inputs, and every API route against some 9,000 random requests. Everything that broke is fixed. There is also a test of whether the signals predict share prices.
- NEW: **Market prediction test.** It checks whether each of the Signal study's eleven signals predicts share prices across the whole market. Each signal learns its direction before a split date and is scored only after it. The null shifts the signal's calendar by the same random amount for every share, so the market moving together is not counted as many results. Holm and Benjamini–Hochberg correct across the eleven signals. It runs on synthetic markets with every test, and on real NSE history (NIFTY 50 to NIFTY 500 plus the indices) when asked. The downloaded prices stay outside the repository. On 24 Dec 2026 no signal survived, on NIFTY 50 or on 363 NIFTY 500 shares from 2000 to 2026.
- FIX: **Your day crashed** for a birth over 130 years ago or in the future: it showed "undefined" in English, and the page failed in Hindi and Gujarati. Past the daśā table it leaves the daśā line out. For a future birth it says there is no day yet.
- FIX: **Charts in True Chitrapakṣa (and the other star-based ayanāṁśas) with the true node or true Lilith failed outside 1800–2399.** They are now worked from the tropical position. This agrees with the library to 0.001″ where the library works.
- FIX: **The Vedic page failed for births after about 2950.** Its Sade Sati search ran past 3000 CE; it now stops at the edge.
- FIX: **The kuṇḍalī booklet failed for a birth without a time.** Aṣṭakavarga needs a lagna; the booklet now leaves those pages out.
- FIX: **A daśā cycle that comes round again** (Yoginī every 36 years) was treated as the same period as the first time. It was bolded as running along with the first, and its rows clashed. Each period is now named by its lords and its start.
- FIX: **Clearing a date crashed Aspect windows and the Cycles desk.** Aspect windows now holds Calculate back, and the desk asks for both dates.
- FIX: **Returns:** a progression or solar arc dated before birth now says to choose a date after birth. A date past 3000 CE says so, instead of "Something went wrong".
- FIX: **Chiron and the asteroids before 1800 or after 2399** (past their data files) now get a sentence that says so, in Sky events, Transits, Returns, Synastry, Cycles, Aspect windows, the aspectarian and the Cycles desk. They used to show "Something went wrong" or English library text.
- FIX: **Searches that failed looked like searches that found nothing.** The aspectarian showed an empty month. Aspect windows said only "Failed." and kept the previous results on screen. Both now say why.
- FIX: Heliocentric and barycentric errors had no message in any language.
- FIX: **Print** works in browsers without the font-loading API.
- The random-data checks now run with every test. They can be replayed by seed, and each fault above is pinned by its own regression test.

## 0.102.0 — 2026-12-24
Every finding of the 24-point usability audit, fixed.
- FIX: **Chart Studio's form opens on the open chart.** Changing one setting and casting again used to cast a stranger: the form always reopened on 15 Jan 1990, 14:30. With no chart open the date and time are blank rather than sample data. The results say when the form no longer matches them, and the chart summary (and the printed report) names the zodiac and ayanāṁśa.
- FIX: **Sign-out forgets the person on this device:** their chart, typed fields, alerts, the calculation moment, the Cycles desk set-up and a saved price token. The next person no longer opens on someone else's birth place.
- FIX: **A birth saved without seconds no longer breaks the chart** (the engine reads it as :00, and the server now stores the seconds). People can **register without a birth time**; their chart shows no lagna or houses and says why. Customers with no chart are pointed to My details, not to a Chart Studio they cannot use.
- FIX: **Saved charts say they belong to your account.** The device-key box is gone; charts from an old device key still move into the account automatically.
- NEW: **Settings › "New charts start with"** (house system, zodiac, ayanāṁśa, nodes): one place for the defaults pages used to pick differently. Reset can be undone. "Verify calculations" is a button, not an instruction to edit the address. Admins can change their own password there.
- NEW: **Relationships and Vedic matching:** pick the second person from your saved charts or clients. The button says Compare. The second chart takes the first chart's houses and nodes as well as its zodiac.
- FIX: **Synodic cycles** read the pair faster to slower and say so when they swap your order. The span holds about ten cycles (one year for the Moon, two centuries for Jupiter–Saturn), and long lists are centred on today with today marked. Picking the same body twice is explained.
- NEW: **Vedic:** one tap shows a tropical chart in the sidereal zodiac (Lahiri); "On this page" links to all 14 sections; the placements table uses the same Jyotiṣa names as the rest of the page (Sūrya in Makara); the daśā dates say which clock they count from.
- FIX: **Financial astrology:** Instruments and charts is now the second tab, ahead of the tabs that read from it. "Fetch all market data" is a secondary button. The signal study has its own Fetch prices button. Gann Lab and Financial astrology both say their calculation moment is shared.
- FIX: **Fine print:** long notes on the Dashboard, Gann Lab and Vedic show one line, with the rest under More. The Dashboard no longer talks about unbuilt background jobs; Alerts says it is checked when the page opens.
- FIX: **Forms and touch:** "Change" on a birthplace keeps it until a new one is picked (with Keep to go back). Errors are announced and take the focus. The registration "details are locked" note sits above the button. Every tap target is 44px on touch screens and bottom-bar labels are 11px. Calendar and Relationships no longer skip heading levels. The Cycles desk's blocks are named. Event Explorer says why Search is disabled. Unnamed charts are called by birth date and place, not "Untitled chart". The hero no longer says "the wheel above" on phones.

## 0.101.0 — 2026-12-24
- NEW: **Midnight and gold theme across the whole site.** A deep indigo night with a gold accent replaces the neon violet; the day mode is warm ivory with navy ink and bronze. The stars and nebulae stay. Body text clears 7:1 (AAA) on every surface in both modes; every pair is measured by the theme test.
- NEW: Gold for the main action and the selected item, a periwinkle ring for keyboard focus only, orange for warnings, so a warning never looks like a highlight and focus never looks like a selection.
- FIX: **Fields look the same on every page** (each panel had its own; some borders were invisible, some glaring), with a hover edge, a clear 2px focus ring no panel can remove, and gold checkboxes.
- FIX: **Buttons and notes that ignored the theme**: 9 search buttons and 3 selectors were dark-on-dark on the night theme, 7 notes were cream boxes on it, and 32 warning/error lines followed the device's dark setting instead of the theme picked in Settings.
- Cards are more opaque with a clearer edge, so forms no longer dissolve into the sky; card headings are gold; page titles scale with the window; tables use aligned figures; text selection and scrollbars follow the theme; the chart wheel and the price chart match the new grounds.

## 0.100.2 — 2026-12-23
- FIX: **Sun, Mercury and Venus conjunctions were chained into one "loop"** by 0.100.1 (a year of Sun–Mercury conjunctions read "2 of 9" … "8 of 9"; Mercury–Venus the same), in the Cycles desk and the aspectarian. Their separation only swings to and fro, so each conjunction is its own event; pairs with the Sun never loop at all.
- FIX: **Progressed passes before birth no longer count**: a progressed Mercury's only pass in life, at age 8, read "3 of 3".
- FIX: **Counting whole loops made a month's aspectarian 3.5 times slower.** The search past the period now runs only where the motion actually reversed, is shared by every aspect and target, and uses the faster body's loop length: about 1.5 times (aspectarian month) and 1.1 times (a year of transits) the time without it.
- FIX: **"Aspects with orb start and end" dates an orb entered before or left after the period** (up to 10 years away) instead of "outside the period".
- FIX: Parallels say where they meet ("Sun at 20.53° S"); the zodiac degree shows which zodiac it is in; the CSV's orb columns are "In orb from" and "In orb until".

## 0.100.1 — 2026-12-23
- FIX: **Pass numbers count the passes of one retrograde loop**, everywhere (Cycles desk, Transits, aspectarian, alerts). Every repeat in the period was numbered as one series, so the 13 new moons of 2027 read "1 of 13" and nine Mars–Jupiter conjunctions two years apart "1 of 9" to "9 of 9". Two crossings now belong to one loop only when the motion reversed between them.
- FIX: **A loop cut by the period is counted whole.** Mars on 0° Virgo in November 2026 read "1 of 1" in a search ending in January; it now reads "1 of 3", as passes 2 and 3 follow in February and May.
- FIX: **Natal searches on the Cycles desk use the open chart's zodiac.** It started in tropical even for a sidereal chart, putting the solar return 12 hours out.
- FIX: **"Full cycle" says "near a station"** when a planet is almost stationary, instead of figures like 27.9 years; and is left blank for parallels, where 360° over a declination rate means nothing (parallels have no pass numbers either).
- FIX: **Long Cycles desk searches no longer freeze the page**: they run in the background, with a Stop button.
- FIX: **Pairs that are one point measured twice are skipped**: the Sun from the Earth against the Earth from the Sun (always opposite: 114 false oppositions in two months), mean against true node, mean against true Lilith (also in the aspectarian).
- FIX: The Cycles desk says what is missing (no aspect ticked, neither par nor c.p) instead of "no events"; the time zone can be a place (Asia/Kolkata, America/New_York), which follows summer time, or a fixed UTC offset; a custom angle equal to a ticked one no longer lists every hit twice.

## 0.100.0 — 2026-12-23
- NEW: **Cycles desk**, a separate page (admins) laid out the way SE_Cycles is, computed independently:
  - P1 and P2 planet lists, each seen from the Earth or from the Sun (the Earth itself is offered from the Sun), plus Chiron, Pholus and the four asteroids.
  - Sixteen angles with an orb each (000 to 180 and 051.43), a custom angle, and parallel / contra-parallel with their own orbs.
  - Eight numbered calculations: 1 longitude aspects, 2 sign ingresses, 3 direction changes, 4 parallels, 5 zero crossings and 6 highest/lowest of declination (or ecliptic latitude), 7 aspects with the moment the orb is entered and left, 8 aspects and parallels together; plus transits to a chosen zodiac degree.
  - Transit to transit planets or to the open chart's natal planets; each pair once; tropical or sidereal; eclipses marked on Sun–Moon conjunctions and oppositions.
  - Every row shows the pair's speed and its full cycle (360° ÷ speed), the pass per aspect side, in the time zone and date format chosen; CSV of everything. The choices are kept on the device.

## 0.99.1 — 2026-12-23
- FIX: **Neptune showed false perihelia and aphelia** (1965, 1968, 2049, 2050). Uranus, Neptune and Pluto are now measured from the solar system's centre of mass, because the Sun's own wobble outweighed Neptune's real change in distance.
- FIX: **Latitude turning points were mislabelled for slow planets** (half of Saturn's and Pluto's): a turn was called "farthest north" whenever the planet was north of the ecliptic. They are now named by the way they turn ("turns back south, latitude 2.23° S").
- FIX: **The progressed lunar return was hidden.** Only the birth moment itself is now left out.
- FIX: **Pass numbers count per side of an aspect.** A sextile 60° ahead and one 60° behind were numbered "1 of 2" and "2 of 2" as if one retrograde loop; each is now its own aspect (transits, progressions and the aspectarian).
- FIX: **Fixed stars are limited to those within 10° of the ecliptic.** A conjunction by longitude meant nothing for Vega (62° north) or Sirius (40° south).
- FIX: **A degree alert keeps the zodiac it was chosen in**, and says so; before, opening a chart of the other zodiac moved it about 24°.
- FIX: Stars and degrees are no longer called "natal"; "1° takes" says "near a station" instead of promising years; the aspectarian CSV is named for the day it holds; a node aspect is listed once in the progressed list, not again for the opposite node.

## 0.99.0 — 2026-12-23
- NEW: **Methods from SE_Cycles**, implemented independently (its installer was read, never run; nothing of its code, text or data copied). See docs/ASTRONOMY_NOTES.md § 14.
- NEW: **Ceres, Pallas, Juno, Vesta, Pholus and the true Black Moon** as searchable bodies (Transits, Aspectarian, Aspect windows, Sky events). Charts are unchanged.
- NEW: **Harmonic aspects**: decile 36°, novile 40°, septile 51.43°, tridecile 108°, quindecile 165°, in Transits, Aspectarian, Aspect windows and Alerts. Chart aspect grids are unchanged.
- NEW: **Progressed-to-natal aspects**: Returns › Secondary progression now lists every exact aspect of the progressed Sun, Moon, Mercury, Venus and Mars to the natal chart within five years either side of the date.
- NEW: **Speed and "1° takes"** for every transit and progressed hit.
- NEW: **Transits to fixed stars and to a chosen zodiac degree**; Alerts can watch a degree too.
- NEW: **Sky events: ecliptic latitude, perihelion/aphelion (or perigee/apogee) and eclipses.**
- NEW: **Aspectarian seen from the Sun** (heliocentric).
- NEW: **Download CSV** for transits, progressed aspects, the aspectarian and sky events.

## 0.98.0 — 2026-12-16
- FIX: **Everything that measures the sky against an open chart now uses that chart's zodiac.** With a sidereal chart open, Returns, Solar arc, Transits, the dashboard's coming transits and Alerts compared sidereal natal longitudes with tropical sky positions, so every answer was out by the ayanāṁśa (about 24°). A sidereal solar return came out about 24 days after the birthday, and a Saturn transit could be off by years. Progressed charts were cast tropical too.
- FIX: **Relationships casts the second person in the open chart's zodiac**, and the Davison chart uses the open chart's settings. A tropical partner beside a sidereal chart put every inter-aspect, composite midpoint and house overlay about 24° out. The partner form no longer offers a zodiac choice that would be overridden, and the page says which zodiac is used.
- NEW: **Sign ingresses can be read in a sidereal zodiac** (Lahiri, KP, Raman) as well as tropical. The choice starts at the open chart's zodiac.
- FIX: Alerts show the time and say UTC (they showed a UTC date without saying so); the progressed date is labelled UTC.
- FIX (accounts): changing your own password now signs out every other device; only an admin reset did before.
- FIX (accounts): once a lock ran out, one wrong password locked the account for another 15 minutes. A run-out lock now starts a fresh count.
- FIX (accounts): birth details must be a real date (31 February was accepted) in a time zone the server knows; two sign-ups for one email at once give "email taken", not a server error; a double-tapped change request opens one request, not two; expired sessions are cleared at the next sign-in; an impossible ephemeris date gives 400, not 500.
- SECURITY: zod 4.6.7 (memory exhaustion while validating oversized collections, GHSA-mrhx-c7xc-m3w5; the API validates every request body with it) and Capacitor 8.7.1 (remote content loaded at the app origin through the Android proxy, GHSA-rvm3-566m-v7fv). `npm audit --omit=dev`: 0.

## 0.97.0 — 2026-12-16
- FIX: **The backtest shows what costs do, and lets you set them.** 0.1% was charged on every entry and every exit (the code's description called it round-trip), and nothing on the page said so. The backtest now shows the cost each way (changeable, the table recomputes), the return before costs, costs per year and trades per year. NIFTY's Full Moon trades about 25 times a year: +0.36% a year before costs, −2.1% after.
- FIX: **Annual figures use calendar time.** They assumed 252 bars a year; NSE data has about 245, so every annual figure was overstated: NIFTY's 2007–2026 buy-and-hold read 9.81% a year against its actual compound growth of 9.54%.
- FIX: **The training and held-back parts are shown apart.** The backtest ran over the whole series with the held-back years mixed in. It now has three column pairs: whole series, training part, held-back part, split where the study splits them.
- FIX: **A fair comparison beside buy-and-hold.** A rule in the market 7% of the days was compared only with being in every day. The backtest now says what share of 2,000 copies of the same signal, slid to random starting points, did at least as well after costs (Full Moon on NIFTY: 59.9%), and how low that share could go for a signal that repeats.
- FIX: **What the prices leave out is said under the table**: Yahoo closes are not adjusted for dividends (^NSEI is a price index), and money out of the market earns nothing.
- FIX: Shorts earn the negative of the simple return (the engine overstated them; the page never shorts); buy-and-hold pays to get in and out like the strategy, and an open position pays its exit at the end.

## 0.96.0 — 2026-12-16
- FIX: **A new or full moon over a weekend now counts for the next bar.** The Signal study read each bar's sky only at its own close, but a return runs from the previous close, so a weekend belongs to Monday's bar. Over 2015–2024 at the NSE close, 25 of 124 new moons and 25 of 124 full moons fell wholly between Friday's close and Monday's: they were never active, and the Monday that held each was counted among the other days. By default a bar is now a signal bar when the signal held on any day since the previous bar (NIFTY's Full Moon bars: 231, against 164 at the closes alone); "at the bar's own close" is still a choice, and the backtest uses the same days.
- FIX: **Running a signal again on its own no longer escapes the correction.** The corrections counted only the signals in the current run, so a signal picked out of eleven and run alone was corrected as one test. Every signal tested on the same series with the same settings is now kept in this browser and counted, and the page names the ones from earlier runs.
- FIX: **A new stock clears the last stock's result.** Fetching another NSE symbol kept the old table under the new series, because the sampling time did not change. Results now go when the series changes, and are headed with the symbol, dates and bar count they were run on.
- FIX: **"Not confirmed" no longer stands for "too few days".** With fewer than 30 active bars in the held-back part, a signal that passed in training now reads "too few held-back days to tell" and is not counted among the held-back tests.
- FIX: **The backtest's maximum drawdown counts a fall from the first bar**, for the strategy and for buy-and-hold. The backtest is headed with the signal's name and says it covers the whole series, held-back part included.
- FIX: The t-test the method note mentions is now shown, in small type under the rotation p-value; the mean columns say they are mean log returns; a code comment that said stationary days were left out now says they count with the other days.

## 0.95.0 — 2026-12-15
- FIX: **Chart records read their nakṣatras in Lahiri when the moment is tropical.** Instruments and charts used the calculation moment's zodiac, so a tropical moment put every Moon about 24° out, two nakṣatras: the NIFTY launch Moon showed in Punarvasu instead of Mṛgaśirā. Tropical settings are now read in Lahiri here, as Vedha does since 0.93, and the page says so.
- FIX: **A date-only Moon says which of sign, nakṣatra and pāda it kept all day.** The cell showed the noon Moon to the arc-second with its sign and pāda, beside a check of the nakṣatra alone. It now shows the noon value as a convention, the Moon at 00:00 and 24:00, what stayed the same all day and what changed. On the built-in records the pāda changes on every one and the sign on two (the NIFTY base date and the Reliance listing).
- FIX: **A record with a time shows how long its ascendant and Moon hold.** The provisional NIFTY launch time (10:00) showed "Gemini, provisional" with no sign of how much rested on the hour. The ascendant entered Gemini at 09:35 and left at 11:48; the Moon's pāda held 07:03–13:38 and its nakṣatra from 00:31 to 02:51 the next day. Each is now shown on the record's own clock.
- FIX: **A second record of your own for the same day no longer replaces the first.** The id was instrument, kind and date alone, so a second candidate time or source silently overwrote the first. Each record now gets its own id; only an identical one is refused, and says so.
- FIX: **The Reliance comparison no longer asks for a listing record that is built in.** It now names the 23 January 1978 Bombay listing and its source.
- FIX: An impossible date (30 February) is refused rather than rolled into March; a time zone whose clock sits more than 3½ hours from the place's own solar time (Mumbai with America/New_York) is questioned, with *Add anyway*; a date-only day runs to the next local midnight, so a day with a clock change is 23 or 25 hours.

## 0.94.0 — 2026-12-15
- FIX: **Venus combustion can measure the true distance from the Sun, and does by default.** The distance was the arc between the two longitudes only, so at an inferior conjunction, where Venus passes up to about 8° north or south of the Sun (8.41° on 23 March 2025, 8.29° on 25 March 2017), it read 0°, "very strong", while Venus stood well clear of the Sun and was visible. A new choice, *Distance from the Sun*, offers the great-circle distance in the sky (default) or the longitude arc of the tables. In the sky those two conjunctions never come within 8° and are not episodes. Events, samples and the moment show both measures and Venus's latitude; the engine's default and studies saved before 0.94 stay in longitude.
- FIX: **Each session's sky is read at the exchange close by default.** The daily-state study and the sweep read Sun and Venus at the calculation moment's clock time on each session's date, while the return was measured from a close; a moment after 15:30 IST moved every observation to the next session, and the Samples sheet still named the first date. *Read each day's sky at* now offers the close (default) or the moment's time, with a warning when that time falls outside the day the return covers. Studies saved before 0.94 reopen at the moment's time, as they ran.
- FIX: **The orb sweep reaches the preset's own bound.** It stopped at 8° whatever the preset, so the classical 10° was never tried. It now runs to the widest bound (and tries an edited bound off the 0.5° step too).
- FIX: **The sweep tests the study shown, and its minimum counts episodes.** In an episode study the sweep was still built from daily sessions, and its minimum counted sessions, so a few long superior conjunctions passed it alone. An episode study is now swept on one observation per episode at the chosen event (entry and exit where the distance crosses each orb, found by root-finding), a daily study on sessions, and an orb needs the minimum of distinct training episodes. An inferior conjunction counts only up to its own bound.
- FIX: **A daily study is shown by conjunction as well as by band.** A superior conjunction holds Venus near the Sun about 80 days and an inferior one about 10, so the band rows were nearly all superior ones. Each session now carries its conjunction kind, shown in its own rows and in the Samples sheet.
- FIX: **The baseline leaves out the sessions inside episodes.** It was every session of the period, so between a tenth and a seventh of its sessions (by preset and measure) were the combustion sessions it was compared with. It is now the sessions outside every episode, and says how many were left out.
- FIX: An entry or band entry shows the band it enters. Found to 1e-6 day, its distance could read a millionth of a degree past the bound and show "Outside, 0".

## 0.93.0 — 2026-12-15
- FIX: **Vedha is sidereal even when the calculation moment is tropical.** The tab passed the moment's zodiac straight through, so a tropical moment put every graha and the chart's Moon about 24° (two nakṣatras) out on a cakra that is sidereal. A tropical moment is now read in Lahiri, as the Market diary does, and the page and the Config sheet say so.
- FIX: **A target no line can reach says so, instead of "no hit".** No line from any of the 28 nakṣatras reaches the four outer corner vowels (A, Ā, I, Ī), and under the Horaratna, where the front line strikes only its end nakṣatra, none reaches the centre, Pūrṇā: the default NIFTY record's tithi group. Such a target was reported as "no hit" every day, as though it had been watched. It is now "not evaluated: no line under this tradition can reach this cell", said once under Targets, and the comparison says it cannot compare it.
- FIX: **A graha the rule could not judge is no longer counted as "no hit".** A station under Method A is "not evaluated", but the comparison still put the day among the days with no hit whenever any other graha was judged, so a stationary Saturn on the target sat in the baseline. Such a day is now left out and counted, unless a malefic already hit and only a benefic was unjudged.
- FIX: **The baseline is days with no vedha at all.** Days hit only by Jupiter, Venus or the waxing Moon, which the tradition reads as favourable, were counted with the days of no hit, and Mercury left unclassified was ignored. They are now their own group, shown with directions and mean change, and left out of the test of malefic days against days with no hit.
- FIX: **The time shown is the time the transits were read.** With transits read at the close (the default), each day's detail and the Days and Vedha detail sheets gave the calculation moment's clock time as "Local time" (10:00, say), while every graha had been placed at 15:30 IST. They now give the close and its zone, or the moment's time when the transits are read at the moment, and the column says "Transits read at".
- FIX: **Editing the dates after a run no longer changes that run's comparison.** Prices were read over the dates in the form while the hits came from the last run, so narrowing the range dropped the run's earlier days from the table and from the test without a word. Prices now follow the run's own range until it is calculated again.
- FIX: **Choosing among the targets is corrected for.** Each target was tested on its own with Holm's correction across Methods A and B only, so trying all seven and keeping the smallest p went unpaid. Every target is now tested at once and Holm's correction covers every test that ran (both methods, every target that can be tested); the line says how many.
- FIX: **Counts with text after them read as sentences.** A plural was understood only at the very end of a message, so the comparison's "sessions not evaluated" line printed its raw template (`{n, plural, one {# session} …}`) in every language. Text may now follow a plural, and "Not tested: 1 sessions" reads "1 session".

## 0.92.0 — 2026-12-15
- FIX: **Market diary: no market hours on a day with no session.** On an NSE holiday or a weekend the price tiles said there was no session, yet the day's events between 09:15 and 15:30 were still set in bold under "Market hours", each with a dash for a price (2 October 2026, Gandhi Jayanti: the 14:24 and 14:44 aspects). Such a day now lists its events plainly under one line that says why: the holiday by name from NSE's published calendar, a weekend, or no session in the loaded prices.
- FIX: **The price then is the nearest edge of its 5-minute bar.** It was always the bar's open, up to 4 minutes 59 seconds before the event; half of NIFTY's 5-minute bars move more than 9.7 points and one in ten more than 28.8. A time in the first half of a bar now reads its open and one in the second half its close, at most 2½ minutes away, and an event at exactly 15:30 reads the last bar's close instead of nothing. The At 15:15 price is unchanged.
- FIX: **Market diary exports and Print say what the numbers are.** Print opened a page with the heading alone; it now gives the settings and each day as its card shows it: session, closes and changes, the price at the chosen time, the pañcāṅga, the sky in the chosen varga, and the events with the price then. The CSV and Excel files add a Days sheet (pañcāṅga, sky and prices of each day) and a Settings sheet (zodiac and ayanāṁśa, Rāhu, the place for sunrise and the ascendant, the IST clock, the chart and price times, the varga, the instruments and the rules), and each event says which part of the day it fell in.

## 0.91.0 — 2026-12-15
- FIX: **"Centre the square on the close" puts the close on the square.** It rounded the close, so NIFTY's 25,900.6 gave a centre of 25,901: the close was then below the square, the page still said it was not on it, its cell was not outlined, and its spiral angle read "None at this centre". It now cuts toward the side the square grows from (25,900), so the close sits on it, here at 0.335°.
- FIX: **The close is on the square by the same rule as every mark.** A price within half a step of a cell is marked on it, but the close counted only between the first and last values, so a close a little below the centre was refused.
- FIX: **A square that counts down has angles.** With a negative step the square runs down from its centre, but since 0.90 every value on it read "None at this centre". Its angle is now measured outward, 180° × (√centre − √price); a price above such a square has none.
- FIX: **Square, wheel and polygon values print as themselves.** They printed with 0 or 2 decimals, so a step of 0.005 from 1.1 showed 1.10, 1.10, 1.11, 1.11, and a step of 0.125 showed 1.125 as 1.13. They now print with as many decimals as the centre or the step has.

## 0.90.0 — 2026-12-15
- FIX: **Gann Lab fans start at the low or the high, not the close.** A rising fan now starts at its bar's low and a falling one at its high, and the anchor buttons find the lowest low and the highest high. Every fan used to start at the close: at NIFTY's 27 October 2008 low that was 2,524.20 against a low of 2,252.75, 271 points (11%) above the low. The Square of 144 and the measured move start there too. A close-only series still starts from the close, and the page says so.
- FIX: **Fan lines run forward from the anchor only.** They were also drawn back to the series' first bar, so a fan from the 2008 low ran through the nine months before it. The grid's diagonal is drawn the same way.
- FIX: **The Square of 144 caption no longer contradicts itself for a falling fan.** It said the diagonal ran at -1 price per bar and the 1×1 at 1, "so they are different lines", when both fall at 1 a bar and are the same line.
- FIX: **The fan chart draws every projected price.** It drew only the first five rows of the projection table (Sun to Mars) and did not say so; now all of them are drawn, including Jupiter, Saturn, Rāhu, Ketu, the outer planets and the angles, named at the left with a leader to each line and moved apart where they crowd, with a line under the chart saying what they are.
- FIX: **No spiral angle for a price below the square's centre.** It wrapped round instead (25,500 on a centre of 26,000 read 79.6°); it now says "None at this centre", as the conventions always said.

## 0.89.0 — 2026-12-15
- FIX: **Planet degrees reads the planets when the Price chart does.** While following the Price chart, its points were taken at the Calculation moment's time (10:00 by default), while the Price chart reads a day at the 15:30 IST close: in 2026 the Moon stood 3.0° apart on average, up to 3.5°. With a place outside India the followed days also began at that place's midnight. Now it samples on the exchange's clock: 15:30 IST on each date, or whole days from IST midnight for 5-minute to hourly candles, and says so.
- FIX: **Planet degrees exports say what they are.** Print opened a page with the heading alone; it now gives the settings and the table as on screen. The CSV and Excel files held only times and degrees, which do not say tropical or sidereal (about 24° apart): a Settings sheet now gives the zodiac, Rahu/Ketu, the dates, the points and the clock, and each planet's speed in degrees a day is added, below zero when retrograde.
- FIX: **Daily points stay at their clock time where clocks change.** Points a day or more apart were 24 hours apart, so they slipped an hour with summer time (London at 10:00 read 11:00 from 29 March to 25 October 2026) and the last could fall after To. They are now taken at the clock time on each date. India keeps no summer time, so the default place was not affected.
- NEW: **Planet degrees: fit the scale to the planets shown.** On a 0° to 360° scale Saturn's whole month is 3 to 4 pixels high, so a slow planet's station and retrograde could not be seen on a short range. A switch fits the scale to the planets shown, named by sign and degree, when they lie close together (one planet, or a few near each other); when they are spread round the circle it says so and keeps 0° to 360°.

## 0.88.0 — 2026-12-15
- FIX: **Price chart: no line drawn across a long gap.** A planet line is no longer joined where it moves over 45° from one candle to the next. A weekend or holiday lets the Moon move 46° to 75° between daily candles (92 times from 2015 to 2026), and the joined line drew that gap as one candle's motion. The line now breaks there, in degrees and in price lines, and the chart names the planets that break. The "too fast" note says "usually over 45°", since it judges by the usual spacing of candles.
- FIX: **Price lines: the "too dense" note matches what is drawn.** The note was judged from the last year's prices, while the lines were judged from the prices on screen, so a zoom could hide lines without a word, or show the note while they were drawn. Now the drawing itself reports which planets it left out.
- FIX: **INDmoney 5-minute candles end at 15:25.** Bars starting from 15:30 to 15:59 IST, the closing price and the post-close session at that price, are left out: a 15:30 bar was a single price drawn as an extra candle every day, and its own 15-minute candle. An evening Muhurat session is kept.
- CHANGED: **Weekly candles say they are weeks.** The legend, the table and the chart's description read "Week of 14 Dec 2026", not a single date.

## 0.87.0 — 2026-12-15
- FIX: **Price chart keeps your place.** Switching between light and dark, Fetch all market data or a refresh of the same prices used to jump the chart back to the latest candles. Now the same dates stay in view, and a view that showed the latest candle keeps showing the latest. Another instrument or candle size still opens on the latest candles.
- FIX: **Intraday prices stay current, and say when they were fetched.** 5-minute, 15-minute and hourly candles were fetched once and then went stale without a word. While NSE is trading (09:15 to just after 15:30 IST on a session day) they are now fetched again every 5 minutes while the tab is on screen, and once more after the close. Under the legend: "Prices fetched 15 Dec, 13:57 IST", for daily candles too.
- FIX: **No volume for an index.** NIFTY 50, NIFTY BANK and SENSEX drew a daily volume pane from a figure Yahoo gives with no stated meaning (342.3K on 3 Aug 2026), while their 5-minute data has none. An index has no volume of its own, so none is drawn now, and the chart says so.
- FIX: **Weekly and monthly candles read the planets on their last session.** A week's or month's planets were read at the close of its first session, while its close is from its last: from 2015 to 2026 the Sun moved 28° on average between a month's first and last session, Mars up to 22.7°. Now both are read at 15:30 IST on the last session (so far, for one still forming).

## 0.86.0 — 2026-12-15
- CHANGED: **Daily vedha, comparison with the instrument: counts by number of hits, and a test.** The sessions are split by how many malefic grahas hit the chosen target that day (0, 1, 2, 3 or more), each with its up, down and flat days and its mean change. Days with any hit are then tested against days with none by rotating the hit days through the sessions, as the Signal study does, with the p-value's floor and a Holm correction across Methods A and B. Before, any hit on any target was set against none, which with Method B and three targets was 78% of 2024's days against 22%, and there was no test. Fewer than 30 sessions are not tested, and the panel says so.
- FIX: **Signal study: a sign signal is read in its own zodiac.** "Planet in sign" signals now name their zodiac and are counted in it; before, every sign was read in the tropical zodiac whatever was chosen, so the Sun entered "Leo" on 23 July 2024 even in Lahiri, where it enters on 17 August. No sign signal is offered on the page yet; the labels name the zodiac when one is.
- NEW: **Venus combustion: classical orbs.** A second preset uses the figure classical texts usually give, 10° while Venus is direct (a superior conjunction) and 8° while it is retrograde (an inferior one), with the research preset's inner bands and weights. A superior episode then starts and ends weeks earlier and later than at 8°; an inferior one is unchanged. Any preset can be given its own retrograde bound. The research preset still uses 8° both ways, and the page now says how that differs from the classical figure.
- FIX: **Venus combustion: band names show the bounds of the preset in use.** The bounds were part of the names, so an edited preset still read "Transition (>5–8°)"; the classical preset's reads "Transition (>5–10°)".

## 0.85.0 — 2026-12-15
- FIX: **Signal study, backtest: it trades the days the study measured.** The study compares each day's signal with that same day's return; the backtest held the position a day later, as a signal made from prices must. Where a planet will stand is known in advance, so that wait is not needed: the backtest now holds on the signal's own days. For short signals the difference was large: only 32.5% of the days after a full-moon day are full-moon days themselves, so two thirds of a "Full moon" backtest was spent on other days.
- FIX: **Signal study and Daily vedha read each day's sky at the close.** By default each day is now read at its exchange's close (15:30 IST for NSE and BSE), the instant that ends the day's return. Before, it was the calculation moment's clock time, so a chart cast at 20:00 read every day after its price had settled; between 09:30 and 20:00 IST about half of all full-moon days change. "Read each day's sky at" keeps the moment's time as a choice, with a warning when it falls outside the day's hours. A file whose exchange is not known is read at the NSE close, and the page says so.
- FIX: **Market diary: every time is India time (IST), the exchange's clock.** With a calculation moment outside India the diary used that place's clock for the day, its events and the chart time, while the prices and the 09:15–15:30 session are IST: in London, an event at 10:00 (15:30 IST) was listed in market hours with the 10:00 IST price. The place still gives sunrise, the pañcāṅga and the ascendant. With a place in India nothing changes.
- FIX: **Signal study, Out of sample: a tick now means confirmed.** It used to tick any signal whose held-back difference had the training sign, which happens half the time by chance. Now only a signal that passed in training (q ≤ α) is tested on the held-back part, its p-value is Holm-corrected across the signals that passed, and it is confirmed when that p is at most α with the same sign; otherwise it reads "not confirmed" or "not tested". The p-value before correction is in the cell's tooltip.

## 0.84.0 — 2026-12-15
- CHANGED: **Gann Lab, Square of Nine projection: the "−" reading keeps the planet's own degree.** It used to take the planet's degrees away as well as the turns, which read the square backwards: a planet at 90° was read at 270°, and one at 232° at 128°. Now − goes down by whole turns on the same degree, as + goes up: turn 0 is the first value at or below the start price on the planet's degree. Every − price changes. With a start of 25,921, step 2 and the Sun at 231.85°, turn 0 was 25,507.91 and is now 25,692.2.
- CHANGED: **The projection has its own Start price.** It is the close on the calculation date unless you type another (with no prices loaded, the Square of Nine's centre value), and "Use the close" puts it back. The Square of Nine's Centre value now only draws the square. Before, one number did both, so a centre like 22,650 put each projected price on a cell of the drawing at some other angle than the text said. Each price is the planet's degrees round the square from the start price, and the notes under the square and the wheel now say so. "90° round the square from …" and the jump to the nearest turn use the start price too. Templates keep it.

## 0.83.0 — 2026-12-15
- FIX: **Gann Lab, linear projection: degrees are counted forward from the anchor longitude, through 0° Aries.** With the anchor at 300°, a planet at 10° had gone 290° backwards in the arithmetic instead of 70° forwards, landing far below the anchor price. The line of arithmetic shows the + 360° when it is added. With the anchor at 0° nothing changes.
- FIX: **On a holiday, the fan starts on the same bar as the close it is drawn from.** The reference close was the trading day before the calculation date while the fan began on the trading day after it.
- NEW: **The fan says when its scale lays every line flat.** If the 1×1 rises less than a tenth of the series' price range across all its bars (for example a fraction of a point per bar on an index), a note says so and offers three round prices per bar of the size of the prices' moves. Nothing is set until you pick one; the scale stays yours.
- NEW: **Time counts can start from the fan's anchor** as well as from the calculation date ("Count from"), and a count in bars now shows its bar's date, or says it falls past the loaded prices, instead of only "bar N".
- FIX: **Equinoxes and solstices are named by season** ("March equinox (the Sun at 0° tropical Aries)" …), not "Sun enters Aries", which in a sidereal chart happens about 24 days later. The dates were already the true equinoxes and solstices; they are now asked for in the tropical zodiac explicitly.

## 0.82.0 — 2026-12-15
- FIX: **Gann Lab, Planetary projection: "Jump to the turn" finds the right turn.** It stopped at turn 60, so with a small centre any index price was sent far below the close (centre 1, close 25,900: turn 60, about 14,900, where turn 79 gives about 25,700), and it looked only at the Sun. It now works out the turn at any distance, and goes to the turn on which any planet on the chart comes nearest the close. It is still a way to find your place on the square, not a forecast.
- FIX: **"Value at 90° on turn N" uses the projection's own rule.** It always read up the square by the standard step of 2, whatever the Root step per turn and + / − said, so it disagreed with the table (centre 22,650, step 0.5, −: it showed 22,800.7 where the rule gives 22,612.4). The rule is printed under the value.
- FIX: **Measuring a move matches the nearest fan line by proportion.** The fan's lines double and halve (1×8 … 8×1), but the nearest one was picked by difference, so a slope of 1.45 was called 1×1 and 5.8 was called 4×1; they are now 2×1 and 8×1. The error shown is still against the line matched.
- FIX: **Templates keep the planetary projection** (mapping, price per degree, turn, root step, + / −, base price and base longitude). Templates saved before this keep working and leave the projection as it is.

## 0.81.0 — 2026-12-15
- FIX: **Financial astrology, Price chart: the planet lines are drawn properly.** Each planet now runs right to the 0° or 360° edge and on from the other edge; before, every line stopped a whole candle short there, so the Moon seemed to turn back at about 320°. The degrees scale on the left is marked at each sign's start (0°, 30°, 60° …), with a dotted line across the chart and the sign's name in each band; before, it ticked every 40°, which means nothing in the zodiac. Each line ends in the planet's short name instead of a coloured badge on the scale, which covered the scale's own numbers.
- FIX: **Volume has its own pane under the candles,** so prices on the scale no longer sit beside the volume bars. An index with no volume gives its room back to the candles.
- NEW: **Draw planets as Price lines.** Gann's planetary price lines: each planet's longitude times a price per degree you choose (1 by default), repeated every 360°, drawn on the price scale itself, so where a line meets a candle is a real price. A planet passing 0° Aries simply carries on as its next line. The legend shows each planet's level nearest the candle's close. Too small a price per degree for the prices in view would crowd the chart, so then nothing is drawn and the page says why. Your choice and the price per degree are remembered in this browser. The note under the chart says this is geometry, not a forecast.

## 0.80.0 — 2026-12-08
- FIX: **More rings no longer make the numbers too small to read.** The Square of Nine, the wheel and the polygon spiral were drawn at one fixed size, so every ring added made each number smaller (at 10 rings of five-digit prices about 7px). Each figure now grows with its rings so its numbers stay at reading size (12px) up to a very large figure; only beyond that do they shrink. The polygon also keeps its numbers apart at any number of sides and rings.
- NEW: **Zoom for the Gann figures.** The figure sits in a box that scrolls both ways and can be dragged with the mouse. Above it: − and + zoom out and in (50% to 200%), the middle button shows the zoom and returns to 100% (reading size), and Fit shows the whole figure across the box, giving the size that works out to. The choice is remembered in this browser. Download SVG still saves the whole figure at full size.

## 0.79.0 — 2026-12-08
- FIX: **The planets in the Square of Nine are easy to read again.** Their symbols and names were drawn very small across the top of the cell, on top of the cell's value. Now a cell with planets in it is tinted and outlined more strongly, the planets' symbols and names fill its top half in larger type, and the value sits in its bottom half in bold, so neither covers the other. Where several planets share a narrow cell, their names give way to their symbols, then the symbols are drawn a little smaller, and only then are the first few shown with how many more; pointing at the cell names them all.
- The key under the square, wheel and polygon now shows "As" and "MC" in their boxes, which were empty because these points have no symbol.

## 0.78.0 — 2026-12-08
- CHANGED: **The planets are drawn inside the wheel and the polygon spiral too, as in the Square of Nine.** Each planet is marked on the outermost ring's value nearest its own degree (0° at the top, clockwise), outlined, with its short name just outside the ring and a short line joining the two; planets on one value share it, and pointing at it names them. The ring of ticks and long labels round the outside is gone, so the figure no longer needs room for them, and the 0°, 90°, 180° and 270° labels sit apart at the figure's edges. The same key as the square's sits under the figure, giving each short name's planet and degree.
- NEW: **Planet symbols.** The drawn symbol of each planet (☉ ☽ ♂ … Rahu, Ketu) now stands beside its short name in all three figures and in the key; the ascendant and MC keep their names. Where a cell is too narrow for the names, only the symbols are shown, and past three planets the first two and how many more.

## 0.77.0 — 2026-12-08
- FIX: **Gann Lab, Planetary projection: "Root step per turn" now changes the prices at every turn, Turn 0 included.** The step used to multiply only the turn number, so at Turn 0 it was multiplied by 0 and every price stayed the same. The step is now what one full 360° turn adds to the root, so it moves each planet's own part of a turn as well: (√centre ± step × (longitude/360° + turn))². At the square's own step of 2 every price is exactly as before; any other step moves every price. With a centre of 25,921 and −, the Sun at 231.85° gives 25,507.91 at step 2, 25,765.70 at 0.75 and 25,610.87 at 1.5. The line of arithmetic shows the step, and the jump to the nearest turn uses the same rule.
- CHANGED: **The planets are drawn inside the Square of Nine, not round its outside.** Each planet sits in the outer ring's cell at its own degree, outlined, with its short name (Su, Mo, Ma … As, MC) at the top of the cell; planets in one cell share it. A key under the square gives each short name's planet and degree, and pointing at a cell names its planets. The square is no longer widened by labels down its sides. The cells of projected prices show short names too, so a long name like "Ketu (mean node)" no longer runs out of its cell. The note under the square says which mark is which.

## 0.76.0 — 2026-12-08
- NEW: **One button fetches all market data.** "Fetch all market data", above the tabs in Financial astrology and now also in Gann Lab, fetches every price these pages use in one press, from the source chosen beside it (Yahoo or INDmoney): the daily prices of every built-in instrument and added stock, the Signal study series that Gann Lab's fans use (the symbol typed in Signal study; with none typed, the series already loaded, or ^NSEI; a series imported from a file is left alone), and the 5-minute, hourly and quote prices on screen. It fetches two at a time, shows how far it has got, and names anything it could not fetch.
- The separate fetch and refresh buttons are gone: Fetch from provider on each instrument's card, Refresh prices on the Price chart and the Market diary, and Fetch in Signal study. Signal study keeps its symbol box; the one button fetches it. Importing a CSV is unchanged. Tabs still load the prices they need by themselves when first opened.

## 0.75.0 — 2026-12-04
- FIX: **The Price chart's price scale now fits each new stock.** Once the price scale had been dragged or zoomed by hand, it stopped fitting itself and kept that range for the next stock or candle size, so a new stock could be drawn off the chart (TCS at 2,546 on INFY's 1,100 to 1,900). Choosing another stock or candle size now fits the scale to the new prices; a scale set by hand still holds while you stay on the same stock.

## 0.74.0 — 2026-12-04
- NEW: **Planet degrees follows the Price chart.** A "Follow the price chart" switch on the Planet degrees tab (on by default) makes it show the same days as the candles in view on the Price chart: zoom or scroll the price chart, or change the symbol or candle size, and the planet chart shows those days next time you look. Points come at the candles' own step (5 minutes, 15 minutes, an hour or a day), or the next coarser step where the finest would pass the 12,000-point limit; weekly and monthly candles use the automatic step. A note says which chart and dates are followed.
- Choosing a date, a step or a range on the Planet degrees tab stops following, starting from the days that were on screen; the switch turns it back on. The copy in Gann Lab keeps its own dates.

## 0.73.0 — 2026-12-04
- NEW: **Prices from Yahoo or INDmoney.** A "Prices from" switch above the Financial astrology tabs chooses Yahoo (as before) or INDmoney. With INDmoney, paste your own INDstocks access token: the app checks it with INDmoney and keeps it only if it works. The price chart, the market diary, the signal study's fetched series and the index and stock percentages then come from INDmoney: daily candles as far back as INDmoney has them, 5-minute candles for about the last 84 days and hourly for about the last 180 days, on the exchange's clock.
- The token stays in this browser. It goes only to this app's own server, in a request header (never in an address), with each price request, and from there only to INDmoney; it is not stored on the server, not logged, and not shown again on screen. INDmoney ends every token at 07:00 IST, so a token from before then is dropped by itself; Change token and Remove token are beside the switch.
- Where INDmoney cannot answer (a symbol it does not carry, such as COMEX gold; a refused or missing token; INDmoney not answering) those prices come from Yahoo instead, and a line under the switch says so and why.
- Changing the source or the token fetches the prices on screen again from the new source.

## 0.72.0 — 2026-12-04
- NEW: **On/off switch for the planet lines on the Price chart.** "Planets on the chart" is now a switch. Off takes every planet line, the 0° to 360° scale, the planet positions above the chart and the planet notes away, and no planet positions are worked out, so the chart is plain candles again. On brings back the planets you had chosen. The switch is remembered, and says On or Off in words.

## 0.71.0 — 2026-12-04
- NEW: **Planet degrees on the price chart.** The Price chart can now draw each planet's longitude over the candles, one line per planet in the same colours as the Planet degrees chart, on its own scale on the left from 0° to 360°; the prices keep their scale on the right. Choose the planets by tapping their names under the chart (All, Nine grahas, Slow planets or None); the choice is remembered. A second row above the chart gives each drawn planet's sign and degree at the candle you point at, ℞ when retrograde.
- Each candle's planets are worked out at its start on the exchange's clock for 5-minute, 15-minute and hourly candles, and at 15:30 IST, the close, on the first day of a daily, weekly or monthly candle. The zodiac and Rahu/Ketu come from the Calculation moment.
- A line passing 360° goes on from 0° with no stroke drawn across the chart. The Moon is left out on weekly and monthly candles, and Mercury on monthly ones, as they move over 45° from one candle to the next; a note says so.
- The two scales are independent: where a line meets a candle depends only on how the scales happen to sit, and the chart says so.
- FIX: The price scale no longer shows negative prices where it runs on below the candles.

## 0.70.0 — 2026-12-04
- NEW: **Light and dark theme switch.** A sun or moon button at the foot of the side menu (and in More on a phone) switches the whole app between the light and dark theme; it shows and names what a press gives. The choice is kept in this browser. Settings has the same choice as **Page theme**, with a third option, **Follow this device**, which is the default and is what the app did before: light or dark as the computer or phone is set. The price chart, the planet degrees chart and every chart set to follow the page change with it.

## 0.69.0 — 2026-12-04
- NEW: **Price chart**, a Financial astrology tab: a candlestick chart in the style of TradingView for any index or stock in the list (NIFTY 50, NIFTY BANK, SENSEX and every NIFTY 500 stock, plus any you have added), drawn with TradingView's open-source Lightweight Charts. Each candle can be 5 minutes, 15 minutes, 1 hour, 1 day, 1 week or 1 month. Drag to go back in time, scroll or pinch to zoom, and point at a candle to read its open, high, low, close, change and volume above the chart. Volume is drawn under the candles where the exchange reports it. The chart follows the light or dark theme, remembers the last symbol and candle size, and has a table of the latest 100 candles.
- Where the prices come from: Yahoo Finance, unofficial and delayed. 5-minute candles reach back about 60 days, hourly candles about two years, and daily, weekly and monthly candles to the start of the series. Intraday candles are on the exchange's clock (09:15 for NSE's first). The day still trading appears in the intraday candles; daily, weekly and monthly candles include it once it has closed.
- The price route answers `interval=1h` as well as `5m`.
- Licence and source now credits TradingView Lightweight Charts (Apache License 2.0).

## 0.68.0 — 2026-12-03
- NEW: **Planet degrees in a 5-minute time frame**, in Financial astrology and in Gann Lab. A new "Point every" box offers Automatic (as before), 5 minutes, 15 minutes, 1 hour or 1 day. Points less than a day apart fill whole days on the place's clock, 00:00 to 24:00, so 5-minute points fall on 09:15, 09:20 and so on, as 5-minute price bars do; From and To can then be the same date for a single day. Points a day apart are still taken at the calculation moment's time.
- New ranges around the calculation date: 1 day and 1 week.
- A line has at most 12,000 points, which is 5-minute points for about 41 days. A longer range at a short step says how many points it would need and what to choose instead, rather than freezing the page.
- One-hour points now read "every hour", not "every 1 hours".

## 0.67.0 — 2026-12-03
- NEW: **Planet degrees in Gann Lab.** The chart of each planet's longitude against time now also sits in Gann Lab, under Planetary projection, so the longitudes in that table can be followed back and forward in time. It uses the same calculation moment (zodiac, Rahu/Ketu, clock time) as the table above it, and the planets and dates you choose are the same as on the Financial astrology tab.
- The chart is worked out only once it is on screen, so a hidden tab or a page you leave early no longer spends time on it.
- FIX: In a browser without ResizeObserver the chart crashed the page; it now follows the window's size instead.

## 0.66.0 — 2026-12-03
- NEW: **Planet degrees**, a Financial astrology tab: a line chart of each planet's longitude (0° to 360°) against time, for any dates from 1800 to 2399, or for 1 month, 6 months, 1 year, 5 years or 20 years around the calculation date. Twelve planets (Sun to Saturn, Rahu, Ketu, Uranus, Neptune, Pluto), each in its own colour, chosen by tapping their names; All, Nine grahas, Slow planets and None set several at once, and the choice is remembered. A line reaching 360° goes on from 0°; a line running down is retrograde. The zodiac, Rahu/Ketu and the clock time come from the Calculation moment, and the calculation date is marked.
- Point at the chart (or focus it and use ← →, Shift for ten points) to read every planet's sign and degree at that time, ℞ when retrograde. Hovering a planet's name picks its line out. Names sit at the end of each line, the outer planets and the nodes are dashed, and every value is in a table and the CSV, Excel and printable exports, so the lines are never told apart by colour alone.
- One point is worked out every few hours or days, about 1,200 per line. The Moon moves over 45° between points on ranges of several years, so there it is left out with a note saying so.

## 0.65.0 — 2026-12-03
- FIX: **Gann Lab, Planetary projection: "−" now changes the prices.** It used to change only the step per turn, so at Turn 0 (where that step is multiplied by 0) every price stayed the same. Now − reads the Square of Nine downward from the centre: the planet's degrees and the turns are both taken from its square root, (√centre − longitude/180° − step × turn)², giving prices below the centre where + gives prices above it. With a centre of 1,349.1, the Sun at 226.77° gives 1,443.24 with + and 1,258.14 with −. The line of arithmetic shows the minus, and the jump to the nearest turn reads the same way. A − that would pass below the centre of the square gives no projection, and says so.
- Projected prices always show two decimals (1,237.50, not 1,237.5).

## 0.64.0 — 2026-12-03
- NEW: **Open, high and low on every price tile** of the market diary, under the close. They come from the exchange's daily bar, or from the day's 5-minute prices while the daily series has not reached that day. They sit three across in a wide tile and as label and value rows in a narrow one. Under them, a thin bar runs from the day's low to its high, with the move from open to close drawn in green (up) or red (down) and a mark at the close. The bar repeats the numbers, so screen readers read the numbers only.
- FIX: **A stock's "At 15:15" showed "—"** when it was chosen while the indices' 5-minute prices were still loading. That request was dropped and never made again until Refresh prices. Now it waits its turn, a symbol already on its way is not asked for twice, and each symbol's prices are kept as they arrive.

## 0.63.0 — 2026-12-03
- FIX: **Financial astrology tabs keep what you entered.** Moving to another tab and back no longer resets a tab to its defaults. A tab once opened stays as you left it, results included, until you leave the page.
- NEW: The settings you last entered are also kept in this browser, so they are still there after another page or a reload. This covers the market diary (one day or several, date, dates of the range, divisional chart, chart style, chart and price times, weekends), the signal study (symbol, signals, hold-out share, significance), Venus combustion (instrument, dates, study type, event, split date, sweep) and the daily vedha (date or range, dates, tradition, chart, name syllables). A field you never changed keeps following its default, today's date for instance. Signing in, registering or signing out forgets them all.

## 0.62.0 — 2026-12-03
- UI: **Calculation moment** (top of Gann Lab and Financial astrology) tidied. Date, time, location, zodiac, Rahu/Ketu and house system now sit in one row on a wide screen and wrap neatly on a narrow one, all the same 44 px height with the same small label. "Location" no longer uses the larger, bold label of the birth form, and the chosen place is one line (name, then its coordinates on a wide screen) with a light, accent-coloured Change, in place of a two-line box with a bright border. The note above is held to a readable line length, and the line that confirms the moment (with its UTC time) is set smaller, as a status under the fields.
- FIX: Table rows and dividers in Financial astrology (Positions at this moment, the tab bar, Instruments and charts, Daily vedha, Venus combustion, the signal tables) and in Aspect windows used a style name that does not exist, so they took the text colour and showed as bright lines. They are hairlines now, as in the market diary.

## 0.61.0 — 2026-12-03
- NEW: **NIFTY BANK (Bank Nifty)** is an index of its own: in the market diary's index or stock list, between NIFTY 50 and SENSEX, and found by typing "bank", "bank nifty" or "banknifty". Chosen, it fills the first price tile and the "then" column, with NIFTY 50 beside it. It is also listed as an instrument on the other Financial astrology tabs. It has no chart record yet, since none has a source.

## 0.60.0 — 2026-12-03
- NEW: **Choose an index or any NIFTY 500 stock in the market diary.** A new "Index or stock" field opens a search list in the style of a command palette: NIFTY 50 and SENSEX, then every NIFTY 500 stock, each with its symbol, its company name and today's change in per cent. Type part of a symbol or a name; move with ↑ ↓, choose with Enter, close with Esc, or tap a row. With nothing typed, the current choice is at the top of its group. The choice is remembered in this browser.
- The diary follows the choice: the first price tile, the "then" price beside each aspect in market hours, and the export. A stock is shown with NIFTY 50 beside it for reference; an index with the other index.
- A finished session read from the 5-minute prices (the daily series not yet updated) now says "Close (5-minute prices)" rather than "Latest, 15:25".
- NEW: The price route answers `quotes=` (up to 20 symbols, Yahoo) with each one's latest price and change, for the percentages in the list. They are fetched only for the rows on screen, at most once a minute.

## 0.59.0 — 2026-12-03
- FIX: **Today showed "No session" while the market was open.** The daily prices stop at yesterday until the close, so the card ignored today's 5-minute prices. It now shows the latest price and its time ("Latest, 12:02") with the change from yesterday's close, and says "No prices for this day yet" for a day still to come instead of calling it a holiday.
- IMPROVED: **The market diary, laid out properly** (a UI/UX pass on desktop and phone):
  - each day opens with SENSEX and NIFTY 50 tiles: the close (or latest) in large figures, the change and percentage from the previous close, and the price at 15:15 under it;
  - the aspects are grouped "Before the open", "Market hours · 09:15–15:30" and "After the close", the market-hours rows shaded, the NIFTY prices right-aligned with their change and percentage;
  - the pañcāṅga has a heading, the chart is a little larger, and the long rules text folds away under "How the diary is worked out";
  - One day / Several days is a two-button switch; every control is at least 44 px tall for touch; on a phone the fields sit in a tidy two-column grid;
  - rises and falls are coloured as well as signed, readable in light and dark (contrast checked), and a placeholder holds the card's space while it is worked out.

## 0.58.0 — 2026-12-03
- NEW: **The market diary shows one day at a time.** Pick the date, or step a trading day back or forward with ‹ and ›. "Several days" brings back the range.
- NEW: **Any divisional chart in the diary**, D1 to D60, North or South Indian, drawn at the chart time.
- FIX: **The price at 15:15 and "NIFTY · then" were empty.** The 5-minute prices waited for a button press. SENSEX and NIFTY 50 prices, daily and 5-minute, now load on their own when the page opens. A line says which days they cover, "Refresh prices" fetches them again, and a day older than the provider keeps (about 60 days) says so instead of showing a dash.

## 0.57.0 — 2026-12-03
- NEW: **Market diary**, a new tab in Financial astrology, made from the handwritten diary pages you shared. One card per trading day:
  - the sky at a chosen time (15:15 by default, as in the diary) as a North Indian chart;
  - the Hindu month, pakṣa and tithi, nakṣatra, Moon sign and yoga at sunrise, with the time each changes (past 24:00 for the next morning, as a pañcāṅga writes it);
  - every exact aspect of 0°, 30°, 45°, 60°, 90°, 120°, 135°, 150° and 180° and every declination parallel (krānti-sāmya) of the day, with the time, the rows in market hours in bold;
  - SENSEX and NIFTY 50 at the close and at a chosen time (15:15 by default), each with its change from the previous close.
  The rules were checked against the diary's entries for 8–13 October 2026, and the times agree to a minute or two.
- NEW: The price route fetches 5-minute bars from Yahoo (`interval=5m`, about the last 60 days), for the price at a chosen time.

## 0.56.0 — 2026-12-01
- NEW: **The + in the Square of Nine planetary projection can be changed to −.** A "+ or −" box sits beside the step per turn and applies to every planet. A minus typed in the step box sets it too. The step box is now called "Root step per turn".

## 0.55.0 — 2026-12-01
- NEW: **The "2" in the Square of Nine planetary projection can be changed.** A new box after Turn, "Added to the root per turn", starts at 2 and applies to every planet: the table, the marks on the square and the lines on the price chart. It takes decimals and negative numbers. A line under it says when Turn is 0, so it adds nothing, and when the prices no longer sit at the planets' own degrees.

## 0.54.0 — 2026-12-01
- FIX: **The numbers on the wheel no longer overlap.** With a five-digit centre the inner turns printed over one another. The wheel now leaves its centre open and is drawn large enough that no two numbers touch, at any divisions, rings or number of digits. Where that would be too large for the page the numbers shrink instead, and a line says so.

## 0.53.0 — 2026-12-01
- NEW: **Planets at their true degrees on the wheel and the polygon spiral.** As on the Square of Nine since 0.52, each planet has a red dot at its own degree on a ring outside the chart (0° at the top, clockwise, as both charts are built), and a line below says what each mark is and when the two agree. The coloured price cells are unchanged.
- FIX: The wheel's and polygon's names and their "fall outside this chart" line were in English in Hindi and Gujarati.

## 0.52.0 — 2026-12-01
- FIX: **Gann Lab shows each planet at its true degree on the Square of Nine.** The coloured cells mark projected prices, and on a square centred on a price their position has nothing to do with the planet's degree: with centre 25607, a planet at 24° was drawn at about 281°. Each planet now also has a red dot on the edge at its own degree (0° at the upper right, clockwise; mirrored for an anticlockwise spiral), and a line under the square says what each mark is. The coloured price cells are unchanged. On a phone the figure scrolls sideways inside its card.
- DOCS: Gann conventions claimed the grid and the spiral angle converge on the outer rings; that holds only for a square with centre 1 and step 1, and now says so.

## 0.51.0 — 2026-12-01
- NEW: **D5, D6, D8 and D11 on the Vedic page.** The Divisional chart picker adds the Pañcāṁśa, Ṣaṣṭhāṁśa, Aṣṭāṁśa and Rudrāṁśa, counted by Jagannatha Hora's default rules (docs/VEDIC_CONVENTIONS.md §5). A line under the picker says they are outside Parāśara's sixteen and that other sources can differ. The printed booklet, the ṣoḍaśavarga tables and the strengths are unchanged.

## 0.50.0 — 2026-12-01
One date, time, place and Rāhu for Gann Lab and Financial astrology.
- NEW: **Calculation moment.** A card at the top of both pages sets the date, time, location and mean or true Rāhu (with the zodiac and house system), and shows the positions they give. The two pages share it, it survives a reload, and "Use now" sets the present moment. Until it is changed it is today, 10:00, Mumbai.
- CHANGE: **Gann Lab calculates from it** instead of the chart open in Chart Studio. The planetary projection gains the Ascendant and Midheaven; the Square of Nine, spiral angle and projection start from the close on that date (or the one before it) rather than the series' last; the fan is anchored on that date when the series has it; time counts and seasonal dates run from it and no longer need a series. Two buttons copy between the fan's anchor and the calculation date.
- CHANGE: **Financial astrology calculates from it.** Signal study samples every day at its clock time and place (00:00 UTC before) and lists the signals active at the moment. Venus combustion shows the Sun–Venus state at the moment, and its daily-state study samples at its clock time (the exchange's close before), so those numbers can differ from a study saved earlier; reopening one says so. Daily vedha works on the calculation date alone or a range of days, and can take the moment itself as the chart. Instrument records keep their own date, time and place and use its zodiac, node and houses.
- NOTE: **What each choice can change.** Planets are geocentric, so the location sets the clock, the Ascendant and the Midheaven and moves no planet. Mean or true moves only Rāhu and Ketu, so it does not enter the Signal study signals or the Sun–Venus distance. Both pages say this.

## 0.49.0 — 2026-11-27
- NEW: **All sixteen divisional charts on the Vedic page.** The Divisional chart picker now offers Parāśara's full ṣoḍaśavarga, not six: D1, D2, D3, D4, D7, D9, D10, D12, D16, D20, D24, D27, D30, D40, D45 and D60, each labelled with what it is traditionally read for. Every new chart has its own stated rule (docs/VEDIC_CONVENTIONS.md §5): the Triṁśāṁśa (D30) uses its unequal 5-5-8-7-5° parts, and the Ṣoḍaśāṁśa, Viṁśāṁśa and Akṣavedāṁśa start from the sign's modality. These are the same rules the printed kuṇḍalī booklet and ṣaḍbala already used, and a test checks that the page and the booklet agree all round the zodiac. D5, D6, D8 and D11 are not offered: they are not among Parāśara's sixteen, and their rules differ between sources.

## 0.48.0 — 2026-11-27
The smaller issues left from the 0.47 defect scan.
- FIX: **Daily vedha no longer reads a missing series as a market verdict.** With an instrument's prices not loaded, its column in the day table and the Days sheet now says "No data loaded" instead of being blank, and the Method A/B comparison says which prices to load instead of showing a table of zeros that read as "no hits".
- FIX: **The Signal study holdout box keeps what you type.** Clearing it to type a new number snapped it to 0 at once. It now keeps the text while you type, uses the last valid number (0 to 50) and shows the number in use when you leave the box.
- FIX: **Gann Lab says when the equinox and solstice dates could not be worked out.** If the ephemeris failed to load, the list just vanished; the console was the only place that said why. The page now says so and that the counts above it are unaffected.
- NEW: **Undo a removal.** Removing a Gann note or template, or one of your own chart records in Instruments and charts, shows "Removed … Undo"; Undo puts it back where it was. A template saved since under the same name is newer work and is not overwritten.
- DOCS: Gann Lab's header comment no longer says the fan has no default scale; the price-per-bar box starts at 1 and the fan's caption states the scale.

## 0.47.0 — 2026-11-27
A defect scan of Gann Lab and Financial astrology, with usability fixes.
- FIX: **Gann Lab no longer crashes on an impossible value.** A step of 0 in the Square of Nine, or a centre below 0, replaced the whole page with "Something in this workspace failed". Each now shows a sentence beside the figure saying what is wrong and what to enter; the parts that can still be drawn stay on screen.
- FIX: **The Square of Nine no longer marks a price that is not on it.** With the centre at 1, NIFTY's 25,819 was "marked" on the edge cell, 121. The page now says the last close is off the square, gives the square's range, and offers "Centre the square on the last close".
- FIX: **A Gann anchor or note bar can no longer point past the series.** After loading a shorter series, or applying a template saved on a longer one, the fan silently disappeared. The anchor now goes back to the new series' low, and the note fields to its last bar.
- FIX: **Financial astrology only offers the Signal study series to the matching instrument.** Every instrument card offered "Use ^NSEI from Signal study", so NIFTY's prices could be loaded as gold's or as a stock's. Only the card with the same symbol offers it now.
- NEW: **Pick the Gann anchor by date.** Beside the bar number there is an Anchor date box (a weekend or holiday picks the next trading day), and the bar number shows its date and close. A note's bar shows its date too.
- NEW: **Signal study suggests symbols.** The symbol box lists the built-in instruments, the stocks you added and, once loaded, the whole NSE index list as SYMBOL.NS.
- CHANGE: **Plainer wording.** Signal names read as phrases in every language ("New Moon (Moon/Sun phase 350–10°)", "Sun conjunction Saturn (±3 days)") instead of code-style ids; the id stays in the tooltip. Equinoxes before the anchor say "129 days before the anchor" instead of "-129 days from the anchor". Gann Lab's links and notes name Financial astrology → Signal study, not the old Research page.
- CHANGE: **Easier to use on a phone.** The NSE stock picker comes first on Instruments and charts; signal checkboxes and Gann's Remove links have finger-sized targets; a number the page clamped (rings above 20) shows the value in use once you leave the box.

## 0.46.0 — 2026-11-27
Financial astrology on any NIFTY 500 stock.
- NEW: **Any stock of an NSE index can be studied.** Instruments and charts has a new card, NSE stocks: load NIFTY 50, 100, 200 or 500 from NSE's own published list, search by symbol, company or industry, and add a stock. It then appears in Venus combustion, Daily vedha and the Add-record form, and its prices are fetched like any other series (Yahoo's SYMBOL.NS). RELIANCE, GOLDBEES and SILVERBEES are marked as already built in rather than added twice. The list is read only when asked, by signed-in admins, through the existing `/api/prices` route (`?list=nifty500`), so no new server function.
- NEW: **Each added stock gets its NSE listing as a chart record.** The date comes from NSE's EQUITY_L.csv and is date-only (NSE gives no time), so no ascendant is computed. For listings before 2000 the record says this is likely the NSE listing, not the first listing: M&M shows 1996-01-03 on NSE, and Reliance 1995-11-29 against its 1978 Bombay listing.
- FIX: **Prices dated before a stock's NSE listing are set aside.** Yahoo sends 531 bars for TCS.NS from 2002-08-12, two years before TCS listed on 2004-08-25. Those cannot be TCS trading on NSE. They are now left out and listed on the card, and studies start at the listing; nothing is filled in.
- FIX: **Your own chart records can be used in Daily vedha.** They were listed in Instruments and charts but could not be chosen as the vedha chart.
- CHANGE: **Daily vedha compares against the chart's own instrument.** A stock or Reliance record adds that instrument's prices beside NIFTY, gold and silver, and Methods A and B are counted against its sessions. Before, every record was compared with NIFTY.

## 0.45.0 — 2026-11-25
From a full test of the Financial astrology page.
- FIX: **Venus combustion no longer invents returns before a listing.** An episode before an instrument's first bar was measured from the first bar instead. SILVERBEES, listed in February 2022, showed 20 complete episodes from 2011, most with the same return. Such episodes, and any whose next bar lies across a gap in the data, are now left out and counted as "outside the data or across a gap". SILVERBEES now reports 6 episodes; NIFTY still reports all 20.
- FIX: **The Signal study's holdout is really held back.** The main columns (means, p-values, FDR and Holm) were measured on the whole series, held-back tail included, so "Out of sample" re-read data the signal had been chosen on. They now use the training part only, and the page states both date ranges.
- FIX: **Indian CSV dates and decimal commas import correctly.** 02/11/2026 was read as 11 February, and in a semicolon file 100,5 became 1005, both without warning. The file's own dates and prices now decide: a day above 12 proves DD/MM, and a comma followed by other than three digits proves a decimal comma. A file that proves neither is refused with a plain message instead of being guessed.
- SECURITY: **Price fetching is for signed-in admins only.** `/api/prices` answered anyone, so anyone could use it as an anonymous proxy to the provider, and its public CDN cache could serve one caller's answer to another. It now needs an admin session and caches only in that admin's browser. A lapsed session says so instead of reporting an outage.
- NEW: **Cut-short provider history is flagged.** Yahoo currently sends 8 bars for RELIANCE.BO and INFY.BO while dating their first trades to 1995. When a provider's first-trade day is more than 30 days before the first bar it sends, the page says so and suggests the .NS symbol.
- FIX: **Venus combustion checks its dates.** A blank From date ran the engine and showed "month out of range: undefined". A blank or reversed range now disables Calculate and says why.
- FIX: **Daily vedha fits a phone screen.** The Tradition and Chart record menus were as wide as their longest option, which pushed the page to 612 px on a 375 px screen.

## 0.44.0 — 2026-11-25
- FIX: **Fetch from provider works for Indian instruments.** The live site answered every Fetch with "no provider configured". The server now reads daily prices from Yahoo, keyless, for NIFTY, SENSEX, Reliance, GOLDBEES, SILVERBEES and COMEX gold and silver, and for any NSE (`.NS`) or BSE (`.BO`) symbol in the Signal study. Bars are dated in the exchange's own time zone. A session still trading is left out rather than read as a close, and a day with no close is skipped, never filled. Symbols such as `GC=F` and `M&M.NS` are now accepted.
- NEW: **Vendor faults are set aside, not studied.** A price far from the day before that is back within ten sessions is a vendor fault, such as a split applied to two days only. Examples are GOLDBEES on 19–20 Dec 2019 (1/100 of the price) and Reliance in Oct–Nov 1997 and on 28 Jul 2005. Such bars are listed on the dataset card with both prices and kept out of every study. The days then read as missing. Real moves stay, including the 2009 election day, March 2020 and January 2026 in silver.
- FIX: **Four disputed NSE dates are settled.** On 13 Nov 2013 the exchanges moved the Muharram holiday from Thursday the 14th to Friday the 15th (Business Standard, 13 Nov 2013), and INDstocks' exchange-sourced bars agree. 13 Feb and 29 Mar 2019 were normal sessions: INDstocks has full-volume bars, so Yahoo simply lacks them. Three pre-2013 dates stay disputed. The Budget weekends of 2015, 2020 and 2026 now count as full sessions.
- FIX: **Days after the last bar read "no data", not "missing session".** That covers today before the close and any later day. "Missing" now means only a gap inside the data.
- NEW: **Daily vedha checks its inputs before calculating.** It catches dates in the wrong order, a blank time and a misspelt time zone. It says when a range is cut at 400 days, and says when NSE has no holiday list for a year yet (2027 until NSE publishes it, usually in December). Both studies now default to ranges ending today (IST).
- FIX: **Plain messages instead of codes.** A failed fetch or import on a dataset card now says what happened rather than showing a bare code. Symbol help names Indian forms (^NSEI, RELIANCE.NS, RELIANCE.BO). Venus combustion's column now reads "Closest separation in longitude", which is 0° at every conjunction by definition. A record with a blank latitude is refused instead of being placed at 0°. A remembered chart with a blank time no longer throws an error on load.

## 0.43.0 — 2026-11-24
- NEW: **Sarvatobhadra Method A now runs, from a named source.** The Daily vedha tab defaults to *Sarvatobhadra, Horaratna (Sastri 1950)*. It follows the Horaratna as rendered in English by V. Subrahmanya Sastri (*Phaladeepika*, 2nd ed. 1950, pp. 311–315). For Mars to Saturn, a retrograde graha casts its vedha to the right, a swift one to the left and one at mean speed to the front. Rāhu and Ketu always cast to the right, and the Sun and the Moon to the left. Mercury counts as malefic when it shares a sign with a malefic, and the waning Moon is malefic. The text does not say which diagonal is "left", so the convention used is shown with every result: a graha faces into the cakra, so from Kṛttikā the left line runs to Viśākhā. A second reading is also offered, in which the luminaries and nodes cast all three lines. Stations are "not evaluated", because the text says nothing about them.
- FIX: **The front vedha line pierces only the nakṣatra at its far end.** Sastri's worked lists for Kṛttikā, Rohiṇī and Mṛgaśirā show this, and the tests now match all three, cell by cell. 0.42 let the front line pierce every cell it crossed, which made Saturn "hit" the tithi group on every day of the October–November 2026 study. The old geometry is kept, marked superseded, so studies saved with it reopen unchanged.
- NEW: **Reliance's listing chart.** Listed at Bombay and Ahmedabad on 23 January 1978, from the company's own Annual Report 1976-77 (Directors' Report, p. 6). It sits beside the 1973 incorporation in Instruments and charts.
- NEW: **Holiday calendars back to 2011.** NSE and BSE now have trading holidays for 2011–2025, checked against the NIFTY, SENSEX and Reliance price histories. The seven dates where the list and the prices disagree are shown as "disputed", not guessed. The Saturday special sessions count as sessions. COMEX gold and silver follow CME's holiday rules for 2011–2027 (closed, or an early halt with no trading day of its own), checked against 16 years of gold and silver prices. A weekday with no bar is therefore now a "missing session" rather than "unknown".
- NEW: **Roll-free gold and silver.** Added the NSE-listed GOLDBEES (from 2009) and SILVERBEES (from 2022). Yahoo's COMEX continuous futures carry a jump at every contract roll, and since expired contracts are not served, those rolls cannot be undone.
- FIX: **Which ephemeris answered is read from Swiss Ephemeris itself.** Each position now carries the flag Swiss Ephemeris returns rather than a guess from the date. This showed that the bundled data begins on 2 January 1800, not 1 January, so the first day of 1800 is now correctly labelled Moshier.
- DOCS: `docs/FINANCIAL_ASTROLOGY_AUDIT.md` has a "what was resolved" table and the items still open. It also corrects two statements from 0.42: the tithi-group "hit" every day, and the COMEX "Sunday bars". The Sunday bars came from a time-zone fault in the scratch converter used for the examples; the data and the app were fine.

## 0.42.0 — 2026-11-24
- NEW: **Financial astrology.** The *Research* page is now *Financial astrology*, with four tabs: Signal study (as before), Venus combustion, Daily vedha, and Instruments and charts. Each tab records its calculation settings with the run: zodiac, ayanāṁśa (Lahiri, KP or Raman), mean or true node, houses, the Swiss Ephemeris version and the rule-set version. It is a research tool, labelled as tradition, and makes no forecast.
- NEW: **Venus combustion.** The tab finds every Sun–Venus combustion episode in a date range. It refines each episode's entry, band changes, exact conjunction(s) and exit, and checks them against native Swiss Ephemeris to under a second. A versioned, editable band preset scores the separation (0–1° −90, to 3° −70, to 5° −40, to 8° −20, beyond 0). The historical study runs per episode or per session inside a band, with forward returns at +1, +3, +5, +10 and +20 sessions beside the unconditional baseline. An orb sweep from 0.5° to 8° chooses on a training period and measures once on a holdout, with no training price leaking past the split. On NIFTY 2011–2026, 20 episodes; the training "best orb" did not survive the holdout, which is what the split exists to show.
- NEW: **Daily Sarvatobhadra vedha.** One row per calendar day (8 Oct–20 Nov 2026 at 10:00 IST by default) gives each graha's vedha on the chart record's targets, under Method B (all three lines) and Method A (the line the graha's motion selects). It shows NIFTY, gold and silver closes and direction beside it, with weekends, holidays and missing bars marked. "No hit" and "not evaluated" are kept apart, with a reason for each. The geometry is verified cell by cell. The Method A motion rule has no primary source yet, so production Method A says *not evaluated*; a labelled test fixture shows how it would read. The rules are in `docs/VEDIC_CONVENTIONS.md` §14a.
- NEW: **Instruments and charts.** NIFTY 50, SENSEX, Reliance, gold and silver are listed with their exchange, currency, price basis, adjustment, calendar and futures roll. Each has one or more chart records with source, place, zone and time certainty, including the provisional NIFTY launch chart (22 Apr 1996, 10:00, Mumbai). A date-only record never yields an ascendant. You can add your own records. Reliance's listing date is shown as evidence still needed.
- NEW: **Aspect windows on the Calendar.** Every window when an aspect is within orb is listed with entry, exact(s) and exit, for transit–transit, transit–natal or natal–natal. It covers the majors plus 30° and 150°, Rahu and Ketu, named orb presets, and orb strength. Retrograde loops show each pass. You can inspect a window at entry, at each exact or at exit.
- NEW: **Exports and saved studies.** Every table exports to CSV, to one Excel workbook and to a printable report, with each column marked input, measurement, rule or outcome. A study can be saved and reopened with its settings and dataset fingerprint (prices are never stored), and it warns if the data differ. A cancelled run cannot be saved. Long runs can be cancelled.
- DOCS: `docs/FINANCIAL_ASTROLOGY_AUDIT.md` (gap matrix, walkthroughs, blocked evidence). Updates to `RESEARCH_METHODOLOGY.md` (event studies), `ASTRONOMY_NOTES.md` §13 (aspect windows) and `VEDIC_CONVENTIONS.md` §14a (vedha).

## 0.41.0 — 2026-11-21
- NEW: **Name letters (nāmākṣara).** The chart now suggests the syllable a name traditionally starts with: the syllable of the pāda the Moon was in at birth (for example Ṭi, spelt *Ti*, for Pūrva Phalgunī 3). It also lists the usual alternatives: the four syllables of that nakṣatra, then the nine of the Moon sign, with the birth syllable marked. Each syllable is written in the reader's script with its usual English spelling (चु *Chu*, ष *Sha*, छ *Chha*), followed by the English starting letters for the sign (Meṣa: Ch, L, A). It appears under the Avakahaḍā table in **Vedic → Horoscope tables**, and on the pañcāṅga page of the kuṇḍalī booklet. The avakahaḍā row in the Vedic report now gives the English spelling too. It is labelled as a naming custom, not a prediction, and notes that regional lists differ in a few syllables. The rule is in `docs/VEDIC_CONVENTIONS.md` §13a. The booklet's contents page numbers were re-checked in English, Hindi and Gujarati and all matched.

## 0.40.0 — 2026-11-20
- NEW: **A proper cover for the kuṇḍalī booklet.** The cover is now framed the way a printed janmapatrī is: a maroon rule round the whole page with a fine gold one inside it and a small lozenge in each corner. Under the title an ornamental rule leads to the native's name. The birth details sit in a ruled strip of labelled cells (date and time of birth, time zone, birthplace, native), the lagna chart is in the middle, the key facts are on a parchment card, and a foot line gives the date it was generated, the studio's name and the data credits. It fills exactly one page (checked on A4 in English and Hindi), and the page numbers after it are unchanged.
- FIX: **No table runs off the right edge of the page any more.** On some charts a table was wider than the sheet, for example the KP events table when a house has a long list of significators (*Sūrya, Candra, Maṅgala, Budha, Guru, Śukra, Śani, Ketu*). The planet positions and the friendship tables were also slightly too wide. In the booklet a cell's text now wraps at its spaces when the table would otherwise be too wide, so a table that fits looks exactly as before. Checked by filling every KP events cell with all nine grahas: every table stayed inside the page.
- FIX: the contents' page numbers stay right with the wrapped tables. The small extra room allowed for paper setting text tighter now scales with how much text is on that page: a line of fine print under a page of charts gets almost none. Checked against Chrome's own PDF for two charts in English, Hindi and Gujarati: all 41 entries matched their pages.

## 0.39.0 — 2026-11-20
- NEW: **A contents page for the kuṇḍalī booklet.** Straight after the cover, one page lists every section in six parts (birth data and charts; strength, special points and readings; daśās; KP and Western; the years ahead; matching, remedies and notes), each with a dotted leader to its page number. Every entry is a link, and the title at the top right of every page links back to the contents, in the browser and in a PDF saved with **Save as PDF** (a PDF printer such as Adobe PDF throws links away, and the page says so). Chrome also turns the headings into PDF bookmarks.
- The page numbers are worked out from the preview by laying each sheet's rows, tables and paragraphs onto pages the way Chrome does: a row or block that does not fit goes over whole, a table's head repeats on the next page, and paper sets running text a shade tighter than the screen. Checked against Chrome's own PDF output for two charts in English, Hindi and Gujarati, in a narrow and a wide window: every number matched its page.
- CHANGED: the contents list is no longer squeezed under the birth particulars.

## 0.38.1 — 2026-11-20
- FIX: **The day's chart on the dashboard is a sensible size.** On a wide screen the natal wheel under *Your day* filled the whole card, well over a thousand pixels across. The figure sets its own inline width, which beat the size limit on it; the limit now sits on a wrapper, so the wheel and the Indian charts stay about 440 px wide and centred, and still shrink on a phone.

## 0.38.0 — 2026-11-20
- NEW: **Two kinds of account: admin and customer.** Everything is now behind a sign-in (email and password); a signed-out visitor sees only Sign in and Register.
  - **Customers** register with their own name, birth date, time and place, and from then on see only their own chart: the dashboard, Chart Studio (the chart, without a form to cast anyone else's), Event Explorer, Calendar, Vedic, Reports and a new *My details* page. They cannot change their details themselves. They write a request there; the admin either corrects the details or unlocks one edit, which locks again when it is saved, and the answer shows on the same page.
  - **Admins** keep every workspace and can cast charts for anyone. *Clients* is now built: everyone registered, people with a waiting request first, and for each person their details, their requests (unlock one edit, or decline with a note), a direct correction, opening their chart in every workspace, a temporary password for a forgotten one, and deleting the account (it asks first). Who is an admin is set by the `ADMIN_EMAILS` setting on the server, not by anything in the app.
  - Passwords are stored as scrypt hashes; a sign-in is an HttpOnly cookie whose hash is all the database keeps; eight wrong passwords lock an account for 15 minutes. Saved charts now belong to an admin account, and charts saved on a device before this version move to the admin who first lists them from it.
- NEW: **The day's sky as a chart, on the dashboard.** Under *Your day*, the chosen day's planets in the style you pick: the natal wheel with the day's planets in an outer ring, or North or South Indian charts with the houses counted from the birth lagna. The planets are taken at midday, the same moment the reading is. The choice is remembered on the device.
- DEV: `npm run dev` serves the account API against an in-memory database, so sign-in can be tried locally without touching Neon. The account rules are tested end to end against real Postgres (PGlite) in `packages/api-tests`.

## 0.37.0 — 2026-11-19
- NEW: **Your day, on the dashboard.** For the open chart, a plain-language reading of today and the next six days in English, Hindi or Gujarati. Each day is called supportive, steady or go gently from three traditional checks, each scoring −1, 0 or +1: the Moon's tārā counted from the birth star, its house from the birth Moon (candra bala, with candrāṣṭama as the caution day), and the planets' natal aṣṭakavarga points against the average of 28. Underneath: the Moon's star and what it is traditionally good for, the time it changes star that day, the area of life the Moon lights up from the lagna, the running daśā, and the score itself so the verdict can be checked. Days are midnight to midnight on the reader's device. A tropical chart is recast in Lahiri for this card; a chart without a birth time says why it cannot be read. The rule lives in `dayReading` (packages/vedic) and is tested against the tārā table and the power chart.

## 0.36.0 — 2026-11-19
- NEW: **Type for English, Hindi and Gujarati.** The app now bundles its own fonts: Noto Sans and Noto Serif for Latin with every IAST mark (ā ṣ ṛ ṁ), and the matching Noto Devanagari and Gujarati faces, stitched into one "Astro Sans" and one "Astro Serif" family. They are served from the app (no CDN, still offline), and a browser fetches a script's file only when the page uses that script. Before this, nothing was loaded and every device fell back to whatever it had. Hindi and Gujarati get a looser line height and no Latin letter-spacing; in the booklet their table text is set half a point larger. Printing waits for the fonts.
- FIX: **The report preview no longer cuts pages off.** An A4 page is 210 mm wide; in a narrower window the right-hand column of the varga grid sat behind a sideways scroll. On screen the pages now shrink to fit (print is untouched).
- FIX: **Table headings are in sentence case.** Capitals mangled IAST (VṚŚC) and meant nothing in Devanagari or Gujarati. The aṣṭakavarga tables, where the signs are column headings, now spell them out (Vṛścika, not VṚŚC); the Hindi and Gujarati short names are the names themselves (मिथुन, not मिथु). The year-by-year tables keep the four-letter English stems so twelve columns still fit a sheet: a table wider than the page made Chrome shrink the whole PDF.
- CHANGED: **Hindi and Gujarati are no longer marked as drafts.** Every string was read against the English: notes that had dropped a sentence are complete, Gujarati no longer uses the Devanagari danda, Hindi sentences end in ।, ecliptic longitude is भोगांश / ભોગાંશ (not the geographic देशांतर / રેખાંશ), dates on the Jyotiṣa pages are दिनांक so they cannot be read as a tithi, digits are Western throughout, and workspace names match the navigation. The house style is written at the top of each catalogue.

## 0.35.0 — 2026-11-19
- NEW: **The last sections of a printed kuṇḍalī**, each derived by a stated rule:
  - **The chart at a glance**: rāśi, navāṁśa and sarvāṣṭakavarga charts, functional benefics and malefics, the yogakāraka, Maṅgala doṣa, today's sāḍe-sātī, and the Viṁśottarī mahādaśās and running antardaśās.
  - **Gemstones (ratna)**: stone, metal, finger, day and wearing nakṣatras for each graha. The stones suggested for the chart follow from its lordships (lagna, 5th and 9th lords); functional malefics' stones are advised against; stones of natural enemies are kept apart. No weights, and the tradition's own caution is printed.
  - **KP favourable aspect points**: where a transit makes each favourable angle (18° series, 30°, 60°, 120°) to the lagna and each graha, separating and applying.

## 0.34.0 — 2026-11-19
- NEW: **Readings (phala) in the booklet**, three pages, composed by rule from the chart's facts in the app's own words:
  - **The lagna and the Moon**: the sign's element and modality and what tradition reads in them, the lagna lord's house, the Moon's nakṣatra.
  - **Each graha**: its themes, what its house class means for a natural benefic or malefic, the houses it rules carried into the house it occupies (the nodes through their dispositor), dignity, combustion, retrogression and functional nature.
  - **The daśās**: the running mahādaśā, each of its antardaśās with its pairing to the mahādaśā lord, and every mahādaśā of the life in a line.
  - **This year**: each mudda daśā period with its house in the varṣa chart.
  - Every reading names the tradition as the reader and states no event as certain; the commercial prints' prose is not copied. Rules in docs/VEDIC_CONVENTIONS.md §15.

## 0.33.0 — 2026-11-19
- NEW: **Ṣoḍaśavarga aṣṭakavarga charts.** A booklet page with all sixteen varga charts, each with its grahas and its own sarvāṣṭakavarga: the aṣṭakavarga rules applied to the signs the grahas and the lagna hold in that varga. Each chart totals 337, and the D2, D3, D9, D30 and D60 bindus match a commercial print exactly.

## 0.32.0 — 2026-11-19
- NEW: **Benefic, malefic and neutral labels on the bhāva kuṇḍalī.** The twelve house charts now have a page of their own, and under each one every graha is listed by its functional nature for that house taken as lagna (Laghu Pārāśarī lordship rules; the nodes take their dispositor's). The rules are stated on the page and in docs/VEDIC_CONVENTIONS.md §14.

## 0.31.0 — 2026-11-19
- NEW: **The rest of a printed kuṇḍalī, in the booklet.** About 80 pages now.
  - **Bhāva by bhāva** (2 pages): each house is shown with:
    - What tradition reads it for, its kāraka and its Kālapuruṣa body part.
    - This chart's facts: the lord's house, sign and dignity, the grahas in the house and aspecting it, and its bindus.
    - How the classical rules weigh those facts: what supports the house, and what asks for care.
    - The text is the app's own, written from the chart. It replaces the commercial prints' prose predictions and states no events.
  - **Running mahādaśā at a glance**, for the mahādaśā lord and each of its antardaśās:
    - Its house, the houses it owns, and its D9 house.
    - Its dignity, and its five-fold relation to the mahādaśā lord.
    - Its KP lords.
    - The end date, and the age then.
  - **Aṣṭottarī from each graha and the lagna**, beside the Viṁśottarī one.
  - **Varṣaphal and progressions for every year**, 96 years each, plus a one-paragraph summary of this year's varṣa.
  - **Sarvatobhadra cakra**: the 9×9 grid with 28 nakṣatras, the letters, signs and tithi groups. The natal grahas sit in their cells, with the transit positions on the print date.
  - **Traditional remedies (upāya)**:
    - For each graha: its bīja mantra and japa count, weekday, deity and charity.
    - Marked for the running daśā lords and for any graha that is debilitated or combust.
    - The traditional sāḍe-sātī observances.
    - All printed as tradition, with a plain caution that they replace no professional advice.
  - **Engine**: `@astro/vedic` gains `bhava.ts`, with the bhāva facts, Parāśari aspects, the Sarvatobhadra grid and the 28-nakṣatra count. Its conventions are in docs/VEDIC_CONVENTIONS.md §14, and it is tested.

## 0.30.0 — 2026-11-19
- NEW: **Everything a traditional printed kuṇḍalī calculates, in the booklet.** Checked field by field against a commercial print:
  - **Birth particulars:** day of birth (vāra), sunrise and sunset, day duration, iṣṭa ghaṭī, local mean time and its correction, sidereal time, Western sun sign, ayana and gola, ṛtu, Śaka with the saṁvatsara, Vikrama saṁvat (Caitrādi and Kārttikādi), the Hindu month amānta and pūrṇimānta (marked adhika when it is), and the Aṣṭottarī balance.
  - **A pañcāṅga page:**
    - When the Moon's rāśi, tithi, nakṣatra, yoga and karaṇa at birth began and ended, with the one before and after each.
    - The avakahaḍā and ghātaka cakras.
    - A conventions table of each rāśi's lord, element and nature.
  - **Longitudes:**
    - Rāśi, nakṣatra and KP sub lord (R.L, N.L, S.L) and the bālādi avasthā for every graha.
    - New rows for Gulika, Māndi, Fortuna and the MC.
    - The vargottama grahas, and the true Rāhu when mean nodes are used.
    - A table of motion, latitude and declination.
    - Māndi and Fortuna marked in the lagna chart.
  - **Chalit and cusp charts, and the bhāva kuṇḍalī:** the rāśi chart turned to each of the twelve houses.
  - **The sixteen vargas** now carry what each is traditionally read for.
  - **Jaimini:**
    - The seven chara kārakas.
    - Kāraka, kārakāṁśa, ārūḍha lagna, upapada and pada (A1–A12) charts.
    - Graha dṛṣṭi by rāśi dṛṣṭi.
  - **Aṣṭakavarga bindu charts:** each graha's, the lagna's and the sarvāṣṭakavarga, with the bindus in each sign.
  - **Daśā:**
    - The running antardaśā to sūkṣma, with end dates and times.
    - Viṁśottarī counted from each graha and the lagna.
    - Aṣṭottarī to pratyantar.
  - **The engine behind it:** a new `particulars` module in `@astro/vedic`, with its conventions in docs/VEDIC_CONVENTIONS.md §13 and tested on synthetic data. Gulika and Māndi follow two traditions (Saturn's eighth of the day or night, and the Praśna Mārga ghaṭī), so both are printed and labelled.
  - **Still left out on purpose:** the long predictive readings and remedy instructions commercial prints carry.

## 0.29.1 — 2026-11-19
- NEW: **Yearly varṣa charts in the kuṇḍalī booklet.** After the Varṣaphal page, the booklet now prints a varṣa lagna chart for every year from the birth year, 96 years in all, eight to a page (12 pages), as traditional printed horoscopes do. Each year shows:
  - Its year, age, return moment and the Muntha's sign and house.
  - The chart cast for the solar return at the birthplace, with the Muntha marked "Mu" (मु / મુ) in its sign.
  - The mudda daśā lords with the date each period ends; the running one is in bold.
  - The years come from the same function and options as the Varṣaphal page, and a test holds the printed mudda dates and Muntha to the engine. They print with the Varṣaphal switch.

## 0.29.0 — 2026-11-19
- NEW: **Complete kuṇḍalī booklet.** Reports has a third type, "Complete kuṇḍalī (booklet)" (`/reports?type=kundli`). The Vedic page's "Print horoscope" button now opens it. It follows the order of a traditional printed horoscope, about 44 A4 pages:
  - A cover with the lagna chart and the key facts.
  - Birth particulars, pañcāṅga, avakahaḍā cakra and a contents list.
  - The nirayana positions with nakṣatra, pāda, star lord, bhāva, dignity and combustion, beside the lagna and Moon charts.
  - Bhāva and chalit, Sudarśana. All sixteen ṣoḍaśavarga charts, nine to a sheet. The ṣoḍaśavarga and viṁśopaka tables. Planetary friendship (permanent, temporary, five-fold).
  - Ṣaḍbala and bhāva bala. Tārā cakra, sahams, Jaimini and special lagnas, favourable points, yogas.
  - Aṣṭakavarga with both reductions and the piṇḍas, then every planet's bhinnāṣṭakavarga.
  - Viṁśottarī daśā to pratyantar; Aṣṭottarī and Yoginī to antardaśā.
  - KP cusps, planets, significators, four-step theory and every KP event table.
  - The sāyana positions, cusps and aspect grids. Varṣaphal and progressions for the current year of life.
  - Sāḍe-sātī with its phases and Śani's ingresses. The year's gochar, the month's daily power chart and the Moon's daily tārā.
  - The matching table, and a closing note.
- Each group of pages can be switched off, and the native can be set as male or female for the matching table. It prints in English, Hindi and Gujarati.
- Design: one saffron-maroon accent for the rules and headings, parchment table heads with alternate-row shading, the name on every sheet, a page number in the page margin, and the grahas in their planet colours (black in the print theme).
- The tables are the Vedic page's own sections in a new print mode, which shows every view at once instead of a picker, so the booklet cannot disagree with the page. Tests hold its daśā dates and divisional charts to the engine.
- The long "you will…" predictions that commercial prints carry are left out on purpose: they are interpretation, not calculation.
- The North and South Indian chart figure can now draw any given sign placements (`placements`), which the sixteen vargas and the Moon chart use. It can colour each graha (`tinted`), and it names Rāhu and Ketu correctly when given their graha ids.

## 0.28.0 — 2026-11-18
- NEW: **Printable Vedic horoscope (janma kuṇḍalī).** Reports now offers a choice between the Western natal chart and the Vedic horoscope. The Vedic page has a "Print horoscope" button that opens it directly (`/reports?type=vedic`). It uses the same paper, orientation, margin and "Print / Save as PDF" as the Western report; the charts stay vector in the PDF. On A4 portrait it prints on four pages:
  1. Birth details (local date and time, time zone, place, coordinates, ayanāṁśa, nodes, lagna, janma rāśi and nakṣatra, sunrise), the lagna (D1) and navāṁśa (D9) charts in North or South Indian style, and the placements with nakṣatra, pāda, nakṣatra lord and bhāva.
  2. Pañcāṅga, avakahaḍā cakra and the yogas that hold, each with its reason.
  3. Viṁśottarī mahādaśā with the balance at birth, and every antardaśā with its end date; the running periods are marked as of the time the report was made.
  4. Aṣṭakavarga with the sarvāṣṭakavarga, the ṣaḍbala summary, and the sāḍe-sātī and panautī spells.
  - Each section can be switched off. It prints in English, Hindi and Gujarati.
  - The numbers come from the same functions and defaults as the Vedic page, and a test holds the printed mahādaśā dates equal to the page's. A tropical chart is refused, as on the Vedic page.

## 0.27.1 — 2026-11-18
- NEW: **Earth symbol (⊕).** A green circled cross, drawn in the same bold style as the planets, now marks the centre of the chart wheel: the Earth is where a geocentric chart is seen from. It replaces the plain hub circle. It has its own colour token (`plEarth`, utility `as-pl-earth`), tested at 3:1 or better on every background in both themes, and is black in the print theme. `BodyGlyph` accepts "earth".

## 0.27.0 — 2026-11-18
- CHANGE: **Bold, coloured planet symbols.** The planet glyphs were redrawn in the heavier astronomical style:
  - The Sun is a ring with a solid centre. The Moon is a solid crescent. Mars has a solid arrowhead. Uranus is the astronomical form: a circle with a centre dot under an arrow. Neptune's trident has barbed points. Pluto is the PL monogram. Mercury, Venus, Jupiter and Saturn are drawn with a heavier stroke.
  - Each planet has its own colour: Sun orange, Moon blue, Mercury purple, Venus olive-gold, Mars red, Jupiter coral, Saturn amber, Uranus cyan, Neptune violet, Pluto crimson. The nodes, Chiron and Lilith share a soft lavender.
  - The colours are new design tokens (`pl*`, utilities `as-pl-*`), tested at 3:1 contrast or better on every background in both themes. The lowest is 4.15:1.
  - The chart wheel draws each planet in its colour. The print theme stays black.
  - The planet column, aspect and transit tables, aspectarian, Vedic, Synastry, Returns, Sky Events, Cycles and Transits pages all use the coloured glyphs.

## 0.26.0 — 2026-11-14
- NEW: **Drawn zodiac, planet and aspect glyphs.** All 12 signs, the planets, nodes, Chiron and Lilith, and the aspect symbols are now hand-drawn vector line art (`packages/ui/src/glyphs`), one consistent weight on a 24-unit grid. They replace the Unicode symbols, which looked different on every device: Windows drew some as colour emoji, and a machine without a symbol font printed empty boxes. They look the same on screen, in print and in exported SVG.
  - The chart wheel's sign ring is larger and coloured by element (fire, earth, air, water); planets are crisp line glyphs.
  - Positions in every table read `24°57′ ♑ Capricorn`, with the sign glyph in its element colour. The element colours are new design tokens, tested at 3:1 contrast on every background in both themes.
  - North and South Indian charts show each sign's glyph beside its number. The retrograde mark is a small raised ℞, so it no longer collides with Devanagari and Gujarati letters.
  - Glyphs were added to the planet column, the aspect and transit tables, the aspectarian, the dashboard's "Moon in" field, and the Event Explorer and cycle pickers.
- FIX: the Synastry and Returns pages printed English sign abbreviations ("Cap") in every language; they now show the sign glyph, with the sign's name in the reader's language for screen readers.
- The quintile and bi-quintile keep their text symbols (Q, bQ), because they have no settled glyph.

## 0.25.0 — 2026-11-14
- NEW: **Hindi and Gujarati are complete.** Every page now reads in the chosen script, with no English or IAST left where a translation belongs:
  - Graha and rāśi names, short labels in the Vedic chart (सू चं मं… / સૂ ચં મં…), nakṣatras, yoga names, saham names and formulas, avakahaḍā and ghātaka values, tārā and bindu names, daśā systems and levels, sāḍe-sātī phases and pāyas, kūṭa names and the yoni animals are shown in Devanagari or Gujarati.
  - Sanskrit terms are transliterated from IAST by a new `iastToScript` (modern spelling: मंगल, not मङ्गल).
  - Yoga reasons are now data (`YogaResult.detail`) as well as text, so they read as full sentences in each language; the English text is unchanged and a test holds it to the engine's own sentence.
  - The chart wheel's title and angle labels, the Square of Nine captions, motion per day, cycle units, research signal names, the provider name, the GeoNames credit, the tagline and the dashboard's saved-chart error are translated.
  - Times in Hindi and Gujarati use the 24-hour clock, because the locale's am/pm markers are Latin.
- Kept as written on purpose: D-numbers for vargas (D9), the A − B + C saham notation, place names, the exact UTC timestamp, and proper names such as the GNU AGPL and Swiss Ephemeris.

## 0.24.1 — 2026-11-14
- CHANGE: tests use synthetic birth data only. The sidereal-houses test no longer carries a real person's chart; the rules that chart proved (sidereal cusps = tropical − ayanāṁśa, and Krishnamurti and Lahiri applied independently across a sign boundary) are tested on synthetic moments.

## 0.24.0 — 2026-11-14
- NEW: **Horoscope tables**, one at a time from a picker:
  - planetary friendship (permanent, temporary and five-fold)
  - dignity and combustion
  - ṣoḍaśavarga across all sixteen vargas
  - viṁśopaka bala in four schemes, with Parāśara's or the printed saptavarga weights
  - 41 Tājika sahams
  - bhāva, horā and ghaṭī lagnas
  - Jaimini rāśi dṛṣṭi and ārūḍha padas
  - avakahaḍā and ghātaka
  - favourable points with gems and other traditional correspondences, labelled as correspondences, not advice
  - the Tārā and Sudarśana cakras
  - the chalit (bhāva) chart on Śrīpati sandhis
- NEW: **Sāyana pages** — tropical positions with motion, latitude and declination; Placidus cusps; aspect grids between planets and from planets to cusps, using the reports' whole-degree orbs.
- NEW: **Daily transits**:
  - the daily power chart for any month (natal bindus of each transiting planet, total, ±28, running daśā)
  - the Moon's daily tārā between nakṣatra and sign changes
  - the year's gochar with houses, bindus and daśā
- NEW: **KP event analysis** for 17 matters (vehicle, travel, education, marriage, children, health, finance, property and more): each cusp's sub-lord → star-lord chain and its kārakas, against the matter's favourable and unfavourable houses.
- Checked against two printed reports:
  - Daily power chart: 1,439 of 1,440 numbers.
  - Moon tārā: all 90 rows, to the minute.
  - Sahams: 40 of 41 (the reports print Jalapatha as 0°).
  - KP event chains: 69 of 74. The other five contradict that report's own KP table.
  - Conventions are in VEDIC_CONVENTIONS §12.
- FIX: the exported `sunrise()` helper called the ephemeris without naming the Sun and threw; it now asks for the Sun's rise.

## 0.23.1 — 2026-11-14
- FIX: the smoke test searches every code-split chunk for its release markers, not only the entry chunk, so the Gann lab, dashboard and licence markers stop failing on a good deploy.
- FIX: the Vedic panel tests describe the new daśā section (system picker, 365.25-day year, Y-M-D balance) and look for the pañcāṅga's yoga inside its own section.

## 0.23.0 — 2026-11-14
- NEW: **Varṣaphal** — the annual chart for any year of life (the moment the sidereal Sun returns to its natal longitude), its lagna, Muntha sign and house, the mudda daśā, and the decade of returns around it. Return dates agree with two printed reports for 199 of 200 years.
- NEW: **Mudda daśā** in the printed horoscopes' whole-day convention (64% of 1,920 printed dates exact, the rest within two days because the reports place the return up to half an hour early) or proportional to the solar year.
- NEW: **Sāyana progressions** — one day per year of life; all 2,000 printed positions agree.

## 0.22.0 — 2026-11-14
- NEW: **Krishnamurti Paddhati** — KP ayanāṁśa with Placidus cusps; sign, star, sub and sub-sub lords of every cusp and planet; houses occupied and owned; significators; ruling planets at birth; the four-step theory. All 22 lord rows agree with two printed reports.
- NEW: **Aṣṭakavarga** — bindus of the seven planets and the lagna, the sarvāṣṭakavarga and rekhās, trikoṇa and ekādhipatya reductions, rāśi/graha/śodhya piṇḍas, and each planet's contributor table. The sarvāṣṭakavarga matches both reports sign for sign.
- NEW: **Ṣaḍbala and bhāva bala** — every component in virūpas, rūpas against the required minimum, rank, iṣṭa/kaṣṭa phala, and bhāva bala on Śrīpati madhyas. Fourteen components agree with the reports to 0.01 virūpa; horā, māsa, nathonnata and ceṣṭā follow the classical rule where the reports' values cannot be reproduced (VEDIC_CONVENTIONS §10).

## 0.21.0 — 2026-11-14
- NEW: **Aṣṭakūṭa matching** — the eight kūṭas and the 36-point total for a pair (the partner's birth details entered on the Vedic page, cast with this chart's own zodiac and nodes), and the printed horoscope's 36-row table of this Moon against every partner nakṣatra segment.
- NEW: **Maṅgala doṣa** from the lagna, the Moon and Venus.
- NEW: **Yogas** — Gajakesarī, Sunaphā, Anaphā, Durudharā, Kemadruma, Candra-Maṅgala, Vasumatī, Amala, Veśi, Vāsi, Ubhayacarī, Budha-Āditya, the five Mahāpuruṣa yogas, Cāpa, Duryoga, Dehakaṣṭa, Mātṛmūladhana and Kāla-sarpa — each with the placement that makes it hold or fail, and a note when it would hold only by counting Rāhu/Ketu.
- Checked against two printed reports: Varṇa, Tārā, Graha maitrī, Gaṇa and Nāḍī agree on all 72 rows, Yoni on 70. Bhakūṭa follows the classical rule with the lord-friendship cancellation, and Vaśya the classical halves of Dhanu and Makara; the reports differ there (documented in VEDIC_CONVENTIONS §9).

## 0.20.0 — 2026-11-14
- NEW: **Aṣṭottarī and Yoginī daśā**, alongside Viṁśottarī, on one engine — counted from the Moon or from the lagna or any graha, and drilled down five levels (mahā → antar → pratyantar → sūkṣma → prāṇa). The running period is highlighted at every level.
- NEW: **Śani sāḍe-sātī and panautī** (ḍhaiyā) table with each phase, retrograde re-entries, the pāya of every entry, and the dates Saturn passes over the natal Moon; plus **Guru, Śani and Maṅgala ingress tables** with the house from the Moon and from the lagna, by decade.
- CHANGE: daśā defaults now reproduce printed horoscopes — **365.25-day years** (was 365.2425) and the clock started at **00:00 local on the birth date**. Checked against two printed reports: 1,755 of 1,775 Viṁśottarī dates and 1,287 of 1,295 Aṣṭottarī dates agree to the day; the rest are period ends within minutes of midnight. Every one of 16 printed sāḍe-sātī spells agrees. Both conventions remain selectable.
- CHANGE: daśā dates are shown in the birth time zone, as a horoscope prints them, not in UTC — a period ending at 00:00 IST no longer reads as the previous day.
- FIX: `sidereal-houses.test.ts` used a time-zone kind (`fixed`) that does not exist, so the engine typecheck failed.

## 0.19.0 — 2026-11-13
- FIX, and the most serious one this product has had: **a sidereal chart had tropical houses.** The lagna was out by a whole ayanāṁśa — about 24°, most of a rāśi — so it named the wrong sign roughly four times in five, and every whole-sign bhāva and every varga built on it was wrong with it. The Western tropical chart was never affected.
- Cause: `swe_houses` takes no flags and always answers tropical. `#applyZodiac` set the sidereal mode and returned `SEFLG_SIDEREAL`, and the houses call **threw that return value away**. Setting the mode does nothing for a function with nowhere to put it. Now `swe_houses_ex`, which has somewhere to put it.
- `vedic/src/chart.ts` reads `chart.houses?.ascendant` under a comment reading "Lagna (ascendant) in sidereal longitude". It had been receiving a tropical one since the module was written.
- **Found by a scanned Gujarati jātaka**, not by a test: a reader sent a printed chart, every planet agreed with this engine to within 13 arcseconds, and the lagna was out by exactly 23°40'. One number disagreeing in a way that equals a constant is not a rounding difference.
- Why no test caught it: every existing test either used the tropical zodiac, where the bug is invisible, or asserted the Vedic figures against numbers this engine had produced. A test that records what the code does cannot tell you the code is wrong. Three Vedic expectations had the bug baked into them and are corrected here — the fixture's lagna moves Gemini 1°53' → Taurus 8°09', and the Sun's bhāva 8 → 9.
- New `reference/sidereal-houses.test.ts` with two kinds of assertion. An **invariant**: sidereal equals tropical minus the ayanāṁśa for every cusp, at three births including a polar one — true whatever the right answer is. And an **external fixture**: the printed jātaka itself, both editions, to 30 arcseconds. Only the second would catch the engine and the invariant being wrong together. Confirmed by mutation: restoring `swe_houses` fails five of the seven.
- The fixture pins Saturn on the Makara/Kumbha boundary on purpose. The two ayanāṁśas differ by about 6′ and Saturn sat across the line — Kumbha under Krishnamurti, Makara under Chitra Pakṣa. Same point in the sky, different rāśi, different bhāva, different dignity.
- Also asserts the **ARMC is left alone**, because it is right ascension along the equator rather than an ecliptic longitude. Subtracting the ayanāṁśa from everything in `ascmc` is the obvious wrong fix.
- **Engine fingerprint changes `855fec9b` → `0123070b`**, which is what a fingerprint is for. Re-recorded in the self-test, the API, the seed, the panels and the docs. Older CHANGELOG entries keep the old value: they record what was true when they were written.
- Verified end to end: the app loaded with that birth data now prints the same lagna as the printed sheet, to the minute.

## 0.18.0 — 2026-11-12
- **The Vedic chart names its grahas instead of drawing symbols**, in bold: Su, Mo, Ma, Me, Ju, Ve, Sa, Ra, Ke — the form printed in Indian ephemerides.
- Not a preference. **☊ and ☋ are the same horseshoe, one turned over**, and at the size a chart cell affords they are not reliably distinguishable. They are also the one pair that must never be confused, since they are always opposite — reading one for the other reflects half the chart. The outer planets had the same problem for a different reason: ♅ ♆ ♇ are not symbols most readers of an Indian chart have memorised.
- The figure therefore ignores the Glyph style setting, which still governs the Western wheel. The prop is still accepted so a caller setting it everywhere need not special-case this one, and it says in the code that it is ignored and why.
- Labels are `font-weight: 600` and drawn in the body font rather than the glyph stack — these are letters now, and that stack picks fonts for symbol coverage, not for reading two letters at 12px.
- Two-letter names with a retrograde mark are roughly **twice the width** of a single symbol, which is exactly the change that silently pushes a label over a slanted edge. A test now walks all twelve cells at one to nine bodies in both styles and checks the four corners of every label box by point-in-polygon, measured at 1.9 glyph widths. Zero escape. Confirmed by mutation: widening the box to 6 glyph widths fails it.

## 0.17.1 — 2026-11-12
- FIX: **the Vedic chart was a white box on the night sky, with grey labels on it.** Three separate faults, all in the figure, and all invisible to yesterday's audit because that sweep skips `<svg>` — which is exactly where a chart lives.
- The panel never passed the page's palette to `VedicChartFigure`, so it resolved to the light chart theme and painted `#ffffff` whatever the page was doing. The same defect the Western wheel had in 0.13.0, in the one component that did not get the fix. It now follows the page, and the figure draws on `#140c2b` with its grid at 15.96:1.
- FOUND BY MEASURING: the light chart theme's `muted` — the colour a Vedic chart draws its **sign labels** in — was **3.65:1** on its own white surface and **2.61:1** inside the lagna wash. The least readable thing on the figure was the thing that tells you which sign you are looking at. Darkened to `#635c6d`: 6.40 and 4.56. Chosen by searching for the first value clearing both, not by eye.
- The print theme had the same shape of problem in the lagna cell, at 3.88:1. Fixed by lightening the wash rather than darkening the ink, so the lagna mark stays a mark.
- The chart themes now have contrast tests of their own — ink and muted, on the surface and on the lagna wash, for light, dark and print. They had none, which is why a palette shipped at 2.61:1. Confirmed by mutation: putting the old value back fails two of them.
- Checked and NOT changed: the North Indian layout is correct (house 1 at the top centre, signs ascending anticlockwise), and no glyph overflows its cell — measured by point-in-polygon for all twelve cells at one to nine bodies, in both styles. The first two things I suspected were both fine.

## 0.17.0 — 2026-11-12
- **The contrast audit is cleared.** Re-measured in a browser across all eleven pages in both themes: **0 failures on dark, 0 on light.** Before: 14 distinct failing colour pairs on dark, worst at 1.84:1.
- The cause was one thing throughout: ~250 hardcoded Tailwind palette classes (`text-slate-700`, `text-rose-700`, `bg-sky-50`, `border-slate-300`, ...) chosen against the original ivory theme and never re-measured after the redesign. They are replaced by utilities named after a **role** — `as-text`, `as-text-muted`, `as-text-danger`, `as-surface-inset` — which read the tokens, so their contrast is whatever the theme test measures and cannot drift from it.
- The utilities are emitted from the UI package's `themeCss()`, beside the tokens they read, rather than written into the app's stylesheet — the report document needs them too.
- **`.as-paper`**: the report renders the SAME table components as the app, so switching those tables to tokens would have printed the dark theme's near-white ink onto white paper. The light tokens are redeclared on the report subtree. Verified live: with the page dark, the preview's `--as-ink` is `#1a1033` while the page's is `#f3effc`.
- FIX: **the nav rail's own contrast test was measuring the wrong thing.** It checked `accentOnBrand` against the pure `brand` token — 8.35:1 — while the rail that ships is translucent and composited to **3.59:1** over the light canvas. The opacity is now a shared constant (`RAIL_OPACITY`, emitted as `--as-rail-opacity`), the stylesheet reads it, and the test composites with the same number. Raised 0.72 → 0.88, which brings the wordmark to 6.1:1; a test asserts the old value would fail.
- The "Planned" tag in the rail used `ink-muted`, which flips with the page while the rail is dark in both themes — **1.04:1** in light mode. It now draws from `onBrand`.
- The Calendar's density bands were three fixed pale blues; they are now three steps of accent mixed into an opaque surface, so a busy day reads as busy in either theme instead of leaving a near-white cell on the night sky with themed ink on it at 1.06:1.
- The aspectarian coloured its aspect names from `LIGHT_THEME` unconditionally. It now takes the palette the page is showing, like the wheel does.
- Self-contained callouts — the amber disclaimer, the rose failure box — are deliberately untouched. They set a background AND a text colour together, so they were never part of this defect; one heading that the sweep did convert has been put back, with a comment saying why.
- Harness note: the audit ignores `background-image`, so the primary button reported 1.1:1 against the card behind its gradient. Measured against the gradient's own stops it is **5.04–5.73:1**. Recorded because the next person running this will hit the same false positive.

## 0.16.0 — 2026-11-12
- **Chart view controls in Chart Studio**: aspect lines on or off, degree ticks on or off, and the figure at Compact / Standard / Large. The choices persist like the glyph style and the precision.
- They change the **drawing and nothing else**, and the panel says so where the controls are: every aspect is computed whatever the checkbox says, and which ones exist is the orb profile's decision in Settings. The test that matters asserts exactly that — hiding the lines removes lines from the figure and **not one row** from the aspect table. A reader who unticks a box and watches a table shrink has been told by the product that an aspect stopped existing.
- The house system is deliberately NOT a view option. Houses are snapshotted with the chart, so changing them is a recalculation, not a way of looking at the same figure.
- The size cap lives on a wrapper and follows the chosen size. The wheel is `width: 100%; max-width: 100%`, so a fixed cap would have rendered "Large" at exactly the same pixels as "Standard" while the control claimed otherwise — the inline-max-width trap from the report figures, caught this time by measuring the rendered width in a browser (520 / 680 / 870 px) rather than trusting the markup.
- Tests confirmed by mutation: hardcoding `showAspects` to true fails two of them.

## Contrast audit — 2026-11-12
Not a release. A sweep of all eleven pages in both themes, recorded here because the result is a work list.

- My first harness was wrong: Tailwind v4 emits `oklch()` and it read those three numbers as RGB. Rebuilt to resolve every colour through a canvas pixel, which also fixed the earlier claim that Settings was clean — it is not.
- **Dark theme**, hardcoded Tailwind palette classes left from the ivory theme, on 8 of 11 pages: `text-slate-700` form labels at **1.84:1**, `text-slate-600` at **2.51**, `text-sky-700` at **3.25**, `text-rose-700` at **3.16**, `text-slate-500` at **4.00**.
- **Light theme**: the nav rail is 72% opaque, so the brand wordmark renders at **3.61:1** over the composited rail rather than the 10.44:1 the token test asserts — the test measures the token, and the rail that ships is translucent. The "Planned" badge in the rail is at **1.04:1**.
- **Both themes**: the Calendar grid carries a hardcoded `bg-white`, and its muted day numbers are **1.49:1** against it.
- Clean everywhere: **Vedic, Gann Lab, Clients** — the panels written after the redesign, entirely on tokens. The defect is "styled before the theme existed", not anything systemic.

## 0.15.1 — 2026-11-12
- FIX: **the Language menu was unreadable.** On the dark theme the dropdown opened as a white list with the page's light ink on it, so "English" was legible on the selection highlight and the two draft locales were invisible beside it.
- The dropdown a `<select>` opens is painted by the browser and does not inherit the card it sits on. Its options inherited `color` from the page but had no background of their own, and Chrome treats an author-coloured option as author-styled — so it paints the list on white and puts the ink on the one background it was never measured against. `color-scheme: dark` on the root does not rescue it: naming a colour is what opts the list out of the system rendering in the first place.
- Both are now set together from the tokens, so the popup follows the theme. Measured live rather than eyeballed: **15.09:1** on dark (`ink` on `raised`), **18.01:1** on light, across all five selects on the page. Not scoped to the shell — a select rendered anywhere else had the same problem.
- New stylesheet tests for the three rules that no rendered test can reach, because jsdom has no print mode, no native select popup and no backdrop filter. Each covers something that shipped broken: the option colour pair, the print rules from 0.14.0, and the `-webkit-backdrop-filter` ordering from 0.14.0. Checked by mutation — removing the background from the rule fails two of them — because an assertion that passes on a broken input is worth nothing.
- Checked the rest of the page while there: no other text on Settings falls under 4.5:1 in either theme. The muted labels look dim and measure fine.

## 0.15.0 — 2026-11-09
- **The reload asymmetry is resolved.** Since 0.14.0 a chart survived a refresh and a price series did not, so Gann Lab came back with your chart intact and the same blank "import a CSV" you saw on your first visit — which reads as though the import had failed.
- It is not one answer for both, because they are not the same thing. A chart's INPUT is a few dozen bytes of birth data the reader typed. A series' input **is** the market data, so bringing it back means storing that, and storing someone's market data is a decision they should make in words rather than one inferred from the fact that they used the feature.
- **The descriptor is always kept** — symbol, bar count, date range, source, and the parse choices. Metadata, never prices. After a reload both workspaces name the series that was open and say the prices were not kept, and the import settings come back so re-importing is one click rather than a second guess at the date order.
- **The bars are kept only on request.** A "Keep this series in this browser" checkbox, off by default, with the reasoning stated next to it. Ticking it stores a series already open; unticking it deletes what was stored immediately, because an opt-out that leaves the data behind is not an opt-out.
- Bars are capped at 4 MB before writing — roughly fifty thousand daily bars. `localStorage` throws its quota error on whatever write comes next, so an oversized series would have surfaced as a failure to save an alert. Over the cap the panel says the series was not stored and leaves it loaded.
- Verified in a browser on a real 745-bar series, not only in tests: with the default settings the only key written is the descriptor and no close price appears anywhere in storage; with the box ticked, 89 kB of bars are stored and a hard reload brings the fan back with identical numbers (719 bars, 1×1 at 1,832.25).
- A test asserts the blunt version of the privacy property — that no closing price appears in **any** storage key under the defaults — so a future change to the descriptor's shape cannot quietly start keeping prices.

## 0.14.1 — 2026-11-09
- Both fixes below were found by running Gann Lab against a **real price series** — 745 daily RELIANCE bars — rather than the round numbers the tests use. Neither was visible in synthetic data.
- FIX: **the Square of 144 caption stated something false.** It said "the grid's diagonal is the 1×1 on this scale, which is why the two agree", while the grid started at 0.5 price per cell and the fan at 1 price per bar — so the diagonal was drawn exactly on top of the fan's 1×2. Measured in the browser from the rendered line slopes: ten diagonals, and the duplicate was the 1×2's, not the 1×1's.
- The grid's scale now **follows the fan's** until the reader overrides it, which is what the engine's `diagonalScale` was built to express, and the caption is **computed rather than asserted** — it names both slopes and says plainly when they are different lines.
- The test that covered this asserted the SENTENCE was on the page, and the sentence was hardcoded, so it passed throughout. Replaced with three that assert the geometry.
- FIX: **a price feed's float noise reached the UI.** A real close of 1226.40 arrives from the feed as `1226.4000244140625`, and it was printed verbatim into the projection's arithmetic column — the one column whose job is to be checkable by hand — beside a result shown to two decimals. The derivation is now trimmed to four decimals, which keeps anything a price can genuinely carry, including forex pips. The calculation is untouched.
- Everything else checked out against independently computed ground truth: the anchor picked the true lowest close (bar 25, 2023-10-26, 1113.25), all nine fan lines reproduce exactly, the measured move and its nearest standard ratio reproduce, the time counts are right across a leap February, the eight equinoxes and solstices come from the real ingress search, and the spiral angle of 1,226.4 is 3.599° by hand.

## 0.14.0 — 2026-11-09
- **The active chart survives a reload.** It lived only in memory, and the welcome hero made that visible: refresh and a reader who had worked on a chart all morning was greeted by "cast your first chart".
- What is stored is the **birth data, not the chart**. A stored `NatalChart` is a snapshot of one engine version's output, and after an ephemeris or house-code change it would keep rendering with full confidence while being wrong — a reader cannot tell a stale chart from a fresh one. Recasting costs 1.6 ms and can only produce a chart this build stands behind.
- The stored input is validated like the alerts and the Gann templates. Six malformed shapes have tests, because each of them used to reach the engine and throw somewhere the reader could make no sense of — on a page they had not asked to calculate anything on.
- A restore that fails is **silent**: the stored input is dropped and no banner appears. The reader did not ask for that calculation, and an error about a chart they cast last week is noise they cannot act on.
- A `hydrating` flag resolved before the first paint, so the hero and every "you need a chart first" empty state wait for the recast instead of flashing the wrong advice. Without it a deep link into a restored chart looked like a dead end.
- **Route-level code splitting** for Vedic, Gann, Research and Reports, each of which drags a whole package in behind it. Measured rather than assumed: the single chunk was 961 kB raw / 280 kB gzipped; the five deferred chunks come to 87 kB raw / 30 kB gzipped. The remaining 877 kB is React plus the engine, and the dashboard genuinely needs the engine — Today's Sky is computed, so there is no honest way to defer it.
- FOUND BY MEASURING, not by reading: the glass cards had **no blur at all**. `CSS.supports('-webkit-backdrop-filter', 'blur(4px)')` is false in current Chrome while the unprefixed property is true, and the minifier had kept only the prefixed declaration of each pair. Reordered so the standard property comes last and wins.
- FIX: printing the night sky. A `@media print` block forces a white ground, hides the starfield, makes the cards opaque, disables the entrance animation and gives the gradient-clipped hero title a solid colour. Introduced with the redesign three days ago.
- FIX: two `<h1>`s on the dashboard — the page scaffold's and the hero's. The hero's is now an `<h2>`; the visual weight was always the class, not the level.
- FIX: touch targets. Inputs, selects and both button classes reach 44 px under `pointer: coarse`, and so does the skip link, which was a 20 px-tall target for the first thing a keyboard user meets.
- CORRECTION to my own audit: I attributed the 1.9 MB ephemeris download to the new hero. The dashboard already loads it unconditionally for Today's Sky, so the hero costs nothing extra.

## 0.13.0 — 2026-11-06
- **Visual redesign to a deep-violet night sky**, replacing navy/ivory/gold. This reverses §4 of the spec, which said "no cosmic backgrounds, particles or glass" — at the product owner's request, recorded here rather than quietly overwritten.
- What did NOT change is that **contrast is computed, not eyeballed**. Every value in the new palette was measured against WCAG before it was written, and the theme test now covers the nav rail as well.
- FOUND BY MEASURING: the brand wordmark used `accent`, which flips with the page — but the rail is a dark ground in BOTH modes, so light mode put a dark violet on a dark rail at **3.68:1**. New `accentOnBrand` token, held to 4.5:1 against `brand` in both themes, with a test.
- FOUND BY LOOKING: the chart theme defaulted to `light` and never followed the page, so the wheel painted a white disc onto the night sky and read as a pasted screenshot. New default `auto` follows the page and re-resolves when the system theme changes; `light`, `dark` and `print` remain explicit, because someone printing wants the print palette whatever their screen is doing.
- The chart `DARK_THEME` moved from blue-grey to the violet ground. Element and aspect hues are unchanged — they carry meaning, and re-tinting them to match a background would make fire and air harder to tell apart.
- **Welcome hero** on the dashboard, shown only while there is no chart. Its wheel is the real `ChartWheel` drawn for this moment from the bundled ephemeris, not an illustration: a reader cannot tell a picture of a chart from a chart, which is exactly why it has to be one.
- Starfield and nebulae are pure CSS gradients — no images and no web fonts, because the app is verified to make zero external requests and the smoke test checks it. Everything that moves sits behind `prefers-reduced-motion`, and the decorative layer is `pointer-events: none` behind the shell.
- The gradient-clipped hero title falls back to a solid colour under `forced-colors`, where background images are discarded and it would otherwise vanish entirely.

## 0.12.0 — 2026-11-05
- **Market-data adapters**, the last Gann Lab gap. The workspace is now **ready** and its "not built" list is gone rather than left empty.
- A provider interface in `packages/research` that carries no provider, no endpoint and no credentials: the research code must not depend on where prices came from. A provider has to declare its own name and **whether fetching sends the symbol off the machine**.
- `/api/prices` proxies the request server-side, so the CSP stays `connect-src 'self'` and "the client makes no external requests" — a property the smoke test checks — remains true. The browser talks to this origin; this origin talks to the provider.
- The upstream is configuration, not a default: `MARKET_DATA_PROVIDER` and `MARKET_DATA_KEY`. With neither set the endpoint answers PROVIDER_NOT_CONFIGURED and the panel says so. Fetching sends a symbol to a third party, and which third party is the deployment's decision.
- Adapters for Alpha Vantage and Tiingo. Both answer a bad key or a rate limit with HTTP 200 and a non-CSV body, so the response shape is checked rather than assumed — otherwise a configuration problem renders as an empty chart.
- **Stooq is deliberately absent.** It was the obvious keyless candidate and, as of November 2026, answers non-browser clients with a JavaScript proof-of-work challenge instead of data. Getting around that is circumventing bot detection; the adapter would be permanently broken, and is better absent than present and failing. Found by calling it, not by assuming.
- A fetched series is parsed by the SAME parser as an imported file, so the two cannot drift apart on a decimal comma or a date order, and the store records which provider actually answered rather than which adapter asked.

## 0.11.0 — 2026-11-05
- **Annotations**: notes pinned to a bar and a price, or to a value on the spiral — in DATA coordinates, not pixels, so resizing the figure moves the drawing and leaves the note on its point. Drawn on the figure and listed beside it.
- **Saved templates**: every setting of a construction — origin, increment, rings, winding, the fan's scale and anchor, the grid — stored and restored, so a drawing is rebuilt exactly rather than approximately. Saving under an existing name replaces it; two templates called "working" would be indistinguishable.
- **Time counts**, which an earlier version deferred on purpose. They are a calendar, so they are here as dates, with the standing rule unchanged: nothing is called a turn, a pivot or a level, and no count is chosen by how well it fits the series. A count in **bars** and a count in **calendar days** are different questions, so the unit travels with every row.
- Equinoxes and solstices come from the engine's ingress search — a solstice is the Sun entering Capricorn — rather than being computed a second time in the Gann package, so the product has one definition of each.
- Notes and templates are validated on load, like the alerts: an entry from an older version cannot reach the figures and fail where the cause is hard to see.
- FIX: `Omit` does not distribute over a union, so `Omit<GannAnnotation, 'id'>` collapsed to the two members' shared keys and the caller could pass neither `value` nor `barIndex`. Replaced with a distributive form.
- FIX in a test, not the code: the source-offer test asserted `VITE_SOURCE_URL` was unset, so it began failing the moment the source was actually published — the one time the feature was working properly. It now asserts the invariant: exactly one of a resolving link or an "unconfigured" notice, never both and never neither.
- Gann Lab's remaining gap is **market-data provider adapters** alone.

## 0.10.0 — 2026-11-05
- **Alerts**, closing the Dashboard's last gap: the workspace is now **ready**. An alert is a saved question — "Saturn square my natal Mercury within 1°?" — re-asked from the ephemeris each time the page loads.
- It says, above the list rather than in a footnote, that **nothing runs while the app is closed and nothing is sent to you**. There is no background job and no notification path in this build, and an "alert" that silently only fires when you look would stop a reader checking. Asserted by test.
- Alerts live in this browser, like the display settings: a list of what someone is watching is not something to ship to a database unasked. Stored entries are validated on load, so a hand-edited or older one cannot reach the transit search and throw there.
- Matching runs through the transit search, so a retrograde loop yields its real three passes rather than one.
- **Square of 144**, with the three inputs it cannot default — anchor, price per cell, bars per cell — and its conventions written first. Only the harmonic fractions are drawn; 144 uniform lines would be a grey block saying nothing the scale has not said. Its diagonal is DERIVED from the fan's 1×1 on the same scale, so the two constructions cannot drift into two different correct answers.
- **SVG export** for both Gann figures, with the settings written into the file's title so a drawing that leaves the page can still say what produced it. Three lines rather than a rasteriser, because the figures already resolve their colours in JavaScript.
- Gann Lab's "not built" list shrinks accordingly: annotations, saved templates and market-data adapters remain.

## 0.9.1 — 2026-11-04
- **Bi-wheel**: `ChartWheel` takes an optional `outerChart`, drawing a second chart in an outer ring — transits, a return, a partner. Both rings are oriented on the INNER chart's ascendant; a ring turned to its own would look right and make every cross-aspect wrong by the angle between them, so a test asserts it.
- A drawn divider separates the two rings, because a bi-wheel whose rings blend invites reading a transit position as a natal one. Outer glyphs are tinted and the ring carries its own label, so a screenshot says what it is.
- `scripts/chart-report.ts` and `scripts/chart-wheels.ts`: a reading produced by calculation rather than from memory. Natal table, aspects by orb, transit hits with pass numbers and applying/separating measured at the transit instant, stations, and both wheels as standalone SVG. Run with `node_modules/.bin/jiti`.

## 0.9.0 — 2026-11-04
- **Gann circular and polygon layouts**, with their conventions written first (`docs/GANN_CONVENTIONS.md` §6).
- The **wheel**: values round a circle of N divisions, where the angle is **linear in the value** — so values N apart share a degree forever. That is the construction's whole point, and the opposite of the Square of Nine, where a full turn adds a growing amount because its angle is linear in √v. The workspace says so where the reader is looking, and a test asserts the two are different functions.
- The **polygon spiral**, 3 to 12 sides. Ring r holds S×r cells, giving the centred hexagonal numbers 1, 7, 19, 37, 61 for six sides — asserted, since that is the hexagon chart's defining property. Corners are taken from position, like the square's crosses, so they survive any origin and increment.
- A radial figure for both, kept in its own file so no single component decides which geometry it is drawing.
- Square of 144 stays unbuilt and is still listed as such: it is a price–time grid rather than a spiral, and needs an anchoring convention and a value per cell, neither of which has a default.
- Layout strings in all three locales (i18n guard: 32/32).

## 0.8.0 — 2026-11-04
- **Sky events**: the four engine gaps Event Explorer has been declaring since 0.4.0 are closed, and the workspace is now **ready** rather than partial.
- **Sign ingresses** (`findIngresses`). Solved, not detected: a crossing that happens and reverses between two grid samples is still found, so a retrograde re-entry is its own event. Verified against Mercury's triple crossing of the Pisces boundary in early 2020 and the Sun's twelve ingresses in 2024 — Aries at the equinox, 20 March 03:06 UTC.
- **Stations** (`findStations`). Root-finding on speed, not a scan for small values. Mercury's December 2023 retrograde comes back as two events in the right order, with |speed| < 1e-6 at each. A body that never stations — the Sun, the Moon, a mean node — raises rather than returning an empty list, because silence reads as "none in this window".
- **Declination events** (`findDeclinationEvents`): parallels, contra-parallels, equator crossings, and maxima/minima solved on the RATE of change rather than picked as the largest sample. The Sun's extremes land on the solstices at 23.44°, its crossings on the equinoxes.
- **Reference frames**: `frame: 'geocentric' | 'heliocentric' | 'topocentric'` on every calculation. Heliocentric REFUSES the Sun, Moon and nodes, which have no position from the Sun; topocentric refuses a missing observer rather than silently returning geocentric, which for the Moon differs by about a degree.
- New Event Explorer panel driving all three searches, with the Moon excluded from ingresses (it would contribute 160 rows a year).
- New `.as-button-primary`: the design system had only a secondary button, so panels were reaching for raw slate-900, a colour outside the palette that ignores the theme and its contrast assertions.
- Sky-event strings in all three locales (i18n guard: 32/32).

## 0.7.3 — 2026-11-04
- FIX: grahas in a crowded rāśi left their cell. The figure stacked them straight down from the cell's anchor, and because the North Indian cells are triangles, a stellium of five drew its last two glyphs across the chart's own lines. The block now wraps into columns, shrinks, and is centred on the anchor instead of hung below it.
- Glyph placement moved into `layout.ts` as `bodySlots()`, so "every glyph lands inside its own cell" is a test — point-in-polygon for 1 to 7 bodies in all twelve cells of both layouts — rather than something noticed in a screenshot.
- FIX: every SVG figure ignored the width its caller asked for. An inline `maxWidth: 100%` beat the caller's `max-w-[...]` class, so the Vedic chart rendered at 644px where 460 was requested. The `size` prop is now a real maximum, and the chart is 400px.
- Same override corrected in the Square of Nine and Gann fan figures.

## 0.7.2 — 2026-11-04
- FIX, spotted on the live page: the licence notice said the source "is published". It is not yet — `VITE_SOURCE_URL` is unset — so the app was making a claim the warning directly beneath it contradicted. It now says the work carries those terms, which is true in both states.

## 0.7.1 — 2026-11-04
- **Licence settled: AGPL-3.0-or-later.** The Astrodienst Professional licence (CHF 750) is not being bought, which selects the copyleft route rather than removing the obligation. `LICENSE` added at the root; `package.json` declares it.
- The app now carries its own source offer in Settings → About. AGPL §13 is triggered by SERVING the app, so every visitor to the public deployment is a recipient and the offer has to come from the running program, not from a README.
- When `VITE_SOURCE_URL` is unset the app says the link is missing instead of showing an "available" claim that points nowhere — asserted by test, because a dead offer reads as compliance while providing nothing.
- `docs/LICENSING.md` rewritten: the decision and its date, why AGPL rather than GPL (the wrapper is GPL-3.0-or-later, Swiss Ephemeris is AGPL-3.0, and the stricter one governs), and the plain consequence that the code cannot later be sold closed-source as it stands.

## 0.7.0 — 2026-11-04
- Dashboard workspace at `/`, status **partial**. Three panes that are genuinely computed and one that says plainly it is not built.
- **Today's sky**: positions for this instant from the device clock, Moon phase, Moon sign, and which bodies are retrograde. No houses — the sky is placeless, and quietly using 0°N 0°E would produce an ascendant that looks real and belongs to nobody. Works with no network.
- **Next 90 days** for the open chart: Mars to Pluto, to natal bodies plus the Ascendant and Midheaven, with retrograde passes numbered. It says, where it would otherwise be implied, that saved charts are NOT scanned — that needs background jobs, which do not exist.
- **Saved charts**: the five most recent, each reopened by recasting from its stored birth details. It distinguishes "none saved" from "the database could not be reached"; showing the first when the second is true tells someone their charts are gone.
- **Alerts**: not built, and labelled so. Nothing is watching for an event.
- The dashboard composes `PlanetTable` and `TransitTable` rather than growing a second copy of each.
- Moon phase is named the way people name it — "Waning crescent", not the cycle-eighth term "Waning semi-square", which is right for Saturn and Neptune and wrong in register for the Moon. A one-to-one rename, not a second calculation.
- FIX found in the browser: including both the Ascendant and the Descendant as targets made every angular hit appear twice — a sextile to the ASC is a trine to the DSC — and spent half of a twelve-row dashboard restating itself. Opposite angles are filtered, with a regression guard.
- One instant is read for the whole screen, so the sky and the transit window cannot disagree while the ephemeris loads.
- Dashboard and lunar-phase strings in all three locales (i18n guard: 32/32).

## 0.6.0 — 2026-11-04
- Gann Lab (`@astro/gann`, 38 tests): Square of Nine with configurable origin, increment, ring count and handedness; spiral angle ↔ value; anchored fans; move measurement against the standard ratios; planetary projections, linear or via the square.
- `/gann` workspace, status **partial**: the square, the fan over an imported price series, the projection table, and an explicit list of the four things not built (circular and polygon layouts, annotations and templates, market-data adapters, time counts).
- The fan REFUSES to draw without a scale. "1×1" names no line until the reader says what one bar is worth in price, so there is no default and a zero scale produces a stated refusal rather than a flat fan that looks deliberate.
- Time is counted in **bars, not calendar days**, so weekends and holidays cannot move a line.
- The square method requires the turn to be chosen. A "jump to the nearest turn" button exists for navigating a large square and says, where it sits, that choosing the turn nearest the current price is fitting after the fact.
- `docs/GANN_CONVENTIONS.md`, written before the code, including what the module does not do and why no construction is called a level, a target or a signal.
- The imported price series moved to a shared store, so Research and Gann Lab work on one file instead of importing it twice and drifting.
- FIX in the conventions document, found by its own test: the even squares do NOT sit on the down-left diagonal. That arm carries (2r)²+1, and 4 sits due south of centre on the cardinal cross. "Even squares are opposite odd squares" is true of the spiral angle and false of the grid — the exact conflation this module is organised to prevent.
- The square DROPS a projected value that falls outside it, and says how many it dropped, instead of clamping it to the nearest edge cell — clamping put every planet on one cell, which reads as a cluster of bodies at a single price. Found by looking at the rendered page, not by a test.
- A cell shows at most three labels and a count, which is all that is legible.
- Plot geometry is tested as arithmetic: resizing the box moves pixels and leaves every line passing through the same prices.
- New `.as-h3` for subheadings inside a card, where `.as-h2` already names the card.
- Gann strings in all three locales (i18n guard: 32/32).

## 0.5.0 — 2026-11-03
- Vedic module (`@astro/vedic`, 47 tests): whole-sign houses from the lagna, 27 nakṣatras and pādas in integer arcminutes, six vargas each with its own mapping rule, Viṁśottarī daśā, and the pañcāṅga reckoned from real sunrise.
- Vedic workspace at `/vedic`: North and South Indian figures, divisional selector D1-D12, placement table, pañcāṅga, daśā table with a selectable year length. Eleventh workspace in the rail.
- It REFUSES a tropical chart rather than converting silently: a tropical chart read as Vedic puts every graha about 24° out and looks entirely normal. Asserted in `apps/web/test/vedic.test.tsx`.
- Engine: `riseTransit()` on the provider (Swiss `swe_rise_trans`, upper limb with refraction). Returns undefined where the Sun does not rise, so the vāra is marked undefined above the polar circles instead of being taken from midnight.
- Daśā year length is explicit and selectable (Gregorian 365.2425 default, Julian, tropical, sāvana); the panel states it, because two programs using different lengths disagree by about a day over a 120-year cycle.
- `docs/VEDIC_CONVENTIONS.md`, written before the code: ayanāṁśa, node variety, per-varga rules, daśā year, sunrise definition, and an explicit list of what the module does not do.
- Smoke test covers the new route and asserts a Vedic marker in the deployed bundle: 52 checks.
- Vedic strings in all three locales, nakṣatra, tithi, yoga, karaṇa and weekday names included (i18n guard: 32/32).
- FIX: English called mean Ketu "Mean Ketu" while its three sibling labels read "Rahu (mean node)" / "Rahu (true node)" / "Ketu (true node)"; it is now "Ketu (mean node)".
- Vedic placements use the same sexagesimal formatter, precision setting and padding as the Western planet table (`01°13' Capricorn`, not `1.23°`), and the lagna now shows its degree, which decides the chart's nakṣatra and pāda.
- FIX: the divisional-chart selector overflowed the card at 375px, because a select sizes itself to its widest option and the options carry their significations.
- FIX: the daśā table borrowed `transit.column.date` ("Exact (UTC)") for a period's span and reused "Period" for the year-length selector. Both now have their own labels.

## 0.4.1 — 2026-11-03
- Production smoke test (`npm run smoke`): 50 checks against the live deployment — routes, build identity, bundled assets, security headers, database counts, city search, ephemeris values, and saved-chart access isolation. Creates and deletes its own data under a throwaway key.
- Static page title is now the brand ("Astral Studio"), not "Astro — Natal Chart".
- New engine test: sidereal longitude = tropical − ayanamsha for every body, plus a guard that a sidereal call does not leak into a following tropical one.

## 0.4.0 — 2026-11-03
- Astral Studio workspace shell: ten workspaces, collapsible navy rail on desktop, bottom bar plus More sheet on mobile, react-router-dom routing, skip link, roving focus, WCAG 2.5.8 tap targets.
- Design tokens (deep navy / warm ivory / muted gold), light + dark, contrast computed and asserted against WCAG AA. Two border tokens were failing 1.4.11 at 2.1-2.5:1 and were corrected.
- Unbuilt workspaces (Dashboard, Gann Lab, Clients) state scope and milestone instead of showing mocks; Event Explorer names its own engine gaps.
- Configurable branding (apps/web/src/brand.ts); no component hardcodes the product name.
- FIX: the cloud client accepted any 200 as valid JSON, so a non-JSON body yielded `undefined` and crashed the saved-charts panel, blanking the workspace. Responses are now validated and a per-workspace error boundary contains a failing panel.
- Removed App.tsx, superseded by the shell routes.

## 0.3.0 — 2026-11-02
- Mean/true lunar node option (Rahu/Ketu), selected per chart and snapshotted with it. Default stays true node; engine fingerprint unchanged at 855fec9b.
- New body `meanSouthNode`: mean Ketu is now derived from MEAN Rahu. Previously the only south node came from the true node, so a mean-node chart would have shown a Ketu up to 1.5 deg from every classical table.
- Node axes excluded from aspect lists for both axes and across them (definitional oppositions).
- Node type shown in the chart summary and the printed report.
- Glyph abbreviations distinguish the axes (NN/SN vs mNN/mSN) for monochrome print.

## 0.2.0 — 2026-09-15
- Neon Postgres backend: saved charts (owner-key scoped), GeoNames cities (69,641 rows), daily ephemeris 1900-2100 (73,414 rows, engine fingerprint 855fec9b).
- Vercel functions: /api/health, /api/charts, /api/cities, /api/ephemeris.
- Saved charts panel in the app (save, reopen, delete, device key export/restore).

## 0.1.0 — 2026-09-09
- First deployment to Vercel (static app, engine self-test PASS 855fec9b).
