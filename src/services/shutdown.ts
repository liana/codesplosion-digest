// The Shutdown card: what shipped, roll-forward state and tomorrow's priority.
// What shipped reads today's commits from getCommits in ./github.ts (slice 5 fills it in).
import type { Db } from "../lib/db.ts";
import type { TasksClient } from "../contracts/tasks-client.ts";
import { dayKey, nextBusinessDay } from "../lib/dates.ts";
import { getTasksClient } from "../lib/google/index.ts";
import type { Commit, Section, SourceFailure } from "../lib/view-types.ts";
import { getCommits } from "./github.ts";
import { getPriorityView } from "./priority.ts";
import { assertNotFuture } from "../lib/request-date.ts";
import { isUnfinished, readTasks } from "./tasks.ts";

export const SHIPPED_NOTE_MAX = 280;

export async function getShutdownSection(
  db: Db,
  now: Date,
  client: TasksClient = getTasksClient(),
  commitsFor: (date: string) => Promise<Commit[]> = getCommits,
): Promise<Section<"shutdown">> {
  const date = dayKey(now);
  const tomorrow = nextBusinessDay(date);
  const [{ raw, failure }, day, tomorrowPriority, commits] = await Promise.all([
    readTasks(client, date),
    db.day.findUnique({ where: { date } }),
    getPriorityView(db, tomorrow),
    (async () => commitsFor(date))().then(
      (list) => ({ list, failure: null as SourceFailure | null }),
      () => ({ list: [] as Commit[], failure: { source: "GitHub", message: "Commits didn't load from GitHub. Refresh to try again." } }),
    ),
  ]);
  const failures = [failure, commits.failure].filter((f): f is SourceFailure => f !== null);
  return {
    data: {
      date,
      shippedTasks: raw.filter((t) => t.completedOn === date).map((t) => ({ id: t.id, title: t.title })),
      shippedCommits: commits.list,
      shippedNote: day?.shippedNote ?? null,
      unfinishedCount: raw.filter((t) => isUnfinished(t, date)).length,
      nextBusinessDay: tomorrow,
      rolledForwardAt: day?.rolledForwardAt?.toISOString() ?? null,
      shutdownAt: day?.shutdownAt?.toISOString() ?? null,
      tomorrow: tomorrowPriority,
    },
    status: { scope: "SHUTDOWN", refreshedAt: failures.length ? null : now.toISOString(), failures },
  };
}

export async function refreshShutdown(db: Db, now: Date): Promise<Section<"shutdown">> {
  return getShutdownSection(db, now);
}

// Records Day.shutdownAt for `date` and answers the stored time. A second click keeps the first time.
export async function shutdownNow(db: Db, date: string, now: Date): Promise<string> {
  assertNotFuture(date, now);
  const day = await db.day.findUnique({ where: { date } });
  if (day?.shutdownAt) return day.shutdownAt.toISOString();
  await db.day.upsert({ where: { date }, create: { date, shutdownAt: now }, update: { shutdownAt: now } });
  return now.toISOString();
}

// The user's own line under what shipped, 280 characters at most; null (or blank) clears it.
export async function saveShippedNote(db: Db, date: string, note: string | null, now: Date = new Date()): Promise<void> {
  assertNotFuture(date, now);
  const clean = note?.trim() || null;
  if (clean && clean.length > SHIPPED_NOTE_MAX) throw new Error(`The note is limited to ${SHIPPED_NOTE_MAX} characters.`);
  await db.day.upsert({ where: { date }, create: { date, shippedNote: clean }, update: { shippedNote: clean } });
}
