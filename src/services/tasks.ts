// Today's Google Tasks and the two Tasks writes. The section reads live through a TasksClient (src/contracts/tasks-client.ts);
// tests pass a stub client. The app's only Google Tasks calls are the read below, complete, reopen and setDue.
import type { Db } from "../lib/db.ts";
import type { RawTask, TasksClient } from "../contracts/tasks-client.ts";
import type { SourceFailure, Section } from "../lib/view-types.ts";
import { dayKey, nextBusinessDay } from "../lib/dates.ts";
import { getTasksClient } from "../lib/google/index.ts";
import { googleMessage } from "../lib/google/errors.ts";
import type { ListQuery } from "../lib/google/tasks-rest.ts";
import { assertNotFuture } from "../lib/request-date.ts";
import { TASKS_SOURCE } from "../lib/sources.ts";

export { TASKS_SOURCE };

type Read = { raw: RawTask[]; failure: SourceFailure | null };

// Reads in flight, per client and day. The Tasks and Shutdown sections both read the day's tasks in the same page load
// (getTodayView starts them together), so a second caller joins the read already running instead of asking Google again.
// An entry lives only while its read is pending and is dropped at once by either write, so nothing is ever served stale.
const inflight = new WeakMap<TasksClient, Map<string, Promise<Read>>>();
const forget = (client: TasksClient) => inflight.delete(client);

// One read of the day's tasks: the raw list, or a plain failure for the section to show.
export function readTasks(client: TasksClient, date: string): Promise<Read> {
  const reads = inflight.get(client) ?? new Map<string, Promise<Read>>();
  inflight.set(client, reads);
  const shared = reads.get(date);
  if (shared) return shared;
  const query: ListQuery = { dueOnOrBefore: date, completedOn: date };
  const read = (async (): Promise<Read> => {
    try {
      return { raw: await client.list(query), failure: null };
    } catch (err) {
      return { raw: [], failure: { source: TASKS_SOURCE, message: googleMessage(err, "Google Tasks didn't load. Refresh to try again.") } };
    }
  })().finally(() => {
    if (reads.get(date) === read) reads.delete(date);
  });
  reads.set(date, read);
  return read;
}

// Unfinished with a date on or before `date`: the tasks roll-forward moves. An undated task never qualifies.
export const isUnfinished = (t: RawTask, date: string): t is RawTask & { due: string } => t.completedOn === null && t.due !== null && t.due <= date;

// Unfinished tasks due today or earlier or with no due date, plus tasks completed today. Dated unfinished tasks come first
// (oldest due first, so overdue leads), then undated ones, then tasks completed today.
// A missing or revoked token becomes a section failure; the other sections still load.
export async function getTasksSection(_db: Db, now: Date, client: TasksClient = getTasksClient()): Promise<Section<"tasks">> {
  const date = dayKey(now);
  const { raw, failure } = await readTasks(client, date);
  const open = raw.filter((t) => t.completedOn === null && (t.due === null || t.due <= date));
  const dated = open.filter((t) => t.due !== null).sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0));
  const ordered = [...dated, ...open.filter((t) => t.due === null), ...raw.filter((t) => t.completedOn === date)];
  return {
    data: ordered.map((t) => ({ id: t.id, title: t.title, due: t.due, completed: t.completedOn !== null })),
    status: { scope: "TASKS", refreshedAt: failure ? null : now.toISOString(), failures: failure ? [failure] : [] },
  };
}

export async function refreshTasks(db: Db, now: Date): Promise<Section<"tasks">> {
  return getTasksSection(db, now);
}

// Write 1 of 3 when `done`, write 2 of 3 when not: checking or unchecking one task.
export async function setTaskDone(client: TasksClient, taskId: string, done: boolean): Promise<void> {
  forget(client);
  try {
    await (done ? client.complete(taskId) : client.reopen(taskId));
  } finally {
    forget(client);
  }
}

// Write 3 of 3: every unfinished dated task due on or before `date` moves to the next business day; records Day.rolledForwardAt.
// Moves one task at a time. If a move fails, the error goes up and rolledForwardAt stays unset; a retry finds only the tasks
// that didn't move, because the moved ones are no longer due on or before `date`. A second run after success moves nothing.
// An undated task is never touched.
export async function rollForward(db: Db, client: TasksClient, date: string, now: Date): Promise<{ moved: number; to: string }> {
  assertNotFuture(date, now);
  const to = nextBusinessDay(date);
  forget(client);
  try {
    const query: ListQuery = { dueOnOrBefore: date, completedOn: date, skipCompleted: true }; // roll-forward doesn't need what was completed today
    const due = (await client.list(query)).filter((t) => isUnfinished(t, date));
    for (const t of due) await client.setDue(t.id, to);
    const day = await db.day.findUnique({ where: { date } });
    if (due.length > 0 || !day?.rolledForwardAt) {
      await db.day.upsert({ where: { date }, create: { date, rolledForwardAt: now }, update: { rolledForwardAt: now } });
    }
    return { moved: due.length, to };
  } finally {
    forget(client);
  }
}
