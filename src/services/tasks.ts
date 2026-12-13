// Today's Google Tasks and the two Tasks writes. The section reads live through a TasksClient (src/contracts/tasks-client.ts);
// tests pass a stub client. The app's only Google Tasks calls are the read below, complete and setDue.
import type { Db } from "../lib/db.ts";
import type { RawTask, TasksClient } from "../contracts/tasks-client.ts";
import type { SourceFailure, Section } from "../lib/view-types.ts";
import { dayKey, nextBusinessDay } from "../lib/dates.ts";
import { getTasksClient } from "../lib/google/index.ts";
import { googleMessage } from "../lib/google/errors.ts";

export const TASKS_SOURCE = "Google Tasks";

// One read of the day's tasks: the raw list, or a plain failure for the section to show.
export async function readTasks(client: TasksClient, date: string): Promise<{ raw: RawTask[]; failure: SourceFailure | null }> {
  try {
    return { raw: await client.list({ dueOnOrBefore: date, completedOn: date }), failure: null };
  } catch (err) {
    return { raw: [], failure: { source: TASKS_SOURCE, message: googleMessage(err, "Google Tasks didn't load. Refresh to try again.") } };
  }
}

// Unfinished with a date on or before `date`.
export const isUnfinished = (t: RawTask, date: string): t is RawTask & { due: string } => t.completedOn === null && t.due !== null && t.due <= date;

// Unfinished tasks due today or earlier, plus tasks completed today. A task with no due date doesn't appear.
// A missing or revoked token becomes a section failure; the other sections still load.
export async function getTasksSection(_db: Db, now: Date, client: TasksClient = getTasksClient()): Promise<Section<"tasks">> {
  const date = dayKey(now);
  const { raw, failure } = await readTasks(client, date);
  const shown = raw.filter((t): t is RawTask & { due: string } => t.due !== null && (isUnfinished(t, date) || t.completedOn === date));
  const ordered = [...shown.filter((t) => t.completedOn === null), ...shown.filter((t) => t.completedOn !== null)];
  return {
    data: ordered.map((t) => ({ id: t.id, title: t.title, due: t.due, completed: t.completedOn !== null })),
    status: { scope: "TASKS", refreshedAt: failure ? null : now.toISOString(), failures: failure ? [failure] : [] },
  };
}

export async function refreshTasks(db: Db, now: Date): Promise<Section<"tasks">> {
  return getTasksSection(db, now);
}

// Write 1 of 2.
export async function completeTask(client: TasksClient, taskId: string): Promise<void> {
  await client.complete(taskId);
}

// Write 2 of 2: every unfinished task due on or before `date` moves to the next business day; records Day.rolledForwardAt.
// A second run finds nothing due on or before `date`, so it moves nothing.
export async function rollForward(db: Db, client: TasksClient, date: string, now: Date): Promise<{ moved: number; to: string }> {
  const to = nextBusinessDay(date);
  const due = (await client.list({ dueOnOrBefore: date, completedOn: date })).filter((t) => isUnfinished(t, date));
  for (const t of due) await client.setDue(t.id, to);
  const day = await db.day.findUnique({ where: { date } });
  if (due.length > 0 || !day?.rolledForwardAt) {
    await db.day.upsert({ where: { date }, create: { date, rolledForwardAt: now }, update: { rolledForwardAt: now } });
  }
  return { moved: due.length, to };
}
