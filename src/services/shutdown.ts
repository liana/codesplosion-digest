// The Shutdown card: what shipped, roll-forward state and tomorrow's priority (drafted by AI once, then accepted or typed).
// What shipped reads today's commits from getCommits in ./github.ts.
import type { Db } from "../lib/db.ts";
import type { CalendarClient } from "../contracts/calendar-client.ts";
import type { RawTask, TasksClient } from "../contracts/tasks-client.ts";
import { dayKey, fromDayKey, nextBusinessDay } from "../lib/dates.ts";
import type { AiClient } from "../lib/ai/gateway.ts";
import type { PriorityInput } from "../lib/ai/prompts/priority.ts";
import { googleMessage } from "../lib/google/errors.ts";
import { getCalendarClient, getTasksClient } from "../lib/google/index.ts";
import type { Commit, Section, SourceFailure } from "../lib/view-types.ts";
import { getCommits } from "./github.ts";
import { draftPriority, getPriorityView } from "./priority.ts";
import { assertNotFuture } from "../lib/request-date.ts";
import { shutdownOpen } from "../lib/workday.ts";
import { isUnfinished, readTasks } from "./tasks.ts";

export const SHIPPED_NOTE_MAX = 280;

type Read = { section: Section<"shutdown">; open: RawTask[]; completed: RawTask[]; tasksFailed: boolean; commits: Commit[]; tomorrow: string };

async function readShutdown(db: Db, now: Date, client: TasksClient, commitsFor: (date: string) => Promise<Commit[]>): Promise<Read> {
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
    section: {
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
    },
    open: raw.filter((t) => t.completedOn === null),
    completed: raw.filter((t) => t.completedOn === date),
    tasksFailed: failure !== null,
    commits: commits.list,
    tomorrow,
  };
}

export async function getShutdownSection(
  db: Db,
  now: Date,
  client: TasksClient = getTasksClient(),
  commitsFor: (date: string) => Promise<Commit[]> = getCommits,
): Promise<Section<"shutdown">> {
  return (await readShutdown(db, now, client, commitsFor)).section;
}

export type ShutdownDeps = {
  tasks?: TasksClient;
  commitsFor?: (date: string) => Promise<Commit[]>;
  calendar?: CalendarClient;
  ai?: AiClient;
};

// The shutdown section, with tomorrow's priority drafted once when the day has neither a saved priority nor a draft, and only
// at shutdown: after the shutdown time, or once today's shutdown is recorded. A morning task, roll-forward or Refresh never drafts.
// The draft needs the open tasks and the next business day's calendar; if either can't be read, nothing is drafted and the
// field stays empty to type.
export async function refreshShutdownWith(db: Db, now: Date, deps: ShutdownDeps = {}): Promise<Section<"shutdown">> {
  const read = await readShutdown(db, now, deps.tasks ?? getTasksClient(), deps.commitsFor ?? getCommits);
  const { section } = read;
  const next = section.data.tomorrow;
  if (next.text !== null || next.draft !== null || read.tasksFailed) return section;
  if (!shutdownOpen(now) && section.data.shutdownAt === null) return section;

  let meetings: PriorityInput["meetings"] = [];
  try {
    const from = fromDayKey(read.tomorrow);
    from.setHours(0, 0, 0, 0);
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
    const events = await (deps.calendar ?? getCalendarClient()).listEvents({ from, to });
    meetings = events
      .filter((e) => !e.allDay && !e.attendees.some((a) => a.self && a.response === "declined"))
      .map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt }));
  } catch (err) {
    const failures = [...section.status.failures, { source: "Google Calendar", message: googleMessage(err, "Google Calendar didn't load. Refresh to try again.") }];
    return { ...section, status: { ...section.status, refreshedAt: null, failures } };
  }
  const tasks = read.open.filter((t) => t.title.trim()).map((t) => ({ id: t.id, title: t.title, due: t.due }));
  if (tasks.length === 0 && meetings.length === 0) return section;

  const shipped = [
    ...read.completed.map((t) => t.title),
    ...read.commits.map((c) => c.message),
    ...(section.data.shippedNote ? [section.data.shippedNote] : []),
  ].filter((line) => line.trim());
  await draftPriority(db, now, read.tomorrow, { tasks, meetings, shipped }, deps.ai);
  return { ...section, data: { ...section.data, tomorrow: await getPriorityView(db, read.tomorrow) } };
}

export function refreshShutdown(db: Db, now: Date): Promise<Section<"shutdown">> {
  return refreshShutdownWith(db, now);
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
