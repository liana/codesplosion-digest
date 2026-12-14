import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { fakeTasksClient, task } from "../../test/fake-tasks-client.ts";
import { GoogleSignInNeeded, type TasksClient } from "../contracts/tasks-client.ts";
import { getShutdownSection } from "./shutdown.ts";
import { setTaskDone, getTasksSection, rollForward } from "./tasks.ts";

const monday = new Date(2026, 11, 14, 10, 0); // Monday 2026-12-14

test("the section lists unfinished tasks due today or earlier plus tasks completed today, with undated tasks after the dated ones", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([
      task("today", "2026-12-14"),
      task("overdue", "2026-12-10"),
      task("later", "2026-12-15"),
      task("undated", null),
      task("done", "2026-12-14", "2026-12-14"),
      task("done-undated", null, "2026-12-14"),
      task("done-yesterday", "2026-12-13", "2026-12-13"),
    ]);
    const section = await getTasksSection(db, monday, client);
    assert.deepEqual(section.data.map((t) => [t.id, t.completed]), [["overdue", false], ["today", false], ["undated", false], ["done", true], ["done-undated", true]]);
    assert.equal(section.data.find((t) => t.id === "overdue")!.due, "2026-12-10"); // keeps its own date, so the card can mark it overdue
    assert.deepEqual(section.status.failures, []);
  } finally {
    await cleanup();
  }
});

test("a missing or revoked token becomes a section failure naming the sign-in command", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const client: TasksClient = { list: async () => { throw new GoogleSignInNeeded("work"); }, complete: async () => {}, reopen: async () => {}, setDue: async () => {} };
    const section = await getTasksSection(db, monday, client);
    assert.deepEqual(section.data, []);
    assert.equal(section.status.refreshedAt, null);
    assert.match(section.status.failures[0].message, /npm run check:google -- --sign-in/);
  } finally {
    await cleanup();
  }
});

test("any other failure is a plain message that leaks nothing", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const client: TasksClient = { list: async () => { throw new Error("Bearer abc123"); }, complete: async () => {}, reopen: async () => {}, setDue: async () => {} };
    const section = await getTasksSection(db, monday, client);
    assert.equal(section.status.failures[0].message, "Google Tasks didn't load. Refresh to try again.");
  } finally {
    await cleanup();
  }
});

test("setTaskDone with done calls complete once and nothing else", async () => {
  const { client, calls } = fakeTasksClient([task("a", "2026-12-14")]);
  await setTaskDone(client, "a", true);
  assert.deepEqual(calls, ["complete:a"]);
});

test("setTaskDone without done calls reopen once and nothing else", async () => {
  const { client, calls } = fakeTasksClient([task("a", "2026-12-14", "2026-12-14")]);
  await setTaskDone(client, "a", false);
  assert.deepEqual(calls, ["reopen:a"]);
});

test("undated open tasks follow the dated ones, oldest due first, and completed tasks come last", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client } = fakeTasksClient([task("u1", null), task("done", "2026-12-14", "2026-12-14"), task("today", "2026-12-14"), task("old", "2026-12-01"), task("u2", null)]);
    const section = await getTasksSection(db, monday, client);
    assert.deepEqual(section.data.map((t) => t.id), ["old", "today", "u1", "u2", "done"]);
    assert.equal(section.data.find((t) => t.id === "u1")!.due, null);
  } finally {
    await cleanup();
  }
});

test("roll-forward leaves undated tasks alone and counts only the dated ones it moves", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client, calls, tasks } = fakeTasksClient([task("dated", "2026-12-14"), task("undated", null)]);
    assert.deepEqual(await rollForward(db, client, "2026-12-14", monday), { moved: 1, to: "2026-12-15" });
    assert.deepEqual(calls.filter((c) => c !== "list"), ["setDue:dated:2026-12-15"]);
    assert.equal(tasks.find((t) => t.id === "undated")!.due, null);
  } finally {
    await cleanup();
  }
});

test("roll-forward moves every unfinished task due on or before the day, calls only setDue, and records rolledForwardAt", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client, calls } = fakeTasksClient([
      task("a", "2026-12-14"),
      task("b", "2026-12-12"), // overdue
      task("c", "2026-12-15"), // not due yet
      task("d", "2026-12-14", "2026-12-14"), // done
      task("e", null),
    ]);
    const result = await rollForward(db, client, "2026-12-14", monday);
    assert.deepEqual(result, { moved: 2, to: "2026-12-15" });
    assert.deepEqual(calls.filter((c) => c !== "list").sort(), ["setDue:a:2026-12-15", "setDue:b:2026-12-15"]);
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-14" } }))?.rolledForwardAt?.toISOString(), monday.toISOString());

    calls.length = 0;
    const again = await rollForward(db, client, "2026-12-14", new Date(2026, 11, 14, 17, 0));
    assert.equal(again.moved, 0);
    assert.deepEqual(calls, ["list"]);
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-14" } }))?.rolledForwardAt?.toISOString(), monday.toISOString());
  } finally {
    await cleanup();
  }
});

test("roll-forward goes from Friday to Monday and from Saturday to Monday", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const friday = fakeTasksClient([task("a", "2026-12-11")]);
    assert.equal((await rollForward(db, friday.client, "2026-12-11", new Date(2026, 11, 11, 16, 30))).to, "2026-12-14");
    assert.equal(friday.tasks[0].due, "2026-12-14");
    const saturday = fakeTasksClient([task("b", "2026-12-12")]);
    assert.equal((await rollForward(db, saturday.client, "2026-12-12", new Date(2026, 11, 12, 9, 0))).to, "2026-12-14");
  } finally {
    await cleanup();
  }
});

test("a roll-forward that fails partway leaves rolledForwardAt unset, and a retry moves only the rest", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client, tasks } = fakeTasksClient([task("a", "2026-12-14"), task("b", "2026-12-14"), task("c", "2026-12-12")]);
    let setDueCalls = 0;
    const flaky: TasksClient = {
      list: (q) => client.list(q),
      complete: (id) => client.complete(id),
      reopen: (id) => client.reopen(id),
      setDue: async (id, due) => {
        if (++setDueCalls === 2) throw new Error("Google hiccup");
        await client.setDue(id, due);
      },
    };
    await assert.rejects(rollForward(db, flaky, "2026-12-14", monday), /Google hiccup/);
    assert.equal(tasks.filter((t) => t.due === "2026-12-15").length, 1); // one moved
    assert.equal(await db.day.findUnique({ where: { date: "2026-12-14" } }), null); // nothing recorded

    setDueCalls = 100; // the retry works
    const retry = await rollForward(db, flaky, "2026-12-14", new Date(2026, 11, 14, 10, 5));
    assert.equal(retry.moved, 2); // only the two that hadn't moved
    assert.ok(tasks.every((t) => t.due === "2026-12-15"));
    assert.equal((await db.day.findUnique({ where: { date: "2026-12-14" } }))?.rolledForwardAt?.toISOString(), new Date(2026, 11, 14, 10, 5).toISOString());
  } finally {
    await cleanup();
  }
});

test("roll-forward refuses a date later than the server's today and moves nothing", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client, calls } = fakeTasksClient([task("a", "2026-12-14")]);
    await assert.rejects(rollForward(db, client, "2026-12-15", monday), /hasn't started/);
    assert.deepEqual(calls, []);
    assert.equal(await db.day.findUnique({ where: { date: "2026-12-15" } }), null);
  } finally {
    await cleanup();
  }
});

test("roll-forward asks Google only for open tasks", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const queries: object[] = [];
    const client: TasksClient = { list: async (q) => (queries.push(q), []), complete: async () => {}, reopen: async () => {}, setDue: async () => {} };
    await rollForward(db, client, "2026-12-14", monday);
    assert.equal((queries[0] as { skipCompleted?: boolean }).skipCompleted, true);
  } finally {
    await cleanup();
  }
});

test("the Tasks and Shutdown sections of one page load share a single Google read, and a write drops it", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const { client, calls } = fakeTasksClient([task("a", "2026-12-14"), task("b", "2026-12-14", "2026-12-14")]);
    const [tasksSection, shutdown] = await Promise.all([
      getTasksSection(db, monday, client),
      getShutdownSection(db, monday, client, async () => []),
    ]);
    assert.equal(calls.filter((c) => c === "list").length, 1);
    assert.equal(tasksSection.data.length, 2);
    assert.equal(shutdown.data.unfinishedCount, 1);

    await getTasksSection(db, monday, client); // a later load reads again
    assert.equal(calls.filter((c) => c === "list").length, 2);

    // a read started before a write is not handed to a caller that comes after it
    const slow = getTasksSection(db, monday, client);
    await setTaskDone(client, "a", true);
    await getTasksSection(db, monday, client);
    await slow;
    assert.equal(calls.filter((c) => c === "list").length, 4);
  } finally {
    await cleanup();
  }
});
