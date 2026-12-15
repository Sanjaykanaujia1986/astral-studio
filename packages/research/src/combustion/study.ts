/**
 * Turning combustion episodes and samples into event-study observations.
 *
 * Two explicit modes, never mixed in one table:
 *
 * - **Episode study**: one observation per episode, at one chosen event —
 *   entry, the exact conjunction (the first pass when Venus makes more than
 *   one) or exit — at its refined instant.
 * - **Daily-state study**: every session sampled inside a band is an
 *   observation, sampled at the instant the caller gives for that date (the
 *   session's close by default since 0.94, or the calculation moment's clock
 *   time). Sessions and distinct episodes are both reported, because a long
 *   episode contributes many sessions and they are not independent. Each
 *   carries its conjunction's kind (0.94): a superior conjunction holds Venus
 *   near the Sun for about 80 days and an inferior one for about 10, so a
 *   table of all sessions is mostly superior ones.
 */
import { resolveCivilTime, julianDay, type EphemerisProvider } from '@astro/engine';
import { minutesOf, type ExchangeCalendar } from '../market/calendar.js';
import type { StudyObservation, SweepCandidate } from '../eventstudy/engine.js';
import {
  sampleCombustion, episodeOrb,
  type CombustionEpisode, type CombustionProfile, type CombustionSample, type OrbCrossing,
} from './venus.js';

const msOf = (jd: number): number => (jd - 2440587.5) * 86_400_000;

/** The UT Julian Day of each session's close, on the instrument's calendar. */
export function sessionCloseJds(dates: readonly string[], calendar: ExchangeCalendar): number[] {
  return dates.map((date) => closeJdOn(date, calendar));
}

/** The instant (Julian day, UT) of an exchange's regular close on a date, on its own clock (0.85). */
export function closeJdOn(date: string, calendar: ExchangeCalendar): number {
  const m = minutesOf(calendar.closeLocal);
  const [y, mo, d] = date.split('-').map(Number);
  return resolveCivilTime({ year: y!, month: mo!, day: d! }, { hour: Math.floor(m / 60), minute: m % 60, second: 0 }, calendar.timeZone, { onNonexistent: 'shift-forward' }).jdUT;
}

/** A fixed local sampling time (say 10:00 Asia/Kolkata) on each calendar day from `from` to `to`, inclusive. */
export function dailySampleJds(from: string, to: string, localTime: string, timeZone: string): { date: string; jd: number }[] {
  const out: { date: string; jd: number }[] = [];
  const m = minutesOf(localTime);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const [y, mo, d] = date.split('-').map(Number);
    out.push({ date, jd: resolveCivilTime({ year: y!, month: mo!, day: d! }, { hour: Math.floor(m / 60), minute: m % 60, second: 0 }, timeZone, { onNonexistent: 'shift-forward' }).jdUT });
  }
  return out;
}

export type EpisodeEventChoice = 'entry' | 'exact' | 'exit';

/** One observation per episode at the chosen event; episodes without that event (cut by the range, or never exact) are left out. */
export function episodeObservations(episodes: readonly CombustionEpisode[], choice: EpisodeEventChoice): StudyObservation[] {
  const out: StudyObservation[] = [];
  for (const e of episodes) {
    const jd = choice === 'entry' ? e.entryJd : choice === 'exit' ? e.exitJd : (e.exactJds[0] ?? null);
    if (jd === null) continue;
    out.push({
      id: `${e.id}:${choice}`, episodeId: e.id, instantMs: msOf(jd),
      keys: { event: choice, conjunction: e.conjunction ?? 'none' },
    });
  }
  return out;
}

/** Daily-state observations: each sampled session inside a band, keyed by band, phase and (given the episodes) conjunction kind. */
export function dailyStateObservations(dates: readonly string[], samples: readonly CombustionSample[], episodes: readonly CombustionEpisode[] = []): StudyObservation[] {
  const kind = new Map(episodes.map((e) => [e.id, e.conjunction ?? 'none']));
  const out: StudyObservation[] = [];
  samples.forEach((s, i) => {
    if (s.episodeId === null || s.band.upTo === null) return;
    out.push({
      id: `${dates[i]}:${s.band.id}`, episodeId: s.episodeId, instantMs: msOf(s.jd),
      keys: { band: s.band.id, phase: s.state.phase, conjunction: kind.get(s.episodeId) ?? 'none' },
    });
  });
  return out;
}

/** The sessions sampled inside any episode: left out of the baseline (0.94). */
export function inEpisodeDates(dates: readonly string[], samples: readonly CombustionSample[]): Set<string> {
  const out = new Set<string>();
  samples.forEach((s, i) => { if (s.episodeId !== null) out.add(dates[i]!); });
  return out;
}

/**
 * The orbs a sweep tries: from `from` to `to` in `step`, never past the
 * widest bound of the preset. Up to that bound by default (0.94: it used to
 * stop at 8°, so the classical 10° was never tried).
 */
export function sweepOrbs(profile: CombustionProfile, from = 0.5, to = Infinity, step = 0.5): number[] {
  const limit = Math.max(episodeOrb(profile.preset, false), episodeOrb(profile.preset, true));
  const out: number[] = [];
  for (let x = from; x <= Math.min(to, limit) + 1e-9; x += step) out.push(Math.round(x * 1000) / 1000);
  // The bound itself is always tried, even off the step (an edited 9.7°, say).
  if (limit <= to && (out.length === 0 || out[out.length - 1]! < limit - 1e-9)) out.push(limit);
  return out;
}

/**
 * Episode-study candidates (0.94): for each orb, one observation per episode
 * that came within it, at the chosen event — the exact conjunction, or the
 * instant the distance crossed that orb on the way in or out. The episode
 * study used to be swept on daily sessions, a different sample from the one
 * shown above it.
 */
export function episodeSweepCandidates(
  episodes: readonly CombustionEpisode[], crossings: readonly OrbCrossing[], orbs: readonly number[], choice: EpisodeEventChoice,
): SweepCandidate[] {
  const at = new Map(crossings.map((c) => [`${c.episodeId}@${c.orb}`, c]));
  return orbs.map((value) => ({
    value,
    observations: episodes.flatMap((e) => {
      if (e.closestSeparation > value) return [];
      const c = at.get(`${e.id}@${value}`);
      const jd = choice === 'exact' ? (e.exactJds[0] ?? null) : choice === 'entry' ? (c?.entryJd ?? null) : (c?.exitJd ?? null);
      return jd === null ? [] : [{ id: `${e.id}:${choice}:${value}`, episodeId: e.id, instantMs: msOf(jd), keys: {} }];
    }),
  }));
}

/** For each orb, the sessions whose sampled separation is within it: the sweep's candidates. */
export function sweepCandidates(dates: readonly string[], samples: readonly CombustionSample[], orbs: readonly number[]): SweepCandidate[] {
  return orbs.map((value) => ({
    value,
    observations: samples.flatMap((s, i) => (s.episodeId !== null && s.state.separation <= value
      ? [{ id: `${dates[i]}:${value}`, episodeId: s.episodeId, instantMs: msOf(s.jd), keys: {} }]
      : [])),
  }));
}

/** Convenience: sample every session close of a series. */
export function sampleSessions(
  provider: EphemerisProvider, dates: readonly string[], calendar: ExchangeCalendar,
  episodes: readonly CombustionEpisode[], profile: CombustionProfile,
): CombustionSample[] {
  return sampleCombustion(provider, sessionCloseJds(dates, calendar), episodes, profile);
}

/** UT Julian Day at 00:00 UTC of an ISO date: range bounds for an episode search. */
export function jdOfDate(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return julianDay({ year: y!, month: m!, day: d! }, 0);
}
