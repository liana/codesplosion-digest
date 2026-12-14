// The Pulse card: AI spend this week by tier (src/lib/ai-spend.ts), Anthropic usage and cost today,
// Claude Code session sizes from local logs (token counts only), and commits from ./github.ts.
// Each source loads on its own, so one failing leaves the others showing and names itself in the section status.
import type { Db } from "../lib/db.ts";
import type { PulseView, Section, SourceFailure } from "../lib/view-types.ts";
import { AI_BUDGET } from "../config/models.ts";
import { PULSE } from "../config/pulse.ts";
import { PULSE_SOURCES } from "../lib/pulse-sources.ts";
import { dayKey } from "../lib/dates.ts";
import { weekSpend } from "../lib/ai-spend.ts";
import { fetchAnthropicToday } from "./anthropic-usage.ts";
import { getCommits } from "./github.ts";
import { readSessionLogs } from "./session-logs.ts";

const fail = (source: string, what: string): SourceFailure => ({ source, message: `${what} didn't load from ${source}. Refresh to try again.` });

// Injection points for tests; production uses the defaults.
export type PulseSources = {
  anthropicToday: typeof fetchAnthropicToday;
  sessions: typeof readSessionLogs;
  commits: typeof getCommits;
  weekSpend?: typeof weekSpend;
};
const LIVE: PulseSources = { anthropicToday: fetchAnthropicToday, sessions: readSessionLogs, commits: getCommits };

const EMPTY_SESSIONS: PulseView["sessions"] = { over150k: 0, over200k: 0, largest: null, byProjectDay: [] };

// Live readings kept in memory per sources object, so page loads within PULSE.cacheMs reuse them.
// A refresh always reads live and replaces them. A failed reading is never kept, and a new day reads again.
type Live = "anthropicToday" | "sessions" | "commits";
const kept = new WeakMap<PulseSources, Partial<Record<Live, { at: number; day: string; value: unknown }>>>();

function reading<T>(sources: PulseSources, key: Live, now: Date, fresh: boolean, read: () => Promise<T>): Promise<T> {
  const entries = kept.get(sources) ?? {};
  kept.set(sources, entries);
  const hit = entries[key];
  const age = hit ? now.getTime() - hit.at : -1;
  if (!fresh && hit && hit.day === dayKey(now) && age >= 0 && age < PULSE.cacheMs) return Promise.resolve(hit.value as T);
  return read().then((value) => {
    entries[key] = { at: now.getTime(), day: dayKey(now), value };
    return value;
  });
}

export async function buildPulse(db: Db, now: Date, sources: PulseSources = LIVE, fresh = true): Promise<{ data: PulseView; failures: SourceFailure[] }> {
  const failures: SourceFailure[] = [];
  const [spend, anthropicToday, sessions, commits] = await Promise.all([
    (sources.weekSpend ?? weekSpend)(db, now),
    reading(sources, "anthropicToday", now, fresh, () => sources.anthropicToday(now)).catch(() => (failures.push(fail(PULSE_SOURCES.anthropic, "Today's usage and cost")), null)),
    reading(sources, "sessions", now, fresh, () => sources.sessions(now).then((r) => r.summary)).catch(() => (failures.push(fail(PULSE_SOURCES.logs, "Session sizes")), EMPTY_SESSIONS)),
    reading(sources, "commits", now, fresh, () => sources.commits(dayKey(now))).catch(() => (failures.push(fail(PULSE_SOURCES.github, "Today's commits")), [])),
  ]);
  return {
    data: {
      week: {
        startsOn: spend.startsOn,
        spentUsd: spend.spentMicroUsd / 1e6,
        capUsd: AI_BUDGET.weeklyUsd,
        byTier: spend.byTier.map((t) => ({ tier: t.tier, usd: t.microUsd / 1e6, calls: t.calls })),
      },
      anthropicToday,
      sessions,
      commits,
    },
    failures,
  };
}

function section(data: PulseView, failures: SourceFailure[], now: Date): Section<"pulse"> {
  return { data, status: { scope: "PULSE", refreshedAt: now.toISOString(), failures } };
}

// Page load: spend reads the database, and the live sources reuse readings younger than PULSE.cacheMs.
// Refreshing reads every source live and records the run.
export async function getPulseSection(db: Db, now: Date, sources?: PulseSources): Promise<Section<"pulse">> {
  const { data, failures } = await buildPulse(db, now, sources, false);
  return section(data, failures, now);
}

export const refreshPulse = (db: Db, now: Date) => refreshPulseWith(db, now);

// The refresher map passes a third argument meant for the banner, so sources are injected through this function instead.
export async function refreshPulseWith(db: Db, now: Date, sources?: PulseSources): Promise<Section<"pulse">> {
  const run = await db.refreshRun.create({ data: { scope: "PULSE", date: dayKey(now), startedAt: now } });
  let result: Section<"pulse"> | null = null;
  let failures: SourceFailure[] = [];
  try {
    const built = await buildPulse(db, now, sources);
    failures = built.failures;
    result = section(built.data, failures, now);
  } catch (err) {
    failures = [{ source: "the database", message: "Spend didn't load from the database." }];
    throw err;
  } finally {
    await db.refreshRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), failures } });
  }
  return result;
}
