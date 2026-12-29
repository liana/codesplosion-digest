import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { fakeTasksClient, task } from "../../test/fake-tasks-client.ts";
import { ShippedNote } from "../contracts/requests.ts";
import type { Commit } from "../lib/view-types.ts";
import { json, scriptedClient } from "../../test/ai-stub.ts";
import type { CalendarClient, RawEvent } from "../contracts/calendar-client.ts";
import { GoogleSignInNeeded, type TasksClient } from "../contracts/tasks-client.ts";
import { acceptPriority, getPriorityView } from "./priority.ts";
import { getShutdownSection, refreshShutdownWith, saveShippedNote, shutdownNow } from "./shutdown.ts";
import { rollForward } from "./tasks.ts";

const friday = new Date(2026, 11, 11, 16, 30);
const commit: Commit = { repo: "demo-repo", sha: "abc1234", message: "Add the export job", url: "https://git.example/demo-repo/abc1234", at: "2026-12-11T09:00:00-05:00" };

test("what shipped lists today's completed tasks and commits; unfinished counts only the dated open tasks due today or earlier (undated ones are not moved)", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("a", "2026-12-11", "2026-12-11"), task("b", "2026-12-11"), task("c", "2026-12-09"), task("d", "2026-12-14"), task("e", null)]);
    const seen: string[] = [];
    const section = await getShutdownSection(db, friday, client, async (date) => (seen.push(date), [commit]));
    assert.deepEqual(seen, ["2026-12-11"]);
    assert.deepEqual(section.data.shippedTasks, [{ id: "a", title: "Task a" }]);
    assert.deepEqual(section.data.shippedCommits, [commit]);
    assert.equal(section.data.unfinishedCount, 2);
    assert.equal(section.data.nextBusinessDay, "2026-12-14"); // Friday rolls to Monday
    assert.equal(section.data.tomorrow.forDate, "2026-12-14");
    assert.equal(section.data.tomorrow.text, null);
    assert.equal(section.data.tomorrow.draft, null);
    assert.deepEqual(section.status.failures, []);
  } finally {
    await cleanup();
  }
});

test("a Tasks or GitHub failure is named in the section and the rest still loads", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await saveShippedNote(db, "2026-12-11", "Shipped the export");
    const broken = { list: async () => { throw new Error("down"); }, complete: async () => {}, reopen: async () => {}, setDue: async () => {} };
    const section = await getShutdownSection(db, friday, broken, async () => { throw new Error("down"); });
    assert.equal(section.data.shippedNote, "Shipped the export");
    assert.deepEqual(section.status.failures.map((f) => f.source), ["Google Tasks", "GitHub"]);
  } finally {
    await cleanup();
  }
});

test("the shipped note holds 280 characters, trims, and clears with empty or null", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await saveShippedNote(db, "2026-12-11", "  Done  ");
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-11" } }))?.shippedNote, "Done");
    await saveShippedNote(db, "2026-12-11", "");
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-11" } }))?.shippedNote, null);
    await saveShippedNote(db, "2026-12-11", "x".repeat(280));
    await assert.rejects(saveShippedNote(db, "2026-12-11", "x".repeat(281)));
    assert.equal(ShippedNote.safeParse({ date: "2026-12-11", note: "x".repeat(281) }).success, false);
    assert.equal(ShippedNote.safeParse({ date: "2026-12-11", note: "x".repeat(280) }).success, true);
  } finally {
    await cleanup();
  }
});

test("shutdown now records Day.shutdownAt at any time and keeps the first time on a second click", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const early = new Date(2026, 11, 11, 10, 0);
    await shutdownNow(db, "2026-12-11", early);
    await shutdownNow(db, "2026-12-11", friday);
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-11" } }))?.shutdownAt?.toISOString(), early.toISOString());
    const { client } = fakeTasksClient([]);
    const section = await getShutdownSection(db, friday, client, async () => []);
    assert.equal(section.data.shutdownAt, early.toISOString());
  } finally {
    await cleanup();
  }
});

test("tomorrow's accepted priority shows on the shutdown card for the next business day", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await acceptPriority(db, "2026-12-14", "Ship the SOW", friday);
    const { client } = fakeTasksClient([]);
    const section = await getShutdownSection(db, friday, client, async () => []);
    assert.equal(section.data.tomorrow.text, "Ship the SOW");
    assert.equal(section.data.tomorrow.acceptedAt, friday.toISOString());
  } finally {
    await cleanup();
  }
});

test("when getCommits throws, what shipped still lists tasks with no commits and a GitHub failure is named", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("a", "2026-12-11", "2026-12-11")]);
    const section = await getShutdownSection(db, friday, client, () => { throw new Error("no token"); });
    assert.deepEqual(section.data.shippedTasks, [{ id: "a", title: "Task a" }]);
    assert.deepEqual(section.data.shippedCommits, []);
    assert.deepEqual(section.status.failures.map((f) => f.source), ["GitHub"]);
    assert.match(section.status.failures[0].message, /GitHub/);
  } finally {
    await cleanup();
  }
});

test("shutdownNow answers the stored time, and a second click answers the first", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const first = new Date(2026, 11, 11, 16, 30);
    assert.equal(await shutdownNow(db, "2026-12-11", first), first.toISOString());
    assert.equal(await shutdownNow(db, "2026-12-11", new Date(2026, 11, 11, 17, 0)), first.toISOString());
  } finally {
    await cleanup();
  }
});

test("shutdown and the shipped note refuse a date later than the server's today", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await assert.rejects(shutdownNow(db, "2026-12-12", friday), /hasn't started/);
    await assert.rejects(saveShippedNote(db, "2026-12-12", "Early", friday), /hasn't started/);
    assert.equal(await db.day.findUnique({ where: { date: "2026-12-12" } }), null);
    await saveShippedNote(db, "2026-12-11", "Today is fine", friday);
  } finally {
    await cleanup();
  }
});

// ── Tomorrow's priority draft ──────────────────────────────

const meeting = (id: string, extra: Partial<RawEvent> = {}): RawEvent => ({ id, uid: id, title: `Meeting ${id}`, startsAt: "2026-12-14T10:00:00-05:00", endsAt: "2026-12-14T11:00:00-05:00", allDay: false, attendees: [], ...extra });
const draftReply = (text: string, citations: { kind: string; id: string }[]) => scriptedClient({ text: json({ text, citations }) });

test("shutdown drafts tomorrow's priority once from open tasks, tomorrow's timed meetings and what shipped, with titles as labels", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("a", "2026-12-11", "2026-12-11"), task("b", "2026-12-11")]);
    const asked: { from: Date; to: Date }[] = [];
    const calendar: CalendarClient = { listEvents: async (q) => (asked.push(q), [meeting("m1"), meeting("allday", { allDay: true }), meeting("no", { attendees: [{ email: "me@x.example", name: null, self: true, response: "declined" }] })]) };
    const ai = draftReply("Finish Task b before Meeting m1.", [{ kind: "task", id: "b" }, { kind: "meeting", id: "m1" }, { kind: "task", id: "invented" }]);
    await saveShippedNote(db, "2026-12-11", "Wrapped the export");
    const deps = { tasks: client, commitsFor: async () => [commit], calendar, ai };
    const section = await refreshShutdownWith(db, friday, deps);
    assert.deepEqual(section.data.tomorrow.draft, {
      text: "Finish Task b before Meeting m1.",
      citations: [{ kind: "task", id: "b", label: "Task b" }, { kind: "meeting", id: "m1", label: "Meeting m1" }], // the invented ID failed the ID check
    });
    assert.equal(section.data.tomorrow.text, null);
    assert.equal(asked[0].from.getDate(), 14); // the next business day, Monday
    const sent = ai.requests[0].user;
    assert.match(sent, /task b \| Task b \| due 2026-12-11/);
    assert.match(sent, /meeting m1 \| Meeting m1/);
    assert.doesNotMatch(sent, /allday|meeting no/);
    assert.match(sent, /Task a/); // shipped
    assert.match(sent, /Add the export job/);
    assert.match(sent, /Wrapped the export/);
    const row = await db.priority.findUniqueOrThrow({ where: { forDate: "2026-12-14" } });
    assert.ok(row.draftAiCallId);
    assert.equal(row.text, null); // a draft is never saved as the priority
    await refreshShutdownWith(db, friday, deps);
    assert.equal(ai.requests.length, 1, "drafted once");
  } finally {
    await cleanup();
  }
});

test("a task rolled forward before shutdown still feeds tomorrow's draft; tasks due after the next business day do not", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11"), task("later", "2026-12-15"), task("e", null)]);
    const calendar: CalendarClient = { listEvents: async () => [] };
    const ai = draftReply("Do Task b.", [{ kind: "task", id: "b" }]);
    await rollForward(db, client, "2026-12-11", friday); // Task b moves to Monday, the next business day
    const section = await refreshShutdownWith(db, friday, { tasks: client, commitsFor: async () => [], calendar, ai });
    assert.equal(section.data.tomorrow.draft?.text, "Do Task b.");
    const sent = ai.requests[0].user;
    assert.match(sent, /task b \| Task b \| due 2026-12-14/);
    assert.match(sent, /task e \| Task e/); // undated tasks still count
    assert.doesNotMatch(sent, /Task later/);
  } finally {
    await cleanup();
  }
});

test("when the look-ahead Tasks read fails, nothing is drafted and Google Tasks is named", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11")]);
    let reads = 0;
    const flaky: TasksClient = { ...client, list: async (q) => (++reads === 1 ? client.list(q) : Promise.reject(new Error("down"))) };
    const ai = draftReply("Do Task b.", [{ kind: "task", id: "b" }]);
    const section = await refreshShutdownWith(db, friday, { tasks: flaky, commitsFor: async () => [], calendar: { listEvents: async () => [] }, ai });
    assert.equal(section.data.tomorrow.draft, null);
    assert.deepEqual(section.status.failures.map((f) => f.source), ["Google Tasks"]);
    assert.equal(ai.requests.length, 0);
  } finally {
    await cleanup();
  }
});

test("no draft is made when the day already has a priority, when tasks or Calendar can't be read, or when there is nothing to cite", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11")]);
    const calendar: CalendarClient = { listEvents: async () => [] };
    const ai = draftReply("Do b.", [{ kind: "task", id: "b" }]);
    await acceptPriority(db, "2026-12-14", "Mine", friday);
    assert.equal((await refreshShutdownWith(db, friday, { tasks: client, commitsFor: async () => [], calendar, ai })).data.tomorrow.draft, null);

    const down: CalendarClient = { listEvents: async () => { throw new GoogleSignInNeeded("work"); } };
    await db.priority.deleteMany();
    const failed = await refreshShutdownWith(db, friday, { tasks: client, commitsFor: async () => [], calendar: down, ai });
    assert.equal(failed.data.tomorrow.draft, null);
    assert.deepEqual(failed.status.failures.map((f) => f.source), ["Google Calendar"]);

    const broken: TasksClient = { list: async () => { throw new Error("down"); }, complete: async () => {}, reopen: async () => {}, setDue: async () => {} };
    await refreshShutdownWith(db, friday, { tasks: broken, commitsFor: async () => [], calendar, ai });

    const empty = fakeTasksClient([]).client;
    await refreshShutdownWith(db, friday, { tasks: empty, commitsFor: async () => [], calendar, ai });
    assert.equal(ai.requests.length, 0);
  } finally {
    await cleanup();
  }
});

test("a failed draft leaves the field empty, a repeat of a permanent failure is not sent again, and a budget refusal can retry", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11")]);
    const calendar: CalendarClient = { listEvents: async () => [] };
    const deps = (ai: ReturnType<typeof draftReply>) => ({ tasks: client, commitsFor: async () => [], calendar, ai });
    const bad = draftReply("Do it.", [{ kind: "task", id: "nope" }]); // every citation fails the ID check
    assert.equal((await refreshShutdownWith(db, friday, deps(bad))).data.tomorrow.draft, null);
    await refreshShutdownWith(db, friday, deps(bad));
    assert.equal(bad.requests.length, 1);
    assert.equal((await db.aiCall.findFirstOrThrow()).outcome, "ID_FAIL");

    await db.aiCall.deleteMany();
    await db.aiCall.create({ data: { task: "TOMORROW_PRIORITY", tier: "FAST", model: "m", effort: "low", promptVersion: "p", inputHash: "spent", costMicroUsd: 1_500_000, outcome: "OK", createdAt: friday } });
    const good = draftReply("Do Task b.", [{ kind: "task", id: "b" }]);
    assert.equal((await refreshShutdownWith(db, friday, deps(good))).data.tomorrow.draft, null);
    await db.aiCall.deleteMany({ where: { inputHash: "spent" } });
    assert.equal((await refreshShutdownWith(db, friday, deps(good))).data.tomorrow.draft?.text, "Do Task b.");
  } finally {
    await cleanup();
  }
});

test("accepting the draft saves its text as the priority", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11")]);
    const calendar: CalendarClient = { listEvents: async () => [] };
    await refreshShutdownWith(db, friday, { tasks: client, commitsFor: async () => [], calendar, ai: draftReply("Do Task b.", [{ kind: "task", id: "b" }]) });
    const draft = (await getPriorityView(db, "2026-12-14")).draft;
    assert.ok(draft);
    await acceptPriority(db, "2026-12-14", draft.text, friday);
    const view = await getPriorityView(db, "2026-12-14");
    assert.equal(view.text, "Do Task b.");
    assert.equal(view.acceptedAt, friday.toISOString());
  } finally {
    await cleanup();
  }
});

test("tomorrow's priority is drafted only at shutdown: never in the morning, after the shutdown time, or once shutdown is recorded", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("b", "2026-12-11")]);
    const calendar: CalendarClient = { listEvents: async () => [] };
    const ai = draftReply("Do Task b.", [{ kind: "task", id: "b" }]);
    const deps = { tasks: client, commitsFor: async () => [], calendar, ai };
    const morning = new Date(2026, 11, 11, 9, 15);
    const refreshed = await refreshShutdownWith(db, morning, deps);
    assert.equal(ai.requests.length, 0, "a 9:15 refresh makes no AI call");
    assert.equal(refreshed.data.tomorrow.draft, null);
    assert.equal(await db.priority.count(), 0);

    assert.equal((await refreshShutdownWith(db, new Date(2026, 11, 11, 16, 31), deps)).data.tomorrow.draft?.text, "Do Task b.");
    assert.equal(ai.requests.length, 1);

    // A morning refresh after "Shut down for today" was recorded drafts too (the recorded time, not the clock, opens it).
    await db.priority.deleteMany();
    await shutdownNow(db, "2026-12-11", morning);
    assert.equal((await refreshShutdownWith(db, morning, deps)).data.tomorrow.draft?.text, "Do Task b.");
    assert.equal(ai.requests.length, 2);
  } finally {
    await cleanup();
  }
});
