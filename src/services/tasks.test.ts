import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { fakeTasksClient, task } from "../../test/fake-tasks-client.ts";
import { GoogleSignInNeeded, type TasksClient } from "../contracts/tasks-client.ts";
import { completeTask, getTasksSection, rollForward } from "./tasks.ts";

const monday = new Date(2026, 11, 14, 10, 0); // Monday 2026-12-14

test("the section lists unfinished tasks due today or earlier plus tasks completed today, and skips undated tasks", async () => {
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
    assert.deepEqual(section.data.map((t) => [t.id, t.completed]), [["today", false], ["overdue", false], ["done", true]]);
    assert.equal(section.data.find((t) => t.id === "overdue")!.due, "2026-12-10"); // keeps its own date, so the card can mark it overdue
    assert.deepEqual(section.status.failures, []);
  } finally {
    await cleanup();
  }
});

test("a missing or revoked token becomes a section failure naming the sign-in command", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const client: TasksClient = { list: async () => { throw new GoogleSignInNeeded("work"); }, complete: async () => {}, setDue: async () => {} };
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
    const client: TasksClient = { list: async () => { throw new Error("Bearer abc123"); }, complete: async () => {}, setDue: async () => {} };
    const section = await getTasksSection(db, monday, client);
    assert.equal(section.status.failures[0].message, "Google Tasks didn't load. Refresh to try again.");
  } finally {
    await cleanup();
  }
});

test("completeTask calls complete once and nothing else", async () => {
  const { client, calls } = fakeTasksClient([task("a", "2026-12-14")]);
  await completeTask(client, "a");
  assert.deepEqual(calls, ["complete:a"]);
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
