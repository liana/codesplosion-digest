// The Pulse card: AI spend this week by tier (src/lib/ai-spend.ts), Anthropic usage and cost today,
// Claude Code session sizes from local logs (token counts only), and commits from ./github.ts.
// Each source loads on its own, so one failing leaves the others showing and names itself in the section status.
import type { Db } from "../lib/db.ts";
import type { PulseView, Section, SourceFailure } from "../lib/view-types.ts";
import { AI_BUDGET } from "../config/models.ts";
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

export async function buildPulse(db: Db, now: Date, sources: PulseSources = LIVE): Promise<{ data: PulseView; failures: SourceFailure[] }> {
  const failures: SourceFailure[] = [];
  const [spend, anthropicToday, sessions, commits] = await Promise.all([
    (sources.weekSpend ?? weekSpend)(db, now),
    sources.anthropicToday(now).catch(() => (failures.push(fail(PULSE_SOURCES.anthropic, "Today's usage and cost")), null)),
    sources.sessions(now).then((r) => r.summary).catch(() => (failures.push(fail(PULSE_SOURCES.logs, "Session sizes")), EMPTY_SESSIONS)),
    sources.commits(dayKey(now)).catch(() => (failures.push(fail(PULSE_SOURCES.github, "Today's commits")), [])),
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

// Every source reads live, so loading the page and refreshing give the same answer; refreshing also records the run.
export async function getPulseSection(db: Db, now: Date, sources?: PulseSources): Promise<Section<"pulse">> {
  const { data, failures } = await buildPulse(db, now, sources);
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
