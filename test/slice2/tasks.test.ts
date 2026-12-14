import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../db.ts";
import { GoogleSignInNeeded } from "../../src/contracts/tasks-client.ts";
import type { TasksClient } from "../../src/contracts/tasks-client.ts";
import { setTaskDone, getTasksSection, rollForward } from "../../src/services/tasks.ts";
import { at, done, open, StubClient } from "./stub-client.ts";

const FRI = "2026-12-11";

test("roll-forward moves unfinished tasks due on or before Friday to Monday, and nothing else", async () => {
  const t = await tempDb();
  try {
    const client = new StubClient(
      [open("overdue", "2026-12-09"), open("today", FRI), done("shipped", FRI, FRI)],
      [open("undated", null)],
    );
    const out = await rollForward(t.db, client, FRI, at(FRI, 16, 45));
    assert.deepEqual(out, { moved: 2, to: "2026-12-14" });
    const writes = client.writes();
    assert.ok(writes.every((w) => w.op === "setDue"), "only setDue is ever called");
    assert.deepEqual(
      writes.map((w) => (w.op === "setDue" ? [w.taskId, w.due] : [])).sort(),
      [["overdue", "2026-12-14"], ["today", "2026-12-14"]],
    );
    assert.equal(client.tasks.find((x) => x.id === "shipped")?.due, FRI, "a completed task keeps its date");
  } finally {
    await t.cleanup();
  }
});

test("roll-forward records Day.rolledForwardAt, and a second run moves nothing", async () => {
  const t = await tempDb();
  try {
    const client = new StubClient([open("a", FRI), open("b", "2026-12-10")]);
    const now = at(FRI, 16, 45);
    await rollForward(t.db, client, FRI, now);
    const day = await t.db.day.findUnique({ where: { date: FRI } });
    assert.ok(day?.rolledForwardAt, "rolledForwardAt is set");
    const before = client.writes().length;
    const again = await rollForward(t.db, client, FRI, at(FRI, 16, 50));
    assert.equal(again.moved, 0);
    assert.equal(client.writes().length, before, "no further writes");
  } finally {
    await t.cleanup();
  }
});

test("roll-forward from a Saturday lands on Monday, and from midweek on the next day", async () => {
  const t = await tempDb();
  try {
    const sat = new StubClient([open("fri-task", FRI)]);
    assert.deepEqual(await rollForward(t.db, sat, "2026-12-12", at("2026-12-12")), { moved: 1, to: "2026-12-14" });
    assert.deepEqual(sat.writes(), [{ op: "setDue", taskId: "fri-task", due: "2026-12-14" }]);

    const tue = new StubClient([open("tue-task", "2026-12-08")]);
    assert.deepEqual(await rollForward(t.db, tue, "2026-12-08", at("2026-12-08")), { moved: 1, to: "2026-12-09" });
  } finally {
    await t.cleanup();
  }
});

test("roll-forward never moves a task due after the day, even if the client returns one", async () => {
  const t = await tempDb();
  try {
    const client = new StubClient([open("now", FRI)], [open("later", "2026-12-15")]);
    const out = await rollForward(t.db, client, FRI, at(FRI, 16, 45));
    assert.equal(out.moved, 1);
    assert.deepEqual(client.writes(), [{ op: "setDue", taskId: "now", due: "2026-12-14" }]);
  } finally {
    await t.cleanup();
  }
});

test("completing a task calls complete once and nothing else", async () => {
  const client = new StubClient([open("t1", FRI)]);
  await setTaskDone(client, "t1", true);
  assert.deepEqual(client.calls, [{ op: "complete", taskId: "t1" }]);
});

test("today's tasks are overdue and due-today unfinished plus completed today, with due kept as-is, and undated unfinished tasks too", async () => {
  const t = await tempDb();
  try {
    const client = new StubClient(
      [open("overdue", "2026-12-09"), open("today", FRI), done("finished", "2026-12-10", FRI)],
      [open("undated", null)],
    );
    const section = await getTasksSection(t.db, at(FRI), client);
    assert.deepEqual(client.calls.filter((c) => c.op === "list"), [{ op: "list", dueOnOrBefore: FRI, completedOn: FRI }]);
    const byId = new Map(section.data.map((x) => [x.id, x]));
    assert.deepEqual([...byId.keys()].sort(), ["finished", "overdue", "today", "undated"]);
    assert.equal(byId.get("undated")?.due, null);
    assert.equal(byId.get("undated")?.completed, false);
    assert.equal(byId.get("overdue")?.due, "2026-12-09");
    assert.equal(byId.get("overdue")?.completed, false);
    assert.equal(byId.get("today")?.completed, false);
    assert.equal(byId.get("finished")?.completed, true);
    assert.equal(byId.get("finished")?.due, "2026-12-10");
    assert.deepEqual(section.status.failures, []);
    assert.equal(client.writes().length, 0, "reading never writes");
  } finally {
    await t.cleanup();
  }
});

test("a missing work sign-in gives an empty section and one failure naming the sign-in command", async () => {
  const t = await tempDb();
  try {
    const client: TasksClient = {
      list: async () => {
        throw new GoogleSignInNeeded("work");
      },
      complete: async () => assert.fail("no write"),
      reopen: async () => assert.fail("no write"),
      setDue: async () => assert.fail("no write"),
    };
    const section = await getTasksSection(t.db, at(FRI), client);
    assert.deepEqual(section.data, []);
    assert.equal(section.status.failures.length, 1);
    assert.match(section.status.failures[0].message, /npm run check:google -- --sign-in/);
  } finally {
    await t.cleanup();
  }
});
