import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { fakeTasksClient, task } from "../../test/fake-tasks-client.ts";
import { ShippedNote } from "../contracts/requests.ts";
import type { Commit } from "../lib/view-types.ts";
import { acceptPriority } from "./priority.ts";
import { getShutdownSection, saveShippedNote, shutdownNow } from "./shutdown.ts";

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
    const broken = { list: async () => { throw new Error("down"); }, complete: async () => {}, setDue: async () => {} };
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
